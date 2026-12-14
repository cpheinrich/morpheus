import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setImmediate } from "node:timers/promises";
import { test } from "node:test";
import { reportedPullRequests } from "../src/fleet-display.mjs";
import { createFleetRunner } from "../src/fleet-runner.mjs";
import { implementationProfile, reviewProfile } from "../src/fleet-manager-repair.mjs";

const taskId = "01890000-0000-7000-8000-000000000001";
const attemptId = "01890000-0000-7000-8000-000000000002";
const admissionId = "01890000-0000-7000-8000-000000000003";
const working = "TASK_STATE_WORKING";
const awaiting = "TASK_STATE_INPUT_REQUIRED";
const uncertain = "TASK_STATE_UNSPECIFIED";
const output = (outcome, extra = {}) => ({
  terminationVerified: true,
  sessionId: "native-session-id",
  result: { outcome, summary: "Worker response", ...extra },
});

test("a qualified repair runner presents the implementation capability without opening clarification", async t => {
  const f = await fixture(t);
  assert.throws(() => createFleetRunner({ ...f.options, repairProfile: "unknown-repair" }), /does not support/);
  f.task.repairWorker = { uid: "worker", hostId: "host", slotId: "slot" };
  const runner = createFleetRunner({ ...f.options, repairProfile: implementationProfile, cleanupInputs: async () => true });
  assert.equal(await runner.tick(), "running");
  const launch = await f.started();
  assert.equal(launch.resume, null);
  assert.equal(f.calls[0][0], "heartbeat");
  assert.deepEqual(f.calls[0][1], { available: true, capacity: 1, repairProfile: implementationProfile });
  assert.equal(f.calls[1][0], "claim");
  assert.equal(f.calls[1][1].repairProfile, implementationProfile);
  assert.equal(f.calls[1][1].privateInputs, undefined);
  launch.resolve(output("needs_input", { question: "Please continue." }));
  await setImmediate();
  await runner.tick();
  assert.equal(f.task.state, "TASK_STATE_FAILED");
  assert.equal(f.calls.some(([operation]) => operation === "question"), false);
});

