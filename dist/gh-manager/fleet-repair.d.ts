import { z } from "zod";
import { type GitRepairHold } from "./fleet-repair-git.js";
import { fetchFleetRepairState } from "./github.js";
export declare const RepairRunId: z.ZodString;
export declare const RepairApproval: z.ZodObject<{
    target: z.ZodObject<{
        repo: z.ZodString;
        ownerId: z.ZodNumber;
        pr: z.ZodNumber;
        base: z.ZodLiteral<"main">;
        baseSha: z.ZodString;
        headRef: z.ZodString;
        head: z.ZodString;
    }, z.core.$strict>;
    allowedPaths: z.ZodArray<z.ZodString>;
}, z.core.$strict>;
declare const Request: z.ZodObject<{
    target: z.ZodObject<{
        repo: z.ZodString;
        ownerId: z.ZodNumber;
        pr: z.ZodNumber;
        base: z.ZodLiteral<"main">;
        baseSha: z.ZodString;
        headRef: z.ZodString;
        head: z.ZodString;
    }, z.core.$strict>;
    allowedPaths: z.ZodArray<z.ZodString>;
    runId: z.ZodString;
    scheduledAt: z.ZodISODateTime;
}, z.core.$strict>;
export type RepairRequest = z.infer<typeof Request>;
export declare function repairImplementationBrief(request: RepairRequest): string;
export declare function repairReviewBrief(candidate: RepairCandidate): string;
export declare const repairMessageId: (brief: string) => string;
export declare const repairCandidateDigest: (candidate: RepairCandidate) => string;
declare const Submission: z.ZodObject<{
    rootId: z.ZodString;
    taskId: z.ZodUUID;
    contextId: z.ZodString;
}, z.core.$strict>;
export type RepairSubmission = z.infer<typeof Submission>;
type Scope = Pick<RepairSubmission, "rootId" | "taskId">;
/** Use the pinned Factory client with the enrolled controller principal. */
export interface RepairFleetClient {
    call(op: "get", scope: Scope): Promise<unknown>;
    call(op: "download", scope: Scope & {
        name: string;
    }): Promise<unknown>;
}
declare const Artifact: z.ZodObject<{
    name: z.ZodString;
    objectName: z.ZodString;
    type: z.ZodString;
    size: z.ZodNumber;
    generation: z.ZodString;
    sha256: z.ZodString;
}, z.core.$strict>;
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
type HoldReason = GitRepairHold | "invalid-request" | "stale-pr" | "implementation-unverified" | "candidate-changed" | "review-unverified" | "non-independent-review" | "review-not-clear" | "outside-admission" | "live-state-unavailable" | "policy-changed" | "cancelled";
export declare function protectedRepairSource(request: RepairRequest, project: string, kind: "implementation" | "review"): {
    runId: string;
    scheduledAt: string;
    allowedPaths: string[];
    repo: string;
    ownerId: number;
    pr: number;
    base: "main";
    baseSha: string;
    headRef: string;
    project: string;
    revision: string;
    checkout: string;
    profile: "manager-repair-implementation-v1" | "manager-repair-review-v1";
};
export declare function prepareFleetRepair(input: PrepareFleetRepair, client: RepairFleetClient): Promise<{
    readonly status: "hold";
    readonly reason: HoldReason;
} | {
    readonly status: "prepared";
    readonly candidate: RepairCandidate;
}>;
export declare function verifyFleetRepair(input: PrepareFleetRepair, prepared: RepairCandidate, reviewTask: RepairSubmission, client: RepairFleetClient): Promise<{
    readonly status: "hold";
    readonly reason: HoldReason;
} | {
    readonly status: "verified";
    readonly candidate: RepairCandidate;
    readonly review: ResultIdentity;
}>;
export interface GuardedFleetRepair {
    checkout: string;
    /** Controller-owned sandbox admission and acknowledged tasks from the protected submission path. */
    admission: {
        project: string;
        request: RepairRequest;
        implementation: RepairSubmission;
        review: RepairSubmission;
    };
    /** Installation token for this admitted sandbox, supplied by the protected caller. */
    token: string;
    expectedReview?: string;
    signal?: AbortSignal | undefined;
}
export type LiveRepairState = NonNullable<ReturnType<typeof fetchFleetRepairState>>;
export declare function fleetRepairLiveHold(request: RepairRequest, live: LiveRepairState | undefined, now: Date, basePolicy: string): HoldReason | undefined;
/** Reconstruct, independently verify and attempt one exact-head update in the same process. */
export declare function applyFleetRepair(input: GuardedFleetRepair, prepared: RepairCandidate, client: RepairFleetClient): Promise<{
    readonly status: "hold";
    readonly reason: HoldReason;
} | {
    candidate: RepairCandidate;
    candidateSha256: string;
    review: ResultIdentity;
    status: "hold";
    reason: "candidate-changed";
    observedHead?: undefined;
} | {
    candidate: RepairCandidate;
    candidateSha256: string;
    review: ResultIdentity;
    status: "hold";
    reason: "head-changed";
    observedHead: string | null;
} | {
    candidate: RepairCandidate;
    candidateSha256: string;
    review: ResultIdentity;
    status: "applied";
    observedHead: string;
    reason?: undefined;
} | {
    candidate: RepairCandidate;
    candidateSha256: string;
    review: ResultIdentity;
    status: "hold";
    reason: "update-unconfirmed";
    observedHead: string | null;
}>;
export {};
