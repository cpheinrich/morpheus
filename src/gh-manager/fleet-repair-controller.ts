import { isDeepStrictEqual } from "node:util";
import { z } from "zod";
import { checkRepairCheckout } from "./fleet-repair-git.js";
import {
  RepairApproval, RepairRunId, applyFleetRepair, fleetRepairLiveHold, prepareFleetRepair, protectedRepairSource,
  repairCandidateDigest, repairImplementationBrief, repairMessageId, repairReviewBrief, verifyFleetRepair,
  type LiveRepairState, type RepairCandidate, type RepairFleetClient, type RepairRequest, type RepairSubmission,
} from "./fleet-repair.js";

const name = z.string().regex(/^[A-Za-z0-9_-]{1,128}$/);
const repository = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9-]*\/[A-Za-z0-9._-]+$/);
const sha = z.string().regex(/^[a-f0-9]{40}$/);
const worker = z.strictObject({ uid: name, hostId: name, slotId: name });
const role = worker.extend({ provider: z.literal("claude") });
const configShape = {
  project: name, controllerUid: name, approval: RepairApproval, implementation: role, review: role,
  callerRepository: repository, callerWorkflow: z.string().regex(/^\.github\/workflows\/[\w.-]+\.ya?ml$/),
};
const Config = z.strictObject(configShape).refine(separateRoles);
function separateRoles(config: { implementation: z.infer<typeof role>; review: z.infer<typeof role>; controllerUid: string }) {
  return config.implementation.uid !== config.review.uid &&
  config.controllerUid !== config.implementation.uid && config.controllerUid !== config.review.uid &&
  config.implementation.slotId !== config.review.slotId;
}
type Config = z.infer<typeof Config>;

const RunContext = z.object({
  eventName: z.literal("schedule"), repository, ref: z.literal("refs/heads/main"), sha, runId: RepairRunId,
});
const GitHubRun = z.object({
  id: z.union([RepairRunId, z.number().int().positive().transform(String)]),
  event: z.literal("schedule"), path: z.string(), head_branch: z.literal("main"), head_sha: sha,
  repository: z.object({ full_name: repository }), head_repository: z.object({ full_name: repository }),
  created_at: z.iso.datetime({ precision: 0 }),
});
const Sweep = z.object({
  repo: repository,
  routed: z.array(z.object({
    number: z.number().int().positive(), headSha: sha, route: z.string(), reason: z.string(), fleet: z.string().optional(),
  })),
});

const WorkflowConfig = z.strictObject({ ...configShape, callerSha: sha, toolingSha: sha }).refine(separateRoles);
const WorkflowContext = RunContext.extend({ workflowRef: z.string(), attempt: RepairRunId, toolingSha: sha });

function scheduledRepairConfig(env: NodeJS.ProcessEnv) {
  if (env.GH_MANAGER_FLEET_REPAIR !== "true" || env.GH_MANAGER_DRY_RUN !== "false" ||
      env.GITHUB_EVENT_NAME !== "schedule") return undefined;
  return WorkflowConfig.parse(JSON.parse(env.GH_MANAGER_REPAIR_APPROVAL ?? "null"));
}

/** Keep the approved target reserved during protected caller or tooling drift. */
export function scheduledRepairTarget(env: NodeJS.ProcessEnv) {
  return scheduledRepairConfig(env)?.approval.target;
}

export function scheduledRepairWorkflow(env: NodeJS.ProcessEnv) {
  const config = scheduledRepairConfig(env);
  if (!config) return undefined;
  const context = WorkflowContext.safeParse({ eventName: env.GITHUB_EVENT_NAME, repository: env.GITHUB_REPOSITORY,
    ref: env.GITHUB_REF, sha: env.GITHUB_SHA, workflowRef: env.GITHUB_WORKFLOW_REF,
    runId: env.GITHUB_RUN_ID, attempt: env.GITHUB_RUN_ATTEMPT, toolingSha: env.MORPHEUS_SHA }).data;
  const { callerSha, toolingSha, ...approval } = config;
  if (context?.repository !== config.callerRepository || context.sha !== callerSha || context.toolingSha !== toolingSha ||
      context.workflowRef !== `${config.callerRepository}/${config.callerWorkflow}@${context.ref}`) return undefined;
  return { config: approval, context };
}

type Scope = Pick<RepairSubmission, "rootId" | "taskId">;
type Kind = "implementation" | "review";
type RoleRequest = {
  rootId: string; project: string; revision: string; profile: `manager-repair-${Kind}-v1`;
  messageId: string; text: string;
};

