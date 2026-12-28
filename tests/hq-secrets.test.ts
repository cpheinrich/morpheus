import { expect, it, vi, afterEach } from "vitest";
import { applies, googleStore, key, week, type Item } from "../src/credentials/catalog.js";
import { secretsResponse, update, Invalid } from "../src/credentials/server.js";
import { loadFields } from "../src/credentials/managed.js";

const origin = "https://example.test";
const host = { origin, project: "sample-project", manager: "demo", projects: ["alpha", "beta"],
  authorize: async () => true, token: async () => "synthetic" };
const field = { name: "SAMPLE_KEY", file: false, data: "YWJj" };
const change = { op: "save", title: "Test", projects: ["alpha"], fields: [field, { name: "CERT", file: true, data: "AP8=" }] };
const post = (body: unknown, from = origin) => new Request(origin, { method: "POST", headers: {
  origin: from, "content-type": "application/json",
}, body: JSON.stringify(body) });

afterEach(() => { vi.unstubAllGlobals(); });

function mockStore() {
  const versions: { data: string; state: string; name: string }[] = [];
  let metadata = { annotations: {}, etag: "1" };
  let expires: string | undefined;
  let fail = "";
  const request = vi.fn(async (url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body ?? "{}"));
    if (fail && url.includes(fail)) return new Response("sensitive diagnostic", { status: 500 });
    if (url.includes("catalog?")) {
      if (metadata.etag !== body.etag) return new Response(null, { status: 409 });
      metadata = { annotations: body.annotations, etag: String(Number(metadata.etag) + 1) };
    }
    if (url.includes("catalog")) return Response.json(metadata);
    if (url.includes("expire_time")) expires = body.expireTime;
    if (url.endsWith(":addVersion")) {
      const name = "versions/" + (versions.length + 1);
      versions.push({ name, data: body.payload.data, state: "ENABLED" });
      return Response.json({ name });
    }
    if (url.includes("/versions?")) return Response.json({ versions });
    const match = url.match(/versions\/(\d+)(:\w+)?$/);
    if (!match) return Response.json({});
    const v = versions[Number(match[1]) - 1]!;
    if (match[2] === ":enable") v.state = "ENABLED";
    if (match[2] === ":disable") v.state = "DISABLED";
    if (match[2] === ":access" && v.state !== "ENABLED") return new Response(null, { status: 403 });
    return Response.json({ state: v.state, payload: { data: v.data } });
  });
  vi.stubGlobal("fetch", request);
  const store = googleStore(host.project, host.manager, "synthetic");
  async function save(command: unknown) {
    await update(store, host.projects, metadata.etag, command);
    return (await store.read()).items[0]!;
  }
  return { store, save, versions, request, expires: () => expires, fail: (s: string) => { fail = s; } };
}

it("denies unverified membership and foreign origins before requesting a writer token", async () => {
  const token = vi.fn(host.token);
  expect((await secretsResponse(post({}, "https://other.test"), { ...host, token })).status).toBe(403);
  expect((await secretsResponse(new Request(origin), { ...host, token, authorize: async () => false })).status).toBe(403);
  expect(token).not.toHaveBeenCalled();
});

it("returns metadata only, and never returns provider diagnostics", async () => {
  const s = mockStore();
  const r = await secretsResponse(post({ revision: "1", change }), host);
  expect(r.status).toBe(200);
  expect(r.headers.get("cache-control")).toBe("private, no-store");
  expect((await r.json()).items[0].fields).toEqual([
    { name: "SAMPLE_KEY", file: false, version: "1" }, { name: "CERT", file: true, version: "2" },
  ]);
  expect(s.request.mock.calls.some(([url]) => url.includes(":access"))).toBe(false);
  s.fail("catalog");
  const failure = await secretsResponse(new Request(origin), host);
  expect(failure.status).toBe(503);
  expect(await failure.text()).toBe("{}");
});

