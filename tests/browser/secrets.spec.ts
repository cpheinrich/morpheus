import { test, expect } from "@playwright/test";
import { build } from "vite";
import { secretsResponse } from "../../src/credentials/server.js";
import { loadFields } from "../../src/credentials/managed.js";
import { googleStore } from "../../src/credentials/catalog.js";

const origin = "https://hq.example.test";
const host = {origin, project:"sample-project", manager:"sample", projects:["demo"],
  team:{actor:"a@example.org",admins:["a@example.org","b@example.org"]},
  authorize:async()=>true, token:async()=>"synthetic"};

function provider() {
  let metadata = {etag:"1",annotations:{}};
  const versions: string[] = [];
  return async (url: unknown, init?: RequestInit) => {
    const path = String(url);
    const body = JSON.parse(String(init?.body ?? "{}"));
    if (path.includes("catalog?")) {
      expect(body.etag).toBe(metadata.etag);
      metadata = {etag:String(Number(metadata.etag)+1),annotations:body.annotations};
    }
    if (path.includes("catalog")) return Response.json(metadata);
    if (path.endsWith(":addVersion")) return Response.json({name:"versions/"+versions.push(body.payload.data)});
    if (path.endsWith(":access")) return Response.json({payload:{data:versions[Number(path.split("/").pop()!.split(":")[0])-1]}});
    if (path.endsWith(":setIamPolicy")) expect(body.policy.bindings[0].members).toEqual(host.team.admins.map(a=>"user:"+a));
    return Response.json({etag:"policy"});
  };
}

