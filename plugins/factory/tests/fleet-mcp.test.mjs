import assert from "node:assert/strict";
import { test } from "node:test";
import { once } from "node:events";
import { chmod, mkdir, mkdtemp, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { installationId } from "../src/installation.mjs";

const runId = "00000000-0000-4000-8000-000000000001";
const otherId = "00000000-0000-4000-8000-000000000002";
const enrollment = {
  endpoint: "https://example.invalid",
  firebase: { projectId: "demo-factory", apiKey: "fake-api-key" },
  databaseId: "factory-pilot",
  email: "fixture@example.invalid",
  password: "fixture-password",
  projects: { app: "/fixture/project" },
};
const submission = { project: "app", revision: "a".repeat(40), text: "Synthetic request", messageId: "request", display: { title: "Fixture", summary: "Check write permission" } };

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), "factory-fleet-mcp-"));
  const path = join(root, "fleet-controller.json");
  const config = async (value = enrollment) => {
    await writeFile(`${path}.tmp`, JSON.stringify(value), { mode: 0o600 });
    await rename(`${path}.tmp`, path);
  };
  const control = async (value = {}) => {
    await writeFile(join(root, "control.tmp"), JSON.stringify(value));
    await rename(join(root, "control.tmp"), join(root, "control.json"));
  };
  await mkdir(join(root, "fleet-runs"));
  await Promise.all([
    config(), control(), writeFile(join(root, "events"), ""),
    writeFile(join(root, "fleet-runs", `${runId}.json`), JSON.stringify({ rootId: "left" })),
    writeFile(join(root, "fleet-runs", `${otherId}.json`), JSON.stringify({ rootId: "right" })),
  ]);
  const client = new Client({ name: "fleet-session-test", version: "1" });
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: ["--import", fileURLToPath(new URL("./fleet-mcp-fixture.mjs", import.meta.url)),
      fileURLToPath(new URL("../scripts/mcp.mjs", import.meta.url))],
    env: { PATH: process.env.PATH, FACTORY_HOME: root, CODEX_THREAD_ID: "stale-chat" },
  });
  t.after(async () => {
    await client.close();
    await rm(root, { recursive: true, force: true });
  });
  await client.connect(transport);
  const events = async (name) => (await readFile(join(root, "events"), "utf8")).trim().split("\n")
    .filter(Boolean).map(line => JSON.parse(line)).filter(([kind]) => !name || kind === name);
  const until = async (name, count = 1) => {
    const deadline = Date.now() + 3000;
    while (Date.now() < deadline) {
      if ((await events(name)).length >= count) return;
      await setTimeout(10);
    }
    assert.fail(`Expected ${count} ${name} event(s)`);
  };
  const tool = (name, args, threadId = "left") => client.callTool({ name: `factory_${name}`, arguments: args, _meta: { threadId } });
  const remote = (op, fields = {}, rootId) => tool("remote", { operation: { op, ...fields } }, rootId);
  return { root, path, config, control, events, until, tool, remote, close: () => client.close() };
}

function result(response) {
  assert.equal(response.isError ?? false, false, response.content[0].text);
  return JSON.parse(response.content[0].text);
}

function error(response, expected) {
  assert.equal(response.isError, true);
  assert.equal(response.content[0].text, expected);
}

test("Fleet status, wait and artifact download share cold sign-in and keep the calling root", async t => {
  const mcp = await fixture(t);
  await mcp.control({ owners: { [runId]: "left", [otherId]: "right" }, revision: "first" });
  const [left, right] = await Promise.all([
    mcp.tool("status", { runId }), mcp.tool("status", { runId: otherId }, "right"),
  ]);
  assert.equal(result(left).id, runId);
  assert.equal(result(right).id, otherId);
  await mcp.control({ owners: { [runId]: "left", [otherId]: "right" }, revision: "current" });
  assert.equal(result(await mcp.tool("wait", { runId, seconds: 1 })).source.revision, "current");
  const { path, artifact } = result(await mcp.remote("download", { taskId: otherId, name: "result.txt" }, "right"));
  assert.deepEqual(artifact, { name: "result.txt" });
  assert.equal(await readFile(path, "utf8"), "result");
  assert.equal((await stat(path)).mode & 0o777, 0o600);
  error(await mcp.tool("status", { runId }, "right"), "Fleet run is outside this route or root.");
  error(await mcp.remote("get", { taskId: runId }, "right"), "Fixture task outside root");
  assert.deepEqual(await mcp.events("sign-in"), [["sign-in", 1]]);
  const requests = await mcp.events("request");
  assert.deepEqual(requests.slice(0, 2).sort((a, b) => a[3].localeCompare(b[3])), [
    ["request", "Bearer session-1", "get", "left", runId], ["request", "Bearer session-1", "get", "right", otherId],
  ]);
  assert.deepEqual(requests.slice(2), [
    ["request", "Bearer session-1", "get", "left", runId],
    ["request", "Bearer session-1", "download", "right", otherId],
    ["request", "Bearer session-1", "get", "right", runId],
  ]);
  assert.deepEqual(await mcp.events("unsubscribe"), [["unsubscribe", 1]]);
  assert.deepEqual(await mcp.events("sign-out"), []);
});

