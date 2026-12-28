export type ContextTransport = "cli" | "mcp";
/** Traces also record searches a Claude search hook ran on the agent's behalf. */
export type TraceTransport = ContextTransport | "hook";
export type ContextOperation = "search" | "read" | "coverage" | "overview" | "related";
export type ContextOutcome = "ok" | "empty" | "error";
/** Why an exact read was refused. A fixed vocabulary: a trace never carries the message or the path. */
export declare const CONTEXT_ERROR_REASONS: readonly ["coverage", "range", "unavailable", "other"];
export type ContextErrorReason = typeof CONTEXT_ERROR_REASONS[number];
export type SearchEngine = "tantivy" | "ripgrep";
export type Arm = "tantivy-compact" | "tantivy-full" | "tantivy-bounded" | "ripgrep-bounded" | "ripgrep-full" | "manual" | "legacy";
export interface SearchRollout {
    id: string;
    coreInputs: string[];
}
export interface SearchConfig {
    transport?: ContextTransport;
    include: string[];
    exclude: string[];
    rollout?: SearchRollout;
    roadmapRepositories?: Record<string, string>;
}
export interface ContextArm {
    /** The experiment ID from the manifest. */
    id?: string;
    /** An opaque key shared between assignment and query traces, never the provider ID. */
    session?: string;
    arm: Arm;
    engine: "tantivy";
    startup: "bounded" | "full";
    coreInputs?: string[];
    unavailable?: string;
}
export declare function providerSessionId(env?: NodeJS.ProcessEnv): string | undefined;
export declare function isHumanInbox(path: string): boolean;
export declare function parseSearchConfig(value: unknown): SearchConfig;
export declare function getSearchConfig(root: string): Promise<SearchConfig>;
export declare function contextTraceSession(rollout: string, session: string): string;
export declare function contextArm(root: string, sessionId?: string | undefined, config?: SearchConfig): Promise<ContextArm>;
export interface ContextTrace {
    type: "assignment" | "query" | "tool" | "visible" | "session-start" | "prompt" | "warm";
    transport?: TraceTransport;
    operation?: ContextOperation;
    outcome?: ContextOutcome;
    reason?: ContextErrorReason;
    arm: Arm;
    engine: SearchEngine;
    /** Actual engine, when different from the assigned engine. */
    actualEngine?: SearchEngine;
    overrideEngine?: SearchEngine;
    session?: string;
    rollout?: string;
    startup?: "bounded" | "full";
    startupBytes?: number;
    startupTokens?: number;
    queryMs?: number;
    queryStartedAt?: number;
    mcpStartedAt?: number;
    waitMs?: number;
    engineQueryMs?: number;
    buildMs?: number;
    cacheHit?: boolean;
    partial?: true;
    resultCount?: number;
    returnedTokens?: number;
    budget?: number;
}
/** Keep traces in ignored workspace storage writable from the agent sandbox. */
export declare function traceContext(root: string, event: ContextTrace, now?: Date): Promise<void>;