test("create, reload, rename and resolve the same file and text through the agent reader", async ({page}, info)=>{
  const built = await build({configFile:false, logLevel:"silent", define:{"process.env.NODE_ENV":'"production"'},
    build:{write:false,lib:{entry:"tests/browser/secrets-fixture.tsx",name:"SecretsDemo",formats:["iife"]}}});
  const result = Array.isArray(built) ? built[0] : built;
  if (!result || !("output" in result)) throw new Error("Missing browser build");
  const script = result.output[0].code;
  const original = globalThis.fetch;
  const mock = provider();
  await page.route(origin+"/", r=>r.fulfill({contentType:"text/html",body:'<style>body{font:16px system-ui;color:#193343}</style><main></main>'}));
  await page.route(origin+"/api",async r=>{
    const req = r.request();
    const request = new Request(req.url(),{method:req.method(),headers:req.headers(),body:req.postData()});
    globalThis.fetch = mock;
    try {
      const response = await secretsResponse(request,host);
      await r.fulfill({status:response.status,contentType:"application/json",body:await response.text()});
    } finally {globalThis.fetch=original;}
  });
  async function mount(){
    await page.goto(origin+"/");
    await page.addStyleTag({path:"src/credentials/styles.css"});
    await page.addScriptTag({content:script});
  }
  const button = (name:string)=>page.getByRole("button",{name,exact:true});
  const dialog = page.getByRole("dialog");
  async function capture(state:string){
    expect(await dialog.evaluate(d=>d.scrollWidth<=d.clientWidth)).toBe(true);
    if(process.env.QA_EVIDENCE_DIR) await dialog.screenshot({path:process.env.QA_EVIDENCE_DIR+"/"+info.project.name+"-"+state+".png"});
  }
  async function expectLogin() {
    await expect(button("Login")).toHaveAttribute("aria-pressed","true");
    await expect(dialog.getByLabel("Field type")).toHaveCount(2);
    await expect(dialog.getByLabel("Field type").first()).toHaveValue("Username");
    await expect(dialog.getByLabel("Field type").last()).toHaveValue("Password");
  }
  await mount();
  await button("+ Add secret").click();
  await page.getByLabel("Name",{exact:true}).fill("Demo! Computer Password 2");
  await expect(page.locator("output")).toHaveText("demo-computer-password-2");
  const roster = dialog.getByRole("group", {name:"Admins with access"});
  await expect(roster.locator("span")).toHaveText(["Admins with access", ...host.team.admins]);
  await expect(dialog.getByText(/their agents/)).toHaveCount(0);
  const rowPositions = () => roster.locator("span").evaluateAll(nodes => nodes.map(n => n.getBoundingClientRect().top));
  expect(new Set(await rowPositions()).size).toBe(1);
  await expectLogin();
  await capture("create");
  await button("Password").click();
  await expect(dialog.getByLabel("Field type")).toHaveCount(1);
  await expect(dialog.getByLabel("Field type")).toHaveValue("Password");
  await button("Login").click();
  await expectLogin();
  await button("API key").click();
  await page.getByLabel("Secret value").fill("abc");
  await button("+ Add file").click();
  await page.getByLabel("File value").setInputFiles({name:"sample.bin",mimeType:"application/octet-stream",buffer:Buffer.from([0,255])});
  await expect(dialog.getByText("sample.bin")).toBeVisible();
  await button("Remove File").click();
  await expect(page.getByLabel("File value")).toBeHidden();
  await button("Undo").click();
  await expect(dialog.getByText("sample.bin")).toBeVisible();
  await capture("api");
  await button("+ Add field").click();
  await page.getByLabel("Username value").fill("omit-me");
  await button("Remove Username").click();
  await button("Save secret").click();
  await expect(button("Edit")).toBeVisible();
  await page.evaluate(()=>Object.defineProperty(navigator,"clipboard",{value:{
    async writeText(value:string){document.body.dataset.copied=value;}
  }}));
  await button("Copy ID").click();
  await expect(page.locator("body")).toHaveAttribute("data-copied","demo-computer-password-2");
  await expect(button("Copied")).toBeVisible();
  if(process.env.QA_EVIDENCE_DIR) await page.locator("main").screenshot({path:process.env.QA_EVIDENCE_DIR+"/"+info.project.name+"-list.png"});
  await page.setViewportSize({width:390,height:844});
  await mount();
  await button("Edit").click();
  await page.getByLabel("Name",{exact:true}).fill("Renamed");
  await dialog.locator("summary").click();
  const [heading, first, second] = await rowPositions();
  expect(first).toBeGreaterThan(heading!);
  expect(second).toBe(first);
  await capture("edit");
  await button("+ Add field").click();
  await page.getByLabel("Username value").fill("recover");
  await button("Remove Username").click();
  await button("Delete").click();
  await button("Cancel").click();
  await button("Undo").click();
  await expect(page.getByLabel("Username value")).toHaveValue("recover");
  await button("Remove Username").click();
  await button("Save secret").click();
  await expect(page.getByText("Renamed",{exact:true})).toBeVisible();
  await expect(page.locator("li small")).toContainText("demo-computer-password-2");
  if(process.env.QA_EVIDENCE_DIR) await page.locator("main").screenshot({path:process.env.QA_EVIDENCE_DIR+"/"+info.project.name+"-mobile-list.png"});
  await button("+ Add secret").click();
  await expectLogin();
  await capture("login-phone");
  await button("Service account").click();
  await expect(page.getByLabel("Project ID value")).toBeVisible();
  await expect(dialog.locator("output")).toHaveCount(0);
  await expect(dialog.getByText("Sample HQ")).toBeVisible();
  await expect(dialog.getByText("Choose file")).toBeVisible();
  await expect(dialog.getByText("Change")).toHaveCount(0);
  await capture("phone");
  await page.getByLabel("Project ID value").fill("sample");
  await page.getByLabel("File value").setInputFiles({name:"sample-key.json",mimeType:"application/json",buffer:Buffer.from("{}")});
  await button("Remove Project ID").click();
  await expect(dialog.getByText("sample-key.json")).toBeVisible();
  await capture("undo");
  await button("Undo").click();
  await expect(page.getByLabel("Project ID value")).toHaveValue("sample");
  for (let i=2; i<12; i++) await button("+ Add field").click();
  await expect(button("+ Add field")).toHaveCount(0);
  await button("Remove Project ID").click();
  await button("+ Add field").click();
  await expect(button("Undo")).toBeDisabled();
  await button("Remove Username").last().click();
  await button("Undo").click();
  await expect(page.getByLabel("Project ID value")).toHaveValue("sample");
  await expect(dialog.getByLabel("Field type")).toHaveCount(12);
  globalThis.fetch=mock;
  try {
    const store=googleStore(host.project,host.manager,"synthetic");
    expect(await loadFields(store,(await store.read()).items)).toEqual([
      {entry:"HQ_DEMO_COMPUTER_PASSWORD_2_SECRET",data:Buffer.from("abc")},
      {entry:{file:"HQ_DEMO_COMPUTER_PASSWORD_2_FILE"},data:Buffer.from([0,255])},
    ]);
  } finally {globalThis.fetch=original;}
});