interface RepairController extends RepairFleetClient {
  readonly uid: string;
  submit(request: RoleRequest): Promise<unknown>;
  wait(scope: Scope): Promise<unknown>;
  close(): Promise<void>;
}

interface ScheduledRepairInput {
  enabled: boolean;
  dryRun: boolean;
  /** Supply only protected caller configuration, GitHub context and the same-run sweep. */
  config: unknown;
  runContext: unknown;
  sweep: unknown;
  checkout: string;
  signal?: AbortSignal;
}

interface ScheduledRepairDependencies {
  /** Use authenticated GitHub reads for the operations run and the target PR. */
  readRun(repository: string, runId: string): Promise<unknown>;
  readLive(target: RepairRequest["target"]): LiveRepairState | undefined | Promise<LiveRepairState | undefined>;
  /** Open only the pinned Factory client authenticated to the dedicated project. */
  connect(): Promise<RepairController>;
  now(): Date;
}

function scheduledRequest(config: Config, context: z.infer<typeof RunContext>, raw: unknown): RepairRequest | undefined {
  const run = GitHubRun.safeParse(raw).data;
  if (run?.id === context.runId && run.path === config.callerWorkflow && run.head_sha === context.sha &&
      run.repository.full_name === context.repository && run.head_repository.full_name === context.repository) {
    return { runId: run.id, scheduledAt: run.created_at, ...config.approval };
  }
}

type Workflow = NonNullable<ReturnType<typeof scheduledRepairWorkflow>>;
const ActivePrivateRun = z.object({ run_attempt: z.literal(1), status: z.literal("in_progress"),
  repository: z.object({ private: z.literal(true) }) });

export function scheduledRepairRun({ config, context }: Workflow, raw: unknown) {
  if (context.attempt === "1" && ActivePrivateRun.safeParse(raw).success) return scheduledRequest(config, context, raw);
}

function sweepAdmits(value: unknown, { repo, pr, head }: RepairRequest["target"]) {
  const sweep = Sweep.safeParse(value).data;
  if (sweep?.repo !== repo) return false;
  const matches = sweep.routed.filter(route => route.number === pr);
  const [route] = matches;
  return matches.length === 1 && route?.headSha === head && route.route === "session" &&
    route.reason === "needs-judgment" && route.fleet === undefined;
}

const sealedInput = z.strictObject({
  name: z.literal("repair.patch"), type: z.literal("text/x-diff"), size: z.number().int().positive(),
  sha256: z.string().regex(/^[a-f0-9]{64}$/), objectName: z.string(),
  generation: z.string().regex(/^[1-9][0-9]{0,31}$/),
});
const Task = z.object({
  id: z.uuid(), contextId: z.string(), state: z.string(), cancelRequestedAt: z.unknown().optional(),
  source: z.record(z.string(), z.unknown()), eligibleSlots: z.tuple([name]), repairWorker: worker,
  selection: z.object({ provider: z.literal("claude"), gateway: name, model: z.string().min(1).max(128),
    speed: z.literal("standard").optional() }),
  brief: z.object({ role: z.literal("ROLE_USER"), messageId: z.string(), text: z.string() }),
  inputs: z.array(sealedInput).max(1).default([]),
});
const TaskResponse = z.object({ task: Task });
type Task = z.infer<typeof Task>;
const CompletedRole = z.object({
  lastAttempt: z.object({ hostId: name, slotId: name }),
  result: z.object({ artifacts: z.tuple([z.object({ type: z.string() })]) }),
});

function roleIntent(config: Config, request: RepairRequest, kind: Kind, candidate?: RepairCandidate) {
  const { project, controllerUid } = config;
  const source = protectedRepairSource(request, project, kind);
  const text = candidate ? repairReviewBrief(candidate) : repairImplementationBrief(request);
  const messageId = repairMessageId(text);
  const contextId = repairMessageId(`${controllerUid}\0${project}`);
  const { provider, ...worker } = config[kind];
  const body: RoleRequest = { rootId: project, project, revision: source.revision, profile: source.profile, messageId, text };
  const patch = candidate?.implementation.artifact;
  const inputObject = `factory-inputs/${contextId}/${project}/${messageId}/repair.patch`;
  return { body, source, contextId, provider, worker, patch, inputObject };
}

type Intent = ReturnType<typeof roleIntent>;
function matchesSealedInput(task: Task, { patch, inputObject }: Intent) {
  if (!patch) return task.inputs.length === 0;
  const [file] = task.inputs;
  return file?.objectName === inputObject && file.sha256 === patch.sha256 && file.size === patch.size && file.type === patch.type;
}

