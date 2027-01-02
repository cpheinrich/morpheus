import { randomUUID } from "node:crypto";
import { FieldPath, Timestamp, type Firestore } from "@google-cloud/firestore";
import { z } from "zod";
import { Submission } from "./evidence.js";

export const uuid = z.guid().transform(value => value.toLowerCase());
export const projectId = z.string().regex(/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/);
const submission = z.object({ submittedAt: z.instanceof(Timestamp) }).loose()
  .transform(value => ({ ...value, submittedAt: value.submittedAt.toDate().toISOString() }))
  .pipe(Submission);

export function eligible(key: string, data: unknown, authors: string[]) {
  const result = submission.safeParse(data);
  return result.success && result.data.id === key && authors.includes(result.data.uid);
}

export type Cursor = { seconds: number; nanoseconds: number; key?: string };
export function cursor(time: Timestamp, key?: string): Cursor {
  return { seconds: time.seconds, nanoseconds: time.nanoseconds, key };
}

export async function page(db: Firestore, after: Cursor, authors: string[]) {
  const time = new Timestamp(after.seconds, after.nanoseconds);
  const source = db.collection("qaSubmissions").orderBy("submittedAt").orderBy(FieldPath.documentId());
  const query = after.key ? source.startAfter(time, after.key) : source.where("submittedAt", ">", time);
  const { docs } = await query.limit(50).get();
  const last = docs.at(-1);
  const ids = docs.filter(doc => eligible(doc.id, doc.data(), authors)).map(doc => doc.id);
  return { ids, after: last ? cursor(z.instanceof(Timestamp).parse(last.get("submittedAt")), last.id) : after };
}

const record = z.object({
  owner: uuid, token: uuid, state: z.enum(["offered", "active", "waiting", "done"]),
  updated: z.number(),
});
type RecordState = z.infer<typeof record>;
const slots = z.array(z.object({ id: uuid, until: z.number().nullable() })).max(2);
export type Action = "offer" | "ack" | "wait" | "continue" | "done" | "recover";
type Request = { id: string; owner: string; action: Action; token?: string };
const lease = 5 * 60_000;

function offer(old: RecordState | undefined, owner: string, now: number): RecordState | undefined {
  if (old && (old.state !== "offered" || old.updated + lease > now)) return;
  return { state: "offered", owner, token: old?.owner === owner ? old.token : randomUUID(), updated: now };
}

function nextState(old: RecordState | undefined, request: Request, now: number): RecordState | undefined {
  const { action, token, owner } = request;
  if (action === "offer") return offer(old, owner, now);
  if (!old || old.state === "done") throw new Error("No open reservation");
  if (action === "recover") return { state: "offered", owner, token: randomUUID(), updated: now };
  if (old.owner !== owner || old.token !== token) throw new Error("Stale delivery");
  const expected = { ack: "offered", wait: "active", continue: "waiting", done: "active" } as const;
  if (old.state !== expected[action]) throw new Error("Duplicate or invalid transition");
  return { ...old, updated: now, state: action === "wait" ? "waiting" : action === "done" ? "done" : "active" };
}

// The shared slot document serializes admissions even for different batch IDs.
// A running implementation never times out. Only an unanswered wake can expire.
export async function transition(db: Firestore, request: Request, authors: string[]) {
  const id = uuid.parse(request.id);
  const ref = db.collection("qaIntake").doc(id);
  const capacity = db.collection("qaIntake").doc("_slots");
  return db.runTransaction(async tx => {
    const snapshot = await tx.get(ref);
    const old = snapshot.exists ? record.parse(snapshot.data()) : undefined;
    const now = snapshot.readTime.toMillis();
    const next = nextState(old, request, now);
    if (!next) return old?.state === "offered" ? "pending" : "handled";
    const batch = await tx.get(db.collection("qaSubmissions").doc(id));
    if (!eligible(id, batch.data(), authors)) {
      if (request.action === "offer") return "handled";
      throw new Error("Unauthorized submission");
    }
    const pool = await tx.get(capacity);
    const occupied = (pool.exists ? slots.parse(pool.get("slots")) : [])
      .filter(slot => slot.id !== id && (slot.until === null || slot.until > now));
    if (next.state === "active" || next.state === "offered") {
      if (occupied.length === 2) return "full";
      occupied.push({ id, until: next.state === "active" ? null : now + lease });
    }
    tx.set(capacity, { slots: occupied });
    tx.set(ref, next, { merge: true });
    return next;
  });
}

export function wake(project: string, id: string, token: string) {
  return "QA watch. Read morpheus qa guide. Before filing or working run morpheus qa watch ack " +
    uuid.parse(id) + " " + uuid.parse(token) + " --project " + projectId.parse(project) +
    ". Only proceed on success. Ignore duplicate wakes. Follow comment-qa for this UUID.";
}
