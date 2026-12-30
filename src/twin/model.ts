import { z } from "zod";

export const domains = [
  "Values & beliefs",
  "Mind & judgment",
  "Work & ambitions",
  "Voice & communication",
  "Preferences",
  "Current life",
  "Identity",
  "Biography",
  "People",
  "Life & logistics",
  "Health",
  "Finances",
] as const;
export const kinds = [
  "Fact",
  "Principle",
  "Preference",
  "Decision",
  "Observation",
  "Question",
  "Prediction",
] as const;
export const statuses = ["Active", "Retired"] as const;
const line = z.string().trim().min(1);
export const entry = z.strictObject({
  id: line.max(80),
  domain: z.enum(domains),
  kind: z.enum(kinds),
  title: line.max(180),
  text: line.max(6000),
  source: line.max(1200),
  scope: z.string().max(800),
  confidence: z.enum(["Direct", "Reported", "Inferred"]),
  status: z.enum(statuses),
  date: z.iso.date(),
  managedBy: z.enum(["owner", "agent"]),
  access: z.enum(["private", "shared"]),
  outcome: z.string().max(2000),
  related: z.array(line.max(80)).max(30),
});
export const draft = z
  .strictObject({
    schema: z.literal("twin/2"),
    mode: z.literal("draft"),
    entries: z.array(entry).max(1000),
  })
  .refine(({ entries }) => {
    const ids = new Set(entries.map((e) => e.id));
    return (
      ids.size === entries.length &&
      entries.every((e) => e.related.every((id) => ids.has(id) && id !== e.id))
    );
  }, "Check duplicate IDs and related entries");
export type Entry = z.infer<typeof entry>;
export type Draft = z.infer<typeof draft>;
export function blank(domain: Entry["domain"]): Entry {
  return {
    id: crypto.randomUUID(),
    domain,
    kind: "Fact",
    title: "",
    text: "",
    source: "Owner · HQ",
    scope: "",
    confidence: "Direct",
    status: "Active",
    date: new Date().toISOString().slice(0, 10),
    managedBy: "owner",
    access: "private",
    outcome: "",
    related: [],
  };
}

// A separate format prevents accidental use of a backup as agent input.
export const agentSnapshot = z.strictObject({
  schema: z.literal("twin/1-agent"),
  approved: z.literal(true),
  entries: z.array(
    entry
      .pick({
        domain: true,
        kind: true,
        title: true,
        text: true,
        scope: true,
        date: true,
        confidence: true,
      })
      .refine((e) => e.kind !== "Question" && e.kind !== "Prediction"),
  ),
});

// Interpret backups and prior revisions without mutating the original evidence.
const legacy = z.strictObject({
  schema: z.literal("twin/1"),
  mode: z.literal("draft"),
  entries: z
    .array(
      entry.omit({ managedBy: true, access: true, status: true }).extend({
        agents: z.boolean(),
        trusted: z.boolean(),
        status: z.enum(["Proposed", "Confirmed", "Rejected"]),
      }),
    )
    .max(1000),
});
export function migrate(value: unknown): Draft {
  const parsed = legacy.safeParse(value);
  if (!parsed.success) return draft.parse(value);
  return draft.parse({
    schema: "twin/2",
    mode: "draft",
    entries: parsed.data.entries.map(({ agents, trusted, status, ...row }) => ({
      ...row,
      access: "private",
      managedBy: status === "Proposed" ? "agent" : "owner",
      status: status === "Rejected" ? "Retired" : "Active",
    })),
  });
}
export const state = z.strictObject({
  revision: z.int().nonnegative(),
  data: draft,
});
export type State = z.infer<typeof state>;
export const sources = [
  "gmail",
  "drive",
  "codex",
  "claude",
  "qa",
  "projects",
  "outcomes",
  "owner",
] as const;
export const signal = z.enum([
  "applied",
  "better",
  "faster",
  "less_feedback",
  "corrected",
  "irrelevant",
]);
export const activity = z.object({
  at: z.iso.datetime(),
  revision: z.int().nonnegative(),
  changed: z.array(z.string()),
  undoIds: z.array(z.string()).optional(),
  missed: z.array(z.enum(sources)),
  reviewed: z.int().nonnegative(),
  questions: z.array(z.string()),
  previous: z.int().nonnegative(),
});
export type Activity = z.infer<typeof activity>;
