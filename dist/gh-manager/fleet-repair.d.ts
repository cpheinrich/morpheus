import { z } from "zod";
import { type GitRepairHold } from "./fleet-repair-git.js";
declare const Request: z.ZodObject<{
    runId: z.ZodString;
    scheduledAt: z.ZodISODateTime;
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
type HoldReason = GitRepairHold | "invalid-request" | "stale-pr" | "implementation-unverified" | "candidate-changed" | "review-unverified" | "non-independent-review" | "review-not-clear";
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
export {};
