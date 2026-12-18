import { ADMISSION_STEP } from "../scheduler/admit.js";
import { HISTORY_SKEW_MS, instant, runNameSuffix } from "../scheduler/core.js";
/**
 * Pure decisions over a scheduled occurrence's GitHub run history. The host reads history (all
 * pages, since `historySince`) and each matching run's jobs; anything it could not read completely
 * is passed as unreadable, and every decision then holds rather than guessing.
 */
const UTC_INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/;
/**
 * Parses a strict UTC instant in either spelling issued proofs already use: `2026-01-01T06:00:00Z`
 * or `2026-01-01T06:00:00.000Z`. It only reads time; callers keep the original text for signed
 * bytes and run names. Naive, offset, date-only, other-precision and impossible dates are null.
 */
export function parseUtcInstant(text) {
    if (typeof text !== "string" || !UTC_INSTANT.test(text))
        return null;
    const date = new Date(text);
    if (Number.isNaN(date.getTime()))
        return null;
    return (text.length === 20 ? instant(date) : date.toISOString()) === text ? date : null;
}
/** A run created later than this after its occurrence is not admitted. */
export const ADMISSION_WINDOW_MS = 24 * 60 * 60_000;
/** A lost dispatch is replayed only this long after the request or the previous replay. */
export const REPLAY_AFTER_MS = 10 * 60_000;
/** The run-name spellings of one occurrence: a whole-second instant has both strict forms. */
function spellings(scheduledFor) {
    const date = parseUtcInstant(scheduledFor);
    return date && date.getUTCMilliseconds() === 0 ? [instant(date), date.toISOString()] : [scheduledFor];
}
export function belongsTo(run, occurrence) {
    const suffixes = spellings(occurrence.scheduledFor).map(text => runNameSuffix(occurrence.schedulerId, text));
    return [run.display_title, run.name].some(title => typeof title === "string" && suffixes.some(suffix => title.endsWith(suffix)));
}
/** Attempts whose `Scheduler occurrence admitted` marker succeeded; null when jobs are unreadable. */
function admittedAttempts(run) {
    if (!Array.isArray(run.jobs))
        return null;
    const attempts = new Set();
    for (const job of run.jobs) {
        if ((job.steps ?? []).some(step => step.name === ADMISSION_STEP && step.conclusion === "success"))
            attempts.add(job.run_attempt ?? 1);
    }
    return attempts;
}
function time(text) {
    return parseUtcInstant(text)?.getTime() ?? null;
}
/**
 * Whether this run attempt may take the occurrence. Rejects when its own run is missing from
 * history, it was created more than 24 hours after the occurrence, it or another run of the
 * occurrence was explicitly withdrawn, another run admitted, or an earlier attempt of this run
 * admitted. A run cancelled without admission and without withdrawal (a superseded pending
 * duplicate) does not take the occurrence. The exact attempt that already admitted reconciles at
 * any later time with no new effect, even if a run was withdrawn afterwards.
 */
export function checkAdmissionHistory(input) {
    const slot = parseUtcInstant(input.scheduledFor);
    if (!slot)
        return { kind: "reject", reason: "scheduled-for is not a strict UTC instant" };
    if (!input.runs)
        return { kind: "hold", reason: "run history is unreadable" };
    const own = input.runs.find(run => run.id === input.runId);
    if (!own)
        return { kind: "reject", reason: "this run is missing from its own history" };
    return ownVerdict(input, own, slot) ?? siblingVerdict(input, input.runs) ?? { kind: "admit", reason: "first admission for this occurrence" };
}
/** What this run's own record decides: its name, an earlier or this exact admission, and its age. */
function ownVerdict(input, own, slot) {
    if (!belongsTo(own, input))
        return { kind: "reject", reason: "this run's name does not carry the occurrence suffix" };
    const admitted = admittedAttempts(own);
    if (!admitted)
        return { kind: "hold", reason: "this run's jobs are unreadable" };
    if (admitted.has(input.runAttempt))
        return { kind: "reconcile", reason: "this exact attempt already admitted the occurrence" };
    if (own.withdrawn === true)
        return { kind: "reject", reason: "this run was withdrawn", runId: own.id };
    if ([...admitted].some(attempt => attempt < input.runAttempt)) {
        return { kind: "reject", reason: "an earlier attempt of this run admitted; a rerun needs a signed grant", runId: own.id };
    }
    const created = time(own.created_at);
    if (created === null)
        return { kind: "hold", reason: "this run reports no readable creation time" };
    if (created - slot.getTime() > ADMISSION_WINDOW_MS)
        return { kind: "reject", reason: "this run was created more than 24 hours after its occurrence" };
    return null;
}
/**
 * The first other run of the occurrence that was withdrawn, already took it, or cannot be read.
 * Its conclusion alone, including `cancelled`, decides nothing.
 */