test("a qualified review advertises sealed inputs and keeps an interrupted clear out of the settlement journal", async t => {
  const f = await fixture(t);
  f.task.source = { project: "repair", profile: reviewProfile };
  f.task.repairWorker = { uid: "reviewer", hostId: "host", slotId: "review" };
  f.task.inputs = [{ name: "repair.patch" }];
  const options = { ...f.options, repairProfile: reviewProfile, cleanupInputs: async () => true };
  const runner = createFleetRunner(options);
  assert.equal(await runner.tick(), "running");
  const launch = await f.started();
  assert.deepEqual(f.calls[0][1], { available: true, capacity: 1, repairProfile: reviewProfile, privateInputs: true });
  assert.equal(f.calls[1][1].privateInputs, true);
  assert.equal(launch.resume, null);
  const running = JSON.parse(await readFile(f.options.journalPath, "utf8"));
  const invocation = { launch: "session", admissionId: running.admissionId, sessionId: attemptId, profile: reviewProfile };
  launch.resolve({ ...output("completed", { artifacts: ["review.json"] }), invocation });
  await setImmediate();
  f.dropFinish("before");
  await assert.rejects(runner.tick(), /lost reply/);
  assert.equal(JSON.parse(await readFile(f.options.journalPath, "utf8")).phase, "running");
  f.dropFinish();
  const recovered = createFleetRunner({ ...options, recover: async () => ({ terminationVerified: true, invocation }) });
  await recovered.tick();
  assert.equal(f.task.state, "TASK_STATE_FAILED");
  assert.equal(f.task.result.artifacts, undefined);
});
async function fixture(t) {
  const dir = await mkdtemp(join(tmpdir(), "factory-runner-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const journalPath = join(dir, "runner.json");
  const task = { id: taskId, state: "TASK_STATE_SUBMITTED", brief: { text: "private brief" } };
  const calls = [];
  const executions = [];
  const starts = Array.from({ length: 2 }, () => Promise.withResolvers());
  let answer;
  let allowRenew = true;
  let dropFinish;
  const handlers = {
    heartbeat: ({ available }) => ({ tasks: available ? [taskId] : [] }),
    claim: ({ attemptId: id }) => {
      if (task.attempt) return { attempt: task.attempt, replay: true };
      task.state = working;
      task.attempt = { id };
      return { attempt: task.attempt, replay: false, task };
    },
    inspect: () => ({ task, answer }),
    renew: () => ({ renewed: allowRenew }),
    question: ({ questionId }) => {
      task.state = awaiting;
      task.questionId = questionId;
      task.answerId = null;
      return { replay: false };
    },
    finish: ({ cleanupVerified, outcome, result }) => {
      if (dropFinish === "before") throw new Error("lost reply");
      if (result?.pullRequests) reportedPullRequests.parse(result.pullRequests);
      task.state = cleanupVerified ? outcome : uncertain;
      if (cleanupVerified) {
        task.result = result;
        task.lastAttempt = task.attempt;
        task.attempt = null;
      }
      if (dropFinish === "after") throw new Error("lost reply");
      return { settled: cleanupVerified };
    },
  };
  const options = {
    journalPath,
    async call(operation, body) {
      calls.push([operation, structuredClone(body)]);
      return handlers[operation](body);
    },
    async execute(args) {
      const journal = JSON.parse(await readFile(journalPath, "utf8"));
      const turn = Promise.withResolvers();
      const execution = { ...args, journal, resolve: turn.resolve };
      executions.push(execution);
      starts[executions.length - 1]?.resolve(execution);
      return turn.promise;
    },
  };
  const runner = createFleetRunner(options);
  return {
    runner, options, task, calls, executions,
    started: (index = 0) => starts[index].promise,
    journal: async () => JSON.parse(await readFile(journalPath, "utf8")),
    respond(text) {
      answer = { messageId: "reply", replyTo: task.questionId, text };
      task.answerId = answer.messageId;
      task.state = working;
    },
    loseLease() { allowRenew = false; },
    dropFinish(phase) { dropFinish = phase; },
  };
}

test("persists the exact attempt and admission before one execution and publishes only its verified result", async (t) => {
  const { runner, options, task, calls, executions, started } = await fixture(t);
  const firstTick = runner.tick();
  assert.equal(await runner.tick(), "busy");
  assert.equal(await firstTick, "running");
  const run = await started();
  assert.equal(executions.length, 1);
  assert.deepEqual(run.journal, {
    version: 1, taskId, attemptId: task.attempt.id, phase: "running",
    admissionId: run.admissionId, answerId: null,
  });
  assert.equal(run.resume, null);
  assert.equal(run.prompt, "private brief");
  const artifacts = [{ name: "report.pdf", generation: "42" }];
  const pullUrl = "https://github.com/owner/repo/pull/71";
  run.resolve(output("completed", { artifacts, evidence: [
    `https://github.com/owner/${"z".repeat(151)}/pull/70`,
    `${" ".repeat(2000 - pullUrl.length)}${pullUrl}/files`,
    "https://github.com/owner/repo/pull/42",
  ] }));
  await setImmediate();
  assert.equal(await runner.tick(), "settled");
  assert.deepEqual(calls.at(-1), ["finish", {
    taskId, attemptId: run.journal.attemptId, outcome: "TASK_STATE_COMPLETED",
    result: { summary: "Worker response", artifacts, pullRequests: [{ repository: "owner/repo", number: 42 }] }, cleanupVerified: true,
  }]);
  await assert.rejects(readFile(options.journalPath), { code: "ENOENT" });
});

test("a verified clarification resumes on its exact previous admission with a fresh admission ID", async (t) => {
  const { runner, options, task, calls, executions, journal, respond, started } = await fixture(t);
  assert.equal(await runner.tick(), "running");
  const first = await started();
  const blocker = "fixture-check: fixture missing. Which fixture should I use?";
  first.resolve(output("needs_input", { question: blocker }));
  await setImmediate();
  assert.equal(await runner.tick(), "waiting");
  assert.equal((await journal()).questionId, task.questionId);
  assert.equal((await journal()).admissionId, first.admissionId);
  assert.equal(task.state, awaiting);
  assert.equal(calls.find(([operation]) => operation === "question")[1].text, blocker);

  respond("private reply");
  // Waiting is a verified process exit, so an owned answer is resumable after
  // the host restarts, without relaunching the old admission.
  const restarted = createFleetRunner(options);
  assert.equal(await restarted.tick(), "running");
  const second = await started(1);
  assert.equal(second.resume, first.admissionId);
  assert.notEqual(second.admissionId, first.admissionId);
  assert.equal(second.journal.attemptId, first.journal.attemptId);
  assert.equal(second.journal.answerId, "reply");
  assert.equal(second.prompt, "private reply");
  assert.equal(executions.length, 2);
});

test("a verified invocation deadline settles as failed with its partial artifacts", async (t) => {
  const { runner, task, started } = await fixture(t);
  assert.equal(await runner.tick(), "running");
  const run = await started();
  const artifacts = ["waveform.mp4", "validation.txt"];
  run.resolve({ ...output("failed", { artifacts }), diagnosticCode: "deadline_reached" });
  await setImmediate();
  assert.equal(await runner.tick(), "settled");
  assert.equal(task.state, "TASK_STATE_FAILED");
  assert.deepEqual(task.result, {
    summary: "Worker reached its invocation deadline. Any returned artifacts are partial.", diagnosticCode: "deadline_reached", artifacts,
  });
});

test("the artifact count diagnosis is surfaced only from a trusted executor failure", async (t) => {
  const summary = "The worker declared more than 8 output artifacts. Return the required files and select fewer optional captures.";
  for (const diagnosticCode of ["executor_invocation_failed", undefined]) {
    const { runner, task, started } = await fixture(t);
    assert.equal(await runner.tick(), "running");
    const run = await started();
    run.resolve({ ...output("failed", { summary }), diagnosticCode });
    await setImmediate();
    assert.equal(await runner.tick(), "settled");
    assert.equal(task.state, "TASK_STATE_FAILED");
    assert.deepEqual(task.result, diagnosticCode
      ? { summary, diagnosticCode }
      : { summary: "Worker did not complete the task." });
  }
});

test("a cancellation committed during the first renewal prevents execution", async (t) => {
  const { options, task, executions } = await fixture(t);
  const call = options.call;
  options.call = async (op, input) => {
    const reply = structuredClone(await call(op, input));
    if (op === "renew") task.cancelRequestedAt = 1;
    return reply;
  };
  assert.equal(await createFleetRunner(options).tick(), "settled");
  assert.equal(task.state, "TASK_STATE_CANCELED");
  assert.equal(executions.length, 0);
});

test("a cancellation committed during renewal prevents execution after source preparation", async (t) => {
  const { options, task, executions } = await fixture(t);
  task.source = { checkout: "git" };
  options.prepare = async () => true;
  const call = options.call;
  let renewals = 0;
  options.call = async (op, input) => {
    const reply = structuredClone(await call(op, input));
    if (op === "renew" && ++renewals === 2) task.cancelRequestedAt = 1;
    return reply;
  };
  const runner = createFleetRunner(options);
  assert.equal(await runner.tick(), "preparing");
  await setImmediate();
  assert.equal(await runner.tick(), "settled");
  assert.equal(task.state, "TASK_STATE_CANCELED");
  assert.equal(executions.length, 0);
});

test("a cancellation committed during renewal prevents relaunching after an answer", async (t) => {
  const { options, task, executions, respond, started } = await fixture(t);
  const call = options.call;
  options.call = async (op, input) => {
    const reply = structuredClone(await call(op, input));
    if (op === "renew" && task.answerId) task.cancelRequestedAt = 1;
    return reply;
  };
  const runner = createFleetRunner(options);
  assert.equal(await runner.tick(), "running");
  (await started()).resolve(output("needs_input", { question: "Which fixture?" }));
  await setImmediate();
  assert.equal(await runner.tick(), "waiting");
  respond("The existing fixture");
  assert.equal(await runner.tick(), "settled");
  assert.equal(task.state, "TASK_STATE_CANCELED");
  assert.equal(executions.length, 1);
});

test("a cancellation signals the worker and only verified cleanup releases the attempt", async (t) => {
  const { runner, task, calls, started, journal } = await fixture(t);
  await runner.tick();
  const run = await started();
  task.cancelRequestedAt = 1;
  assert.equal(await runner.tick(), "running");
  assert.equal(run.signal.aborted, true);
  assert.equal(calls.some(([operation]) => operation === "finish"), false);
  run.resolve({ terminationVerified: false });
  await setImmediate();
  assert.equal(await runner.tick(), "held");
  assert.equal(calls.at(-1)[1].cleanupVerified, false);
  assert.equal(task.state, uncertain);
  assert.equal((await journal()).admissionId, run.admissionId);
});

test("a verified stop after cancellation produces canceled rather than completed", async (t) => {
  const { runner, task, calls, started } = await fixture(t);
  await runner.tick();
  const run = await started();
  task.cancelRequestedAt = 1;
  await runner.tick();
  run.resolve(output("completed"));
  await setImmediate();
  assert.equal(await runner.tick(), "settled");
  assert.equal(calls.at(-1)[1].outcome, "TASK_STATE_CANCELED");
  assert.equal(calls.at(-1)[1].cleanupVerified, true);
});

test("restart after the durable launch boundary holds the attempt without replay", async (t) => {
  const { options, task, executions, calls, journal } = await fixture(t);
  task.attempt = { id: attemptId };
  task.state = working;
  await writeFile(options.journalPath, JSON.stringify({
    version: 1, taskId, attemptId, phase: "running", admissionId,
  }), { mode: 0o600 });
  assert.equal(await createFleetRunner(options).tick(), "held");
  assert.equal(calls.at(-1)[1].cleanupVerified, false);
  assert.equal((await journal()).admissionId, admissionId);
  assert.deepEqual(executions, []);
});

test("restart before the durable launch boundary releases a replayed claim without spawning", async (t) => {
  const { options, task, executions, calls } = await fixture(t);
  task.attempt = { id: attemptId };
  task.state = working;
  await writeFile(options.journalPath, JSON.stringify({
    version: 1, taskId, attemptId, phase: "claiming",
  }), { mode: 0o600 });
  assert.equal(await createFleetRunner(options).tick(), "settled");
  assert.equal(calls.at(-1)[1].cleanupVerified, true);
  assert.deepEqual(calls.at(-1)[1].invocation, { launch: "never-launched", admissionId: null, sessionId: null });
  assert.deepEqual(executions, []);
});

test("lease loss aborts execution and prevents publishing even a later verified success", async (t) => {
  const { runner, started, loseLease, calls } = await fixture(t);
  await runner.tick();
  const run = await started();
  loseLease();
  assert.equal(await runner.tick(), "held");
  assert.equal(run.signal.aborted, true);
  run.resolve(output("completed", { artifacts: [{ name: "stale.pdf" }] }));
  await setImmediate();
  assert.equal(await runner.tick(), "settled");
  assert.deepEqual(calls.at(-1)[1].result, { summary: "Runner lease could not be renewed." });
  assert.equal(calls.at(-1)[1].outcome, "TASK_STATE_FAILED");
});

test("transient inspect and renew failures preserve one execution within its confirmed lease", async (t) => {
  const { options, started, executions, calls } = await fixture(t);
  let failOperation;
  const runner = createFleetRunner({ ...options, call: async (operation, body) => {
    if (operation === failOperation) throw Object.assign(new Error("connection reset"), { retryable: true });
    return options.call(operation, body);
  } });
  assert.equal(await runner.tick(), "running");
  const run = await started();
  for (const operation of ["inspect", "renew"]) {
    failOperation = operation;
    assert.equal(await runner.tick(), "reconciling");
    assert.equal(run.signal.aborted, false);
  }
  failOperation = undefined;
  run.resolve(output("completed"));
  await setImmediate();
  assert.equal(await runner.tick(), "settled");
  assert.equal(executions.length, 1);
  assert.equal(calls.at(-1)[1].outcome, "TASK_STATE_COMPLETED");
});

test("an acknowledged longer grant survives a 74-second outage without starting over", async (t) => {
  let time = 0;
  t.mock.method(performance, "now", () => time);
  const { options, started, executions, calls } = await fixture(t);
  let disconnected = false;
  const runner = createFleetRunner({ ...options, call: async (op, data) => {
    if (disconnected && op === "inspect") throw Object.assign(new Error("connection reset"), { retryable: true });
    if (op === "renew") return { renewed: true, leaseMs: 120_000 };
    return options.call(op, data);
  } });
  assert.equal(await runner.tick(), "running");
  const run = await started();
  disconnected = true;
  time = 74_000;
  assert.equal(await runner.tick(), "reconciling");
  assert.equal(run.signal.aborted, false);
  disconnected = false;
  run.resolve(output("completed"));
  await setImmediate();
  assert.equal(await runner.tick(), "settled");
  assert.equal(executions.length, 1);
  assert.equal(calls.at(-1)[1].outcome, "TASK_STATE_COMPLETED");
});

test("an invalid advertised grant cannot launch a worker", async (t) => {
  for (const leaseMs of [120_001, null]) {
    const { options, executions, calls } = await fixture(t);
    const runner = createFleetRunner({ ...options, call: async (op, data) => op === "renew"
      ? { renewed: true, leaseMs } : options.call(op, data) });
    assert.equal(await runner.tick(), "settled");
    assert.equal(executions.length, 0);
    assert.equal(calls.at(-1)[1].outcome, "TASK_STATE_FAILED");
  }
});

test("a malformed live renewal stops the worker without publishing its output", async (t) => {
  const { options, started, calls } = await fixture(t);
  let malformed = false;
  const runner = createFleetRunner({ ...options, call: async (op, data) => malformed && op === "renew"
    ? { renewed: true, leaseMs: null } : options.call(op, data) });
  assert.equal(await runner.tick(), "running");
  const run = await started();
  malformed = true;
  assert.equal(await runner.tick(), "held");
  assert.equal(run.signal.aborted, true);
  run.resolve(output("completed", { artifacts: [{ name: "stale.pdf" }] }));
  await setImmediate();
  assert.equal(await runner.tick(), "settled");
  assert.equal(calls.at(-1)[1].result.artifacts, undefined);
});

test("the last confirmed lease still aborts a worker while inspect is stalled", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const { options, started, calls } = await fixture(t);
  const stalledInspect = Promise.withResolvers();
  const inspecting = Promise.withResolvers();
  let stall = false;
  const runner = createFleetRunner({ ...options, call: async (operation, body) => {
    if (stall && operation === "inspect") {
      inspecting.resolve();
      return stalledInspect.promise;
    }
    return options.call(operation, body);
  } });
  assert.equal(await runner.tick(), "running");
  const run = await started();
  stall = true;
  const tick = runner.tick();
  await inspecting.promise;
  t.mock.timers.tick(60_000);
  assert.equal(run.signal.aborted, true);
  stalledInspect.reject(Object.assign(new Error("connection reset"), { retryable: true }));
  await assert.rejects(tick, /connection reset/);
  stall = false;
  run.resolve(output("completed", { artifacts: [{ name: "stale.pdf" }] }));
  await setImmediate();
  assert.equal(await runner.tick(), "settled");
  assert.equal(calls.at(-1)[1].outcome, "TASK_STATE_FAILED");
  assert.equal(calls.at(-1)[1].result.artifacts, undefined);
});

test("a renewal response at the previous deadline cannot rescue late output before the timer fires", async (t) => {
  let time = 0;
  t.mock.method(performance, "now", () => time);
  const { options, started, calls } = await fixture(t);
  let late = false;
  const renewing = Promise.withResolvers();
  const renewalReply = Promise.withResolvers();
  const runner = createFleetRunner({ ...options, call: async (operation, body) => {
    if (late && operation === "renew") {
      renewing.resolve();
      return renewalReply.promise;
    }
    return options.call(operation, body);
  } });
  assert.equal(await runner.tick(), "running");
  const run = await started();
  late = true;
  time = 58_000;
  const tick = runner.tick();
  await renewing.promise;
  time = 59_000;
  run.resolve(output("completed", { artifacts: [{ name: "stale.pdf" }] }));
  await setImmediate();
  renewalReply.resolve({ renewed: true });
  assert.equal(await tick, "settled");
  assert.equal(run.signal.aborted, true);
  assert.equal(calls.at(-1)[1].outcome, "TASK_STATE_FAILED");
  assert.equal(calls.at(-1)[1].result.artifacts, undefined);
});

test("restart settles the exact admission once its cleanup is proven without executing again", async (t) => {
  const { options, task, executions, calls } = await fixture(t);
  task.attempt = { id: attemptId };
  task.state = working;
  task.source = { project: "project-two", checkout: "git" };
  await writeFile(options.journalPath, JSON.stringify({
    version: 1, taskId, attemptId, phase: "running", admissionId,
  }), { mode: 0o600 });
  let verified = false;
  const reads = [];
  const runner = createFleetRunner({ ...options, recover: async (id, observed) => { reads.push([id, observed.source.project]); return verified; } });
  assert.equal(await runner.tick(), "held");
  assert.equal(task.state, uncertain);
  verified = true;
  assert.equal(await runner.tick(), "settled");
  assert.deepEqual(reads, [[admissionId, "project-two"], [admissionId, "project-two"]]);
  assert.deepEqual(executions, []);
  assert.deepEqual(calls.filter(([op]) => op === "finish").map(([, body]) => body.cleanupVerified), [false, true]);
  await assert.rejects(readFile(options.journalPath), { code: "ENOENT" });
});

test("late cleanup restores a completed result during the same supervised lease", async (t) => {
  const { options, task, started, calls } = await fixture(t);
  let recoveredID;
  const runner = createFleetRunner({ ...options, recover: async (id, observed, restore) => {
    recoveredID = id;
    assert.equal(observed.id, taskId);
    assert.equal(restore.canPublish(), true);
    return {
      terminationVerified: true,
      invocation: { launch: "session", admissionId: id, sessionId: "01890000-0000-7000-8000-000000000005" },
      result: { outcome: "completed", summary: "Retained handoff", artifacts: ["handoff.json"] },
    };
  } });
  assert.equal(await runner.tick(), "running");
  const run = await started();
  run.resolve({ terminationVerified: false });
  await setImmediate();
  assert.equal(await runner.tick(), "settled");
  assert.equal(recoveredID, run.admissionId);
  assert.equal(task.state, "TASK_STATE_COMPLETED");
  assert.deepEqual(calls.at(-1)[1].result, { summary: "Retained handoff", artifacts: ["handoff.json"] });
});

test("late cleanup can recover the artifact count diagnosis during the same supervised lease", async (t) => {
  const { options, task, started, calls } = await fixture(t);
  const summary = "The worker declared more than 8 output artifacts. Return the required files and select fewer optional captures.";
  const runner = createFleetRunner({ ...options, recover: async (id, observed, restore) => {
    assert.equal(observed.id, taskId);
    assert.equal(restore.canPublish(), true);
    return {
      terminationVerified: true,
      invocation: { launch: "session", admissionId: id, sessionId: "01890000-0000-7000-8000-000000000005" },
      diagnosticCode: "executor_invocation_failed",
      result: { outcome: "failed", summary },
    };
  } });
  assert.equal(await runner.tick(), "running");
  const run = await started();
  run.resolve({ terminationVerified: false });
  await setImmediate();
  assert.equal(await runner.tick(), "settled");
  assert.equal(task.state, "TASK_STATE_FAILED");
  assert.deepEqual(task.result, { summary, diagnosticCode: "executor_invocation_failed" });
  assert.deepEqual(calls.at(-1)[1].invocation, {
    launch: "session", admissionId: run.admissionId, sessionId: "01890000-0000-7000-8000-000000000005",
  });
});

test("restart during source preparation settles as never launched", async (t) => {
  const { options, task, executions, journal, calls } = await fixture(t);
  task.source = { checkout: "git" };
  const started = Promise.withResolvers();
  const release = Promise.withResolvers();
  const recover = () => assert.fail("no guardian was launched");
  const runner = createFleetRunner({
    ...options, recover,
    async prepare() { started.resolve(); return release.promise; },
  });
  assert.equal(await runner.tick(), "preparing");
  await started.promise;
  const record = await journal();
  assert.equal(record.phase, "preparing");
  assert.equal(record.admissionId, undefined);
  const restarted = createFleetRunner({ ...options, recover });
  assert.equal(await restarted.tick(), "settled");
  assert.equal(task.state, "TASK_STATE_FAILED");
  assert.equal(calls.at(-1)[1].cleanupVerified, true);
  assert.equal(executions.length, 0);
  release.resolve(true);
});

test("a restarted supervisor replays the same attested settlement before or after a lost finish reply", async (t) => {
  for (const lost of ["before", "after"]) {
    const { runner, options, calls, executions, started, journal, dropFinish } = await fixture(t);
    assert.equal(await runner.tick(), "running");
    const run = await started();
    const invocation = { launch: "session", admissionId: run.admissionId, sessionId: attemptId };
    run.resolve({ ...output("completed"), invocation });
    await setImmediate();
    dropFinish(lost);
    await assert.rejects(runner.tick(), /lost reply/);
    assert.equal((await journal()).phase, "finishing");
    const firstFinish = calls.at(-1);
    dropFinish();
    assert.equal(await createFleetRunner(options).tick(), "settled");
    assert.deepEqual(calls.at(-1), firstFinish);
    assert.deepEqual(firstFinish[1].invocation, invocation);
    assert.equal(executions.length, 1);
  }
});

test("supervisor recovery carries the exact admission receipt, never proof from another admission", async (t) => {
  const { options, task, calls, executions } = await fixture(t);
  task.attempt = { id: attemptId };
  task.state = working;
  await writeFile(options.journalPath, JSON.stringify({ version: 1, taskId, attemptId, phase: "running", admissionId }), { mode: 0o600 });
  const invocation = { launch: "session", admissionId, sessionId: taskId };
  let recovered = { terminationVerified: false, invocation: { ...invocation, admissionId: attemptId } };
  const runner = createFleetRunner({ ...options, recover: async () => recovered });
  assert.equal(await runner.tick(), "held");
  assert.equal(calls.at(-1)[1].invocation, undefined);
  recovered = { terminationVerified: true, invocation };
  assert.equal(await runner.tick(), "settled");
  assert.deepEqual(calls.at(-1)[1].invocation, invocation);
  assert.deepEqual(executions, []);
});

for (const diagnosticCode of ["source_fetch_failed", "checkout_failed", "executor_invocation_failed"]) {
  test(`prelaunch ${diagnosticCode} survives the durable settlement without launching`, async t => {
    const f = await fixture(t);
    f.task.source = { checkout: "git" };
    const runner = createFleetRunner({ ...f.options, prepare: async () => ({ prepared: false, diagnosticCode }) });
    assert.equal(await runner.tick(), "preparing");
    await setImmediate();
    assert.equal(await runner.tick(), "settled");
    assert.equal(f.task.result.diagnosticCode, diagnosticCode);
    assert.deepEqual(f.calls.at(-1)[1].invocation, { launch: "never-launched", admissionId: null, sessionId: null });
    assert.deepEqual(f.executions, []);
  });
}

test("late cleanup loses result authority before upload on stop or the monotonic boundary", async (t) => {
  for (const condition of ["stop", "cutoff"]) {
    await t.test(condition, async (t) => {
      let now = 0;
      t.mock.method(performance, "now", () => now);
      const { options, started, task } = await fixture(t);
      const awaitingProof = Promise.withResolvers(), releaseProof = Promise.withResolvers();
      const runner = createFleetRunner({ ...options, recover: async (id, _task, restore) => {
        assert.equal(restore.canPublish(), true);
        awaitingProof.resolve();
        await releaseProof.promise;
        assert.equal(restore.canPublish(), false);
        return {
          terminationVerified: true,
          invocation: { launch: "session", admissionId: id, sessionId: "01890000-0000-7000-8000-000000000005" },
          result: { outcome: "completed", summary: "Late result", artifacts: ["handoff.json"] },
        };
      } });
      await runner.tick();
      (await started()).resolve({ terminationVerified: false });
      await setImmediate();
      const finishing = runner.tick();
      await awaitingProof.promise;
      if (condition === "stop") runner.stop();
      else now = 59_000;
      releaseProof.resolve();
      assert.equal(await finishing, "settled");
      assert.equal(task.state, "TASK_STATE_FAILED");
      assert.equal(task.result.artifacts, undefined);
    });
  }
});
