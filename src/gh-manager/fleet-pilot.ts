import { createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { z } from "zod";
import { Decision } from "./decision.js";
import { type PullRequestFacts, type Routed, TRIAGE_REASON } from "./sweep.js";

const REPO = "cpheinrich/morpheus";
const PROJECT = "morpheus-manager-triage";
const PROFILE = "manager-triage-packet-v1";
export const FLEET_DECISION = "decision.json";
const artifactLimit = 16 * 1024;
const completed = "TASK_STATE_COMPLETED";
const id = z.string().regex(/^[A-Za-z0-9_-]{1,128}$/);
const hash = (bytes: string | Buffer) => createHash("sha256").update(bytes).digest("hex");
const sha = z.string().regex(/^[a-f0-9]{40}$/);
const positive = z.number().int().positive();
const repository = z.string().max(150).regex(/^[A-Za-z0-9][A-Za-z0-9-]*\/(?!\.{1,2}$)[A-Za-z0-9._-]+$/);

export function fleetArtifactTarget(repo: string): string {
  return repo === REPO ? "morpheus" : `~${repo.replace("/", "~")}~`;
}

const Target = z.strictObject({
  repo: repository, project: id, ownerId: positive, pr: positive,
  head: sha, base: z.literal("main"), route: z.literal(TRIAGE_REASON),
}).refine(value => validProject(value.repo, value.project));
export type FleetTarget = z.infer<typeof Target>;
type Pilot = Pick<FleetTarget, "repo" | "project" | "ownerId" | "pr">;

function validProject(repo: string, project: string): boolean {
  return project === PROJECT ? repo === REPO : repo.toLowerCase() !== REPO;
}

export function fleetPilot(repo: string, config: { enabled?: string; project?: string; owner?: string; pr?: string }): Pilot | undefined {
  if (config.enabled !== "true") return undefined;
  const parseId = (value: string | undefined) => /^[1-9][0-9]*$/.test(value ?? "") ? positive.safeParse(Number(value)).data : undefined;
  const ownerId = parseId(config.owner);
  const pr = parseId(config.pr);
  const project = config.project || (repo === REPO ? PROJECT : "");
  if (!repository.safeParse(repo).success || !id.safeParse(project).success ||
      !validProject(repo, project) || !ownerId || !pr)
    throw new Error("Manager Fleet triage requires an enrolled repository and Fleet project, a numeric GitHub owner ID and one PR number");
  return { repo, project, ownerId, pr };
}

export function configuredFleetPilot(repo: string, env: NodeJS.ProcessEnv): Pilot | undefined {
  return fleetPilot(repo, {
    enabled: env["GH_MANAGER_FLEET_PILOT"], project: env["GH_MANAGER_FLEET_PROJECT"],
    owner: env["GH_MANAGER_FLEET_OWNER_ID"], pr: env["GH_MANAGER_FLEET_PR"],
  });
}

export function configuredFleetTarget(value: unknown, pilot: Pilot | undefined): FleetTarget | undefined {
  const target = Target.safeParse(value).data;
  if (target && pilot && target.repo === pilot.repo && target.project === pilot.project &&
      target.ownerId === pilot.ownerId && target.pr === pilot.pr) return target;
}

export function matchesFleetTarget(target: FleetTarget, facts: PullRequestFacts, route: Routed): boolean {
  return facts.authorId === target.ownerId && facts.number === target.pr && facts.headSha === target.head
    && facts.headRepository === target.repo && facts.baseRepository === target.repo && facts.baseRef === target.base
    && !facts.isCrossRepository && route.number === target.pr && route.headSha === target.head
    && route.route === "session" && route.reason === target.route && route.attempts === 0;
}

export function routeFleetPilot(prs: PullRequestFacts[], routes: Routed[], pilot?: Pilot, reservedRepair?: number): { routed: Routed[]; target?: FleetTarget } {
  if (!pilot) return { routed: routes };
  const byNumber = new Map(prs.map(pr => [pr.number, pr]));
  let target: FleetTarget | undefined;
  const routed = routes.map(route => {
    if (route.route !== "session" || route.number === reservedRepair) return route;
    const facts = byNumber.get(route.number);
    if (!facts || !positive.safeParse(facts.authorId).success)
      throw new Error("GitHub did not report an authenticated author ID for a Manager session");
    if (facts.authorId !== pilot.ownerId) return route;
    const candidate = Target.safeParse({
      ...pilot,
      head: route.headSha, base: "main", route: TRIAGE_REASON,
    }).data;
    if (!candidate || !matchesFleetTarget(candidate, facts, route)) return { ...route, fleet: "hold" as const };
    target = candidate;
    return { ...route, fleet: "triage" as const };
  });
  return { routed, target };
}

export function fleetSubmission(value: unknown) {
  const target = Target.parse(value);
  const messageId = hash(JSON.stringify(target));
  const display = {
    title: `Triage ${target.repo === REPO ? "Morpheus" : "scheduled"} PR #${target.pr}`,
    summary: "Classify the scheduled draft from its exact Git revision.",
    pullRequests: [target.pr],
  };
  return { rootId: target.project, messageId, text: JSON.stringify(target), display,
    project: target.project, revision: target.head, provider: "claude", speed: "standard" };
}

export function fleetSubmitOperation(target: FleetTarget): "submit" | "submit_manager_triage" {
  return target.project === PROJECT ? "submit" : "submit_manager_triage";
}

const GitSource = z.strictObject({ project: id, revision: sha, checkout: z.literal("git") });
const Source = z.union([GitSource, GitSource.extend({
  profile: z.literal(PROFILE), repo: repository, ownerId: positive, base: z.literal("main"), pr: positive,
})]);

function expectedSource(target: FleetTarget) {
  const source = { project: target.project, revision: target.head, checkout: "git" };
  return target.project === PROJECT ? source : {
    ...source, profile: PROFILE, repo: target.repo, ownerId: target.ownerId, base: target.base, pr: target.pr,
  };
}
const Selection = z.strictObject({
  provider: z.literal("claude"), gateway: id, model: z.string().min(1).max(128), speed: z.literal("standard").optional(),
});
const Worker = z.object({ hostId: id, slotId: id });
const Receipt = Worker.extend({
  taskId: z.uuid(), attemptId: id, admissionId: z.uuid(), sessionId: z.uuid(),
  state: z.literal(completed), launch: z.literal("session"), terminationVerified: z.literal(true),
  profile: z.literal(PROFILE),
  source: Source, selection: Selection,
});
const Artifact = z.strictObject({
  name: z.literal(FLEET_DECISION), objectName: z.string(), type: z.literal("application/json"),
  generation: z.string().regex(/^[1-9][0-9]{0,31}$/),
  size: positive.max(artifactLimit), sha256: z.string().regex(/^[a-f0-9]{64}$/),
});
const Task = z.object({
  id: z.uuid(), state: z.string(), contextId: z.string().regex(/^[a-f0-9]{64}$/),
  source: Source, brief: z.object({ messageId: id, text: z.string(), role: z.literal("ROLE_USER") }), selection: Selection,
  eligibleSlots: z.tuple([id]),
});
const CompletedTask = Task.extend({
  state: z.literal(completed), attempt: z.null(),
  lastAttempt: Worker.extend({ id }),
  result: z.object({ artifacts: z.tuple([Artifact]) }),
});
const VerifiedResult = z.object({ task: CompletedTask, receipt: Receipt, bytes: z.base64().max(Math.ceil(artifactLimit / 3) * 4) });
const TriageDecision = Decision.pick({
  version: true, pr: true, head: true, summary: true, reasoning: true, missing: true, remainingChecks: true,
}).extend({ action: z.enum(["incomplete", "dormant", "wait"]) });

function matchesFleetSubmission(value: unknown, target: FleetTarget, request: ReturnType<typeof fleetSubmission>) {
  const task = Task.safeParse(value).data;
  return task && isDeepStrictEqual(task.source, expectedSource(target)) && task.brief.messageId === request.messageId
    && task.brief.text === request.text ? task : undefined;
}

function fleetResultBinding(value: unknown, target: FleetTarget) {
  const result = VerifiedResult.omit({ bytes: true }).safeParse(value).data;
  if (!result) return undefined;
  const { task, receipt } = result;
  const artifact = task.result.artifacts[0];
  const last = task.lastAttempt;
  if (!matchesFleetSubmission(task, target, fleetSubmission(target))) return undefined;
  if (receipt.taskId !== task.id || receipt.attemptId !== last.id || receipt.hostId !== last.hostId
      || task.eligibleSlots[0] !== last.slotId
      || receipt.slotId !== last.slotId || !isDeepStrictEqual(receipt.source, task.source)
      || !isDeepStrictEqual(receipt.selection, task.selection)) return undefined;
  return artifact.objectName === `factory/${task.id}/${last.id}/${FLEET_DECISION}` ? result : undefined;
}

export function readFleetDecision(value: unknown, target: FleetTarget): Decision | undefined {
  const result = fleetResultBinding(value, target);
  const encoded = VerifiedResult.shape.bytes.safeParse((value as { bytes?: unknown } | null)?.bytes).data;
  if (!result || !encoded) return undefined;
  const artifact = result.task.result.artifacts[0];
  const bytes = Buffer.from(encoded, "base64");
  if (bytes.length !== artifact.size || hash(bytes) !== artifact.sha256) return undefined;
  try {
    const decision = TriageDecision.safeParse(JSON.parse(bytes.toString("utf8"))).data;
    if (decision?.pr === target.pr && decision.head === target.head) return Decision.parse(decision);
  } catch { /* invalid JSON cannot reach apply */ }
  return undefined;
}

type Scope = { rootId: string; taskId: string };
interface FleetTriageClient {
  submit: (request: ReturnType<typeof fleetSubmission>) => Promise<{ task?: unknown }>;
  wait: (scope: Scope) => Promise<{ task?: unknown; pending?: boolean }>;
  download: (scope: Scope & { name: string }) => Promise<{ artifact?: unknown; bytes?: unknown }>;
}

export async function requestManagerTriage(target: FleetTarget, client: FleetTriageClient) {
  const request = fleetSubmission(target);
  const submitted = await client.submit(request);
  const original = matchesFleetSubmission(submitted.task, target, request);
  if (!original) return { status: "submission-mismatch" };

  const scope = { rootId: request.rootId, taskId: original.id };
  const snapshot = await client.wait(scope);
  const task = matchesFleetSubmission(snapshot.task, target, request);
  if (snapshot.pending) return { status: "pending" };
  if (!task || task.id !== original.id || task.contextId !== original.contextId
      || !isDeepStrictEqual(task.selection, original.selection)
      || original.eligibleSlots[0] !== task.eligibleSlots[0]) return { status: "task-mismatch" };
  if (["TASK_STATE_SUBMITTED", "TASK_STATE_WORKING"].includes(task.state)) return { status: "pending" };
  if (task.state !== completed) return { status: "task-not-completed" };

  const binding = fleetResultBinding(snapshot, target);
  if (!binding) return { status: "unverified-receipt" };
  const file = await client.download({ ...scope, name: FLEET_DECISION });
  if (!isDeepStrictEqual(file.artifact, binding.task.result.artifacts[0])) return { status: "artifact-mismatch" };
  const result = { ...binding, bytes: file.bytes };
  if (!readFleetDecision(result, target)) return { status: "unverified-artifact" };
  return { status: "verified", result };
}