it("supports pinned values, exact files, selective rotation, scope, delete and restore", async () => {
  const s = mockStore();
  const saved = await s.save(change);
  const id = saved.id;
  expect(applies(saved, "beta")).toBe(false);
  expect(applies(saved, "alpha")).toBe(true);
  expect(await loadFields(s.store, [saved])).toEqual([
    { entry: "SAMPLE_KEY", data: Buffer.from("abc") }, { entry: {file:"CERT"}, data: Buffer.from([0,255]) },
  ]);
  const rotated = await s.save({ ...change, id, projects: "*",
    fields: [{ ...field, data:"eHl6" }, { name: "CERT", file:true }] });
  expect(applies(rotated, "beta")).toBe(true);
  expect(s.versions.map(v => v.state)).toEqual(["DISABLED","ENABLED","ENABLED"]);
  expect((await loadFields(s.store, [rotated]))[0]?.data.toString()).toBe("xyz");
  const removed = await s.save({ op: "delete", id });
  expect(applies(removed, "alpha")).toBe(false);
  expect(Date.parse(s.expires()!)).toBe(removed.deleted! + week);
  await expect(loadFields(s.store, [rotated])).rejects.toThrow();
  const restored = await s.save({ op: "restore", id });
  expect(s.expires()).toBeUndefined();
  expect(applies(restored, "alpha")).toBe(true);
  expect(s.versions.map(v => v.state)).toEqual(["DISABLED","ENABLED","ENABLED"]);
});

it("keeps a failed deletion invisible until cleanup can resume", async () => {
  const s = mockStore();
  const {id} = await s.save(change);
  s.fail(":disable");
  await expect(s.save({op:"delete", id})).rejects.toThrow();
  const state = await s.store.read();
  expect(state.items[0]?.pending).toBe("delete");
  expect(applies(state.items[0]!, "alpha")).toBe(false);
  s.fail("");
  await expect(s.save({op:"retry",id})).rejects.toThrow(Invalid);
  const clock = vi.spyOn(Date,"now").mockReturnValue(state.until + 1);
  try { expect((await s.save({op:"retry",id})).pending).toBeUndefined(); }
  finally { clock.mockRestore(); }
});

it("rejects stale writes, unknown projects, reserved names, invalid bytes and duplicates", async () => {
  const s = mockStore();
  await expect(update(s.store,host.projects,"0",change)).rejects.toThrow(Invalid);
  await expect(s.save({...change,projects:["foreign"]})).rejects.toThrow(Invalid);
  for (const name of ["PATH","DYLD_INSERT_LIBRARIES","NODE_OPTIONS","HOME","GIT_CONFIG","../A"]) expect(key.safeParse(name).success).toBe(false);
  for (const data of ["","AA==","/w==",Buffer.alloc(65537,65).toString("base64")]) {
    await expect(s.save({...change, fields:[{...field,data}]})).rejects.toThrow(Invalid);
  }
  expect(s.versions).toHaveLength(0);
  const saved: Item = await s.save({...change, fields:[{...field,data:Buffer.alloc(65536,65).toString("base64")}]});
  expect(saved.fields[0]?.name).toBe("SAMPLE_KEY");
  await expect(s.save(change)).rejects.toThrow(Invalid);
  expect(s.versions).toHaveLength(1);
});

it("retains shared file names together across edits and reserves their names", async () => {
  const s = mockStore();
  const file = {name:"KEY_FILE", file:true, data:"YWJj"};
  const entry = await s.save({...change, fields:[{...file, aliases:["FILE_ALIAS"]}]});
  const edited = await s.save({...change, id:entry.id, fields:[file]});
  expect((await loadFields(s.store, [edited]))[0]?.aliases).toEqual(["FILE_ALIAS"]);
  await expect(s.save({...change, fields:[{...file, name:"FILE_ALIAS"}]})).rejects.toThrow(Invalid);
});

it.each(["activate","delete","restore"] as const)("recovers an expired %s only after confirming absence", async pending => {
  const id = crypto.randomUUID();
  const updated = Date.now() - week - 10;
  const entry = { id, title: "Old", fields: [{ name:"OLD",file:false,version:"1" }], projects:"*",updated,
    deleted:pending === "activate" ? undefined : updated, pending };
  let etag = 0;
  let items = [entry];
  let status = 503;
  const request = vi.fn(async (url:string, init:RequestInit) => {
    if (!url.includes("catalog")) return new Response(null,{status});
    if (init.body) {
      items = JSON.parse(JSON.parse(String(init.body)).annotations.entries);
      etag++;
    }
    return Response.json({ etag:String(etag),annotations:{entries:JSON.stringify(items)} });
  });
  vi.stubGlobal("fetch",request);
  const store = googleStore(host.project,host.manager,"test");
  const retry = () => update(store,host.projects,String(etag),{op:"retry",id});
  await expect(retry()).rejects.toThrow();
  expect(items).toEqual([entry]);
  status = 404;
  await retry();
  expect(items).toEqual([]);
});

