import type {
  Firestore,
  DocumentReference,
  Transaction,
  DocumentData,
} from "@google-cloud/firestore";
import { z } from "zod";
import {
  activity,
  draft,
  entry,
  migrate,
  sources,
  state,
  type Draft,
  type State,
} from "./model.js";

export const twinPath = "twinDrafts/v1";
export function decode(raw?: DocumentData): State {
  if (!raw)
    return {
      revision: 0,
      data: { schema: "twin/2", mode: "draft", entries: [] },
    };
  return state.parse({
    revision: raw.revision,
    data: migrate(JSON.parse(raw.payload)),
  });
}

function write(
  tx: Transaction,
  ref: DocumentReference,
  current: DocumentData | undefined,
  data: Draft,
) {
  const revision: number = current?.revision ?? 0;
  const payload = JSON.stringify(draft.parse(data));
  if (
    Buffer.byteLength(JSON.stringify({ revision: revision + 1, data })) > 900000
  )
    throw new RangeError("Back up and consolidate this twin before saving.");
  if (current)
    tx.create(ref.collection("history").doc(String(revision)), current);
  tx.set(ref, { revision: revision + 1, payload, savedAt: new Date() });
  return { revision: revision + 1, data };
}

export async function loadOwner(db: Firestore) {
  const ref = db.doc(twinPath);
  const current = decode((await ref.get()).data());
  const last = (await ref.collection("learning").doc("latest").get()).data();
  return { ...current, ...(last ? { activity: activity.parse(last) } : {}) };
}

export async function saveOwner(
  db: Firestore,
  input: State | { revision: number; undo: true },
) {
  const ref = db.doc(twinPath);
  return db.runTransaction(async (tx) => {
    const current = (await tx.get(ref)).data();
    const before = decode(current);
    if (before.revision !== input.revision) return null;
    if ("undo" in input) return undo(tx, ref, input.revision, current);
    const previous = new Map(before.data.entries.map((row) => [row.id, row]));
    const data = draft.parse(input.data);
    for (const row of data.entries) {
      if (JSON.stringify(previous.get(row.id)) !== JSON.stringify(row))
        row.managedBy = "owner";
    }
    return write(tx, ref, current, data);
  });
}

export const batch = z.strictObject({
  revision: z.int().positive(),
  since: z.iso.datetime().nullable(),
  through: z.iso.datetime(),
  missed: z.array(z.enum(sources)).max(sources.length),
  reviewed: z.int().nonnegative(),
  questions: z.array(z.string().trim().min(1).max(300)).max(10),
  changes: z
    .array(
      z.strictObject({
        evidence: z.enum(sources.filter((s) => s !== "outcomes")),
        row: entry,
      }),
    )
    .max(25),
});
type Batch = z.infer<typeof batch>;
export function revise(before: State, input: Batch) {
  const rows = new Map(before.data.entries.map((r) => [r.id, r]));
  const changed = new Set<string>();
  let additions = 0;
  for (const { row, evidence } of input.changes) {
    const old = rows.get(row.id);
    if (
      input.missed.includes(evidence) ||
      changed.has(row.id) ||
      old?.managedBy === "owner" ||
      old?.status === "Retired" ||
      row.managedBy !== "agent" ||
      row.access !== (old?.access ?? "private") ||
      (!old && (row.status !== "Active" || ++additions > 5)) ||
      ([
        "Health",
        "Finances",
        "Identity",
        "People",
        "Life & logistics",
      ].includes(row.domain) &&
        row.confidence !== "Direct")
    )
      throw Error("Unverified, protected or excessive change");
    if (JSON.stringify(old) !== JSON.stringify(row)) changed.add(row.id);
    rows.set(row.id, row);
  }
  const data = draft.parse({ ...before.data, entries: [...rows.values()] });
  return { data, changed: [...changed] };
}

// Checkpoint and archive in one transaction. A stopped or stale run cannot consume evidence.
export async function curate(db: Firestore, value: unknown) {
  const input = batch.parse(value);
  const ref = db.doc(twinPath);
  const latest = ref.collection("learning").doc("latest");
  return db.runTransaction(async (tx) => {
    const current = (await tx.get(ref)).data();
    const prior = (await tx.get(latest)).data();
    const before = decode(current);
    if (
      input.revision !== before.revision ||
      input.since !== (prior?.at ?? null) ||
      Date.parse(input.through) > Date.now() ||
      Date.parse(input.through) <= Date.parse(input.since ?? "1970-01-01")
    )
      throw Error("Stale analysis. Re-read before applying.");
    const { data, changed } = revise(before, input);
    const revision = changed.length
      ? write(tx, ref, current, data).revision
      : before.revision;
    const record = activity.parse({
      ...input,
      at: input.through,
      previous: before.revision,
      revision,
      changed,
    });
    const checkpoints = { ...prior?.checkpoints };
    for (const source of sources)
      if (!input.missed.includes(source)) checkpoints[source] = input.through;
    tx.create(ref.collection("runs").doc(input.through), record);
    // A quiet review advances source checkpoints but has no revision to undo.
    const undoIds = changed.length ? changed : reversible(prior, revision);
    tx.set(latest, { ...record, checkpoints, undoIds });
    return record;
  });
}

async function undo(
  tx: Transaction,
  ref: DocumentReference,
  revision: number,
  current?: DocumentData,
) {
  const raw = (await tx.get(ref.collection("learning").doc("latest"))).data();
  const ids = reversible(raw, revision);
  if (!ids.length) return null;
  const prior = (
    await tx.get(ref.collection("history").doc(String(revision - 1)))
  ).data();
  if (!prior || prior.revision !== revision - 1) return null;
  const restored = decode(prior).data;
  for (const row of restored.entries)
    if (ids.includes(row.id)) row.managedBy = "owner";
  return write(tx, ref, current, restored);
}

function reversible(raw: DocumentData | undefined, revision: number) {
  if (!raw || raw.revision !== revision) return [];
  const info = activity.parse(raw);
  return info.undoIds ?? info.changed;
}
