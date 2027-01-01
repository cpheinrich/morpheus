import { retire, setEnabled, applyReaders, authorized, teamSchema, type Team } from "./team.js";
import { isUtf8 } from "node:buffer";
import { z } from "zod";
import { MissingResource, annotations, identify, namesOf, googleStore, item, key, slug, week, type Item, type Store } from "./catalog.js";

import { binding, identifier } from "./naming.js";

const input = z.strictObject({ name: key.optional(), label: z.string().trim().min(1).max(48).optional(), aliases: z.array(key).max(6).optional(), file: z.boolean(), data: z.base64().min(4).max(87384).optional() });
const change = z.discriminatedUnion("op", [
  z.strictObject({ op: z.literal("save"), id: z.uuid().optional(), title: item.shape.title, readers: z.literal("*").optional(),
    projects: item.shape.projects, fields: z.array(input).min(1).max(12) }),
  ...(["delete", "restore", "retry"] as const).map(op => z.strictObject({ op: z.literal(op), id: z.uuid() })),
]);
type Save = Extract<z.infer<typeof change>, { op: "save" }>;
export class Invalid extends Error {}
function check(ok: unknown): asserts ok {
  if (!ok) throw new Invalid();
}

function decode(f: z.infer<typeof input>) {
  if (f.data === undefined) return;
  const bytes = Buffer.from(f.data, "base64");
  check(bytes.length <= 65536 && bytes.length && (f.file || (isUtf8(bytes) && !bytes.includes(0))));
}

async function publish(store: Store, items: Item[], etag: string, locked = false) {
  const metadata = annotations(items);
  check(size(metadata) < 16320);
  const result = await store.request("/" + store.base + "catalog?updateMask=annotations", "PATCH", { etag, annotations: { ...metadata, until: String(locked ? Date.now() + 90000 : 0) } });
  return z.string().min(1).parse(result.etag);
}

function size(meta: ReturnType<typeof annotations>) {
  return Buffer.byteLength(meta.entries) + Buffer.byteLength(meta.display ?? "");
}

// Every accepted entry must still fit after deletion, including one outstanding
// operation. Version numbers are assigned remotely after validation.
function fitsRecovery(items: Item[], changing?: Item) {
  const largest = items.map(i => ({ ...i, deleted: Number.MAX_SAFE_INTEGER,
    updated: Number.MAX_SAFE_INTEGER,
    fields: i.id === changing?.id ? i.fields.map(f => ({ ...f, version: "9".repeat(19) })) : i.fields,
  }));
  return size(annotations(largest)) + 32 < 16320;
}

// Freeze IDs before any reorder, including delete and interrupted-operation recovery.
// A full legacy catalog must still permit recovery. Never advertise temporary IDs.
function prepare(items: Item[]) {
  if (items.every(i => i.keyId)) return items;
  const named = identify(items);
  return fitsRecovery(named) ? named : items;
}

function allocate(v: Save, previous: Item | undefined, items: Item[]) {
  const keyId = previous?.keyId ?? identifier(v.title, new Set(items.map(i => i.keyId!)));
  const used = new Set(items.concat(previous ?? []).flatMap(i => i.fields.flatMap(namesOf)));
  const fields = v.fields.map(f => {
    decode(f);
    const old = previous?.fields.find(a => a.name === f.name);
    check(old ? old.file === f.file : f.data !== undefined);
    check(f.name || (f.label && !f.aliases));
    const name = f.name ?? binding(keyId, f.label!, used);
    return { name, label: old ? old.label : f.label, aliases: old ? old.aliases : f.aliases,
      file: f.file, version: old?.version ?? "1" };
  });
  check(previous?.fields.every(a => fields.some(f => f.name === a.name)) ?? true);
  return { fields, keyId };
}

async function stage(store: Store, v: Save, previous: Item | undefined, items: Item[]) {
  const id = previous?.id ?? crypto.randomUUID();
  const { fields, keyId } = allocate(v, previous, items);
  const next: Item = { id, keyId, readers: v.readers, title: v.title, projects: v.projects, updated: Date.now(), fields };
  try { check(fitsRecovery([...items, next], next)); } catch { throw new Invalid(); }
  const path = store.base + id;
  if (!previous) {
    await store.request("?secretId=" + path, "POST", { replication: { automatic: {} }, ttl: "604800s" });
  }
  for (const [index, f] of v.fields.entries()) {
    if (!f.data) continue;
    const response = await store.request("/" + path + ":addVersion", "POST", { payload: { data: f.data } });
    fields[index]!.version = z.string().regex(/^[1-9]\d*$/).parse(response.name.split("/").pop());
  }
  if (!previous) next.pending = "activate";
  return next;
}