it("schedules a valid short expiry if the original deadline passed before disabling", async () => {
  const s = mockStore();
  const {id} = await s.save(change);
  s.fail(":disable");
  await expect(s.save({op:"delete",id})).rejects.toThrow();
  s.fail("");
  const now = Date.now() + week + 1;
  const clock = vi.spyOn(Date,"now").mockReturnValue(now);
  try {
    const removed = await s.save({op:"retry",id});
    expect(removed.pending).toBeUndefined();
    expect(Date.parse(s.expires()!)).toBe(now + 3600000);
    expect(s.versions.map(v=>v.state)).toEqual(["DISABLED","DISABLED"]);
  } finally { clock.mockRestore(); }
});

it("can delete and restore every entry when no further saves fit", async () => {
  const s = mockStore();
  const ids:string[] = [];
  for (let n=0;n<120;n++) {
    try {
      const {items,etag}=await s.store.read();
      await update(s.store,host.projects,etag,{...change,title:"K",projects:"*",fields:[{...field,name:"V"+n}]});
      ids.push((await s.store.read()).items[items.length]!.id);
    } catch (error) { expect(error).toBeInstanceOf(Invalid); break; }
  }
  expect(ids.length).toBeGreaterThan(60);
  expect(ids.length).toBeLessThan(120);
  for (const id of ids) await s.save({op:"delete",id});
  expect((await s.store.read()).items.filter(i=>!i.deleted)).toEqual([]);
  for (const id of ids) await s.save({op:"restore",id});
  expect((await s.store.read()).items.map(i=>i.id)).toEqual(ids);
}, 20000);

const alice = "alice@example.org";
const bob = "bob@example.org";
const team = { actor: alice, admins: [alice, bob] };

function teamStore() {
  const s = mockStore();
  const policies:string[][] = [];
  const request = s.store.request.bind(s.store);
  s.store.request = async (path, method, body) => {
    if (path.includes(":getIamPolicy")) return {etag:"policy-etag"};
    if (path.endsWith(":setIamPolicy")) {
      const {policy} = body as {policy:{etag:string;bindings:{members:string[]}[]}};
      expect(policy.etag).toBe("policy-etag");
      policies.push(policy.bindings[0]?.members ?? []);
      return {};
    }
    return request(path,method,body);
  };
  async function write(value:unknown, actor=alice) {
    const {etag}=await s.store.read();
    await update(s.store,host.projects,etag,value,{...team,actor});
    return (await s.store.read()).items[0]!;
  }
  return {...s,policies,write};
}

it("shares with all enrolled admins and rejects narrower or foreign grants",async()=>{
  const s=teamStore();
  const first=await s.write(change);
  expect(first.readers).toBe("*");
  expect(s.policies).toEqual([["user:"+alice,"user:"+bob]]);
  for(const readers of [[alice],[bob],[alice,bob],["unknown@example.org"]]){
    await expect(s.write({...change,readers})).rejects.toThrow(Invalid);
    await expect(s.write({...change,id:first.id,readers})).rejects.toThrow(Invalid);
  }
  await expect(s.write(change,"unknown@example.org")).rejects.toThrow();
  await expect(s.save({...change,readers:"*"})).rejects.toThrow(Invalid);
  expect(s.versions).toHaveLength(2);
  expect((await s.write({...change,id:first.id},"bob@example.org")).readers).toBe("*");
});

it("never widens an older restricted entry on save or reconciliation",async()=>{
  const {authorized,applyReaders}=await import("../src/credentials/team.js");
  const s=teamStore();
  const entry={...await s.write(change),readers:[alice]};
  expect(authorized(team,entry,undefined)).toBe(false);
  await expect(applyReaders(s.store,entry,team)).rejects.toThrow("Wrong manager mode");
  expect(s.policies).toHaveLength(1);
});

it("reconciles the admin roster without retaining former readers",async()=>{
  const {reconcileRoster}=await import("../src/credentials/team.js");
  const s=teamStore();
  await s.write(change);
  await reconcileRoster(s.store,[bob]);
  expect(s.policies.slice(-2)).toEqual([["user:"+bob],["user:"+bob]]);
});

