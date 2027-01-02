import { z } from "zod";
import { isoDatetimeWithOptionalSeconds } from "../iso-datetime.js";
import { ROADMAP_ID } from "./id.js";

/**
 * Schemas for the file-based project management artifacts.
 *
 * These are the single definition of shape. The same schemas are used to
 * validate frontmatter in CI, parse files for /hq, and generate the index
 * tables in each directory's README.md.
 */

/**
 * Ids are prefixed by project, so `EV-002` is unambiguous across every repo.
 *
 * The prefix itself is declared in `morpheus.json` and validated separately —
 * these patterns only enforce *shape*, so the Zod schemas stay static rather
 * than being rebuilt per project.
 */
// Imported, not restated: `id.ts` owns the roadmap-id pattern. Two constants
// of the same name with different meanings is exactly the drift MO-004 was
// about, and the first draft of MO-057 had it — caught by a test asserting
// `MO-045` still validates.
export { ROADMAP_ID };
export const GOAL_ID = /^[A-Z]{2,4}-G-\d{4}-(Q[1-4]|ANNUAL)-\d{2}$/;
export const REQUEST_ID = /^[A-Z]{2,4}-FR-\d{3,}$/;

/** The project prefix an id belongs to, or null if it is malformed. */
export function prefixOf(id: string): string | null {
  return /^([A-Z]{2,4})-/.exec(id)?.[1] ?? null;
}

/**
 * A complete ISO timestamp, with or without an offset — the gate before
 * `isoDate` keeps a timestamp's date part. Checking the whole value, not a
 * `YYYY-MM-DDT` prefix, keeps `2026-08-18Tnonsense` an error.
 */
const timestampForDate = isoDatetimeWithOptionalSeconds({ offset: true, local: true });

/**
 * An ISO date (YYYY-MM-DD) compatible with legacy YAML date handling.
 *
 * Older YAML parsers converted an unquoted `2026-07-01` — or a full timestamp
 * such as `2026-08-18T13:15:00.000Z` — into a Date object, which this sliced to
 * its day. The current parser returns every one of those as a string, so a
 * timestamp string keeps its date part too: without that, files the old parser
 * accepted fail with "Invalid ISO date" (#466). The date is the one written,
 * not the UTC day, the same choice `isoDateTime` makes for offsets. Legacy Date
 * values are UTC, so slicing their ISO string cannot shift the day.
 */
export const isoDate = z.preprocess((v) => {
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === "string" && timestampForDate.safeParse(v).success) return v.slice(0, 10);
  return v;
}, z.iso.date());

/**
 * An ISO timestamp with an offset, compatible with legacy YAML date handling.
 *
 * Older YAML parsers converted an unquoted `2026-08-03T09:30:00-07:00` into a
 * Date. The current parser returns a string, but accepting both preserves
 * compatibility with already-materialised metadata.
 *
 * **The offset is preserved rather than normalised to UTC.** A meeting note's
 * id reads as the wall clock of the people who were in it, and converting to
 * UTC here would make a 09:30 meeting in Berlin disagree with its own filename.
 * A Date has already lost the offset, so one recovered from YAML is rendered in
 * UTC and will simply not match — which is the honest outcome: quote the value.
 */
export const isoDateTime = z.preprocess(
  (v) => (v instanceof Date ? v.toISOString() : v),
  isoDatetimeWithOptionalSeconds({ offset: true }),
);

/**
 * A scalar that YAML will happily turn into a number.
 *
 * `target: 1` is the most natural thing to write for a numeric goal, and
 * unquoted YAML makes it a number, which a plain `z.string()` rejects with
 * "expected string, received number" — a message about types, for a mistake
 * nobody made. Same family as `isoDate`: the file is right and the parser
 * has to meet it.
 */
export const looseString = z.preprocess(
  (v) => (typeof v === "number" || typeof v === "boolean" ? String(v) : v),
  z.string().min(1),
);

/**
 * `blocked` is the third exit, alongside finishing and failing.
 *
 * Without it an agent that meets real ambiguity takes the worse option and
 * guesses, because there is nowhere to put "started, stopped, here is what I
 * need". It sits next to `in-progress` rather than near `dropped`: the work is
 * live and its branch is still held, it is just waiting on an answer.
 */
export const RoadmapStatus = z.enum([
  "backlog",
  "in-progress",
  "blocked",
  "review",
  "shipped",
  "dropped",
]);

export const Priority = z.enum(["P0", "P1", "P2", "P3"]);

/** Subject metadata, independent of a role, claim or execution permission. */
export const WorkTags = z.array(
  z.string().min(1).max(48).regex(/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/, "use a lowercase tag such as devops or machine-learning"),
).max(16).refine((tags) => new Set(tags).size === tags.length, "tags must be unique");

export const QaBatchId = z.uuid().toLowerCase();
export const QaBatch = z.strictObject({
  id: QaBatchId,
  reference: z.string().regex(/^(?:[A-Z]{2,4}-QA-[A-Z0-9]{3}|QA-[A-F0-9]{8}-[A-F0-9]{4})$/),
  project: z.string().regex(/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/),
  platform: z.enum(["ios", "macos", "web", "tvos"]),
}).refine(b => !b.reference.startsWith("QA-") || b.reference === `QA-${b.id.slice(0, 13).toUpperCase()}`,
  "legacy receipt must match the batch UUID");
