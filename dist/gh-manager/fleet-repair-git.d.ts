import type { RepairRequest } from "./fleet-repair.js";
export type GitRepairHold = "stale-checkout" | "unsupported-base" | "policy-disabled" | "patch-does-not-apply" | "empty-patch" | "protected-path" | "out-of-scope" | "unsupported-file-mode" | "visual-evidence-required" | "git-unavailable";
type Candidate = {
    head: string;
    tree: string;
};
export declare function checkRepairCheckout(checkout: string, target: RepairRequest["target"]): {
    basePolicy: string;
} | {
    hold: GitRepairHold;
};
export declare function buildRepairCandidate(checkout: string, request: RepairRequest, patch: Buffer): Candidate | {
    hold: GitRepairHold;
};
export declare function openRepairCandidate(checkout: string, request: RepairRequest, patch: Buffer, executable?: string): {
    hold: GitRepairHold;
} | {
    candidate: {
        head: string;
        tree: string;
    };
    close: () => void;
    basePolicy: () => string;
    write: (token: string) => {
        readonly status: "hold";
        readonly reason: "candidate-changed";
        readonly observedHead?: undefined;
    } | {
        readonly status: "hold";
        readonly reason: "head-changed";
        readonly observedHead: string | null;
    } | {
        readonly status: "applied";
        readonly observedHead: string;
        readonly reason?: undefined;
    } | {
        readonly status: "hold";
        readonly reason: "update-unconfirmed";
        readonly observedHead: string | null;
    };
};
export declare function buildRepairReviewEvidence(checkout: string, request: RepairRequest, patch: Buffer): {
    hold: GitRepairHold;
} | {
    diff: string;
    head: string;
    tree: string;
};
export {};
