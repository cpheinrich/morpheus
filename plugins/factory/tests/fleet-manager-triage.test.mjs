import assert from "node:assert/strict";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { mkdir, mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { createServer as createTcpServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { assertManagerRoute, readWorkerConfig, workerResult } from "../src/gateway-worker.mjs";
import { managerClaudeArgs, managerDecision, managerInferenceOnly, managerPacket, managerProfile, managerProject, managerRequest, managerSandbox } from "../src/fleet-manager-triage.mjs";
import { invocationFromWorker } from "../src/fleet-receipt.mjs";
import { assertManagerMirror, fetchStudioRevision } from "../src/fleet-source.mjs";

const darwin = process.platform === "darwin";
const head = "b".repeat(40);
const source = { project: managerProject, revision: head, checkout: "git" };
const enrollment = { project: "example-manager", repo: "example/morpheus", ownerId: 11, base: "main" };
const enrolledSource = { ...source, ...enrollment, profile: managerProfile, pr: 17 };
const decision = { version: 1, pr: 17, head, action: "wait", summary: "The draft needs more evidence.", reasoning: "A diff alone does not show acceptance." };
const decisionJson = JSON.stringify(decision);
const decisionBlock = "```json\n" + JSON.stringify(decision, null, 2) + "\n```";
const observedResult = "The draft should wait because the available evidence is incomplete.\n\n" + decisionBlock;
const remainingChecks = ["Run the focused tests.", "Verify the acceptance criteria.", "Review the final change."];
const resultWithNotes = JSON.stringify({ ...decision, remainingChecks });
const decisionWithNotes = { ...decision, remainingChecks: remainingChecks.join("\n") };
const fixture = async t => {
  const root = await realpath(await mkdtemp(join(tmpdir(), "manager-packet-")));
  t.after(() => rm(root, { recursive: true, force: true }));
  return root;
};

test("only the dedicated project and enrolled read-only Claude route can use the packet", async t => {
  const scoped = { fleetManagerTriage: { claudeBinary: "/bin/cat" } };
  assert.equal(assertManagerRoute(scoped, source, "claude"), undefined);
  assert.equal(assertManagerRoute({}, { ...source, project: "morpheus" }, "claude"), undefined);
  for (const [config, input, provider, resume, files] of [
    [{}, source, "claude"], [scoped, { ...source, project: "morpheus" }, "claude"],
    [scoped, source, "codex"], [scoped, { ...source, workspace: {} }, "claude"],
    [scoped, source, "claude", "resume"], [scoped, source, "claude", null, {}],
  ]) assert.throws(() => assertManagerRoute(config, input, provider, resume, files), /protected packet route/);
  const cwd = await fixture(t);
  const config = { ...scoped, version: 1, jobId: "fixture", cwd, effort: "medium", sandbox: "read-only",
    approvalPolicy: "never", maxRunSeconds: 300, maxLogBytes: 65536,
    gateway: { provider: "codex", name: "fixture", baseUrl: "https://fixture.invalid", keyRef: "env:FIXTURE_GATEWAY" }, model: "gpt-6.1-sol" };
  const path = join(cwd, "worker.json");
  await writeFile(path, JSON.stringify(config), { mode: 0o600 });
  await assert.rejects(readWorkerConfig(path), /dedicated protected read-only Claude worker/);
});

test("the executor supplies only exact committed Git data and rejects an oversized diff", async t => {
  const cwd = await fixture(t);
  const git = (...args) => execFileSync("/usr/bin/git", ["-C", cwd, ...args], { encoding: "utf8" }).trim();
  const commit = text => { git("add", "."); git("-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", "commit", "-qm", text); return git("rev-parse", "HEAD"); };
  git("init", "-q", "--template=");
  await writeFile(join(cwd, "README.md"), "base\n");
  const comparison = commit("base");
  git("update-ref", "refs/remotes/origin/main", comparison);
  await writeFile(join(cwd, "CLAUDE.md"), "synthetic repository instructions\n");
  const checkout = commit("draft");
  await writeFile(join(cwd, "untracked.txt"), "synthetic untracked host data\n");
  const brief = revision => JSON.stringify({ repo: "cpheinrich/morpheus", project: managerProject, ownerId: 11, pr: 17, head: revision, base: "main", route: "triage" });
  const packet = await managerPacket(cwd, { ...source, revision: checkout }, brief(checkout));
  assert.match(packet, /Return only one bare JSON object, without narration or Markdown fences\./);
  assert.match(packet, /Omit either optional field when there is nothing to report\./);
  const data = JSON.parse(packet.split("\n").at(-1));
  assert.deepEqual({ ...data, diff: data.diff.split("\n").at(-2) }, { pr: 17, head: checkout, comparison, diff: "+synthetic repository instructions" });
  assert.equal(packet.includes("synthetic untracked host data"), false);
  git("symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/main");
  const enrolledBrief = JSON.stringify({ repo: enrollment.repo, project: enrollment.project, ownerId: enrollment.ownerId,
    pr: 17, head: checkout, base: "main", route: "triage" });
  const exact = { ...enrolledSource, revision: checkout };
  assert.equal(await managerPacket(cwd, exact, enrolledBrief, enrollment), packet);
  assert.throws(() => managerRequest(enrolledBrief, { ...exact, pr: 18 }, enrollment), /source mismatch/);
  assert.throws(() => managerRequest(enrolledBrief, exact, { ...enrollment, ownerId: 12 }), /source mismatch/);
  assert.throws(() => managerRequest(enrolledBrief + " ", exact, enrollment), /source mismatch/);
  git("symbolic-ref", "refs/remotes/origin/HEAD", "refs/remotes/origin/release");
  await assert.rejects(managerPacket(cwd, exact, enrolledBrief, enrollment), /compare to main/);
  await assert.rejects(managerPacket(cwd, source, brief(head)), /checkout mismatch/);
  await writeFile(join(cwd, "large.txt"), "a".repeat(52 * 1024));
  const large = commit("oversized");
  await assert.rejects(managerPacket(cwd, { ...source, revision: large }, brief(large)), { code: "ERR_CHILD_PROCESS_STDIO_MAXBUFFER" });
});

test("enrolled workers require the exact marked source and cannot run under a legacy or ordinary config", () => {
  const config = { fleetManagerTriage: { enrollment } };
  assert.equal(assertManagerRoute(config, enrolledSource, "claude"), undefined);
  for (const [worker, fields] of [[{}, {}], [{ fleetManagerTriage: {} }, {}], [config, { profile: undefined }],
    [config, { ownerId: 12 }], [config, { repo: "another/morpheus" }], [config, { project: "another-project" }],
    [config, { base: "release" }], [config, { pr: undefined }]])
    assert.throws(() => assertManagerRoute(worker, { ...enrolledSource, ...fields }, "claude"), /protected packet route/);
});

test("rejects a canonical wrong upstream before fetching even when the mirror contains the exact SHA", async t => {
  const mirror = await fixture(t);
  const git = (...args) => execFileSync("/usr/bin/git", ["-C", mirror, ...args], { encoding: "utf8" }).trim();
  git("init", "-q", "--template=");
  git("-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", "commit", "-qm", "Exact object", "--allow-empty");
  const revision = git("rev-parse", "HEAD");
  git("remote", "add", "origin", "https://github.com/another/morpheus.git");
  await assert.rejects(fetchStudioRevision(mirror, revision, enrollment), /mirror does not match enrolled/);
  git("remote", "set-url", "origin", "git@github.com:example/morpheus.git");
  await assertManagerMirror(mirror, enrollment.repo);
  git("config", "url.https://github.com/another/.insteadOf", "git@github.com:example/");
  await assert.rejects(fetchStudioRevision(mirror, revision, enrollment), /mirror does not match enrolled/);
});

test("the macOS process can read scratch data and refuses an adjacent placeholder", { skip: !darwin }, async t => {
  const root = await fixture(t), scratch = join(root, "scratch"), binary = "/bin/cat";
  await mkdir(scratch);
  await writeFile(join(scratch, "input"), "packet placeholder");
  await writeFile(join(root, "outside"), "unrelated host placeholder");
  const read = file => spawnSync("/usr/bin/sandbox-exec", [...managerSandbox(binary, scratch, 65534), binary, file], {
    cwd: scratch, env: { HOME: scratch, PATH: "/usr/bin:/bin" }, encoding: "utf8", timeout: 5000,
  });
  const allowed = read(join(scratch, "input"));
  assert.deepEqual([allowed.status, allowed.stdout], [0, "packet placeholder"]);
  const denied = read(join(root, "outside"));
  assert.deepEqual([denied.status, denied.stdout], [1, ""]);
  assert.match(denied.stderr, /Operation not permitted|Permission denied/);
});

test("the macOS process can connect only to the relay port", { skip: !darwin }, async t => {
  const scratch = await fixture(t), binary = "/usr/bin/nc";
  const start = async label => {
    const server = createTcpServer(socket => socket.end(label));
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    t.after(() => server.close());
    return server.address().port;
  };
  const relay = await start("relay placeholder"), other = await start("unrelated placeholder");
  const connect = async port => {
    const child = spawn("/usr/bin/sandbox-exec", [...managerSandbox(binary, scratch, relay), binary, "-G", "1", "127.0.0.1", String(port)], {
      cwd: scratch, env: { HOME: scratch, PATH: "/usr/bin:/bin" }, timeout: 5000, stdio: ["ignore", "pipe", "ignore"],
    });
    const chunks = [];
    child.stdout.on("data", chunk => chunks.push(chunk));
    const [status] = await once(child, "close");
    return [status, Buffer.concat(chunks).toString()];
  };
  assert.deepEqual(await connect(relay), [0, "relay placeholder"]);
  assert.deepEqual(await connect(other), [1, ""]);
});

test("packet relay accepts plain inference fields and rejects provider tool declarations", () => {
  assert.equal(managerInferenceOnly({ messages: [], tools: [], mcp_servers: [] }), true);
  for (const fields of [{ tools: ["fixture"] }, { mcp_servers: ["fixture"] }, { tool_choice: { type: "auto" } }, { tools: {} }])
    assert.equal(managerInferenceOnly(fields), false);
});

test("the decision parser accepts bare JSON and the observed fenced result", () => {
  assert.equal(managerDecision(decisionJson, head, 17), decisionJson);
  assert.equal(managerDecision(decisionJson, head, 18), undefined);
  assert.equal(managerDecision(` \t${decisionJson}\r\n`, head), decisionJson);
  assert.equal(managerDecision(decisionBlock, head), decisionJson);
  assert.equal(managerDecision(observedResult, head), decisionJson);
  assert.equal(managerDecision(observedResult.replaceAll("\n", "\r\n") + "\r\n", head), decisionJson);
  const quotedFence = JSON.stringify({ ...decision, reasoning: "The diff mentions a ```json fence." });
  assert.equal(managerDecision("```json\n" + quotedFence + "\n```", head), quotedFence);
});

test("the decision parser normalizes optional text arrays into prose strings", () => {
  assert.equal(managerDecision(resultWithNotes, head), JSON.stringify(decisionWithNotes));
  const input = { ...decision, missing: ["  Finish the implementation. ", " Add acceptance evidence.\t"], remainingChecks: " Run the focused tests. " };
  const expected = { ...decision, missing: "Finish the implementation.\nAdd acceptance evidence.", remainingChecks: "Run the focused tests." };
  assert.equal(managerDecision(JSON.stringify(input), head), JSON.stringify(expected));
  for (const [first, second] of [["x", "y".repeat(6)], ["x".repeat(999), "y".repeat(1000)]]) {
    assert.equal(managerDecision(JSON.stringify({ ...decision, missing: [first, second] }), head),
      JSON.stringify({ ...decision, missing: `${first}\n${second}` }));
  }
});

test("the decision parser rejects invalid note arrays and keeps required prose strict", () => {
  for (const [label, notes] of [
    ["empty array", []],
    ["empty note", ["", remainingChecks[0]]],
    ["whitespace-only note", ["  \t", remainingChecks[0]]],
    ["mixed types", [remainingChecks[0], 17]],
    ["nested array", [remainingChecks[0], [remainingChecks[1]]]],
    ["object note", [{ check: remainingChecks[0] }]],
    ["null instead of omitted field", null],
    ["joined prose shorter than eight characters", ["x", "y".repeat(5)]],
    ["joined prose larger than 2000 characters", ["x".repeat(1000), "y".repeat(1000)]],
    ["oversized individual note", ["x".repeat(2001)]],
  ]) {
    assert.equal(managerDecision(JSON.stringify({ ...decision, remainingChecks: notes }), head), undefined, label);
  }
  for (const field of ["summary", "reasoning"]) {
    assert.equal(managerDecision(JSON.stringify({ ...decision, [field]: remainingChecks }), head), undefined, field);
  }
});

test("the decision parser rejects malformed or competing payloads", () => {
  for (const [label, result] of [
    ["unfenced JSON after prose", `The decision follows.\n\n${decisionJson}`],
    ["two fenced decisions", `${decisionBlock}\n\n${decisionBlock}`],
    ["unlabeled competing fence", "```\nexample\n```\n\n" + decisionBlock],
    ["tilde competing fence", `~~~text\nexample\n~~~\n\n${decisionBlock}`],
    ["raw decision in prose", `An earlier decision was ${decisionJson}.\n\n${decisionBlock}`],
    ["malformed JSON in prose", `A candidate was {"action":}.\n\n${decisionBlock}`],
    ["unclosed competing fence", "```json\nexample\n\n" + decisionBlock],
    ["unclosed decision", decisionBlock.slice(0, -3)],
    ["trailing prose", `${decisionBlock}\n\nThat is my decision.`],
    ["inline opening fence", `The decision follows. ${decisionBlock}`],
    ["extra object inside fence", decisionBlock.replace("\n```", `\n${decisionJson}\n` + "```")],
    ["malformed fenced JSON", decisionBlock.replace('"version": 1', '"version":')],
    ["extra decision field", decisionBlock.replace('"version": 1', '"version": 1, "extra": true')],
    ["wrong head", decisionBlock.replace(head, "c".repeat(40))],
  ]) assert.equal(managerDecision(result, head), undefined, label);
});

test("the decision parser caps the full result at 16 KiB of UTF-8", () => {
  const maxBytes = 16 * 1024;
  const suffix = `\u00e9\n\n${decisionBlock}`;
  const atLimit = "a".repeat(maxBytes - Buffer.byteLength(suffix)) + suffix;
  assert.equal(Buffer.byteLength(atLimit), maxBytes);
  assert.equal(managerDecision(atLimit, head), decisionJson);
  assert.equal(managerDecision("a" + atLimit, head), undefined);
});

test("worker recovery binds a single tool-free terminal turn to the native session", async t => {
  const root = await fixture(t);
  const previous = process.env.FACTORY_HOME;
  process.env.FACTORY_HOME = root;
  t.after(() => { if (previous) process.env.FACTORY_HOME = previous; else delete process.env.FACTORY_HOME; });
  const admissionId = randomUUID(), sessionId = randomUUID();
  const dir = join(root, "unattended", admissionId);
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, "admission.json"), JSON.stringify({ admissionId, sessionId: null,
    binding: { profile: managerProfile, gateway: { provider: "claude" }, fleet: { source } } }));
  await writeFile(join(dir, "process.json"), JSON.stringify({ runId: admissionId, state: "exited", cleanupVerified: true, exitCode: 0 }));
  const init = { type: "system", subtype: "init", session_id: sessionId, tools: [], mcp_servers: [] };
  const terminal = { type: "result", subtype: "success", is_error: false, session_id: sessionId, num_turns: 1, result: resultWithNotes };
  const recover = async (first, last) => {
    await writeFile(join(dir, "events.jsonl"), [first, last].map(row => JSON.stringify(row)).join("\n"));
    return workerResult(admissionId);
  };
  const verified = await recover(init, terminal);
  assert.deepEqual(invocationFromWorker(verified), { launch: "session", admissionId, sessionId, profile: managerProfile, timing: undefined });
  assert.deepEqual(JSON.parse(verified.result.summary), decisionWithNotes);
  for (const last of [{ ...terminal, session_id: randomUUID() }, { ...terminal, session_id: undefined },
    { ...terminal, num_turns: 2 }, { ...terminal, result: `${observedResult}\n\n${decisionBlock}` }])
    assert.equal((await recover(init, last)).result.outcome, "failed");
  assert.equal((await recover({ ...init, tools: ["Bash"] }, terminal)).result.outcome, "failed");
});

