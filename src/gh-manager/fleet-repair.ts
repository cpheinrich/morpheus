import { createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { z } from "zod";
import { buildRepairCandidate, openRepairCandidate, type GitRepairHold } from "./fleet-repair-git.js";
import { fetchFleetRepairState } from "./github.js";
import { DORMANT_LABEL, INCOMPLETE_LABEL, NEEDS_HUMAN_LABEL, STALE_LABEL, parsePolicy } from "./policy.js";
import { SAFE_REF, routePullRequest } from "./sweep.js";

const Name = z.string().regex(/^[a-zA-Z0-9_-]{1,128}$/);
const Sha = z.string().regex(/^[a-f0-9]{40}$/);
const Digest = z.string().regex(/^[a-f0-9]{64}$/);
const Positive = z.number().int().positive();
const hash = (bytes: string | Buffer) => createHash("sha256").update(bytes).digest("hex");
const completed = z.literal("TASK_STATE_COMPLETED");
const patchLimit = 8 * 1024 * 1024;
const reviewLimit = 16 * 1024;

const Target = z.strictObject({
  repo: z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9-]*\/(?!\.{1,2}$)[a-zA-Z0-9._-]+$/).max(150),
  ownerId: Positive, pr: Positive, base: z.literal("main"), baseSha: Sha, headRef: z.string().max(255).regex(SAFE_REF), head: Sha,
});
const Path = z.string().max(4096).regex(/^[A-Za-z0-9._/-]+$/).refine(value =>
  value.split("/").every(part => part && ![".", "..", ".git"].includes(part.toLowerCase())));
export const RepairRunId = z.string().regex(/^[1-9][0-9]{0,127}$/);
export const RepairApproval = z.strictObject({
  target: Target,
  allowedPaths: z.array(Path).min(1).max(100).refine(paths => new Set(paths).size === paths.length),
});
const Request = z.strictObject({
  runId: RepairRunId, scheduledAt: z.iso.datetime({ precision: 0 }), ...RepairApproval.shape,
});
export type RepairRequest = z.infer<typeof Request>;

export function repairImplementationBrief(request: RepairRequest): string {
  return JSON.stringify({ profile: "manager-repair-implementation-v1", request: Request.parse(request) });
}

export function repairReviewBrief(candidate: RepairCandidate): string {
  return JSON.stringify({ profile: "manager-repair-review-v1", candidate });
}

export const repairMessageId = (brief: string): string => hash(brief);
export const repairCandidateDigest = (candidate: RepairCandidate): string => hash(repairReviewBrief(candidate));

// These values come from the protected controller's submission acknowledgement.
const Submission = z.strictObject({ rootId: Name, taskId: z.uuid(), contextId: Digest });
export type RepairSubmission = z.infer<typeof Submission>;
type Scope = Pick<RepairSubmission, "rootId" | "taskId">;

/** Use the pinned Factory client with the enrolled controller principal. */
export interface RepairFleetClient {
  call(op: "get", scope: Scope): Promise<unknown>;
  call(op: "download", scope: Scope & { name: string }): Promise<unknown>;
}

const Source = z.looseObject({ project: Name, revision: Sha, checkout: z.literal("git") });
const Worker = z.object({ hostId: Name, slotId: Name });
const Artifact = z.strictObject({
  name: z.string(), objectName: z.string(), type: z.string(), size: Positive.max(patchLimit),
  generation: z.string().regex(/^[1-9][0-9]{0,31}$/), sha256: Digest,
});
const Snapshot = z.object({
  task: z.object({
    id: z.uuid(), contextId: Digest, state: completed, attempt: z.null(),
    brief: z.object({ role: z.literal("ROLE_USER"), messageId: Digest, text: z.string() }),
    source: Source, selection: z.record(z.string(), z.unknown()), eligibleSlots: z.array(Name),
    lastAttempt: Worker.extend({ id: z.uuid() }),
    result: z.object({ artifacts: z.tuple([Artifact]) }),
  }),
  receipt: Worker.extend({
    taskId: z.uuid(), attemptId: z.uuid(), admissionId: z.uuid(), sessionId: z.uuid(),
    state: completed, launch: z.literal("session"), terminationVerified: z.literal(true),
    profile: Name, source: Source, selection: z.record(z.string(), z.unknown()),
  }),
});

export interface ResultIdentity extends RepairSubmission {
  attemptId: string;
  admissionId: string;
  sessionId: string;
  hostId: string;
  slotId: string;
  artifact: z.infer<typeof Artifact>;
}

export interface RepairCandidate {
  request: RepairRequest;
  head: string;
  tree: string;
  implementation: ResultIdentity;
}

export interface PrepareFleetRepair {
  checkout: string;
  request: RepairRequest;
  /** Supply only a freshly observed same-repo, trusted-owner PR eligible for this repair route. */
  current: RepairRequest["target"] | undefined;
  implementation: RepairSubmission;
}

