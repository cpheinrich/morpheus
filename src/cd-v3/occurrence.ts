import { ADMISSION_STEP } from "../scheduler/admit.js";
import { HISTORY_SKEW_MS, parseInstant, runNameSuffix } from "../scheduler/core.js";
import type { Job } from "../scheduler/github.js";

/**
 * Pure decisions over a scheduled occurrence's GitHub run history. The host reads history (all
 * pages, since `historySince`) and each matching run's jobs; anything it could not read completely
 * is passed as unreadable, and every decision then holds rather than guessing.
 */

/** A run created later than this after its occurrence is not admitted. */
export const ADMISSION_WINDOW_MS = 24 * 60 * 60_000;
/** A lost dispatch is replayed only this long after the request or the previous replay. */
export const REPLAY_AFTER_MS = 10 * 60_000;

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

export function belongsTo(run: OccurrenceRun, occurrence: Occurrence): boolean {
  const suffix = runNameSuffix(occurrence.schedulerId, occurrence.scheduledFor);
  return [run.display_title, run.name].some(title => typeof title === "string" && title.endsWith(suffix));
}

/** Attempts whose `Scheduler occurrence admitted` marker succeeded; null when jobs are unreadable. */
function admittedAttempts(run: OccurrenceRun): Set<number> | null {
  if (!Array.isArray(run.jobs)) return null;
  const attempts = new Set<number>();
  for (const job of run.jobs) {
    if ((job.steps ?? []).some(step => step.name === ADMISSION_STEP && step.conclusion === "success")) attempts.add(job.run_attempt ?? 1);
  }
  return attempts;
}

function time(text: unknown): number | null {
  if (typeof text !== "string") return null;
  const value = Date.parse(text);
  return Number.isNaN(value) ? null : value;
}

export type HistoryCheck =
  | { kind: "admit"; reason: string }
  | { kind: "reconcile"; reason: string }
  | { kind: "reject"; reason: string; runId?: number }
  | { kind: "hold"; reason: string };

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
export function checkAdmissionHistory(input: HistoryCheckInput): HistoryCheck {
  const slot = parseInstant(input.scheduledFor);
  if (!slot) return { kind: "reject", reason: "scheduled-for is not a canonical UTC instant" };
  if (!input.runs) return { kind: "hold", reason: "run history is unreadable" };
  const own = input.runs.find(run => run.id === input.runId);
  if (!own) return { kind: "reject", reason: "this run is missing from its own history" };
  return ownVerdict(input, own, slot) ?? siblingVerdict(input, input.runs) ?? { kind: "admit", reason: "first admission for this occurrence" };
}

/** What this run's own record decides: its name, an earlier or this exact admission, and its age. */
function ownVerdict(input: HistoryCheckInput, own: OccurrenceRun, slot: Date): HistoryCheck | null {
  if (!belongsTo(own, input)) return { kind: "reject", reason: "this run's name does not carry the occurrence suffix" };
  const admitted = admittedAttempts(own);
  if (!admitted) return { kind: "hold", reason: "this run's jobs are unreadable" };
  if (admitted.has(input.runAttempt)) return { kind: "reconcile", reason: "this exact attempt already admitted the occurrence" };
  if ([...admitted].some(attempt => attempt < input.runAttempt)) {
    return { kind: "reject", reason: "an earlier attempt of this run admitted; a rerun needs a signed grant", runId: own.id };
  }
  const created = time(own.created_at);
  if (created === null) return { kind: "hold", reason: "this run reports no readable creation time" };
  if (created - slot.getTime() > ADMISSION_WINDOW_MS) return { kind: "reject", reason: "this run was created more than 24 hours after its occurrence" };
  return null;
}

/** The first other run of the occurrence that withdrew or already took it, or that cannot be read. */
function siblingVerdict(input: HistoryCheckInput, runs: OccurrenceRun[]): HistoryCheck | null {
  for (const run of runs) {
    if (run.id === input.runId || !belongsTo(run, input)) continue;
    if (run.conclusion === "cancelled") return { kind: "reject", reason: `run ${run.id} of this occurrence was cancelled`, runId: run.id };
    const admitted = admittedAttempts(run);
    if (!admitted) return { kind: "hold", reason: `jobs of run ${run.id} are unreadable` };
    if (admitted.size > 0) return { kind: "reject", reason: `run ${run.id} already admitted this occurrence`, runId: run.id };
  }
  return null;
}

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
export function historySince(dispatch: Pick<PersistedDispatch, "requestedAt">): Date {
  const requested = time(dispatch.requestedAt);
  if (requested === null) throw new Error("requestedAt is not a readable instant");
  return new Date(requested - HISTORY_SKEW_MS);
}

export interface HistoryRead {
  /** True only when every page was read. */
  complete: boolean;
  /** The lower bound the read actually used. */
  since: string;
  runs: OccurrenceRun[];
}

export type Reconciliation =
  | { kind: "hold"; reason: string }
  | { kind: "found"; runId: number; admitted: boolean }
  | { kind: "wait"; until: string }
  | { kind: "replay"; inputs: Record<string, string> };

/**
 * Reconciles one persisted dispatch whose reply may have been lost. Prefers the run whose marker
 * admitted the occurrence, else the earliest matching run. With no run, replays the same inputs
 * once ten minutes have passed since the request or the last replay. A found run is a dispatch,
 * not a delivery: the host still needs its own delivery receipt.
 */
export function reconcileDispatch(dispatch: PersistedDispatch, history: HistoryRead | null, now: Date): Reconciliation {
  if (!parseInstant(dispatch.scheduledFor)) return { kind: "hold", reason: "the persisted occurrence is unreadable" };
  const requested = time(dispatch.requestedAt);
  const replayed = dispatch.lastReplayAt ? time(dispatch.lastReplayAt) : 0;
  if (requested === null || replayed === null) return { kind: "hold", reason: "the persisted dispatch times are unreadable" };
  if (!history || !history.complete) return { kind: "hold", reason: "run history is unreadable or incomplete" };
  const since = time(history.since);
  if (since === null || since > requested - HISTORY_SKEW_MS) return { kind: "hold", reason: "run history does not reach an hour before the request" };

  const matches = matchingRuns(history.runs, dispatch);
  if ("kind" in matches) return matches;
  if (matches.length > 0) {
    matches.sort((a, b) => Number(b.admitted) - Number(a.admitted) || a.created - b.created || a.run.id - b.run.id);
    const chosen = matches[0]!;
    return { kind: "found", runId: chosen.run.id, admitted: chosen.admitted };
  }
  const due = Math.max(requested, replayed) + REPLAY_AFTER_MS;
  if (now.getTime() < due) return { kind: "wait", until: new Date(due).toISOString() };
  return { kind: "replay", inputs: { ...dispatch.inputs } };
}

type Match = { run: OccurrenceRun; created: number; admitted: boolean };

/** Runs of the occurrence with their creation time and whether they admitted; hold if any is unreadable. */
function matchingRuns(runs: OccurrenceRun[], occurrence: Occurrence): Match[] | { kind: "hold"; reason: string } {
  const matches: Match[] = [];
  for (const run of runs) {
    if (!belongsTo(run, occurrence)) continue;
    const created = time(run.created_at);
    const admitted = admittedAttempts(run);
    if (created === null || !admitted) return { kind: "hold", reason: `run ${run.id} is unreadable` };
    matches.push({ run, created, admitted: admitted.size > 0 });
  }
  return matches;
}