test("installed Claude completes a tool-free packet through the sandbox relay", { skip: !darwin || !process.env.MANAGER_TEST_CLAUDE, timeout: 15_000 }, async t => {
  const scratch = await fixture(t);
  const model = "claude-sonnet-4-6", requests = [];
  const server = createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    requests.push({ path: req.url, authorization: req.headers.authorization, body: JSON.parse(Buffer.concat(chunks)) });
    res.writeHead(200, { "content-type": "text/event-stream" });
    const send = (type, value) => res.write(`event: ${type}\ndata: ${JSON.stringify({ type, ...value })}\n\n`);
    const usage = { input_tokens: 10, output_tokens: 1 };
    send("message_start", { message: { id: "msg_fixture", type: "message", role: "assistant", model, content: [], stop_reason: null, usage } });
    send("content_block_start", { index: 0, content_block: { type: "text", text: "" } });
    send("content_block_delta", { index: 0, delta: { type: "text_delta", text: JSON.stringify(decision) } });
    send("content_block_stop", { index: 0 });
    send("message_delta", { delta: { stop_reason: "end_turn" }, usage });
    send("message_stop", {});
    res.end();
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => { server.closeAllConnections(); server.close(); });
  const relay = fileURLToPath(new URL("../src/fleet-claude.mjs", import.meta.url));
  const child = spawn(process.execPath, [relay, "65536", JSON.stringify(managerProfile), ...managerClaudeArgs({
    fleetManagerTriage: { claudeBinary: process.env.MANAGER_TEST_CLAUDE }, model, effort: "medium",
  })], { cwd: scratch, timeout: 10_000, env: { HOME: scratch, CLAUDE_CONFIG_DIR: scratch, PATH: "/usr/bin:/bin",
    ANTHROPIC_BASE_URL: `http://127.0.0.1:${server.address().port}`, ANTHROPIC_AUTH_TOKEN: "synthetic-relay-only" } });
  const chunks = [], errors = [];
  child.stdout.on("data", chunk => chunks.push(chunk));
  child.stderr.on("data", chunk => errors.push(chunk));
  child.stdin.end(JSON.stringify({ type: "user", message: { role: "user", content: "Return a fixture decision." } }) + "\n");
  assert.deepEqual(await once(child, "close"), [0, null], Buffer.concat(errors).toString());
  assert.equal(requests.length, 1);
  assert.equal(requests[0].authorization, "Bearer synthetic-relay-only");
  assert.equal(requests[0].body.model, model);
  assert.equal(managerInferenceOnly(requests[0].body), true);
  const events = Buffer.concat(chunks).toString().trim().split("\n").map(row => JSON.parse(row));
  const init = events.find(event => event.type === "system" && event.subtype === "init");
  const result = events.find(event => event.type === "result");
  assert.deepEqual([init.cwd, init.tools, init.mcp_servers], [scratch, [], []]);
  assert.deepEqual([result.session_id, result.is_error, JSON.parse(result.result)], [init.session_id, false, decision]);
});
