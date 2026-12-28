import { z } from "zod";
import { type Item, type Store } from "./catalog.js";

export const teamSchema = z.strictObject({
  actor: z.email(), admins: z.array(z.email()).min(1).max(30),
}).refine(({actor, admins}) => admins.includes(actor) && admins.every(a => a === a.toLowerCase()));
export type Team = z.infer<typeof teamSchema>;

// Each resource in this namespace is managed exclusively by this service.
// Keep the inherited, prefix-scoped writer role separate from direct reader grants.
async function grant(store: Store, name: string, role: string, emails: string[]) {
  const path = "/" + store.base + name;
  const policy = await store.request(path + ":getIamPolicy?options.requestedPolicyVersion=3");
  if (policy.bindings?.some((binding: { role:string; condition?:unknown }) => binding.role !== role || binding.condition)) {
    throw new Error("Unexpected resource grants. Reconcile before changing access.");
  }
  const members = [...new Set(emails)].sort().map(email => "user:" + z.email().parse(email));
  await store.request(path + ":setIamPolicy", "POST", {
    policy: { version: 3, etag: z.string().min(1).parse(policy.etag), bindings: members.length ? [{role, members}] : [] },
    updateMask: "bindings,etag",
  });
}

export async function applyReaders(store: Store, entry: Item, team?: Team) {
  if (!entry.readers && !team) return;
  if (!team || entry.readers !== "*") throw new Error("Wrong manager mode");
  // Google grants apply to every enabled version, including interrupted writes.
  await retire(store, "/" + store.base + entry.id, entry);
  await grant(store, entry.id, "roles/secretmanager.secretAccessor", team.admins);
}

// Run with the HQ editor offline on initial enrollment and whenever the roster changes.
export async function reconcileRoster(store: Store, admins: string[]) {
  const team = teamSchema.parse({ actor: admins[0], admins });
  const { items, until } = await store.read();
  if (until > Date.now() || items.some(i => i.pending)) throw new Error("Finish pending changes first");
  for (const item of items) {
    if (item.deleted && item.deleted + 7 * 86400000 <= Date.now()) continue;
    await applyReaders(store, item, team);
  }
  await grant(store, "catalog", "roles/secretmanager.viewer", team.admins);
}

export function authorized(team: Team | undefined, old: Item | undefined, requested: unknown) {
  // Never widen an older selected-reader entry on edit or recovery.
  const expected = team ? "*" : undefined;
  if (old && old.readers !== expected) return false;
  return requested === undefined || requested === expected;
}

export async function setEnabled(store: Store, path: string, version: string, enabled: boolean) {
  const target = path + "/versions/" + version;
  const { state, etag } = await store.request(target);
  if (state === (enabled ? "ENABLED" : "DISABLED")) return;
  await store.request(target + (enabled ? ":enable" : ":disable"), "POST", { etag });
}

export async function retire(store: Store, path: string, entry: Item) {
    // Include superseded and abandoned staged versions in deletion.
    const keep = new Set(entry.deleted ? [] : entry.fields.map(f => f.version));
    let token = "";
    do {
      const page = await store.request(path + "/versions?pageSize=100&pageToken=" + encodeURIComponent(token));
      for (const v of page.versions ?? []) {
        const version = v.name.split("/").pop();
        if (!keep.has(version) && v.state === "ENABLED") await setEnabled(store, path, version, false);
      }
      token = page.nextPageToken ?? "";
    } while (token);
}

