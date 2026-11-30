import type { Job } from "../scheduler/github.js";
/**
 * Parses a strict UTC instant in either spelling issued proofs already use: `2026-01-01T06:00:00Z`
 * or `2026-01-01T06:00:00.000Z`. It only reads time; callers keep the original text for signed
 * bytes and run names. Naive, offset, date-only, other-precision and impossible dates are null.
 */
export declare function parseUtcInstant(text: unknown): Date | null;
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
    /**
     * True only when the caller's trusted policy or history shows the owner explicitly withdrew this
     * run. A `cancelled` conclusion alone is not withdrawal: GitHub concurrency also cancels a pending
     * duplicate automatically. A lane whose policy treats every cancellation as withdrawal sets this
     * in its own adapter.
     */
    withdrawn?: boolean;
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
 * history, it was created more than 24 hours after the occurrence, it or another run of the
 * occurrence was explicitly withdrawn, another run admitted, or an earlier attempt of this run
 * admitted. A run cancelled without admission and without withdrawal (a superseded pending
 * duplicate) does not take the occurrence. The exact attempt that already admitted reconciles at
 * any later time with no new effect, even if a run was withdrawn afterwards.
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
    kind: "withdrawn";
    runId: number;
} | {
    kind: "wait";
    until: string;
} | {
    kind: "replay";
    inputs: Record<string, string>;
};
/**
 * Reconciles one persisted dispatch whose reply may have been lost. Prefers the run whose marker
 * admitted the occurrence, even if it was withdrawn later. Otherwise an explicitly withdrawn run
 * stops the occurrence (`withdrawn`, never a replay), else the earliest matching run is found. A
 * run cancelled without admission or withdrawal, such as a pending original that concurrency
 * replaced, is not a match. With no match, replays the same inputs once ten minutes have passed
 * since the request or the last replay. A found run is a dispatch, not a delivery: the host still
 * needs its own delivery receipt.
 */
export declare function reconcileDispatch(dispatch: PersistedDispatch, history: HistoryRead | null, now: Date): Reconciliation;
