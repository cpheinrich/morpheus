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

it("applies all-admin Google grants by default and limits both editing and injection after narrowing", async () => {
  const s = teamStore();
  const first = await s.write(change);
  expect(first.readers).toBe("*");
  expect(s.policies).toEqual([["user:"+alice,"user:"+bob]]);
  const id=first.id;
  const narrow={...change,id,readers:[alice],fields:change.fields.map(({name,file})=>({name,file}))};
  await expect(s.write({...narrow,readers:[alice,"unknown@example.org"]})).rejects.toThrow(Invalid);
  await expect(s.write({...narrow,readers:[bob]})).rejects.toThrow(Invalid);
  await expect(s.write({...narrow,fields:change.fields})).rejects.toThrow(Invalid);
  const only = await s.write(narrow);
  expect(s.policies.at(-1)).toEqual(["user:"+alice]);
  expect(s.versions).toHaveLength(2);
  const {canUse}=await import("../src/credentials/catalog.js");
  expect(canUse(only,bob)).toBe(false);
  expect(canUse(only,alice)).toBe(true);
  await expect(s.write({op:"delete",id},bob)).rejects.toThrow(Invalid);
  await expect(s.write({...narrow,readers:"*"},bob)).rejects.toThrow(Invalid);
  await s.write({...narrow,readers:"*"});
  expect(s.policies.at(-1)).toEqual(["user:"+alice,"user:"+bob]);
});

it("hides private entries and fails closed outside the approved team",async()=>{
  const s=teamStore();
  await s.write({...change,readers:[alice]});
  const res = await secretsResponse(new Request(origin),{...host,team:{...team,actor:bob}});
  expect((await res.json()).items).toEqual([]);
  await expect(s.write(change,"unknown@example.org")).rejects.toThrow();
  await expect(s.save({...change,readers:"*"})).rejects.toThrow(Invalid);
});

it("reconciles the admin roster without retaining former readers",async()=>{
  const {reconcileRoster}=await import("../src/credentials/team.js");
  const s=teamStore();
  await s.write(change);
  await reconcileRoster(s.store,[bob]);
  expect(s.policies.slice(-2)).toEqual([["user:"+bob],["user:"+bob]]);
});

it.each(["edit","roster"])("retires abandoned rotations before a %s grant",async mode=>{
  const s=teamStore();
  const first=await s.write({...change,readers:mode==="edit"?[alice]:"*"});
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
  const expand=()=>mode==="edit"?s.write({...change,id:first.id,readers:"*",fields:change.fields.map(({name,file})=>({name,file}))})
    :reconcileRoster(s.store,[alice,bob,"third@example.org"]);
  s.fail(":disable");
  await expect(expand()).rejects.toThrow();
  expect(s.policies).toHaveLength(1);
  s.fail("");
  if(mode==="edit"){
    const clock=vi.spyOn(Date,"now").mockReturnValue(Date.now()+91000);
    try {await s.write({op:"retry",id:first.id});} finally {clock.mockRestore()}
  }else await expand();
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