test("failed sign-in and auth rejection recover on a later call without replaying a mutation", async t => {
  const mcp = await fixture(t);
  await mcp.control({ signIn: "fail" });
  const first = await Promise.all([mcp.tool("status", { runId }), mcp.remote("get", { taskId: runId })]);
  for (const response of first) error(response, "Fixture password verification refused");
  assert.deepEqual(await mcp.events("sign-in"), [["sign-in", 1]]);
  assert.deepEqual(await mcp.events("request"), []);
  await mcp.control({ verifierError: "app/network-error" });
  error(await mcp.tool("status", { runId }), "Factory identity verification temporarily unavailable");
  await mcp.control({ verifierError: "auth/id-token-revoked" });
  error(await mcp.remote("cancel", { taskId: runId }), "Invalid Factory identity");
  assert.deepEqual(await mcp.events("request"), [
    ["request", "Bearer session-2", "get", "left", runId], ["request", "Bearer session-2", "cancel", "left", runId],
  ]);
  assert.deepEqual(await mcp.events("sign-in"), [["sign-in", 1], ["sign-in", 2]]);
  await mcp.control({ errors: { get: [401, "Unrelated proxy challenge"] } });
  error(await mcp.tool("status", { runId }), "Unrelated proxy challenge");
  await mcp.control({ tokenError: "auth/network-request-failed" });
  error(await mcp.tool("status", { runId }), "Temporary Factory transport failure.");
  await mcp.control({ tokenError: "auth/user-token-expired" });
  error(await mcp.tool("status", { runId }), "auth/user-token-expired");
  assert.deepEqual(await mcp.events("sign-in"), [["sign-in", 1], ["sign-in", 2], ["sign-in", 3]]);
  await mcp.control();
  assert.equal(result(await mcp.tool("status", { runId })).id, runId);
  assert.deepEqual(await mcp.events("request"), [
    ["request", "Bearer session-2", "get", "left", runId], ["request", "Bearer session-2", "cancel", "left", runId],
    ["request", "Bearer session-3", "get", "left", runId], ["request", "Bearer session-4", "get", "left", runId],
  ]);
});

test("a changed enrollment drains active waits and private-file failures retire the session", async t => {
  const mcp = await fixture(t);
  await mcp.control({ state: "TASK_STATE_WORKING" });
  const wait = mcp.tool("wait", { runId, seconds: 30 });
  void wait.catch(() => {});
  await mcp.until("request");
  const rotated = { ...enrollment, password: "rotated-fixture-password" };
  await mcp.config(rotated);
  assert.equal(result(await mcp.tool("status", { runId: otherId }, "right")).id, otherId);
  assert.deepEqual(await mcp.events("sign-out"), []);
  await chmod(mcp.path, 0o644);
  error(await mcp.tool("status", { runId }), "Factory credentials require a private owner-only configuration file");
  await mcp.until("sign-out");
  await chmod(mcp.path, 0o600);
  assert.equal(result(await mcp.tool("status", { runId })).id, runId);
  await rm(mcp.path);
  error(await mcp.remote("get", { taskId: runId }), "Remote Factory enrollment is missing on this controller.");
  await mcp.config(rotated);
  assert.equal(result(await mcp.tool("status", { runId })).id, runId);
  await writeFile(mcp.path, "fixture-private-contents");
  error(await mcp.tool("status", { runId }), "Factory credentials require a valid JSON configuration file");
  await mcp.config(rotated);
  assert.equal(result(await mcp.tool("status", { runId })).id, runId);
  assert.deepEqual(await mcp.events("sign-in"), [1, 2, 3, 4, 5].map(id => ["sign-in", id]));
  assert.deepEqual(await mcp.events("sign-out"), [2, 3, 4].map(id => ["sign-out", id]));
  await mcp.close();
  const events = await mcp.events();
  assert.deepEqual(events.filter(([, id]) => id === 1).slice(-3), [
    ["unsubscribe", 1], ["terminate", 1], ["sign-out", 1],
  ]);
  assert.deepEqual((await mcp.events("terminate")).map(([, id]) => id).sort(), [1, 2, 3, 4, 5]);
  assert.deepEqual((await mcp.events("sign-out")).map(([, id]) => id).sort(), [1, 2, 3, 4, 5]);
  assert.deepEqual(await mcp.events("exit"), [["exit", 0]]);
});

