// A coordinator may delegate to its own provider when that provider sits behind a gateway:
// the gateway is a separate subscription reached as an API. These run the real guardian with
// fake CLIs and a stubbed sub2api admin API, and check what each worker was launched with.
import { test } from "node:test";
import { linkedCheckout } from "./git-fixtures.mjs";
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile, chmod, readFile, mkdir, realpath } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { defaults } from "../src/config.mjs";
import { initStore, configWrite, taskRead, taskWrite, atomic, runDir } from "../src/store.mjs";
import { Manager, claudeTaskId } from "../src/service.mjs";
import { readCodexSpeed, writeCodexSpeed } from "../src/worker-speed.mjs";

const BASE = "http://gw.test:8080";

async function harness(t, binaries) {
  const root = await realpath(await mkdtemp(join(tmpdir(), "gateway-workers-")));
  const saved = {
    FACTORY_HOME: process.env.FACTORY_HOME,
    PATH: process.env.PATH,
    GW_KEY: process.env.GW_KEY,
    OPENAI_API_KEY: process.env.OPENAI_API_KEY,
    GW_ADMIN_EMAIL: process.env.GW_ADMIN_EMAIL,
    GW_ADMIN_PASSWORD: process.env.GW_ADMIN_PASSWORD,
    fetch: globalThis.fetch,
  };
  t.after(async () => {
    for (const [key, value] of Object.entries(saved)) {
      if (key === "fetch") globalThis.fetch = value;
      else if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    await rm(root, { recursive: true, force: true });
  });
  process.env.FACTORY_HOME = join(root, "home");
  process.env.GW_KEY = "sk-gateway-test";
  process.env.GW_ADMIN_EMAIL = "admin@gw.test";
  process.env.GW_ADMIN_PASSWORD = "pw";
  const bin = join(root, "bin");
  await mkdir(bin);
  for (const [name, body] of Object.entries(binaries)) {
    await writeFile(join(bin, name), body);
    await chmod(join(bin, name), 0o755);
  }
  process.env.PATH = `${bin}:${saved.PATH}`;
  // sub2api: both accounts fresh, so each coordinator's own-provider gateway is eligible.
  globalThis.fetch = async (url) => {
    if (url === `${BASE}/api/v1/auth/login`)
      return { ok: true, json: async () => ({ data: { access_token: "admin-token" } }) };
    if (url === `${BASE}/api/v1/admin/accounts?page=1`)
      return {
        ok: true,
        json: async () => ({
          data: {
            items: [
              { id: 1, platform: "anthropic", type: "oauth", status: "active", schedulable: true },
              { id: 2, platform: "openai", credentials: { plan_type: "pro" }, type: "oauth", status: "active", schedulable: true, extra: { codex_7d_used_percent: 4 } },
            ],
          },
        }),
      };
    if (url === `${BASE}/api/v1/admin/accounts/1/usage?source=active&force=true`)
      return {
        ok: true,
        json: async () => ({
          data: {
            updated_at: new Date().toISOString(),
            five_hour: { utilization: 2, resets_at: null },
            seven_day: { utilization: 2, resets_at: null },
          },
        }),
      };
    throw new Error(`unexpected fetch ${url}`);
  };
  await initStore();
  return { root, repo: await linkedCheckout(root, "repo") };
}

async function gatewayConfig(provider, keyRef = "env:GW_KEY", extra = {}) {
  await configWrite({
    ...defaults(),
    ...extra,
    mode: "automatic",
    // Only the coordinator's own provider has a gateway, so routing must pick it.
    gateways: [{ name: "pool", provider, baseUrl: BASE, keyRef }],
    admin: { emailRef: "env:GW_ADMIN_EMAIL", passwordRef: "env:GW_ADMIN_PASSWORD" },
  });
}

// The run limit a brief states, which must be the value handed to that run's guardian.
const statedLimit = (text) => Number(/Run limit: the guardian stops this invocation after (\d+) seconds\./.exec(text)?.[1]);
const guardianLimit = async (id) => JSON.parse(await readFile(join(runDir(id), "job.json"), "utf8")).maxRunSeconds;

async function settle(m, id, until = (r) => r.terminal) {
  let r;
  for (let i = 0; i < 150; i++) {
    r = await m.wait(id, 1);
    if (until(r)) return r;
  }
  return r;
}

test("a Claude session delegates to Claude behind a gateway and answers its live question", async (t) => {
  const { root, repo } = await harness(t, {
    // Fake Claude: records argv and environment, asks one question, then completes.
    claude: `#!/bin/sh
printf '%s\\n' "$@" > "$ROOT/argv"
env > "$ROOT/env"
IFS= read -r first; printf '%s' "$first" > "$ROOT/stdin1"
echo '{"type":"system","subtype":"init","session_id":"sess-gateway-1"}'
echo '{"type":"control_request","request_id":"q1","request":{"subtype":"can_use_tool","tool_name":"AskUserQuestion","input":{"questions":[{"question":"Color?"}]}}}'
IFS= read -r reply; printf '%s' "$reply" > "$ROOT/stdin2"
echo '{"type":"result","subtype":"success","is_error":false,"result":"done","structured_output":{"outcome":"completed","summary":"done","evidence":["ok"]},"session_id":"sess-gateway-1"}'
`.replaceAll("$ROOT", "__ROOT__"),
  });
  await writeFile(
    join(root, "bin", "claude"),
    (await readFile(join(root, "bin", "claude"), "utf8")).replaceAll("__ROOT__", root),
  );
  await gatewayConfig("claude", undefined, { maxRunSeconds: 4321 });
  const sessionId = "aa11bb22-cc33-4dd4-8ee5-ff6677889900";
  const m = new Manager();
  t.after(() => m.viewer.close());
  await m.dispatch("codex.hook", {
    sessionId,
    event: "SessionStart",
    cwd: repo,
    permissionMode: "acceptEdits",
    model: "claude-sonnet-5-5",
    effort: "high",
  });
  // Claude stays Standard even when the operator's Codex default is Fast.
  await writeCodexSpeed("fast");
  const inspected = await m.factoryInspect({ rootKind: "claude", rootId: sessionId });
  assert.equal(inspected.route.executor, "claude");
  assert.equal(inspected.route.gateway.name, "pool");
  assert.deepEqual(inspected.selection, { model: "claude-opus-5-5", effort: "high", speed: "standard" });
  const started = await m.factoryDelegate({ rootKind: "claude", rootId: sessionId, prompt: "Paint the fence" });
  assert.equal(started.executor, "claude");
  assert.equal(started.gateway, "pool");
  assert.deepEqual(started.selection, inspected.selection);
  assert.equal(started.permissions, "acceptEdits");
  const asking = await settle(m, started.id, (r) => r.question || r.terminal);
  assert.equal(asking.question?.id, "q1");
  const pending = await m.factoryRun({ rootKind: "claude", rootId: sessionId, runId: started.id });
  assert.equal(pending.task.id, started.task.id);
  assert.equal(pending.task.status.state, "TASK_STATE_INPUT_REQUIRED");
  const answered = await m.factoryAnswer({
    rootKind: "claude",
    rootId: sessionId,
    runId: started.id,
    questionId: "q1",
    source: "root",
    reason: "Reversible fixture choice",
    answers: { "Color?": "Blue" },
  });
  assert.equal(answered.task.id, started.task.id);
  assert.equal(answered.task.status.state, "TASK_STATE_WORKING");
  const done = await settle(m, started.id);
  assert.equal(done.state, "completed");
  const argv = (await readFile(join(root, "argv"), "utf8")).trim().split("\n");
  assert.equal(argv[argv.indexOf("--permission-mode") + 1], "acceptEdits");
  assert.equal(argv[argv.indexOf("--model") + 1], "claude-opus-5-5");
  assert.deepEqual(JSON.parse(argv[argv.indexOf("--settings") + 1]), {
    env: { CLAUDE_CODE_DISABLE_FAST_MODE: "1" },
  });
  const env = await readFile(join(root, "env"), "utf8");
  assert.match(env, new RegExp(`^ANTHROPIC_BASE_URL=${BASE}$`, "m"));
  assert.match(env, /^ANTHROPIC_AUTH_TOKEN=sk-gateway-test$/m);
  assert.match(env, /^FACTORY_DELEGATED=1$/m);
  // No variable a configured reference names reaches the worker: admin login or key source.
  assert.doesNotMatch(env, /^(GW_ADMIN_PASSWORD|GW_ADMIN_EMAIL|GW_KEY|FACTORY_ADMIN_\w*)=/m);
  // A local Claude worker can ask live; its brief states the configured guardian limit.
  const brief = JSON.parse(await readFile(join(root, "stdin1"), "utf8")).message.content;
  assert.match(brief, /delegated by Claude Code\./);
  assert.match(brief, /call AskUserQuestion/);
  assert.match(brief, /Write only your own Claude memory\./);
  assert.doesNotMatch(brief, /non-interactive/);
  assert.equal(statedLimit(brief), 4321);
  assert.equal(await guardianLimit(started.id), 4321);
  const reply = JSON.parse(await readFile(join(root, "stdin2"), "utf8"));
  assert.equal(reply.response.request_id, "q1");
  assert.deepEqual(reply.response.response.updatedInput.answers, { "Color?": "Blue" });
  // The sticky primary conversation is keyed by the root checkout; its route is stored
  // separately so gateway reorder cannot change worker identity.
  const task = await taskRead(claudeTaskId(sessionId));
  assert.deepEqual(task.sessions, { [`primary:${repo}`]: "sess-gateway-1" });
  assert.deepEqual(task.workerBinding, { executor: "claude", gateway: "pool" });
  assert.equal(task.primaryCwd, repo);
  // Another Claude session cannot answer this run.
  await assert.rejects(
    m.dispatch("codex.answer", {
      sessionId: "00000000-1111-4222-8333-444455556666",
      runId: started.id,
      questionId: "q1",
      source: "claude",
      reason: "x",
    }),
    /another Claude session/,
  );
});

test("a Codex task delegates to the default Codex gateway model and effort with its mapped sandbox", async (t) => {
  const { root, repo } = await harness(t, {
    codex: `#!/bin/sh
printf '%s\\n' "$@" > "__ROOT__/argv"
env > "__ROOT__/env"
cat > "__ROOT__/stdin"
echo '{"type":"thread.started","thread_id":"0199bbbb-cccc-7ddd-8eee-ffff00001111"}'
echo '{"type":"item.completed","item":{"type":"agent_message","text":"{\\"outcome\\":\\"completed\\",\\"summary\\":\\"done\\",\\"evidence\\":[\\"ok\\"],\\"question\\":\\"\\"}"}}'
echo '{"type":"turn.completed","usage":{}}'
`,
  });
  await writeFile(
    join(root, "bin", "codex"),
    (await readFile(join(root, "bin", "codex"), "utf8")).replaceAll("__ROOT__", root),
  );
  // The key reference names the provider's own variable: the worker must still receive it.
  process.env.OPENAI_API_KEY = "sk-gateway-test";
  await gatewayConfig("codex", "env:OPENAI_API_KEY", { maxRunSeconds: 3210 });
  const m = new Manager();
  t.after(() => m.viewer.close());
  const threadId = "0199cccc-dddd-7eee-8fff-000011112222";
  // The coordinating Codex task: never-approve full access, so the worker gets full access.
  m.snapshot = async () => ({
    cwd: repo,
    model: "gpt-6-luna",
    reasoningEffort: "none",
    sandbox: { type: "dangerFullAccess" },
    approvalPolicy: "never",
  });
  const started = await m.factoryDelegate({ rootKind: "codex", rootId: threadId, prompt: "Generate the image" });
  assert.equal(started.executor, "codex");
  assert.equal(started.gateway, "pool");
  assert.deepEqual(started.selection, { model: "gpt-6.3-astra", effort: "medium", speed: "standard" });
  const done = await settle(m, started.id);
  assert.equal(done.state, "completed");
  const taskResult = await m.factoryRun({ rootKind: "codex", rootId: threadId, runId: started.id });
  assert.deepEqual(taskResult.task, {
    id: started.id,
    contextId: threadId,
    status: { state: "TASK_STATE_COMPLETED" },
  });
  const argv = (await readFile(join(root, "argv"), "utf8")).trim().split("\n");
  const overrides = argv.filter((_, i) => argv[i - 1] === "-c");
  assert.deepEqual(overrides.filter((arg) => arg.startsWith("model_provider")), [
    'model_provider="factory-gateway"',
    'model_providers.factory-gateway.name="Factory gateway"',
    `model_providers.factory-gateway.base_url="${BASE}/v1"`,
    'model_providers.factory-gateway.wire_api="responses"',
    'model_providers.factory-gateway.env_key="OPENAI_API_KEY"',
    'model_providers.factory-gateway.requires_openai_auth=false',
  ]);
  assert.ok(overrides.includes('service_tier="default"'));
  assert.equal(argv[argv.indexOf("-m") + 1], "gpt-6.3-astra");
  assert.ok(overrides.includes('model_reasoning_effort="medium"'));
  assert.ok(argv.includes("--dangerously-bypass-approvals-and-sandbox"));
  const env = await readFile(join(root, "env"), "utf8");
  assert.match(env, /^OPENAI_API_KEY=sk-gateway-test$/m);
  assert.match(env, /^FACTORY_DELEGATED=1$/m);
  assert.doesNotMatch(env, /^CODEX_THREAD_ID=/m);
  // The admin login this config references is removed; the route's own key is not.
  assert.doesNotMatch(env, /^(GW_ADMIN_PASSWORD|GW_ADMIN_EMAIL)=/m);
  // Codex cannot ask mid-run: it returns the structured needs_input report instead.
  const brief = await readFile(join(root, "stdin"), "utf8");
  assert.match(brief, /delegated by Codex\./);
  assert.match(brief, /non-interactive run: you cannot ask questions mid-task/);
  assert.match(brief, /question \(empty unless needs_input\)/);
  assert.match(brief, /Write only your own Codex memory\./);
  assert.doesNotMatch(brief, /AskUserQuestion/);
  assert.equal(statedLimit(brief), 3210);
  assert.equal(await guardianLimit(started.id), 3210);
  const task = await taskRead(threadId);
  assert.deepEqual(task.codexSessions, {
    [`primary:${repo}`]: "0199bbbb-cccc-7ddd-8eee-ffff00001111",
  });
  assert.deepEqual(task.workerBinding, { executor: "codex", gateway: "pool" });
  assert.equal(task.primaryCwd, repo);
  // An on-request task maps to a read-only sandbox: delegation never widens permissions.
  m.snapshot = async () => ({
    cwd: repo,
    model: "gpt-6-astra",
    reasoningEffort: "medium",
    sandbox: { type: "dangerFullAccess" },
    approvalPolicy: "on-request",
  });
  await assert.rejects(
    m.factoryDelegate({ rootKind: "codex", rootId: threadId, prompt: "Look only", model: "opus" }),
    /already pinned to codex/,
  );
  await assert.rejects(
    m.factoryDelegate({ rootKind: "codex", rootId: threadId, prompt: "Look only", model: "opus", provider: "codex" }),
    /belongs to a different worker provider/,
  );
  const second = await m.factoryDelegate({
    rootKind: "codex", rootId: threadId, prompt: "Look only", model: "gpt-6.3-astra", effort: "low", speed: "fast",
  });
  assert.equal(second.task.id, second.id);
  assert.notEqual(second.task.id, started.task.id);
  assert.equal(second.permissions, "read-only");
  await settle(m, second.id);
  const resumed = (await readFile(join(root, "argv"), "utf8")).trim().split("\n");
  // It resumes the gateway conversation saved by the first run.
  assert.deepEqual(resumed.slice(0, 2), ["exec", "resume"]);
  assert.ok(resumed.includes("0199bbbb-cccc-7ddd-8eee-ffff00001111"));
  assert.ok(resumed.includes('service_tier="fast"'));
  assert.equal(resumed[resumed.indexOf("-m") + 1], "gpt-6.3-astra");
  assert.ok(resumed.includes('model_reasoning_effort="low"'));
  // The same-session continuation states its own guardian's limit too.
  assert.equal(statedLimit(await readFile(join(root, "stdin"), "utf8")), 3210);
  assert.equal(await guardianLimit(second.id), 3210);
  // A question asked on another route cannot be answered on this one: a native Claude
  // worker's needs_input stays with native Claude even though the Codex gateway is chosen.
  const asked = "0199dddd-eeee-7fff-8000-111122223333";
  await mkdir(runDir(asked), { recursive: true });
  await atomic(join(runDir(asked), "run.json"), {
    id: asked,
    executor: "claude",
    threadId,
    cwd: repo,
    gateway: null,
    state: "needs_input",
    terminal: true,
    question: null,
  });
  await m.mutateTask(threadId, (current) => {
    current.runId = asked;
  });
  await assert.rejects(
    m.start({ threadId, prompt: "Blue", replySource: "codex", replyReason: "routine default" }),
    /asked its question on native claude, but routing now chooses: Pinned primary worker: codex through gateway "pool"/,
  );
  // A pinned gateway is identity, not a fresh placement recommendation. Removing it fails
  // closed instead of switching this root to native Claude or another gateway.
  await configWrite({ ...defaults(), mode: "automatic", gateways: [] });
  const unavailable = await m.inspect(threadId);
  assert.equal(unavailable.route.unavailable, true);
  assert.match(unavailable.route.reason, /Pinned gateway "pool" is missing/);
  await assert.rejects(
    m.start({ threadId, prompt: "do not reroute" }),
    /Pinned gateway "pool" is missing/,
  );
});

test("the operator Codex speed default reaches gateway workers, yields to explicit Standard and never changes a reply", async (t) => {
  const { root, repo } = await harness(t, {
    codex: `#!/bin/sh
printf '%s\\n' "$@" > "__ROOT__/argv"
prompt=$(cat)
echo '{"type":"thread.started","thread_id":"0199bbbb-cccc-7ddd-8eee-ffff00002222"}'
case "$prompt" in
  *"Ask first"*) report='{\\"outcome\\":\\"needs_input\\",\\"summary\\":\\"blocked\\",\\"evidence\\":[],\\"question\\":\\"Which?\\"}' ;;
  *) report='{\\"outcome\\":\\"completed\\",\\"summary\\":\\"done\\",\\"evidence\\":[\\"ok\\"],\\"question\\":\\"\\"}' ;;
esac
echo "{\\"type\\":\\"item.completed\\",\\"item\\":{\\"type\\":\\"agent_message\\",\\"text\\":\\"$report\\"}}"
echo '{"type":"turn.completed","usage":{}}'
`,
  });
  await writeFile(
    join(root, "bin", "codex"),
    (await readFile(join(root, "bin", "codex"), "utf8")).replaceAll("__ROOT__", root),
  );
  process.env.OPENAI_API_KEY = "sk-gateway-test";
  await gatewayConfig("codex", "env:OPENAI_API_KEY");
  const m = new Manager();
  t.after(() => m.viewer.close());
  const rootId = "0199cccc-dddd-7eee-8fff-000011113333";
  m.snapshot = async () => ({
    cwd: repo, model: "gpt-6.1-sol", reasoningEffort: "medium",
    sandbox: { type: "dangerFullAccess" }, approvalPolicy: "never",
  });
  const tiers = async () => {
    const argv = (await readFile(join(root, "argv"), "utf8")).trim().split("\n");
    return argv.filter((arg, i) => argv[i - 1] === "-c" && /^(service_tier|features\.fast_mode)/.test(arg));
  };
  const fast = ['service_tier="fast"', "features.fast_mode=true"];
  const standard = ['service_tier="default"'];
  // A fresh installation has no saved preference and stays Standard.
  assert.equal(await readCodexSpeed(), "standard");
  await writeCodexSpeed("fast");
  const inspected = await m.factoryInspect({ rootKind: "codex", rootId });
  assert.deepEqual(inspected.selection, { model: "gpt-6.3-astra", effort: "medium", speed: "fast" });
  const asked = await m.factoryDelegate({ rootKind: "codex", rootId, prompt: "Ask first" });
  assert.equal(asked.gateway, "pool");
  assert.deepEqual(asked.selection, { model: "gpt-6.3-astra", effort: "medium", speed: "fast" });
  assert.equal((await settle(m, asked.id)).state, "needs_input");
  assert.deepEqual(await tiers(), fast);
  // The reply keeps the recorded Fast intent after the operator resets the default.
  await writeCodexSpeed("standard");
  const replied = await m.factoryDelegate({
    rootKind: "codex", rootId, runId: asked.id, prompt: "Blue", replySource: "root", replyReason: "Routine fixture default",
  });
  assert.equal(replied.selection.speed, "fast");
  assert.equal((await settle(m, replied.id)).state, "completed");
  assert.deepEqual(await tiers(), fast);
  const reset = await m.factoryDelegate({ rootKind: "codex", rootId, prompt: "After reset" });
  assert.equal(reset.selection.speed, "fast");
  await settle(m, reset.id);
  assert.deepEqual(await tiers(), fast);
  await writeCodexSpeed("fast");
  const explicit = await m.factoryDelegate({ rootKind: "codex", rootId, prompt: "Ask first", speed: "standard" });
  assert.equal(explicit.selection.speed, "standard");
  assert.equal((await settle(m, explicit.id)).state, "needs_input");
  assert.deepEqual(await tiers(), standard);
  // A reply to a Standard run stays Standard while the default is Fast.
  const standardReply = await m.factoryDelegate({
    rootKind: "codex", rootId, runId: explicit.id, prompt: "Green", replySource: "root", replyReason: "Routine fixture default",
  });
  assert.equal(standardReply.selection.speed, "standard");
  await settle(m, standardReply.id);
  assert.deepEqual(await tiers(), standard);
  await assert.rejects(writeCodexSpeed("priority"), /codex-speed standard or codex-speed fast/);
  assert.equal(await readCodexSpeed(), "fast");
  await writeFile(join(process.env.FACTORY_HOME, "worker-speed.json"), JSON.stringify({ codex: "turbo" }));
  await assert.rejects(m.factoryDelegate({ rootKind: "codex", rootId, fresh: true, prompt: "Corrupt preference" }), /Invalid saved Factory Codex worker speed/);
});

for (const rootKind of ["codex", "claude"]) {
  test(`a ${rootKind} root distinguishes implicit Codex session resumes from fresh speed defaults`, async (t) => {
    const primary = "0199bbbb-cccc-7ddd-8eee-ffff00002222";
    const isolated = "0199bbbb-cccc-7ddd-8eee-ffff00003333";
    const result = { outcome: "completed", summary: "done", evidence: ["ok"], question: "" };
    const event = { type: "item.completed", item: { type: "agent_message", text: JSON.stringify(result) } };
    const { root, repo } = await harness(t, {
      codex: String.raw`#!/bin/sh
printf '%s\n' "$@" > "__ROOT__/argv"
prompt=$(cat)
case "$prompt" in *"Isolated launch"*) session=${isolated} ;; *) session=${primary} ;; esac
printf '{"type":"thread.started","thread_id":"%s"}\n' "$session"
printf '%s\n' '${JSON.stringify(event)}'
echo '{"type":"turn.completed","usage":{}}'
`,
    });
    const binary = join(root, "bin", "codex");
    await writeFile(binary, (await readFile(binary, "utf8")).replaceAll("__ROOT__", root));
    process.env.OPENAI_API_KEY = "sk-gateway-test";
    await gatewayConfig("codex", "env:OPENAI_API_KEY");
    const manager = new Manager();
    t.after(() => manager.viewer.close());
    const rootId = "0199cccc-dddd-7eee-8fff-000011113333";
    manager.snapshot = async () => ({
      cwd: repo, model: "gpt-6.1-sol", reasoningEffort: "medium",
      sandbox: { type: "dangerFullAccess" }, approvalPolicy: "never",
    });
    if (rootKind === "claude") await manager.dispatch("codex.hook", {
      sessionId: rootId, event: "SessionStart", cwd: repo, permissionMode: "auto",
      model: "claude-opus-5-5", effort: "medium",
    });
    const delegate = async (args) => {
      const run = await manager.factoryDelegate({ rootKind, rootId, ...args });
      const done = await settle(manager, run.id);
      assert.equal(done.state, "completed");
      const argv = (await readFile(join(root, "argv"), "utf8")).trim().split("\n");
      const tiers = argv.filter(arg => /^(service_tier|features\.fast_mode)/.test(arg));
      return { done, argv, tiers };
    };
    const standard = ['service_tier="default"'];
    const fast = ['service_tier="fast"', "features.fast_mode=true"];
    const initial = await delegate({ prompt: "Primary launch", speed: "standard" });
    assert.equal(initial.done.codexSession, primary);
    assert.deepEqual(initial.tiers, standard);
    await writeCodexSpeed("fast");
    const fresh = await delegate({ prompt: "Isolated launch", fresh: true });
    assert.equal(fresh.done.codexSession, isolated);
    assert.equal(fresh.done.selection.speed, "fast");
    assert.deepEqual(fresh.argv.slice(0, 2), ["exec", "--json"]);
    assert.deepEqual(fresh.tiers, fast);
    assert.deepEqual((await taskRead(initial.done.threadId)).codexSessionSpeeds, { [primary]: "standard" });
    const resumed = await delegate({ prompt: "Implicit continuation" });
    assert.equal(resumed.done.codexSession, primary);
    assert.equal(resumed.done.selection.speed, "standard");
    assert.deepEqual(resumed.argv.slice(0, 2), ["exec", "resume"]);
    assert.deepEqual(resumed.argv.slice(-2), [primary, "-"]);
    assert.deepEqual(resumed.tiers, standard);
    const overridden = await delegate({ prompt: "Explicit continuation", speed: "fast" });
    assert.deepEqual(overridden.argv.slice(-2), [primary, "-"]);
    assert.deepEqual(overridden.tiers, fast);
    let lastPrimary = overridden.done;
    if (rootKind === "claude") {
      await writeCodexSpeed("standard");
      for (let count = 0; count < 6; count++) await delegate({ prompt: "Isolated launch", fresh: true });
      const afterPrune = await delegate({ prompt: "Implicit continuation after fresh run history" });
      const task = await taskRead(claudeTaskId(rootId));
      assert.equal(task.runIds.includes(overridden.done.id), false);
      assert.deepEqual(afterPrune.argv.slice(-2), [primary, "-"]);
      assert.deepEqual(afterPrune.tiers, fast);
      lastPrimary = afterPrune.done;
      await writeCodexSpeed("fast");
    }
    const task = await taskRead(lastPrimary.threadId);
    delete task.codexSessionSpeeds;
    await taskWrite(task);
    const { speed, ...legacySelection } = lastPrimary.selection;
    manager.runs.delete(lastPrimary.id);
    await atomic(join(runDir(lastPrimary.id), "run.json"), { ...lastPrimary, selection: legacySelection });
    const legacy = await delegate({ prompt: "Legacy continuation" });
    assert.equal(legacy.done.selection.speed, "standard");
    assert.deepEqual(legacy.argv.slice(-2), [primary, "-"]);
    assert.deepEqual(legacy.tiers, standard);
  });
}

test("an explicit Factory cancellation settles only after the local guardian exits", async (t) => {
  const { repo } = await harness(t, { codex: "#!/bin/sh\nexec sleep 30\n" });
  process.env.OPENAI_API_KEY = "sk-gateway-test";
  await gatewayConfig("codex", "env:OPENAI_API_KEY");
  const m = new Manager();
  t.after(() => m.viewer.close());
  const rootId = "0199cccc-dddd-7eee-8fff-000011112222";
  const scope = { rootKind: "codex", rootId };
  m.snapshot = async () => ({
    cwd: repo, model: "gpt-6.1-sol", reasoningEffort: "medium",
    sandbox: { type: "dangerFullAccess" }, approvalPolicy: "never",
  });
  const started = await m.factoryDelegate({ ...scope, prompt: "Wait" });
  const args = { ...scope, runId: started.id };
  assert.deepEqual(await m.factoryStop(args), { stopping: started.id });
  assert.deepEqual(await m.factoryStop(args), { stopping: started.id });
  await settle(m, started.id);
  const ended = await m.factoryRun(args);
  assert.equal(ended.state, "interrupted");
  assert.equal(ended.task.status.state, "TASK_STATE_CANCELED");
});

test("a canceled question stays terminal when a new brief reuses the provider session", async (t) => {
  const { repo } = await harness(t, { codex: `#!/bin/sh
cat >/dev/null
echo '{"type":"thread.started","thread_id":"0199bbbb-cccc-7ddd-8eee-ffff00001111"}'
echo '{"type":"item.completed","item":{"type":"agent_message","text":"Which color?"}}'
echo '{"type":"turn.completed","usage":{}}'
` });
  process.env.OPENAI_API_KEY = "sk-gateway-test";
  await gatewayConfig("codex", "env:OPENAI_API_KEY");
  const m = new Manager();
  t.after(() => m.viewer.close());
  const scope = { rootKind: "codex", rootId: "0199cccc-dddd-7eee-8fff-000011112222" };
  m.snapshot = async () => ({
    cwd: repo, model: "gpt-6.1-sol", reasoningEffort: "medium",
    sandbox: { type: "dangerFullAccess" }, approvalPolicy: "never",
  });
  const started = await m.factoryDelegate({ ...scope, prompt: "Ask a question" });
  const args = { ...scope, runId: started.id };
  await settle(m, started.id);
  assert.equal((await m.factoryRun(args)).task.status.state, "TASK_STATE_INPUT_REQUIRED");
  assert.deepEqual(await m.factoryStop(args), { stopping: started.id });
  assert.equal((await m.factoryRun(args)).task.status.state, "TASK_STATE_CANCELED");
  await assert.rejects(m.factoryDelegate({
    ...args, prompt: "Blue", replySource: "root", replyReason: "Routine clarification",
  }), /not awaiting input/);
  const next = await m.factoryDelegate({ ...scope, prompt: "Start again" });
  assert.equal(next.task.id, next.id);
  assert.notEqual(next.task.id, started.task.id);
  await settle(m, next.id);
});

test("an explicit GPT model selects Codex on the first run when Claude has more quota", async (t) => {
  const { repo } = await harness(t, {
    codex: `#!/bin/sh
cat >/dev/null
echo '{"type":"thread.started","thread_id":"0199bbbb-cccc-7ddd-8eee-ffff00001111"}'
echo '{"type":"turn.completed","usage":{}}'
`,
  });
  await configWrite({
    ...defaults(),
    mode: "manual",
    gateways: [
      { name: "claude", provider: "claude", baseUrl: BASE, keyRef: "env:GW_KEY" },
      { name: "codex", provider: "codex", baseUrl: BASE, keyRef: "env:GW_KEY" },
    ],
    admin: { emailRef: "env:GW_ADMIN_EMAIL", passwordRef: "env:GW_ADMIN_PASSWORD" },
  });
  const m = new Manager();
  t.after(() => m.viewer.close());
  const threadId = "0199cccc-dddd-7eee-8fff-000011112223";
  m.snapshot = async () => ({
    cwd: repo,
    reasoningEffort: "medium",
    sandbox: { type: "dangerFullAccess" },
    approvalPolicy: "never",
  });
  const before = await m.inspect(threadId);
  assert.equal(before.binding, null);
  assert.equal(before.route.executor, "claude");
  const started = await m.factoryDelegate({
    rootKind: "codex", rootId: threadId, prompt: "Use the requested model", model: "gpt-6.1-terra",
  });
  assert.equal(started.executor, "codex");
  assert.equal(started.gateway, "codex");
  assert.equal(started.selection.model, "gpt-6.1-terra");
  assert.deepEqual((await taskRead(threadId)).workerBinding, { executor: "codex", gateway: "codex" });
  await settle(m, started.id);
});