type HoldReason = GitRepairHold | "invalid-request" | "stale-pr" | "implementation-unverified" |
  "candidate-changed" | "review-unverified" | "non-independent-review" | "review-not-clear" |
  "outside-admission" | "live-state-unavailable" | "policy-changed" | "cancelled";
const hold = (reason: HoldReason) => ({ status: "hold", reason } as const);

function matchesTask(task: z.infer<typeof Snapshot>["task"], submission: RepairSubmission, brief: string, head: string, source?: object) {
  return task.id === submission.taskId && task.contextId === submission.contextId &&
    task.source.project === submission.rootId && task.source.revision === head &&
    task.brief.text === brief && task.brief.messageId === repairMessageId(brief) &&
    (source === undefined || isDeepStrictEqual(task.source, source));
}

function matchesReceipt({ task, receipt }: z.infer<typeof Snapshot>, profile: string) {
  const last = task.lastAttempt;
  return receipt.taskId === task.id && receipt.attemptId === last.id && receipt.hostId === last.hostId &&
    receipt.slotId === last.slotId && task.eligibleSlots.includes(last.slotId) && receipt.profile === profile &&
    isDeepStrictEqual(receipt.source, task.source) && isDeepStrictEqual(receipt.selection, task.selection);
}

async function readResult(client: RepairFleetClient, rawSubmission: RepairSubmission,
  brief: string, head: string, kind: "implementation" | "review", expectedSource?: object) {
  const submission = Submission.safeParse(rawSubmission).data;
  if (!submission) return undefined;
  const scope = { rootId: submission.rootId, taskId: submission.taskId };
  const name = kind === "implementation" ? "repair.patch" : "review.json";
  const limit = kind === "implementation" ? patchLimit : reviewLimit;
  try {
    // Read provenance and bytes through authenticated Fleet operations, as in scheduled triage.
    const snapshot = Snapshot.safeParse(await client.call("get", scope)).data;
    if (!snapshot || !matchesTask(snapshot.task, submission, brief, head, expectedSource) ||
        !matchesReceipt(snapshot, `manager-repair-${kind}-v1`)) return undefined;
    const [artifact] = snapshot.task.result.artifacts;
    if (artifact.name !== name || artifact.size > limit ||
        artifact.objectName !== `factory/${scope.taskId}/${snapshot.receipt.attemptId}/${name}`) return undefined;
    const file = z.object({ artifact: Artifact, bytes: z.base64().max(4 * Math.ceil(artifact.size / 3)) })
      .safeParse(await client.call("download", { ...scope, name })).data;
    if (!file || !isDeepStrictEqual(artifact, file.artifact)) return undefined;
    const bytes = Buffer.from(file.bytes, "base64");
    if (bytes.length !== artifact.size || hash(bytes) !== artifact.sha256) return undefined;
    const { attemptId, admissionId, sessionId, hostId, slotId } = snapshot.receipt;
    const identity: ResultIdentity = { ...submission, attemptId, admissionId, sessionId, hostId, slotId, artifact };
    return { bytes, identity };
  } catch {
    return undefined;
  }
}

export function protectedRepairSource(request: RepairRequest, project: string, kind: "implementation" | "review") {
  const { target: { head: revision, ...target }, allowedPaths, runId, scheduledAt } = request;
  return { project, revision, checkout: "git", profile: `manager-repair-${kind}-v1` as const, ...target, runId, scheduledAt, allowedPaths };
}

async function openImplementation(checkout: string, request: RepairRequest, submission: RepairSubmission,
  client: RepairFleetClient, project: string) {
  const implementation = await readResult(client, submission, repairImplementationBrief(request),
    request.target.head, "implementation", protectedRepairSource(request, project, "implementation"));
  if (!implementation) return hold("implementation-unverified");
  const store = openRepairCandidate(checkout, request, implementation.bytes, "/usr/bin/git");
  if ("hold" in store) return hold(store.hold);
  const candidate: RepairCandidate = { request, ...store.candidate, implementation: implementation.identity };
  return { status: "prepared", candidate, store } as const;
}

export async function prepareFleetRepair(input: PrepareFleetRepair, client: RepairFleetClient) {
  const request = Request.safeParse(input.request).data;
  if (!request) return hold("invalid-request");
  if (!isDeepStrictEqual(request.target, Target.safeParse(input.current).data)) return hold("stale-pr");
  const implementation = await readResult(client, input.implementation, repairImplementationBrief(request),
    request.target.head, "implementation");
  if (!implementation) return hold("implementation-unverified");
  const result = buildRepairCandidate(input.checkout, request, implementation.bytes);
  if ("hold" in result) return hold(result.hold);
  const candidate: RepairCandidate = { request, ...result, implementation: implementation.identity };
  return { status: "prepared", candidate } as const;
}

const Review = z.strictObject({ version: z.literal(1), verdict: z.literal("clear"), candidateSha256: Digest });

function reviewClears(bytes: Buffer, candidate: RepairCandidate): boolean {
  try {
    const result = Review.safeParse(JSON.parse(bytes.toString("utf8"))).data;
    return result?.candidateSha256 === repairCandidateDigest(candidate);
  } catch {
    return false;
  }
}