function acknowledgedTask(value: unknown, intent: Intent) {
  const task = TaskResponse.safeParse(value).data?.task;
  if (task?.contextId === intent.contextId && task.brief.text === intent.body.text &&
      task.brief.messageId === intent.body.messageId && task.selection.provider === intent.provider &&
      task.eligibleSlots[0] === intent.worker.slotId && isDeepStrictEqual(task.repairWorker, intent.worker) &&
      isDeepStrictEqual(task.source, intent.source) && matchesSealedInput(task, intent)) return task;
}

function matchesAcknowledgement(task: Task | undefined, original: Task) {
  return task?.id === original.id && isDeepStrictEqual(task.selection, original.selection) &&
    isDeepStrictEqual(task.inputs, original.inputs);
}

function completedRole(value: unknown, intent: Intent) {
  const { worker, patch } = intent;
  const proof = CompletedRole.safeParse(value).data;
  return proof?.lastAttempt.hostId === worker.hostId && proof.lastAttempt.slotId === worker.slotId &&
    proof.result.artifacts[0].type === (patch ? "application/json" : "text/x-diff");
}

const hold = <T extends string>(reason: T) => ({ status: "hold", reason } as const);
const completed = "TASK_STATE_COMPLETED";

async function submitRole(client: RepairController, intent: Intent, signal?: AbortSignal, otherTaskId?: string) {
  if (signal?.aborted) return hold("cancelled");
  const submitted = acknowledgedTask(await client.submit(intent.body), intent);
  if (!submitted || submitted.id.toLowerCase() === otherTaskId?.toLowerCase()) return hold("submission-mismatch");
  if (submitted.cancelRequestedAt != null || signal?.aborted) return hold("cancelled");
  const scope = { rootId: intent.body.rootId, taskId: submitted.id };
  const snapshot = await client.wait(scope);
  if (signal?.aborted) return hold("cancelled");
  if (z.object({ pending: z.literal(true) }).safeParse(snapshot).success) return hold("pending");
  const task = acknowledgedTask(snapshot, intent);
  if (!task || !matchesAcknowledgement(task, submitted)) return hold("task-mismatch");
  if (task.cancelRequestedAt != null || task.state === "TASK_STATE_CANCELED") return hold("cancelled");
  if (task.state === "TASK_STATE_SUBMITTED" || task.state === "TASK_STATE_WORKING") return hold("pending");
  if (task.state !== completed) return hold("task-not-completed");
  const submission = { ...scope, contextId: task.contextId };
  return { status: "completed", submission, intent, task: submitted } as const;
}

type CompletedSubmission = Extract<Awaited<ReturnType<typeof submitRole>>, { status: "completed" }>;
type DownloadScope = Scope & { name: string };
type RoleBinding = Pick<CompletedSubmission, "submission" | "intent"> & { matches(task: Task): boolean };
function submittedBinding({ submission, intent, task }: CompletedSubmission): RoleBinding {
  return { submission, intent, matches: actual => matchesAcknowledgement(actual, task) };
}

function boundClient(client: RepairFleetClient, ...roles: RoleBinding[]): RepairFleetClient {
  return {
    async call(op: "get" | "download", scope: Scope | DownloadScope) {
      const binding = roles.find(({ submission }) => submission.rootId === scope.rootId && submission.taskId === scope.taskId);
      if (!binding) return undefined;
      if (op === "download" && "name" in scope) return client.call(op, scope);
      const value = await client.call("get", scope);
      const task = acknowledgedTask(value, binding.intent);
      if (task?.state === completed && task.cancelRequestedAt == null && task.id === binding.submission.taskId && binding.matches(task) &&
          completedRole((value as { task: unknown }).task, binding.intent)) return value;
    },
  };
}

async function reconcileRoles(checkout: string, request: RepairRequest, config: Config, client: RepairController,
  readHold: () => Promise<ReturnType<typeof fleetRepairLiveHold> | "cancelled">, signal?: AbortSignal) {
  const implementation = await submitRole(client, roleIntent(config, request, "implementation"), signal);
  if (implementation.status === "hold") return implementation;
  const input = { checkout, request, current: request.target, implementation: implementation.submission };
  const prepared = await prepareFleetRepair(input, boundClient(client, submittedBinding(implementation)));
  if (prepared.status === "hold") return prepared;
  const refused = await readHold();
  if (refused) return hold(refused);
  const review = await submitRole(client, roleIntent(config, request, "review", prepared.candidate),
    signal, implementation.submission.taskId);
  if (review.status === "hold") return review;
  const result = await verifyFleetRepair(input, prepared.candidate, review.submission,
    boundClient(client, submittedBinding(implementation), submittedBinding(review)));
  if (result.status === "hold") return result;
  const finalHold = await readHold();
  if (finalHold) return hold(finalHold);
  return { ...result, sealedPatch: review.task.inputs[0]!, admission: { project: config.project, request, implementation: implementation.submission,
    review: review.submission } };
}

