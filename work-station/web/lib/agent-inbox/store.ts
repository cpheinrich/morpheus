import { isDeepStrictEqual } from "node:util";
import type { Transaction, DocumentReference } from "@google-cloud/firestore";
import "server-only";
import { createHash } from "node:crypto";
import { maxBytes, needsInput, type Work, type Outcome } from "./work";
import { station } from "./access";
import {
  digest,
  InboxError,
  type Entry,
  type Mailbox,
  type Owner,
} from "./model";

const root = () => station.database().collection("agentInboxes").doc(station.namespace);
const messages = () => root().collection("messages");
const requests = () => root().collection("pending");
const credentials = () => root().collection("keys");

export async function enroll(owner: Owner, fingerprint: string | null) {
  const ref = credentials().doc(owner);
  await station.database().runTransaction(async (tx) => {
    const keys = await tx.get(credentials());
    if (fingerprint && keys.docs.some((doc) =>
      doc.id !== owner && doc.get("fingerprint") === fingerprint
    ))
      throw new InboxError(-32602, "Key in use");
    if (fingerprint)
      tx.set(ref, { fingerprint, pairedAt: new Date().toISOString() });
    else tx.delete(ref);
  });
}

export async function paired() {
  const snapshot = await credentials().get();
  return snapshot.docs.map((doc) => doc.id).filter(id => station.owners.includes(id));
}

export async function recent(size: number, before?: number) {
  const query = messages().orderBy("sequence", "desc");
  const snapshot = await (before ? query.startAfter(before) : query)
    .limit(size)
    .get();
  const entries = snapshot.docs.map((doc) => doc.data() as Entry);
  const total = before
    ? Number((await root().get()).get("total") ?? 0)
    : (entries[0]?.sequence ?? 0);
  return { entries, total };
}

// A single-field index can page one conversation without a composite index.
function threadKey(contextId: string, sequence: number) {
  return contextId + ":" + String(sequence).padStart(16, "0");
}
export async function conversation(contextId: string, before?: number) {
  const total = Number((await root().get()).get("total") ?? 0);
  const snapshot = await messages()
    .orderBy("threadKey", "desc")
    .startAfter(threadKey(contextId, before ?? Number.MAX_SAFE_INTEGER))
    .endAt(threadKey(contextId, 0))
    .limit(41)
    .get();
  const entries = snapshot.docs.slice(0, 40).map((doc) => doc.data() as Entry);
  return { entries, total, older: snapshot.size > 40 };
}

export async function mailbox(auth: string | null): Promise<Mailbox | null> {
  if (!station.owners.length || !auth || !/^Bearer [a-f0-9]{64}$/.test(auth)) return null;
  const fingerprint = digest(auth.slice(7));
  const keys = await credentials().get();
  const sender = station.owners.find((name) =>
    keys.docs.some(
      (doc) => doc.id === name && doc.get("fingerprint") === fingerprint,
    ),
  );
  if (!sender) return null;
  return {
    recent,
    async read(id) {
      return (
        ((await messages().doc(id).get()).data() as Entry | undefined) ?? null
      );
    },
    post({ messageId, contextId, parts, metadata }) {
      return post(
        sender,
        { messageId, contextId, text: parts[0]!.text, work: metadata },
        fingerprint,
      );
    },
  };
}
export async function pending(thread: string | null) {
  if (thread) {
    const snapshot = await requests().where("contextId", "==", thread).get();
    return snapshot.docs
      .map((doc) => doc.data() as Entry)
      .sort((a, b) => a.sequence - b.sequence);
  }
  return (await requests().orderBy("sequence", "asc").get()).docs.map(
    (doc) => doc.data() as Entry,
  );
}
function fileParts(file: Work["file"]) {
  if (!file) return {};
  const bytes = Buffer.from(file.data, "base64");
  if (bytes.length > maxBytes) throw new InboxError(-32602, "File too large");
  const attachment = {
    name: file.name,
    size: bytes.length,
    sha256: createHash("sha256").update(bytes).digest("hex"),
  };
  return { attachment, bytes };
}
export async function download(id: string) {
  const ref = messages().doc(id);
  const attachment = (await ref.get()).get("attachment") as Entry["attachment"];
  if (!attachment) return null;
  const chunks = await ref.collection("chunks").orderBy("index").get();
  const bytes = Buffer.concat(chunks.docs.map((d) => d.get("bytes")));
  if (createHash("sha256").update(bytes).digest("hex") !== attachment.sha256)
    throw Error("Incomplete file");
  return { attachment, bytes };
}
async function nextSequence(tx: Transaction) {
  return Number((await tx.get(root())).get("total") ?? 0) + 1;
}
function append(tx: Transaction, entry: Entry) {
  tx.create(messages().doc(entry.id), {
    ...entry,
    threadKey: threadKey(entry.contextId, entry.sequence),
  });
  tx.set(
    root().collection("threads").doc(entry.contextId),
    { lastSequence: entry.sequence },
    { merge: true },
  );
  tx.set(root(), { total: entry.sequence }, { merge: true });
}
export async function resolveRequest(
  sender: Owner,
  data: { request: string; outcome: Outcome; text: string },
) {
  const { request, outcome, text } = data;
  const ref = requests().doc(request);
  return station.database().runTransaction(async (tx) => {
    const original = (await tx.get(ref)).data() as Entry | undefined;
    const w = original?.work;
    if (
      !original ||
      !w ||
      (w.to !== "Either" && w.to !== sender) ||
      (w.category === "approval") === (outcome === "Answered")
    )
      throw new InboxError(-32602, "Unavailable decision");
    const id = digest("decision:" + request);
    const entry: Entry = {
      sender,
      kind: "human",
      id,
      contextId: original.contextId,
      sequence: await nextSequence(tx),
      createdAt: new Date().toISOString(),
      messageId: id,
      text,
      decision: { request, outcome },
    };
    tx.delete(ref);
    append(tx, entry);
  });
}
// Older enrolled watchers send only a task ID, phase and title. Keep this
// payload stable on the wire so an interrupted flush can retry on upgrade.
type Payload = Omit<Entry, "sequence" | "createdAt">;
function withBlockerContext(row: Payload): Payload {
  const w = row.work;
  if (w?.category !== "blocker" || w.brief || !w.task || w.to !== "Either") return row;
  const prefix = w.task + " blocked · ";
  if (!row.text.startsWith(prefix) || !row.text.slice(prefix.length).trim()) return row;
  return {
    ...row,
    text: "Who can help unblock “" + row.text.slice(prefix.length) + "”?",
    work: { ...w, brief: {
      source: "Roadmap · " + w.task,
      reason: "The task was marked blocked. The reason stays in the roadmap.",
      recommendation: "Check the blocker in the roadmap and identify who can help.",
      next: "The task owner can follow up with the person you name.",
      fallback: "The task stays blocked until the owner clears it in Git.",
    } },
  };
}

