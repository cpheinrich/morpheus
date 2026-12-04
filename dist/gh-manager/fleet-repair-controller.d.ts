import { type LiveRepairState, type RepairCandidate, type RepairFleetClient, type RepairRequest, type RepairSubmission } from "./fleet-repair.js";
/** Keep the approved target reserved during protected caller or tooling drift. */
export declare function scheduledRepairTarget(env: NodeJS.ProcessEnv): {
    repo: string;
    ownerId: number;
    pr: number;
    base: "main";
    baseSha: string;
    headRef: string;
    head: string;
} | undefined;
export declare function scheduledRepairWorkflow(env: NodeJS.ProcessEnv): {
    config: {
        project: string;
        controllerUid: string;
        approval: {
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
        };
        implementation: {
            uid: string;
            hostId: string;
            slotId: string;
            provider: "claude";
        };
        review: {
            uid: string;
            hostId: string;
            slotId: string;
            provider: "claude";
        };
        callerRepository: string;
        callerWorkflow: string;
    };
    context: {
        eventName: "schedule";
        repository: string;
        ref: "refs/heads/main";
        sha: string;
        runId: string;
        workflowRef: string;
        attempt: string;
        toolingSha: string;
    };
} | undefined;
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
type Workflow = NonNullable<ReturnType<typeof scheduledRepairWorkflow>>;
export declare function scheduledRepairRun({ config, context }: Workflow, raw: unknown): {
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
} | undefined;
type VerifiedRepair = Extract<Awaited<ReturnType<typeof requestScheduledFleetRepair>>, {
    status: "verified";
}>;
export declare function scheduledRepairProof(workflow: Workflow, result: VerifiedRepair): {
    version: 1;
    binding: string;
    implementation: string;
    review: string;
    candidate: string;
    receipt: string;
    sealed: string;
};
/** Revalidate the acknowledged roles without submitting or replaying either task. */
export declare function applyScheduledFleetRepair(input: {
    workflow: Workflow;
    run: unknown;
    proof: unknown;
    checkout: string;
    token: string;
    signal?: AbortSignal;
}, client: RepairFleetClient & {
    uid: string;
}): Promise<{
    readonly status: "hold";
    readonly reason: "cancelled" | import("./fleet-repair-git.js").GitRepairHold | "invalid-request" | "stale-pr" | "implementation-unverified" | "candidate-changed" | "review-unverified" | "non-independent-review" | "review-not-clear" | "outside-admission" | "live-state-unavailable" | "policy-changed";
} | {
    candidate: RepairCandidate;
    candidateSha256: string;
    review: import("./fleet-repair.js").ResultIdentity;
    status: "hold";
    reason: "head-changed";
    observedHead: string | null;
} | {
    candidate: RepairCandidate;
    candidateSha256: string;
    review: import("./fleet-repair.js").ResultIdentity;
    status: "applied";
    observedHead: string;
    reason?: undefined;
} | {
    candidate: RepairCandidate;
    candidateSha256: string;
    review: import("./fleet-repair.js").ResultIdentity;
    status: "hold";
    reason: "update-unconfirmed";
    observedHead: string | null;
} | {
    readonly status: "hold";
    readonly reason: "controller-mismatch";
}>;
/** Reconcile private Factory evidence for one scheduled repair. This adapter has no branch writer. */
export declare function requestScheduledFleetRepair(input: ScheduledRepairInput, deps: ScheduledRepairDependencies): Promise<{
    readonly status: "hold";
    readonly reason: "cancelled" | import("./fleet-repair-git.js").GitRepairHold | "invalid-request" | "stale-pr" | "implementation-unverified" | "candidate-changed" | "review-unverified" | "non-independent-review" | "review-not-clear" | "outside-admission" | "live-state-unavailable" | "policy-changed";
} | {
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