const digest = (value: unknown) => repairMessageId(JSON.stringify(value));
const Digest = z.string().regex(/^[a-f0-9]{64}$/);
const WorkflowProof = z.strictObject({ version: z.literal(1), binding: Digest,
  implementation: z.uuid(), review: z.uuid(), candidate: Digest, receipt: Digest, sealed: Digest });

type VerifiedRepair = Extract<Awaited<ReturnType<typeof requestScheduledFleetRepair>>, { status: "verified" }>;

export function scheduledRepairProof(workflow: Workflow, result: VerifiedRepair) {
  return WorkflowProof.parse({ version: 1, binding: digest([workflow, result.admission.request]),
    implementation: result.admission.implementation.taskId, review: result.admission.review.taskId,
    candidate: repairCandidateDigest(result.candidate), receipt: digest(result.review), sealed: digest(result.sealedPatch) });
}

function proofRole(intent: Intent, taskId: string, matches: RoleBinding["matches"]): RoleBinding {
  return { intent, submission: { rootId: intent.body.rootId, contextId: intent.contextId, taskId }, matches };
}

/** Revalidate the acknowledged roles without submitting or replaying either task. */
export async function applyScheduledFleetRepair(input: { workflow: Workflow; run: unknown; proof: unknown;
  checkout: string; token: string; signal?: AbortSignal }, client: RepairFleetClient & { uid: string }) {
  const { workflow, checkout, token, signal } = input;
  const request = scheduledRepairRun(workflow, input.run);
  const { config } = workflow;
  const proof = WorkflowProof.safeParse(input.proof).data;
  if (!request || !proof || proof.binding !== digest([workflow, request])) return hold("outside-admission");
  if (client.uid !== config.controllerUid || proof.implementation.toLowerCase() === proof.review.toLowerCase())
    return hold("controller-mismatch");
  if (signal?.aborted) return hold("cancelled");
  const implementation = proofRole(roleIntent(config, request, "implementation"), proof.implementation, () => true);
  const prepared = await prepareFleetRepair({ checkout, request, current: request.target, implementation: implementation.submission },
    boundClient(client, implementation));
  if (prepared.status === "hold") return prepared;
  if (repairCandidateDigest(prepared.candidate) !== proof.candidate) return hold("candidate-changed");
  const review = proofRole(roleIntent(config, request, "review", prepared.candidate), proof.review,
    task => digest(task.inputs[0]) === proof.sealed);
  return applyFleetRepair({ checkout, token, signal, expectedReview: proof.receipt, admission: {
    project: config.project, request, implementation: implementation.submission, review: review.submission,
  } }, prepared.candidate, boundClient(client, implementation, review));
}

/** Reconcile private Factory evidence for one scheduled repair. This adapter has no branch writer. */
export async function requestScheduledFleetRepair(input: ScheduledRepairInput, deps: ScheduledRepairDependencies) {
  if (input.enabled !== true || input.dryRun !== false) return hold("disabled");
  const config = Config.safeParse(input.config).data;
  const context = RunContext.safeParse(input.runContext).data;
  if (!config) return hold("outside-approval");
  if (!context || context.repository !== config.callerRepository) return hold("outside-schedule");
  const { target } = config.approval;
  if (target.headRef.toLowerCase() === target.base || !sweepAdmits(input.sweep, target)) return hold("outside-route");
  try {
    const request = scheduledRequest(config, context, await deps.readRun(context.repository, context.runId));
    if (!request) return hold("outside-schedule");
    const checkout = checkRepairCheckout(input.checkout, request.target);
    if ("hold" in checkout) return hold(checkout.hold);
    const readHold = async () => {
      if (input.signal?.aborted) return "cancelled" as const;
      const live = await deps.readLive(request.target);
      if (input.signal?.aborted) return "cancelled" as const;
      return fleetRepairLiveHold(request, live, deps.now(), checkout.basePolicy);
    };
    const refused = await readHold();
    if (refused) return hold(refused);
    const client = await deps.connect();
    try {
      if (client.uid !== config.controllerUid) return hold("controller-mismatch");
      return await reconcileRoles(input.checkout, request, config, client, readHold, input.signal);
    } finally {
      await client.close();
    }
  } catch {
    return hold("source-unavailable");
  }
}