it("retires abandoned rotations before roster grants",async()=>{
  const s=teamStore();
  const first=await s.write(change);
  const request=s.store.request;
  let adds=0;
  s.store.request=async (path,method,body)=>{
    if(path.endsWith(":addVersion") && ++adds===2) throw new Error("interrupted");
    if(path.endsWith(":setIamPolicy")) expect(s.versions.map(v=>v.state)).toEqual(["ENABLED","ENABLED","DISABLED"]);
    return request(path,method,body);
  };
  await expect(s.write({...change,id:first.id})).rejects.toThrow("interrupted");
  expect(s.versions[2]?.state).toBe("ENABLED");
  const { reconcileRoster }=await import("../src/credentials/team.js");
  const expand=()=>reconcileRoster(s.store,[alice,bob,"third@example.org"]);
  s.fail(":disable");
  await expect(expand()).rejects.toThrow();
  expect(s.policies).toHaveLength(1);
  s.fail("");
  await expand();
  expect(s.policies[1]).toContain("user:"+bob);
});

it("pins the operator account and never fetches hidden or pending team values", async()=>{
  const spawnSync=vi.fn(()=>({status:0,stdout:"fake-token"}));
  vi.doMock("node:child_process",()=>({spawnSync}));
  vi.resetModules();
  const output=vi.spyOn(console,"log").mockImplementation(()=>{});
  const errors=vi.spyOn(console,"error").mockImplementation(()=>{});
  try {
    const {managedCredentials}=await import("../src/credentials/managed.js");
    const ids=[crypto.randomUUID(),crypto.randomUUID(),crypto.randomUUID()];
    const items=ids.map((id,index)=>({id,title:"Demo",updated:1,projects:"*",
      fields:[{name:"VAR"+index,file:false,version:"1"}],
      readers:index===1?[bob]:"*",pending:index===2?"grant":undefined}));
    const accessed:string[]=[];
    vi.stubGlobal("fetch",async (url:string)=>{
      if(url.endsWith("catalog"))return Response.json({etag:"a",annotations:{entries:JSON.stringify(items)}});
      accessed.push(url);
      return Response.json({payload:{data:"YWJj"}});
    });
    const config={provider:"hq-secrets",project:"demo-example",manager:"demo",consumer:"app"};
    expect(await managedCredentials(config,"doctor",[],".")).toBe(1);
    expect(accessed).toEqual([]);
    expect(await managedCredentials({...config,account:alice},"doctor",[],".")).toBe(0);
    expect(spawnSync).toHaveBeenLastCalledWith("gcloud",["auth","print-access-token","--account="+alice,"--quiet","--no-log-http","--verbosity=error"],expect.anything());
    const expected=["https://secretmanager.googleapis.com/v1/projects/demo-example/secrets/mhs_demo_"+ids[0]+"/versions/1:access"];
    expect(accessed).toEqual(expected);
    accessed.length=0;
    spawnSync.mockReturnValueOnce({status:0,stdout:alice+"\n"});
    expect(await managedCredentials({...config,account:"active"},"doctor",[],".")).toBe(0);
    expect(spawnSync).toHaveBeenLastCalledWith("gcloud",["auth","print-access-token","--account="+alice,"--quiet","--no-log-http","--verbosity=error"],expect.anything());
    expect(accessed).toEqual(expected);
    spawnSync.mockReturnValueOnce({status:0,stdout:""});
    expect(await managedCredentials({...config,account:"active"},"doctor",[],".")).toBe(1);
    expect(accessed).toEqual(expected);
  } finally {
    output.mockRestore(); errors.mockRestore(); vi.doUnmock("node:child_process"); vi.resetModules();
  }
});

