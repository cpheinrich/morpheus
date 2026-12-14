import { z } from "zod";
import { Decision } from "./decision.js";
import { type PullRequestFacts, type Routed } from "./sweep.js";
export declare const FLEET_DECISION = "decision.json";
export declare function fleetArtifactTarget(repo: string): string;
declare const Target: z.ZodObject<{
    repo: z.ZodString;
    project: z.ZodString;
    ownerId: z.ZodNumber;
    pr: z.ZodNumber;
    head: z.ZodString;
    base: z.ZodLiteral<"main">;
    route: z.ZodLiteral<"triage">;
}, z.core.$strict>;
export type FleetTarget = z.infer<typeof Target>;
type Pilot = Pick<FleetTarget, "repo" | "project" | "ownerId" | "pr">;
export declare function fleetPilot(repo: string, config: {
    enabled?: string;
    project?: string;
    owner?: string;
    pr?: string;
}): Pilot | undefined;
export declare function configuredFleetPilot(repo: string, env: NodeJS.ProcessEnv): Pilot | undefined;
export declare function configuredFleetTarget(value: unknown, pilot: Pilot | undefined): FleetTarget | undefined;
export declare function matchesFleetTarget(target: FleetTarget, facts: PullRequestFacts, route: Routed): boolean;
export declare function routeFleetPilot(prs: PullRequestFacts[], routes: Routed[], pilot?: Pilot, reservedRepair?: number): {
    routed: Routed[];
    target?: FleetTarget;
};
export declare function fleetSubmission(value: unknown): {
    rootId: string;
    messageId: string;
    text: string;
    display: {
        title: string;
        summary: string;
        pullRequests: number[];
    };
    project: string;
    revision: string;
    provider: string;
    speed: string;
};
export declare function fleetSubmitOperation(target: FleetTarget): "submit" | "submit_manager_triage";
export declare function readFleetDecision(value: unknown, target: FleetTarget): Decision | undefined;
type Scope = {
    rootId: string;
    taskId: string;
};
interface FleetTriageClient {
    submit: (request: ReturnType<typeof fleetSubmission>) => Promise<{
        task?: unknown;
    }>;
    wait: (scope: Scope) => Promise<{
        task?: unknown;
        pending?: boolean;
    }>;
    download: (scope: Scope & {
        name: string;
    }) => Promise<{
        artifact?: unknown;
        bytes?: unknown;
    }>;
}
export declare function requestManagerTriage(target: FleetTarget, client: FleetTriageClient): Promise<{
    status: string;
    result?: undefined;
} | {
    status: string;
    result: {
        bytes: unknown;
        task: {
            id: string;
            contextId: string;
            source: {
                project: string;
                revision: string;
                checkout: "git";
            } | {
                project: string;
                revision: string;
                checkout: "git";
                profile: "manager-triage-packet-v1";
                repo: string;
                ownerId: number;
                base: "main";
                pr: number;
            };
            brief: {
                messageId: string;
                text: string;
                role: "ROLE_USER";
            };
            selection: {
                provider: "claude";
                gateway: string;
                model: string;
                speed?: "standard" | undefined;
            };
            eligibleSlots: [string];
            state: "TASK_STATE_COMPLETED";
            attempt: null;
            lastAttempt: {
                hostId: string;
                slotId: string;
                id: string;
            };
            result: {
                artifacts: [{
                    name: "decision.json";
                    objectName: string;
                    type: "application/json";
                    generation: string;
                    size: number;
                    sha256: string;
                }];
            };
        };
        receipt: {
            hostId: string;
            slotId: string;
            taskId: string;
            attemptId: string;
            admissionId: string;
            sessionId: string;
            state: "TASK_STATE_COMPLETED";
            launch: "session";
            terminationVerified: true;
            profile: "manager-triage-packet-v1";
            source: {
                project: string;
                revision: string;
                checkout: "git";
            } | {
                project: string;
                revision: string;
                checkout: "git";
                profile: "manager-triage-packet-v1";
                repo: string;
                ownerId: number;
                base: "main";
                pr: number;
            };
            selection: {
                provider: "claude";
                gateway: string;
                model: string;
                speed?: "standard" | undefined;
            };
        };
    };
}>;
export {};