async function finish(store: Store, entry: Item, others: Item[], etag: string, team?: Team) {
  const path = "/" + store.base + entry.id;
  if (entry.pending === "grant" || entry.pending === "activate" || entry.pending === "restore") {
    await applyReaders(store, entry, team);
  }
  if (entry.pending === "activate" || entry.pending === "restore") {
    await store.request(path + "?updateMask=expire_time", "PATCH", {});
    if (entry.deleted) {
      for (const f of entry.fields) await setEnabled(store, path, f.version, true);
    }
    delete entry.deleted;
  } else if (entry.pending !== "grant") {
    await retire(store, path, entry);
    if (entry.deleted) await store.request(path + "?updateMask=expire_time", "PATCH", {
      expireTime: new Date(Math.max(entry.deleted + week, Date.now() + 3600000)).toISOString(),
    });
  }
  delete entry.pending;
  await publish(store, [...others, entry], etag);
}

async function resume(store: Store, entry: Item, others: Item[], lease: string, team?: Team) {
  const expired = (entry.deleted ?? entry.updated) + week <= Date.now();
  if (expired && entry.pending !== "rotate" && entry.pending !== "grant") {
    try {
      await store.request("/" + store.base + entry.id);
    } catch (error) {
      // Never infer expiry from a transient provider failure or a missing version.
      if (!(error instanceof MissingResource)) throw error;
      await publish(store, others, lease);
      return;
    }
    // A recoverable resource may still exist if the initial expiry request failed.
    // Honor the original deadline even if an interrupted restore cleared the TTL.
    if (entry.deleted) entry.pending = "delete";
  }
  await finish(store, entry, others, lease, team);
}

async function saveEntry({store,projects,items,others,etag,cmd,old,team}: {
  store:Store; projects:string[]; items:Item[]; others:Item[]; etag:string; cmd:Save; old?:Item; team?:Team;
}) {
    check((!cmd.id || old) && !old?.deleted);
    check(cmd.projects === "*" || cmd.projects.every(p => projects.includes(p)));
    if (team) cmd.readers = "*";
    if (items.some(i => !i.keyId)) {
      const named = identify(items);
      old = named.find(i => i.id === cmd.id);
      others = named.filter(i => others.some(o => o.id === i.id));
    }
    const lease = await publish(store, items, etag, true);
    let next: Item;
    try {
      next = await stage(store, cmd, old, others);
    } catch (error) {
      await publish(store, items, lease);
      throw error;
    }
    if (old && cmd.fields.some(f => f.data)) next.pending = "rotate";
    const rev = await publish(store, [...others, next], lease, !!next.pending);
    if (next.pending) await finish(store, next, others, rev, team);
}

export async function update(store: Store, projects: string[], revision: string, raw: unknown, context?: Team) {
  const team = context ? teamSchema.parse(context) : undefined;
  const { etag, items: stored, until } = await store.read();
  const items = prepare(stored);
  check(etag === revision && until <= Date.now());
  const parsed = change.safeParse(raw);
  check(parsed.success);
  const cmd = parsed.data;
  const old = items.find(i => i.id === cmd.id);
  check(authorized(team, old, cmd.op === "save" ? cmd.readers : undefined));
  const others = items.filter(i => i !== old && !(i.deleted && i.deleted + week <= Date.now() && !i.pending));
  if (cmd.op === "retry") {
    check(old?.pending);
    return resume(store, old, others, await publish(store, items, etag, true), team);
  }
  check(!items.some(i => i.pending));
  if (cmd.op === "save") {
    return saveEntry({store, projects, items, others, etag, cmd, old, team});
  }
  check(old);
  if (cmd.op === "delete") {
    check(!old.deleted);
    old.deleted = Date.now();
  } else check(old.deleted && old.deleted + week > Date.now());
  old.pending = cmd.op;
  const rev = await publish(store, [...others, old], etag, true);
  await finish(store, old, others, rev, team);
}

export type Host = {
  team?: Team; origin: string; project: string; manager: string; projects: string[];
  authorize: (request: Request) => Promise<boolean>;
  token: () => Promise<string>;
};

function validRequest(request: Request, origin: string) {
  if (request.method === "GET") return true;
  return request.method === "POST" && request.headers.get("origin") === origin &&
    request.headers.get("content-type") === "application/json";
}

// The host resolves authenticated membership and the deployment configuration.
// No project, manager, resource path or Google token comes from the browser.
export async function secretsResponse(request: Request, host: Host) {
  const send = (status: number, body: unknown = {}) => Response.json(body, {
    status, headers: { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" },
  });
  try {
    const write = request.method === "POST";
    if (!validRequest(request, host.origin)) return send(403);
    if (!await host.authorize(request)) return send(403);
    const team = host.team ? teamSchema.parse(host.team) : undefined;
    const projects = z.array(slug).min(1).parse(host.projects);
    const store = googleStore(host.project, host.manager, await host.token());
    if (write) {
      const body = await request.text();
      if (body.length > 1100000) return send(413);
      const { revision, change } = JSON.parse(body);
      await update(store, projects, revision, change, team);
    }
    const { etag, items } = await store.read();
    return send(200, { team, projects, revision: etag, items: visibleItems(items, team) });
  } catch (error) {
    return send(error instanceof Invalid ? 409 : 503);
  }
}

function visibleItems(items: Item[], team?: Team) {
  return prepare(items).filter(i => authorized(team, i, undefined) &&
    (i.pending || !i.deleted || i.deleted + week > Date.now()));
}