// A fake gcloud, Secret Manager and child process for the CLI reader. `child()` is the
// environment the trusted command would have received.
async function reader(run: (h: {
  managedCredentials: typeof import("../src/credentials/managed.js").managedCredentials;
  spawnSync: ReturnType<typeof vi.fn>; spawn: ReturnType<typeof vi.fn>; accessed: string[];
  logs: () => string[]; errors: () => string[]; child: () => NodeJS.ProcessEnv | undefined;
  google: (answer: (url: string) => Response | undefined) => void;
}) => Promise<void>, items: unknown[] = []) {
  const { EventEmitter } = await import("node:events");
  let env: NodeJS.ProcessEnv | undefined;
  const spawnSync = vi.fn((_command: string, args: string[]): unknown => ({ status: 0, stdout: args.includes("list") ? alice + "\n" : "fake-token" }));
  const spawn = vi.fn((_command: string, _args: string[], options: { env: NodeJS.ProcessEnv }) => {
    env = options.env;
    const child = Object.assign(new EventEmitter(), { kill() {} });
    queueMicrotask(() => child.emit("exit", 0));
    return child;
  });
  vi.doMock("node:child_process", () => ({ spawnSync, spawn }));
  vi.resetModules();
  const log = vi.spyOn(console, "log").mockImplementation(() => {});
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  const accessed: string[] = [];
  let answer: (url: string) => Response | undefined = () => undefined;
  vi.stubGlobal("fetch", async (url: string) => {
    const custom = answer(url);
    if (custom) return custom;
    if (url.endsWith("catalog")) return Response.json({ etag: "a", annotations: { entries: JSON.stringify(items) } });
    accessed.push(url.split("mhs_demo_")[1]!);
    // Each version returns its own address, so a test can pin which value reached which name.
    return Response.json({ payload: { data: Buffer.from(url.split("mhs_demo_")[1]!.replace(":access", "")).toString("base64") } });
  });
  try {
    const { managedCredentials } = await import("../src/credentials/managed.js");
    await run({ managedCredentials, spawnSync, spawn, accessed, child: () => env,
      logs: () => log.mock.calls.map(call => String(call[0])), errors: () => error.mock.calls.map(call => String(call[0])),
      google: next => { answer = next; } });
  } finally {
    log.mockRestore(); error.mockRestore(); vi.doUnmock("node:child_process"); vi.resetModules();
  }
}

const pointer = { provider: "hq-secrets", project: "demo-example", manager: "demo", consumer: "app", account: alice };
const groups = () => {
  const ids = [crypto.randomUUID(), crypto.randomUUID(), crypto.randomUUID()];
  const items = [
    { id: ids[0], title: "Aliased", updated: 1, projects: "*", readers: "*", fields: [{ name: "VAR0", aliases: ["ALIAS0"], file: false, version: "1" }] },
    { id: ids[1], title: "Mixed", updated: 1, projects: "*", readers: "*", fields: [{ name: "VAR1", file: false, version: "2" }, { name: "HTTPS_PROXY", file: false, version: "3" }] },
    { id: ids[2], title: "Undeclared file", updated: 1, projects: "*", readers: "*", fields: [{ name: "SSL_CERT_FILE", file: true, version: "1" }] },
  ];
  return { ids, items };
};

it("delivers only the names the pointer declares and never fetches the rest", async () => {
  const { ids, items } = groups();
  const names = ["ALIAS0", "VAR1"];
  const inherited = { HTTPS_PROXY: process.env.HTTPS_PROXY, KEPT: process.env.KEPT };
  process.env.HTTPS_PROXY = "inherited";
  process.env.KEPT = "kept";
  try {
    await reader(async h => {
      expect(await h.managedCredentials({ ...pointer, names }, "list", [], ".")).toBe(0);
      expect(h.logs()).toEqual(["ALIAS0", "VAR1"]);
      expect(h.accessed).toEqual([]);

      expect(await h.managedCredentials({ ...pointer, names }, "doctor", [], ".")).toBe(0);
      expect(h.logs().slice(2)).toEqual(["Verified 2 HQ fields for app.", "Not declared here, so not loaded: HTTPS_PROXY, SSL_CERT_FILE."]);
      const fetched = [ids[0] + "/versions/1:access", ids[1] + "/versions/2:access"];
      expect(h.accessed).toEqual(fetched);

      expect(await h.managedCredentials({ ...pointer, names }, "run", ["--", "node", "-v"], ".")).toBe(0);
      expect(h.spawn).toHaveBeenLastCalledWith("node", ["-v"], expect.anything());
      expect(h.accessed).toEqual([...fetched, ...fetched]);
      const env = h.child()!;
      expect(env.ALIAS0).toBe(ids[0] + "/versions/1");
      expect(env.VAR1).toBe(ids[1] + "/versions/2");
      // Neither the catalog's value nor the inherited one survives for an undeclared catalog name.
      expect("VAR0" in env || "HTTPS_PROXY" in env || "SSL_CERT_FILE" in env).toBe(false);
      expect(env.KEPT).toBe("kept");
      expect(h.errors()).toEqual([]);
    }, items);
  } finally {
    for (const [name, value] of Object.entries(inherited)) {
      if (value === undefined) delete process.env[name]; else process.env[name] = value;
    }
  }
});