async function writeBridge(t, mcp, authorize) {
  const requests = [];
  const bridge = createServer(async (req, res) => {
    let body = "";
    for await (const chunk of req) body += chunk;
    const { method, args } = JSON.parse(body);
    if (method === "ping") return res.end(JSON.stringify({ result: { installationId } }));
    requests.push({ method, args });
    res.end(JSON.stringify(await authorize(requests.length)));
  });
  bridge.listen(join(mcp.root, "bridge.sock"));
  await once(bridge, "listening");
  t.after(() => new Promise(resolve => bridge.close(resolve)));
  return requests;
}

test("a warm session rechecks local write authority and project mappings on each submission", async t => {
  const mcp = await fixture(t);
  const requests = await writeBridge(t, mcp, count => count === 1 ? { result: { authorized: true } } : { error: "Fixture permission revoked" });
  assert.equal(result(await mcp.remote("submit", submission)).task.state, "TASK_STATE_COMPLETED");
  await mcp.config({ ...enrollment, projects: { app: "/fixture/updated" } });
  error(await mcp.remote("submit", { ...submission, messageId: "other" }, "right"), "Fixture permission revoked");
  assert.deepEqual(requests, [
    { method: "factory.remoteAuthorize", args: { rootId: "left", projectPath: "/fixture/project" } },
    { method: "factory.remoteAuthorize", args: { rootId: "right", projectPath: "/fixture/updated" } },
  ]);
  assert.deepEqual(await mcp.events("sign-in"), [["sign-in", 1]]);
  assert.deepEqual(await mcp.events("request"), [["request", "Bearer session-1", "submit", "left", null]]);
});

test("a submission suspended at sign-in refuses a mapping removed before local authorization", async t => {
  const mcp = await fixture(t);
  const requests = await writeBridge(t, mcp, () => ({ result: { authorized: true } }));
  await mcp.control({ signIn: "paused" });
  const submit = mcp.remote("submit", submission);
  await mcp.until("sign-in");
  await mcp.config({ ...enrollment, projects: {} });
  await mcp.control();
  error(await submit, "Workspace project has no controller enrollment");
  assert.deepEqual(requests, []);
  assert.deepEqual(await mcp.events("request"), []);
  assert.deepEqual(await mcp.events("sign-in"), [["sign-in", 1]]);
});

test("rotation during local authorization refuses the write and the next call signs in again", async t => {
  const mcp = await fixture(t);
  const requests = await writeBridge(t, mcp, async count => {
    if (count === 1) await mcp.config({ ...enrollment, password: "rotated-fixture-password" });
    return { result: { authorized: true } };
  });
  error(await mcp.remote("submit", submission), "Factory authentication changed during the write. Retry explicitly.");
  assert.deepEqual(await mcp.events("request"), []);
  assert.deepEqual(await mcp.events("sign-in"), [["sign-in", 1]]);
  await mcp.until("sign-out");
  assert.deepEqual(await mcp.events("sign-out"), [["sign-out", 1]]);
  assert.equal(result(await mcp.remote("submit", submission)).task.state, "TASK_STATE_COMPLETED");
  assert.deepEqual(requests, [1, 2].map(() => ({ method: "factory.remoteAuthorize", args: { rootId: "left", projectPath: "/fixture/project" } })));
  assert.deepEqual(await mcp.events("sign-in"), [["sign-in", 1], ["sign-in", 2]]);
  assert.deepEqual(await mcp.events("request"), [["request", "Bearer session-2", "submit", "left", null]]);
});

test("parent stdin EOF bounds shutdown even during a stuck sign-in", async t => {
  const mcp = await fixture(t);
  await mcp.control({ signIn: "hang" });
  const pending = mcp.tool("status", { runId });
  void pending.catch(() => {});
  await mcp.until("sign-in");
  await mcp.close();
  assert.deepEqual(await mcp.events("request"), []);
  assert.deepEqual(await mcp.events("exit"), [["exit", 0]]);
});