export type QaBatch = z.infer<typeof QaBatch>;
export const QaBatches = z.array(QaBatch).refine(
  batches => new Set(batches.map(b => b.id)).size === batches.length, "duplicate QA batch UUID",
);

export const RoadmapItem = z
  .object({
    id: z.string().regex(ROADMAP_ID, "must look like EV-014"),
    title: z.string().min(3),
    status: RoadmapStatus,
    priority: Priority.default("P2"),
    tags: WorkTags.optional(),
    qaBatches: QaBatches.optional(),
    goal: z.string().regex(GOAL_ID).optional(),
    owner: z.enum(["agent", "human"]).default("agent"),
    prs: z.array(z.number().int().positive()).default([]),
    /** Linked GitHub issues; close each unless a later verifier owns its closure. */
    issues: z.array(z.number().int().positive()).default([]),
    /** Linked issues whose closure belongs to a later verifier, such as release admission. */
    issuesToKeepOpen: z.array(z.number().int().positive()).default([]),
    acceptance: z.string().optional(),
    /** What would unblock this. Required when `status` is `blocked`. */
    needs: z.string().optional(),
    created: isoDate,
    updated: isoDate,
  })
  /**
   * A blocked item must name its unblocker.
   *
   * "I am blocked" without "here is what I need" is a crash with better
   * manners — it stops the work and hands the reader nothing to act on. Making
   * it a schema rule rather than a convention means `pm validate` catches it in
   * CI, so the requirement costs no new mechanism.
   */
  .refine((item) => item.status !== "blocked" || (item.needs?.trim().length ?? 0) > 0, {
    error: 'status "blocked" requires a non-empty "needs" — say what would unblock it',
    path: ["needs"],
  })
  .refine((item) => item.issuesToKeepOpen.every((issue) => item.issues.includes(issue)), {
    error: "issuesToKeepOpen must be a subset of issues",
    path: ["issuesToKeepOpen"],
  });

export const Goal = z
  .object({
    id: z.string().regex(GOAL_ID, "must look like EV-G-2026-Q3-01"),
    title: z.string().min(3),
    horizon: z.enum(["annual", "quarterly"]),
    period: z.string().min(4),
    metric: looseString,
    target: looseString,
    current: looseString.optional(),
    status: z.enum(["on-track", "at-risk", "missed", "achieved"]),
  })
  /**
   * The id contains the period, so the two are one fact written twice.
   *
   * `pm new goals` derives both from one clock and cannot disagree. A hand-edit
   * can, and that is exactly the shape of the bug this replaced — a `period:`
   * saying Q1 about a goal that was not — surviving in the one place the
   * generator does not reach.
   *
   * An annual goal's id reads `MO-G-2026-ANNUAL-01` against `period: 2026`, so
   * the comparison is against the year alone there.
   */
  .refine(
    (goal) => {
      const segment = /^[A-Z]{2,4}-G-(\d{4})-(Q[1-4]|ANNUAL)-\d{2}$/.exec(goal.id);
      if (!segment) return true; // the regex above already reported this
      const [, year, quarter] = segment;
      return goal.period.trim() === (quarter === "ANNUAL" ? year : `${year}-${quarter}`);
    },
    {
      error: "period must match the period in the id",
      path: ["period"],
    },
  );

export const Request = z.object({
  id: z.string().regex(REQUEST_ID, "must look like EV-FR-007"),
  title: z.string().min(3),
  source: z.enum(["support", "analytics", "investor", "founder", "agent"]),
  status: z.enum(["new", "triaged", "accepted", "declined", "duplicate"]),
  roadmap: z.string().regex(ROADMAP_ID).optional(),
  created: isoDate,
});

export const JournalEntry = z.object({
  qaBatches: QaBatches.optional(),
  date: isoDate,
  agent: z.enum(["claude", "codex", "human"]),
  roadmap: z.string().regex(ROADMAP_ID).optional(),
  tags: WorkTags.optional(),
  outcome: z.enum(["shipped", "abandoned", "blocked", "research"]),
  summary: z.string().min(1),
});

export type RoadmapItem = z.infer<typeof RoadmapItem>;
export type Goal = z.infer<typeof Goal>;
export type Request = z.infer<typeof Request>;
export type JournalEntry = z.infer<typeof JournalEntry>;
export type RoadmapStatus = z.infer<typeof RoadmapStatus>;
export type Priority = z.infer<typeof Priority>;

/** The artifact kinds that live as one-file-per-item under hq/product/. */
export const ARTIFACTS = {
  roadmap: { schema: RoadmapItem, dir: "roadmap", label: "Roadmap" },
  goals: { schema: Goal, dir: "goals", label: "Goals" },
  requests: { schema: Request, dir: "requests", label: "Requests" },
} as const;

export type ArtifactKind = keyof typeof ARTIFACTS;

/** Maps an artifact kind to the type its files parse into. */
export interface ArtifactTypes {
  roadmap: RoadmapItem;
  goals: Goal;
  requests: Request;
}
