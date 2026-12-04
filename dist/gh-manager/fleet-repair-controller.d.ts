import { type LiveRepairState, type RepairCandidate, type RepairFleetClient, type RepairRequest, type RepairSubmission } from "./fleet-repair.js";
type Scope = Pick<RepairSubmission, "rootId" | "taskId">;
type Kind = "implementation" | "review";
type RoleRequest = {
    rootId: string;
    project: string;
    revision: string;
    profile: `manager-repair-${Kind}-v1`;
    messageId: string;
    text: string;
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
/** Reconcile private Factory evidence for one scheduled repair. This adapter has no branch writer. */
export declare function requestScheduledFleetRepair(input: ScheduledRepairInput, deps: ScheduledRepairDependencies): Promise<{
    readonly status: "hold";
    readonly reason: "submission-mismatch";
} | {
    readonly status: "hold";
    readonly reason: "pending";
} | {
    readonly status: "hold";
    readonly reason: "task-mismatch";
} | {
    readonly status: "hold";
    readonly reason: "task-not-completed";
} | {
    readonly status: "hold";
    readonly reason: "cancelled" | (import("./fleet-repair-git.js").GitRepairHold | "invalid-request" | "stale-pr" | "implementation-unverified" | "candidate-changed" | "review-unverified" | "non-independent-review" | "review-not-clear" | "outside-admission" | "live-state-unavailable" | "policy-changed");
} | {
    sealedPatch: {
        name: "repair.patch";
        type: "text/x-diff";
        size: number;
        sha256: string;
        objectName: string;
        generation: string;
    };
    admission: {
        project: string;
        request: {
            target: {
                repo: string;
                ownerId: number;
                pr: number;
                base: "main";
                baseSha: string;
                headRef: string;
                head: string;
            };
            allowedPaths: string[];
            runId: string;
            scheduledAt: string;
        };
        implementation: {
            contextId: string;
            rootId: string;
            taskId: string;
        };
        review: {
            contextId: string;
            rootId: string;
            taskId: string;
        };
    };
    status: "verified";
    candidate: RepairCandidate;
    review: import("./fleet-repair.js").ResultIdentity;
} | {
    readonly status: "hold";
    readonly reason: "disabled";
} | {
    readonly status: "hold";
    readonly reason: "outside-approval";
} | {
    readonly status: "hold";
    readonly reason: "outside-schedule";
} | {
    readonly status: "hold";
    readonly reason: "outside-route";
} | {
    readonly status: "hold";
    readonly reason: "controller-mismatch";
} | {
    readonly status: "hold";
    readonly reason: "source-unavailable";
}>;
export {};
