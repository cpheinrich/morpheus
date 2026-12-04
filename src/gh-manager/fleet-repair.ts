import { createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { z } from "zod";
import { buildRepairCandidate, type GitRepairHold } from "./fleet-repair-git.js";
import { SAFE_REF } from "./sweep.js";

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
const Request = z.strictObject({
  runId: z.string().regex(/^[1-9][0-9]{0,127}$/), scheduledAt: z.iso.datetime({ precision: 0 }), target: Target,
  allowedPaths: z.array(Path).min(1).max(100).refine(paths => new Set(paths).size === paths.length),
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

interface ResultIdentity extends RepairSubmission {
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
  "candidate-changed" | "review-unverified" | "non-independent-review" | "review-not-clear";
const hold = (reason: HoldReason) => ({ status: "hold", reason } as const);

function matchesTask(task: z.infer<typeof Snapshot>["task"], submission: RepairSubmission, brief: string, head: string) {
  return task.id === submission.taskId && task.contextId === submission.contextId &&
    task.source.project === submission.rootId && task.source.revision === head &&
    task.brief.text === brief && task.brief.messageId === repairMessageId(brief);
}

function matchesReceipt({ task, receipt }: z.infer<typeof Snapshot>, profile: string) {
  const last = task.lastAttempt;
  return receipt.taskId === task.id && receipt.attemptId === last.id && receipt.hostId === last.hostId &&
    receipt.slotId === last.slotId && task.eligibleSlots.includes(last.slotId) && receipt.profile === profile &&
    isDeepStrictEqual(receipt.source, task.source) && isDeepStrictEqual(receipt.selection, task.selection);
}

async function readResult(client: RepairFleetClient, rawSubmission: RepairSubmission,
  brief: string, head: string, kind: "implementation" | "review") {
  const submission = Submission.safeParse(rawSubmission).data;
  if (!submission) return undefined;
  const scope = { rootId: submission.rootId, taskId: submission.taskId };
  const name = kind === "implementation" ? "repair.patch" : "review.json";
  const limit = kind === "implementation" ? patchLimit : reviewLimit;
  try {
    // Read provenance and bytes through authenticated Fleet operations, as in scheduled triage.
    const snapshot = Snapshot.safeParse(await client.call("get", scope)).data;
    if (!snapshot || !matchesTask(snapshot.task, submission, brief, head) ||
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

export async function verifyFleetRepair(input: PrepareFleetRepair, prepared: RepairCandidate,
  reviewTask: RepairSubmission, client: RepairFleetClient) {
  const result = await prepareFleetRepair(input, client);
  if (result.status === "hold") return result;
  const { candidate } = result;
  if (!isDeepStrictEqual(prepared, candidate)) return hold("candidate-changed");
  const review = await readResult(client, reviewTask, repairReviewBrief(candidate),
    candidate.request.target.head, "review");
  if (!review) return hold("review-unverified");
  const invocationKeys = ["taskId", "admissionId", "attemptId", "sessionId"] as const;
  if (invocationKeys.some(key => review.identity[key].toLowerCase() === candidate.implementation[key].toLowerCase()))
    return hold("non-independent-review");
  if (!reviewClears(review.bytes, candidate)) return hold("review-not-clear");
  return { status: "verified", candidate, review: review.identity } as const;
}
