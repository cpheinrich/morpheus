import type { Job } from "../scheduler/github.js";
/**
 * Pure decisions over a scheduled occurrence's GitHub run history. The host reads history (all
 * pages, since `historySince`) and each matching run's jobs; anything it could not read completely
 * is passed as unreadable, and every decision then holds rather than guessing.
 */
/** A run created later than this after its occurrence is not admitted. */
export declare const ADMISSION_WINDOW_MS: number;
/** A lost dispatch is replayed only this long after the request or the previous replay. */
export declare const REPLAY_AFTER_MS: number;
export interface OccurrenceRun {
    id: number;
    /** GitHub's `display_title`; `name` is accepted for history sources that report only that. */
    display_title?: string;
    name?: string;
    created_at: string;
    /** Run conclusion, e.g. `cancelled`; null while running. */
    conclusion?: string | null;
    /** All jobs of all attempts; null or absent when they could not be read. */
    jobs?: Job[] | null;
}
export interface Occurrence {
    schedulerId: string;
    scheduledFor: string;
}
export declare function belongsTo(run: OccurrenceRun, occurrence: Occurrence): boolean;
export type HistoryCheck = {
    kind: "admit";
    reason: string;
} | {
    kind: "reconcile";
    reason: string;
} | {
    kind: "reject";
    reason: string;
    runId?: number;
} | {
    kind: "hold";
    reason: string;
};
export interface HistoryCheckInput extends Occurrence {
    runId: number;
    runAttempt: number;
    /** Complete history since `scheduledFor` minus an hour, or null when it could not be read. */
    runs: OccurrenceRun[] | null;
}
/**
 * Whether this run attempt may take the occurrence. Rejects when its own run is missing from
 * history, it was created more than 24 hours after the occurrence, another run of the occurrence
 * was cancelled (withdrawn) or admitted, or an earlier attempt of this run admitted. The exact
 * attempt that already admitted reconciles at any later time with no new effect.
 */
export declare function checkAdmissionHistory(input: HistoryCheckInput): HistoryCheck;
/** What a host persists before dispatching one occurrence, so a lost reply can be reconciled. */
export interface PersistedDispatch extends Occurrence {
    /** When the original dispatch was requested. */
    requestedAt: string;
    /** When the same inputs were last replayed, if ever. */
    lastReplayAt?: string | null;
    /** The signed original dispatch inputs, replayed byte for byte. */
    inputs: Readonly<Record<string, string>>;
}
/** History reads for reconciliation start an hour before the request, tolerating clock skew. */
export declare function historySince(dispatch: Pick<PersistedDispatch, "requestedAt">): Date;
export interface HistoryRead {
    /** True only when every page was read. */
    complete: boolean;
    /** The lower bound the read actually used. */
    since: string;
    runs: OccurrenceRun[];
}
export type Reconciliation = {
    kind: "hold";
    reason: string;
} | {
    kind: "found";
    runId: number;
    admitted: boolean;
} | {
    kind: "wait";
    until: string;
} | {
    kind: "replay";
    inputs: Record<string, string>;
};
/**
 * Reconciles one persisted dispatch whose reply may have been lost. Prefers the run whose marker
 * admitted the occurrence, else the earliest matching run. With no run, replays the same inputs
 * once ten minutes have passed since the request or the last replay. A found run is a dispatch,
 * not a delivery: the host still needs its own delivery receipt.
 */
export declare function reconcileDispatch(dispatch: PersistedDispatch, history: HistoryRead | null, now: Date): Reconciliation;