function siblingVerdict(input, runs) {
    for (const run of runs) {
        if (run.id === input.runId || !belongsTo(run, input))
            continue;
        if (run.withdrawn === true)
            return { kind: "reject", reason: `run ${run.id} of this occurrence was withdrawn`, runId: run.id };
        const admitted = admittedAttempts(run);
        if (!admitted)
            return { kind: "hold", reason: `jobs of run ${run.id} are unreadable` };
        if (admitted.size > 0)
            return { kind: "reject", reason: `run ${run.id} already admitted this occurrence`, runId: run.id };
    }
    return null;
}
/** History reads for reconciliation start an hour before the request, tolerating clock skew. */
export function historySince(dispatch) {
    const requested = time(dispatch.requestedAt);
    if (requested === null)
        throw new Error("requestedAt is not a readable instant");
    return new Date(requested - HISTORY_SKEW_MS);
}
/**
 * Reconciles one persisted dispatch whose reply may have been lost. Prefers the run whose marker
 * admitted the occurrence, even if it was withdrawn later. Otherwise an explicitly withdrawn run
 * stops the occurrence (`withdrawn`, never a replay), else the earliest matching run is found. A
 * run cancelled without admission or withdrawal, such as a pending original that concurrency
 * replaced, is not a match. With no match, replays the same inputs once ten minutes have passed
 * since the request or the last replay. A found run is a dispatch, not a delivery: the host still
 * needs its own delivery receipt.
 */
export function reconcileDispatch(dispatch, history, now) {
    if (!parseUtcInstant(dispatch.scheduledFor))
        return { kind: "hold", reason: "the persisted occurrence is unreadable" };
    if (!(now instanceof Date) || Number.isNaN(now.getTime()))
        return { kind: "hold", reason: "the current time is unreadable" };
    const requested = time(dispatch.requestedAt);
    const replayed = dispatch.lastReplayAt ? time(dispatch.lastReplayAt) : 0;
    if (requested === null || replayed === null)
        return { kind: "hold", reason: "the persisted dispatch times are unreadable" };
    if (!history || !history.complete)
        return { kind: "hold", reason: "run history is unreadable or incomplete" };
    const since = time(history.since);
    if (since === null || since > requested - HISTORY_SKEW_MS)
        return { kind: "hold", reason: "run history does not reach an hour before the request" };
    const matches = matchingRuns(history.runs, dispatch);
    if ("kind" in matches)
        return matches;
    if (matches.length > 0)
        return chosen(matches);
    const due = Math.max(requested, replayed) + REPLAY_AFTER_MS;
    if (now.getTime() < due)
        return { kind: "wait", until: new Date(due).toISOString() };
    return { kind: "replay", inputs: { ...dispatch.inputs } };
}
/** An admission first, then an explicit withdrawal, then the earliest dispatch. */
function chosen(matches) {
    matches.sort((a, b) => Number(b.admitted) - Number(a.admitted) || a.created - b.created || a.run.id - b.run.id);
    const first = matches[0];
    const withdrawn = matches.find(match => match.withdrawn);
    if (!first.admitted && withdrawn)
        return { kind: "withdrawn", runId: withdrawn.run.id };
    return { kind: "found", runId: first.run.id, admitted: first.admitted };
}
/**
 * Runs of the occurrence with their creation time, admission and withdrawal; hold if any is
 * unreadable. A run cancelled without admission or withdrawal never took the occurrence and is skipped.
 */
function matchingRuns(runs, occurrence) {
    const matches = [];
    for (const run of runs) {
        if (!belongsTo(run, occurrence))
            continue;
        const created = time(run.created_at);
        const admitted = admittedAttempts(run);
        if (created === null || !admitted)
            return { kind: "hold", reason: `run ${run.id} is unreadable` };
        const withdrawn = run.withdrawn === true;
        if (run.conclusion === "cancelled" && admitted.size === 0 && !withdrawn)
            continue;
        matches.push({ run, created, admitted: admitted.size > 0, withdrawn });
    }
    return matches;
}
//# sourceMappingURL=occurrence.js.map