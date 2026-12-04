import type { RepairRequest } from "./fleet-repair.js";
export type GitRepairHold = "stale-checkout" | "unsupported-base" | "policy-disabled" | "patch-does-not-apply" | "empty-patch" | "protected-path" | "out-of-scope" | "unsupported-file-mode" | "visual-evidence-required" | "git-unavailable";
type Candidate = {
    head: string;
    tree: string;
};
export declare function buildRepairCandidate(checkout: string, request: RepairRequest, patch: Buffer): Candidate | {
    hold: GitRepairHold;
};
export declare function buildRepairReviewEvidence(checkout: string, request: RepairRequest, patch: Buffer): {
    hold: GitRepairHold;
} | {
    diff: string;
    head: string;
    tree: string;
};
export {};