it("delivers every catalog name when the pointer declares none", async () => {
  const { ids, items } = groups();
  await reader(async h => {
    expect(await h.managedCredentials(pointer, "run", ["--", "node", "-v"], ".")).toBe(0);
    const env = h.child()!;
    expect([env.VAR0, env.ALIAS0, env.VAR1, env.HTTPS_PROXY]).toEqual(
      [ids[0] + "/versions/1", ids[0] + "/versions/1", ids[1] + "/versions/2", ids[1] + "/versions/3"]);
    expect(env.SSL_CERT_FILE).toMatch(/morpheus-secrets-[^/]+\/SSL_CERT_FILE$/);
  }, items);
});

it("fails a check on a declared name the catalog lacks, and still runs the command", async () => {
  const { ids, items } = groups();
  const names = ["VAR0", "ABSENT", "ALSO_ABSENT"];
  const missing = "Declared here but not in the catalog for app: ABSENT, ALSO_ABSENT.";
  const before = process.env.ABSENT;
  process.env.ABSENT = "inherited-stale";
  await reader(async h => {
    expect(await h.managedCredentials({ ...pointer, names }, "doctor", [], ".")).toBe(1);
    expect(h.errors()).toEqual([missing + " Add them in HQ or remove them from the pointer."]);
    expect(h.accessed).toEqual([]);
    expect(await h.managedCredentials({ ...pointer, names }, "run", ["--", "node", "-v"], ".")).toBe(0);
    expect(h.errors().slice(1)).toEqual([missing]);
    expect(h.child()!.VAR0).toBe(ids[0] + "/versions/1");
    expect("ALIAS0" in h.child()!).toBe(false);
    // A declared name is HQ's to supply. An inherited value must not stand in for a missing one.
    expect("ABSENT" in h.child()!).toBe(false);
  }, items).finally(() => { if (before === undefined) delete process.env.ABSENT; else process.env.ABSENT = before; });
});

it("delivers one field under each of its declared names", async () => {
  const { ids, items } = groups();
  await reader(async h => {
    const config = { ...pointer, names: ["ALIAS0", "VAR0"] };
    expect(await h.managedCredentials(config, "list", [], ".")).toBe(0);
    expect(h.logs()).toEqual(["VAR0\nALIAS0"]);
    expect(await h.managedCredentials(config, "run", ["--", "node", "-v"], ".")).toBe(0);
    expect([h.child()!.VAR0, h.child()!.ALIAS0]).toEqual([ids[0] + "/versions/1", ids[0] + "/versions/1"]);
    expect(h.accessed).toEqual([ids[0] + "/versions/1:access"]);
  }, items);
});

it("refuses stray arguments before asking Google for anything", async () => {
  await reader(async h => {
    const usage = "Manage entries in HQ. Use list, doctor or run -- <trusted-command>.";
    expect(await h.managedCredentials(pointer, "list", ["extra"], ".")).toBe(1);
    expect(await h.managedCredentials(pointer, "run", ["node"], ".")).toBe(1);
    expect(await h.managedCredentials(pointer, "set", [], ".")).toBe(1);
    expect(h.errors()).toEqual([usage, usage, usage]);
    expect(h.spawnSync).not.toHaveBeenCalled();
  });
});