async function verifyCandidate(candidate: RepairCandidate, prepared: RepairCandidate,
  reviewTask: RepairSubmission, client: RepairFleetClient, project?: string, expectedReview?: string) {
  if (!isDeepStrictEqual(prepared, candidate)) return hold("candidate-changed");
  const review = await readResult(client, reviewTask, repairReviewBrief(candidate),
    candidate.request.target.head, "review", project ? protectedRepairSource(candidate.request, project, "review") : undefined);
  if (!review) return hold("review-unverified");
  if (expectedReview !== undefined && hash(JSON.stringify(review.identity)) !== expectedReview) return hold("review-unverified");
  const invocationKeys = ["taskId", "admissionId", "attemptId", "sessionId"] as const;
  if (invocationKeys.some(key => review.identity[key].toLowerCase() === candidate.implementation[key].toLowerCase()))
    return hold("non-independent-review");
  if (!reviewClears(review.bytes, candidate)) return hold("review-not-clear");
  return { status: "verified", candidate, review: review.identity } as const;
}

export async function verifyFleetRepair(input: PrepareFleetRepair, prepared: RepairCandidate,
  reviewTask: RepairSubmission, client: RepairFleetClient) {
  const result = await prepareFleetRepair(input, client);
  return result.status === "hold" ? result : verifyCandidate(result.candidate, prepared, reviewTask, client);
}

export interface GuardedFleetRepair {
  checkout: string;
  /** Controller-owned sandbox admission and acknowledged tasks from the protected submission path. */
  admission: { project: string; request: RepairRequest; implementation: RepairSubmission; review: RepairSubmission };
  /** Installation token for this admitted sandbox, supplied by the protected caller. */
  token: string;
  expectedReview?: string;
  signal?: AbortSignal | undefined;
}

const protectedLabels = [NEEDS_HUMAN_LABEL, INCOMPLETE_LABEL, DORMANT_LABEL, STALE_LABEL];

export type LiveRepairState = NonNullable<ReturnType<typeof fetchFleetRepairState>>;

function matchesLiveTarget({ facts, open, baseSha }: LiveRepairState, target: RepairRequest["target"]) {
  return open === true && facts.isCrossRepository === false && facts.baseRepository === target.repo &&
    isDeepStrictEqual(target, { repo: facts.headRepository, pr: facts.number, ownerId: facts.authorId,
      base: facts.baseRef, baseSha, head: facts.headSha, headRef: facts.headRefName });
}

export function fleetRepairLiveHold(
  request: RepairRequest, live: LiveRepairState | undefined, now: Date, basePolicy: string,
): HoldReason | undefined {
  if (!live) return "live-state-unavailable";
  const { facts } = live;
  if (!matchesLiveTarget(live, request.target)) return "stale-pr";
  const policy = parsePolicy(live.policy);
  if (!policy.enabled || !policy.actions.repair || !policy.actions.review || policy.maxSessionsPerRun === 0) return "policy-disabled";
  if (live.policy.trim() !== basePolicy) return "policy-changed";
  if (facts.isDraft !== false || facts.autoMerge || facts.mergeable === "UNKNOWN" ||
      protectedLabels.some(label => facts.labels.includes(label))) return "stale-pr";
  const route = routePullRequest(facts, policy, now);
  if (route.route !== "session" || route.reason !== "needs-judgment") return "stale-pr";
}

/** Reconstruct, independently verify and attempt one exact-head update in the same process. */
export async function applyFleetRepair(input: GuardedFleetRepair, prepared: RepairCandidate, client: RepairFleetClient) {
  const { checkout, token } = input;
  if (!input.admission) return hold("outside-admission");
  const { project, implementation, review, request: rawRequest } = input.admission;
  const request = Request.safeParse(rawRequest).data;
  if (!request) return hold("invalid-request");
  if (!Name.safeParse(project).success || implementation?.rootId !== project || review?.rootId !== project ||
      request.target.headRef.toLowerCase() === request.target.base || typeof token !== "string" || !/^[A-Za-z0-9_-]+$/.test(token)) {
    return hold("outside-admission");
  }
  const result = await openImplementation(checkout, request, implementation, client, project);
  if (result.status === "hold") return result;
  const { store, candidate } = result;
  try {
    const verified = await verifyCandidate(candidate, prepared, review, client, project, input.expectedReview);
    if (verified.status === "hold") return verified;
    const live = fetchFleetRepairState(request.target.repo, request.target.pr, token);
    const refused = fleetRepairLiveHold(request, live, new Date(), store.basePolicy());
    if (refused) return hold(refused);
    if (input.signal?.aborted) return hold("cancelled");
    const write = store.write(token);
    return { ...write, candidate, candidateSha256: repairCandidateDigest(candidate), review: verified.review };
  } catch {
    return hold("live-state-unavailable");
  } finally {
    store.close();
  }
}
