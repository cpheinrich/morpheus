import type { RepairRequest } from "./fleet-repair.js";
export type GitRepairHold = "stale-checkout" | "unsupported-base" | "policy-disabled" | "patch-does-not-apply" | "empty-patch" | "protected-path" | "out-of-scope" | "unsupported-file-mode" | "visual-evidence-required" | "git-unavailable";
export declare function buildRepairCandidate(checkout: string, request: RepairRequest, patch: Buffer): {
    head: string;
    tree: string;
} | {
    hold: GitRepairHold;
};
