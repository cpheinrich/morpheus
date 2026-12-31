import { z } from "zod";

export const projectId = z.string().regex(/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/);
export const slug = z.string().regex(/^[a-z][a-z0-9-]{0,39}$/);
const reserved = /^(PATH$|HOME$|SHELL$|ENV$|IFS$|TMPDIR$|BASH|ZDOTDIR$|LD_|DYLD_|NODE_|NPM_|GIT_|PYTHON|RUBY|PERL|JAVA_TOOL_OPTIONS$|CLOUDSDK_(?!AUTH_CREDENTIAL_FILE_OVERRIDE$)|MORPHEUS_)/;
export const key = z.string().regex(/^[A-Z][A-Za-z0-9_]{0,126}$/).refine(name => !reserved.test(name));
// The reserved list above is a denylist, so it only stops the names its author thought of.
// `names` is the checkout's own list: nothing the catalog adds later reaches a child
// until a reviewed change to the pointer names it.
export const managerSchema = z.strictObject({
  provider: z.literal("hq-secrets"), project: projectId, manager: slug, consumer: slug, account: z.union([z.email(), z.literal("active")]).optional(),
  names: z.array(key).min(1).optional(),
});
export type Manager = z.infer<typeof managerSchema>;
const field = z.strictObject({
  name: key, aliases: z.array(key).max(6).optional(), file: z.boolean(), version: z.string().regex(/^[1-9][0-9]{0,18}$/),
});
export const readers = z.union([z.literal("*"), z.array(z.email()).min(1).max(30)]);
export const item = z.strictObject({
  readers: readers.optional(), id: z.uuid(), title: z.string().trim().min(1).max(80),
  projects: z.union([z.literal("*"), z.array(slug).min(1)]),
  fields: z.array(field).min(1).max(12), updated: z.number().int(),
  pending: z.enum(["grant","activate","rotate","delete","restore"]).optional(), deleted: z.number().int().optional(),
});
export type Item = z.infer<typeof item>;
export function namesOf(field: Item["fields"][number]) {
  return [field.name, ...field.aliases ?? []];
}
export const catalog = z.array(item).superRefine((items, ctx) => {
  const names = items.flatMap(i => i.fields.flatMap(namesOf));
  if (new Set(names).size !== names.length || new Set(items.map(i => i.id)).size !== items.length) {
    ctx.addIssue({ code: "custom", message: "Duplicate binding or identifier" });
  }
});
export const week = 7 * 86_400_000;
export const prefix = (manager: string) => "mhs_" + slug.parse(manager) + "_";
export const canUse = (i: Item, account?: string) => !i.readers || !!account && (i.readers === "*" || i.readers.includes(account));
export const applies = (i: Item, project: string) => !i.deleted && i.pending !== "grant" && i.pending !== "activate" && (i.projects === "*" || i.projects.includes(project));

export class MissingResource extends Error {}
// A refusal and an outage call for different responses, so they are different errors.
export class Denied extends Error {
  constructor(readonly status: number) { super("Secret Manager refused the request"); }
}
export class Failed extends Error {
  constructor(readonly status: number) { super("Secret Manager request failed"); }
}

export function googleStore(project: string, manager: string, token: string) {
  const root = "https://secretmanager.googleapis.com/v1/projects/" + projectId.parse(project) + "/secrets";
  const base = prefix(manager);
  async function request(path: string, method = "GET", body?: unknown) {
    const response = await fetch(root + path, {
      method, redirect: "error", cache: "no-store", signal: AbortSignal.timeout(15000),
      headers: { authorization: "Bearer " + token, "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (response.status === 404) throw new MissingResource();
    if (response.status === 401 || response.status === 403) throw new Denied(response.status);
    if (!response.ok) throw new Failed(response.status);
    return response.json();
  }
  async function read() {
    const result = await request("/" + base + "catalog");
    const etag = z.string().min(1).parse(result.etag);
    const items = catalog.parse(JSON.parse(result.annotations?.entries ?? "[]"));
    return { items, etag, until: Number(result.annotations?.until ?? 0) };
  }
  return { read, base, request };
}
export type Store = ReturnType<typeof googleStore>;