const catalogName = "the catalog mhs_demo_catalog in demo-example";
const denial = ", or the pointer names something that does not exist. This is an access denial, not an outage. Do not use github-fallback for it.";
const notOutage = " This is not an outage. Do not use github-fallback for it.";
const answered = (status: number, what: string) => "Secret Manager answered HTTP " + status + " for " + what + ". Run again if HQ just saved a change. Otherwise this may be an outage.";
const refused = (status: number, what: string) => "Secret Manager refused " + what + " with HTTP " + status + ". Its pinned version may be disabled or removed. Run again if HQ just saved a change." + notOutage;
const versionOf = (url: string) => url.includes("/versions/");
type Harness = Parameters<Parameters<typeof reader>[0]>[0];
it.each<[string, (h: Harness) => void, string, unknown?]>([
  ["a missing gcloud", h => h.spawnSync.mockReturnValue({ error: { code: "ENOENT" }, status: null }),
    "gcloud is not installed here. HQ secrets are read with a Google identity. Install the Google Cloud CLI."],
  ["no active account", h => h.spawnSync.mockReturnValue({ status: 0, stdout: "\n" }),
    "gcloud has no active account here. Sign in with the enrolled Google identity.", { ...pointer, account: "active" }],
  ["an expired login", h => h.spawnSync.mockReturnValue({ status: 1, stdout: "" }),
    "gcloud could not issue a token for " + alice + ". Its login may have expired, or Google could not be reached."],
  ["an empty token", h => h.spawnSync.mockReturnValue({ status: 0, stdout: "\n" }),
    "gcloud returned no token for " + alice + ". Sign in again."],
  ["an unreadable account list", h => h.spawnSync.mockReturnValue({ status: 1, stdout: "" }),
    "gcloud could not list its accounts. Check the Google Cloud CLI installation.", { ...pointer, account: "active" }],
  ["a shared manager read without an account", () => {},
    "This manager shares entries by Google account. Add account to the pointer.", { ...pointer, account: undefined }],
  ["a login Google no longer accepts", h => h.google(() => new Response("sensitive diagnostic", { status: 401 })),
    "Google did not accept the login of " + alice + " for " + catalogName + ". Sign in again." + notOutage],
  ["a refused catalog", h => h.google(() => new Response("sensitive diagnostic", { status: 403 })),
    alice + " may not read " + catalogName + denial],
  ["an absent catalog", h => h.google(() => new Response(null, { status: 404 })),
    "Not found: " + catalogName + ". Check the pointer, or run again if HQ just saved a change."],
  ["a provider error", h => h.google(() => new Response("sensitive diagnostic", { status: 500 })),
    answered(500, catalogName)],
  ["a throttled provider", h => h.google(() => new Response(null, { status: 429 })), answered(429, catalogName)],
  ["a provider timeout", h => h.google(() => new Response(null, { status: 408 })), answered(408, catalogName)],
  ["a refusal just below the server range", h => h.google(() => new Response(null, { status: 499 })), refused(499, catalogName)],
  ["no answer", h => h.google(() => { throw new TypeError("fetch failed"); }),
    "Secret Manager did not answer for " + catalogName + ". This may be an outage."],
  ["an unreadable catalog", h => h.google(url => versionOf(url) ? undefined : Response.json({ etag: "a", annotations: { entries: "{" } })),
    "Could not parse " + catalogName + ". Update Morpheus."],
  ["a refused field", h => h.google(url => versionOf(url) ? new Response(null, { status: 403 }) : undefined),
    alice + " may not read VAR0" + denial],
  ["a disabled field", h => h.google(url => versionOf(url) ? new Response(null, { status: 400 }) : undefined),
    refused(400, "VAR0")],
  ["a value its format does not allow", h => h.google(url => versionOf(url) ? Response.json({ payload: { data: "AA==" } }) : undefined),
    "VAR0 holds bytes its format does not allow. Save it again in HQ."],
  ["a concurrent change", h => { let reads = 0; h.google(url => versionOf(url) ? undefined :
    Response.json({ etag: "revision-" + ++reads, annotations: { entries: JSON.stringify(groups().items.slice(0, 0)) } })); },
    "The catalog changed while it was being read. Run again."],
  ["an invalid pointer", () => {},
    "The HQ secrets pointer is not valid. It takes provider, project, manager, consumer, and optionally account and names. Check names.", { ...pointer, names: ["PATH"] }],
  ["a pointer key it does not know", () => {},
    "The HQ secrets pointer is not valid. It takes provider, project, manager, consumer, and optionally account and names. Check an unrecognised key.", { ...pointer, extra: 1 }],
  ["a command that cannot start", h => h.spawn.mockImplementation(() => { throw new Error("spawn ENOENT"); }),
    "Could not run the trusted command or clean up temporary credentials."],
  ["a response it does not recognise", h => h.google(url => versionOf(url) ? Response.json({}) : undefined),
    "HQ credentials unavailable for a reason this CLI does not name. Check Google login, manager configuration and access."],
])("names %s as the cause and prints no provider text", async (_case, arrange, message, config = pointer) => {
  await reader(async h => {
    arrange(h);
    expect(await h.managedCredentials(config, "run", ["--", "node", "-v"], ".")).toBe(1);
    expect(h.errors()).toEqual([message]);
    expect(h.child()).toBeUndefined();
  }, groups().items.slice(0, 1));
});