function prepareRequest(payload: Payload, existing?: Entry): Payload {
  const request = payload.kind === "agent" ? withBlockerContext(payload) : payload;
  if (existing) {
    if (!samePayload(existing, payload) && !samePayload(existing, request))
      throw new InboxError(-32602, "Message ID already used");
    return existing;
  }
  const { work } = request;
  if (request.kind === "agent" && work && needsInput(work.category) && !work.brief)
    throw new InboxError(-32602, "Include work.brief with source, reason, recommendation, next and fallback");
  return request;
}

export async function post(
  sender: Owner,
  {
    messageId,
    contextId,
    text,
    work,
  }: { messageId: string; contextId?: string; text: string; work?: Work },
  fingerprint?: string,
) {
  if (work && work.to !== "Either" && !station.owners.includes(work.to))
    throw new InboxError(-32602, "Unknown recipient");
  if (work?.machineOwner === "Either" ||
      (work?.task && !station.prefixes.includes(work.task.split("-")[0]!)))
    throw new InboxError(-32602, "Invalid owner or task");
  const kind = fingerprint === undefined ? "human" : "agent";
  const id = digest(kind + ":" + sender + ":" + messageId);
  const ref = messages().doc(id);
  const { file, ...fields } = work ?? {};
  const { attachment, bytes } = fileParts(file);
  const payload = {
    sender,
    kind,
    id,
    contextId: contextId ?? (work?.task ? digest("task:" + work.task) : id),
    messageId,
    text,
    ...(work ? { work: fields as Entry["work"] } : {}),
    ...(attachment ? { attachment } : {}),
  } as const;
  if (work?.task && digest("task:" + work.task) !== payload.contextId)
    throw new InboxError(-32602, "Wrong task");
  return station.database().runTransaction(async (tx) => {
    await verifyKey(tx, sender, fingerprint);
    const thread = root().collection("threads").doc(payload.contextId);
    const original = await tx.get(thread);
    if (contextId && !original.exists)
      throw new InboxError(-32602, "Unknown context");


    const inherited = original.get("task");
    const normalized =
      payload.work && inherited
        ? { ...payload, work: { ...payload.work, task: inherited } }
        : payload;
    const existing = (await tx.get(ref)).data() as Entry | undefined;
    const request = prepareRequest(normalized, existing);
    if (existing) return existing;
    const entry: Entry = {
      ...request,
      sequence: await nextSequence(tx),
      createdAt: new Date().toISOString(),
    };
    append(tx, entry);
    if (!original.exists)
      tx.set(
        thread,
        { createdAt: entry.createdAt, task: work?.task ?? null, first: id },
        { merge: true },
      );
    if (work && needsInput(work.category)) tx.create(requests().doc(id), entry);
    if (bytes) writeChunks(tx, ref, bytes);
    return entry;
  });
}
function writeChunks(tx: Transaction, ref: DocumentReference, bytes: Buffer) {
  for (let start = 0; start < bytes.length; start += 750000)
    tx.create(ref.collection("chunks").doc(String(start)), {
      index: start,
      bytes: bytes.subarray(start, start + 750000),
    });
}
export function waitForChange(after: number, signal: AbortSignal) {
  return new Promise<boolean>((resolve, reject) => {
    let unsubscribe = () => {};
    function finish(changed: boolean, error?: Error) {
      clearTimeout(timer);
      signal.removeEventListener("abort", abort);
      unsubscribe();
      if (error) reject(error);
      else resolve(changed);
    }
    const abort = () => finish(false);
    const timer = setTimeout(abort, 24000);
    if (signal.aborted) return abort();
    signal.addEventListener("abort", abort);
    unsubscribe = root().onSnapshot(
      (snapshot) => {
        if (Number(snapshot.get("total") ?? 0) > after) finish(true);
      },
      (error) => finish(false, error),
    );
  });
}
function samePayload(
  existing: Entry,
  payload: Omit<Entry, "sequence" | "createdAt">,
) {
  return isDeepStrictEqual(existing, {
    threadKey: threadKey(existing.contextId, existing.sequence),
    ...payload,
    sequence: existing.sequence,
    createdAt: existing.createdAt,
  });
}
async function verifyKey(tx: Transaction, sender: Owner, fingerprint?: string) {
  if (
    fingerprint !== undefined &&
    (await tx.get(credentials().doc(sender))).get("fingerprint") !== fingerprint
  )
    throw new InboxError(-32000, "Access revoked");
}
