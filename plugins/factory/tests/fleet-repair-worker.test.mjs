import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { mkdir, mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { implementationProfile, repairSource, reviewProfile } from "../src/fleet-manager-repair.mjs";
import { inputObjectName } from "../src/fleet-inputs.mjs";
import { assertRepairRemote, fetchRepairRevision, studioCheckout } from "../src/fleet-source.mjs";
import { assertRepairRoute, assertReviewInvocation, repairComparisonRef, repairPacket, repairTurnPatch, repairWorkerConfig,
  reviewArtifact, reviewPacket, validateRepairPatch } from "../src/fleet-repair-worker.mjs";
import { invocationFromWorker } from "../src/fleet-receipt.mjs";
import { readWorkerConfig, workerResult } from "../src/gateway-worker.mjs";

const target = { repo: "example/fixture", ownerId: 7, pr: 12, base: "main", baseSha: "a".repeat(40),
  headRef: "work/repair", head: "b".repeat(40) };
const run = { runId: "42", scheduledAt: "2026-12-03T06:17:29Z" };
function admission(root, exactTarget = target) {
  const approval = { target: exactTarget, allowedPaths: ["tracked.txt"] };
  const enrollment = repairWorkerConfig.parse({ project: "repair", worker: { uid: "worker", hostId: "host", slotId: "slot" },
    profile: implementationProfile, provider: "claude", sourceMirror: join(root, "mirror"), approval });
  const text = JSON.stringify({ profile: implementationProfile, request: { ...run, ...approval } });
  const task = { source: repairSource(enrollment.project, implementationProfile, approval, run), selection: { provider: "claude" },
    repairWorker: enrollment.worker, brief: { text, role: "ROLE_USER", messageId: createHash("sha256").update(text).digest("hex") } };
  return { enrollment, task };
}

async function directory(t) {
  const root = await realpath(await mkdtemp(join(tmpdir(), "factory-repair-")));
  t.after(() => rm(root, { recursive: true, force: true }));
  return root;
}

test("only the exact enrolled implementation task has a route", async t => {
  const { enrollment, task } = admission(await directory(t));
  assert.deepEqual(assertRepairRoute(enrollment, task), { ...run, ...enrollment.approval });
  assert.equal(assertRepairRoute(undefined, { source: { project: "ordinary" } }), undefined);
  for (const source of [null, "codex", reviewProfile, "wrong project", "wrong repository", "wrong owner",
    "wrong head", "wrong base", "wrong branch", "wrong paths"]) {
    const mutations = {
      "wrong project": { project: "ordinary" }, "wrong repository": { repo: "other/repo" }, "wrong owner": { ownerId: 9 },
      "wrong head": { revision: target.baseSha }, "wrong base": { baseSha: target.head },
      "wrong branch": { headRef: "work/other" }, "wrong paths": { allowedPaths: ["secret.txt"] },
    };
    const candidate = { ...task, source: { ...task.source, ...mutations[source] } };
    if (source === "codex") candidate.selection = { provider: "codex" };
    if (source === reviewProfile) candidate.source.profile = reviewProfile;
    assert.throws(() => assertRepairRoute(source === null ? undefined : enrollment, candidate), /protected/);
  }
  for (const candidate of [{ ...task, repairWorker: { ...task.repairWorker, uid: "other" } },
    { ...task, brief: { ...task.brief, messageId: "unbound" } }, { ...task, inputs: [{}] }, { ...task, answerId: "saved" }])
    assert.throws(() => assertRepairRoute(enrollment, candidate), /protected/);
  assert.throws(() => assertRepairRoute(enrollment, task, "resume"), /protected/);
  const path = join(await directory(t), "worker.json");
  await writeFile(path, JSON.stringify({ version: 1, jobId: "fixture", cwd: await directory(t), effort: "medium",
    sandbox: "read-only", approvalPolicy: "never", maxRunSeconds: 300, maxLogBytes: 65536,
    gateway: { provider: "codex", name: "fixture", baseUrl: "https://fixture.invalid", keyRef: "env:FIXTURE_GATEWAY" },
    model: "gpt-6.1-sol", fleetManagerRepair: { claudeBinary: "/bin/cat", enrollment } }), { mode: 0o600 });
  await assert.rejects(readWorkerConfig(path), /dedicated protected read-only Claude worker/);
});

const git = (cwd, ...args) => execFileSync("/usr/bin/git", ["-C", cwd, ...args], { encoding: "utf8",
  stdio: ["ignore", "pipe", "pipe"] }).trim();
async function checkout(t) {
  const root = await directory(t), mirror = join(root, "mirror");
  const upstream = join(root, "upstream");
  git(root, "init", "--template=", "-b", "main", upstream);
  const commit = note => {
    git(upstream, "add", ".");
    git(upstream, "-c", "user.name=Fixture", "-c", "user.email=fixture@example.test", "commit", "-m", note);
    return git(upstream, "rev-parse", "HEAD");
  };
  await writeFile(join(upstream, "tracked.txt"), "base\n");
  await writeFile(join(upstream, "secret.txt"), "outside scope\n");
  const baseSha = commit("Base");
  git(upstream, "checkout", "-b", target.headRef);
  await writeFile(join(upstream, "tracked.txt"), "unfinished\n");
  const head = commit("Head");
  git(root, "clone", "--bare", upstream, mirror);
  git(mirror, "remote", "set-url", "origin", "https://github.com/example/fixture.git");
  const cwd = await studioCheckout(root, { mirror, attemptId: randomUUID(), comparisonRef: repairComparisonRef,
    comparisonRevision: baseSha }, head);
  return { cwd, ...admission(root, { ...target, baseSha, head }) };
}

const edit = (path, before, after) => `diff --git a/${path} b/${path}\n--- a/${path}\n+++ b/${path}\n@@ -1 +1 @@\n-${before}\n+${after}\n`;
const repair = edit("tracked.txt", "unfinished", "repaired");
test("the packet contains only approved committed blobs and the patch uses a temporary Git index", async t => {
  const { cwd, enrollment, task } = await checkout(t);
  const packet = await repairPacket(cwd, enrollment, task);
  assert.deepEqual(JSON.parse(packet.split("\n").at(-1)), { pr: target.pr, head: task.source.revision,
    files: [{ path: "tracked.txt", before: "base\n", content: "unfinished\n" }] });
  const patch = await validateRepairPatch(cwd, task.source, repair);
  assert.match(patch, /\n-unfinished\n\+repaired\n$/);
  assert.equal(git(cwd, "status", "--porcelain"), "");
  await assert.rejects(validateRepairPatch(cwd, task.source, repair + edit("secret.txt", "outside scope", "changed")), /protected/);
  await assert.rejects(validateRepairPatch(cwd, task.source, edit("tracked.txt", "outdated", "repaired")), /patch does not apply/);
  git(cwd, "update-ref", repairComparisonRef, task.source.revision);
  await assert.rejects(repairPacket(cwd, enrollment, task), /protected/);
  git(cwd, "update-ref", repairComparisonRef, task.source.baseSha);
  await writeFile(join(cwd, ".untracked"), "outside scope");
  await assert.rejects(repairPacket(cwd, enrollment, task), /protected/);
  git(enrollment.sourceMirror, "remote", "set-url", "origin", "https://github.com/example/wrong.git");
  await assert.rejects(fetchRepairRevision(enrollment.sourceMirror, task.source), /mirror does not match/);
});

test("even explicitly approved repair paths reject symlink and gitlink patches", async t => {
  const { cwd, task } = await checkout(t);
  const source = { ...task.source, allowedPaths: ["new"] };
  for (const [mode, body] of [["120000", "tracked.txt"], ["160000", `Subproject commit ${source.revision}`]]) {
    const patch = `diff --git a/new b/new\nnew file mode ${mode}\n--- /dev/null\n+++ b/new\n@@ -0,0 +1 @@\n+${body}\n`;
    await assert.rejects(validateRepairPatch(cwd, source, patch), /protected/);
  }
  assert.equal(git(cwd, "status", "--porcelain"), "");
});

const sha256 = data => createHash("sha256").update(data).digest("hex");
function reviewAdmission(fixture) {
  const enrollment = { ...fixture.enrollment, profile: reviewProfile };
  const contextId = "7".repeat(64);
  const implementation = { rootId: enrollment.project, taskId: randomUUID(), contextId, attemptId: randomUUID(),
    admissionId: randomUUID(), sessionId: randomUUID(), hostId: "author", slotId: "implementation" };
  implementation.artifact = { name: "repair.patch",
    objectName: `factory/${implementation.taskId}/${implementation.attemptId}/repair.patch`,
    type: "text/x-diff", size: Buffer.byteLength(repair), generation: "8", sha256: sha256(repair) };
  const candidate = { request: { ...run, ...enrollment.approval },
    tree: "c".repeat(40), head: "d".repeat(40), implementation };
  const admitted = (value = candidate) => {
    const text = JSON.stringify({ profile: reviewProfile, candidate: value });
    const messageId = sha256(text);
    const file = { ...implementation.artifact, generation: "9",
      objectName: inputObjectName({ contextId, project: enrollment.project, messageId }, "repair.patch") };
    return { id: randomUUID(), attempt: { id: randomUUID() }, contextId,
      source: { ...fixture.task.source, profile: reviewProfile }, selection: fixture.task.selection,
      repairWorker: enrollment.worker, brief: { text, messageId, role: "ROLE_USER" }, inputs: [file] };
  };
  return { enrollment, candidate, admitted };
}

test("review consumes exactly the sealed patch, proves both identities, and receives only the repair diff", async t => {
  const fixture = await checkout(t);
  const { enrollment, candidate, admitted } = reviewAdmission(fixture);
  const task = admitted();
  const inputs = { manifest: task.inputs, bytes: [Buffer.from(repair).toString("base64")] };
  const build = t.mock.fn((cwd, request, bytes) => {
    assert.equal(cwd, fixture.cwd);
    assert.deepEqual(request, candidate.request);
    assert.equal(bytes.toString(), repair);
    return { head: candidate.head, tree: candidate.tree, diff: repair };
  });
  const packet = () => reviewPacket(fixture.cwd, enrollment, task, inputs, build);
  const evidence = await packet();
  assert.ok(evidence.endsWith(repair));
  assert.doesNotMatch(evidence, /secret\.txt|factory-inputs|repair\.patch/);
  assert.equal(build.mock.callCount(), 1);
  for (const key of ["head", "tree"]) {
    const wrong = admitted({ ...candidate, [key]: "e".repeat(40) });
    await assert.rejects(reviewPacket(fixture.cwd, enrollment, wrong, { ...inputs, manifest: wrong.inputs }, build), /candidate evidence/);
  }
  await assert.rejects(reviewPacket(fixture.cwd, enrollment, task,
    { ...inputs, bytes: [Buffer.from("x".repeat(repair.length)).toString("base64")] }, build), /integrity failure/);
  await assert.rejects(reviewPacket(fixture.cwd, enrollment, task,
    { ...inputs, manifest: [{ ...inputs.manifest[0], generation: "10" }] }, build), /candidate evidence/);
  for (const changed of [{ inputs: [] }, { inputs: [...task.inputs, { ...task.inputs[0], name: "extra" }] },
    { selection: { provider: "claude", speed: "fast" } }, { repairWorker: { ...task.repairWorker, uid: "other" } }])
    assert.throws(() => assertRepairRoute(enrollment, { ...task, ...changed }), /protected/);
  assert.throws(() => assertRepairRoute(enrollment, task, "resume", inputs), /protected/);
  assert.throws(() => assertReviewInvocation(candidate, { taskId: task.id, attemptId: candidate.implementation.attemptId }, randomUUID()), /protected/);
  assert.equal(build.mock.callCount(), 3);
});

test("upstream PR, branch and main must attest the exact pins", () => {
  const base = "refs/heads/main", branch = "refs/heads/work/repair", pull = "refs/pull/12/head";
  const rows = [`ref: ${base}\tHEAD`, `${target.baseSha}\tHEAD`, `${target.baseSha}\t${base}`,
    `${target.head}\t${branch}`, `${target.head}\t${pull}`];
  const source = { baseSha: target.baseSha, revision: target.head };
  const check = lines => assertRepairRemote(lines.join("\n"), source, branch, pull, base);
  assert.equal(check(rows), undefined);
  for (const row of rows) assert.throws(() => check(rows.filter(value => value !== row)), /pins differ/);
});

test("native repair proof requires one tool-free successful terminal turn and verified cleanup", async t => {
  const root = await directory(t);
  const prior = process.env.FACTORY_HOME;
  process.env.FACTORY_HOME = root;
  t.after(() => { if (prior === undefined) delete process.env.FACTORY_HOME; else process.env.FACTORY_HOME = prior; });
  const { task } = admission(root);
  const admissionId = randomUUID(), sessionId = randomUUID();
  const dir = join(root, "unattended", admissionId);
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, "admission.json"), JSON.stringify({ admissionId, sessionId: null,
    binding: { profile: implementationProfile, gateway: { provider: "claude" }, fleet: { source: task.source } } }));
  const init = { type: "system", subtype: "init", session_id: sessionId, tools: [], mcp_servers: [] };
  const result = JSON.stringify({ pr: target.pr, head: target.head, patch: repair });
  const terminal = { type: "result", subtype: "success", is_error: false, session_id: sessionId, num_turns: 1, result };
  const recover = async (events, cleanupVerified = true) => {
    await writeFile(join(dir, "process.json"), JSON.stringify({ runId: admissionId, state: "exited", cleanupVerified, exitCode: 0 }));
    await writeFile(join(dir, "events.jsonl"), events.map(row => JSON.stringify(row)).join("\n"));
    return workerResult(admissionId);
  };
  const verified = await recover([init, terminal]);
  assert.deepEqual(invocationFromWorker(verified), { launch: "session", admissionId, sessionId, profile: implementationProfile, timing: undefined });
  assert.deepEqual(verified.result, { outcome: "completed", summary: repair, evidence: [] });
  for (const events of [[init, terminal, terminal], [{ ...init, tools: ["Bash"] }, terminal],
    [init, { ...terminal, session_id: randomUUID() }], [init, { ...terminal, num_turns: 2 }]])
    assert.equal((await recover(events)).result.outcome, "failed");
  assert.equal(invocationFromWorker(await recover([init, terminal], false)), undefined);
  assert.equal(repairTurnPatch(result.replace(target.head, target.baseSha), task.source), undefined);
  assert.equal(repairTurnPatch(JSON.stringify({ pr: target.pr, head: target.head, patch: "" }), task.source), "");
});

test("review creates a bound clear artifact only after one clean native turn and verified termination", async t => {
  const root = await directory(t);
  const prior = process.env.FACTORY_HOME;
  process.env.FACTORY_HOME = root;
  t.after(() => { if (prior === undefined) delete process.env.FACTORY_HOME; else process.env.FACTORY_HOME = prior; });
  const { candidate, admitted } = reviewAdmission(admission(root));
  const task = admitted();
  const admissionId = randomUUID(), sessionId = randomUUID();
  const dir = join(root, "unattended", admissionId);
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, "admission.json"), JSON.stringify({ admissionId, sessionId: null, binding: {
    profile: reviewProfile, gateway: { provider: "claude" }, fleet: { taskId: task.id, attemptId: task.attempt.id, repairTask: task },
  } }));
  const init = { type: "system", subtype: "init", session_id: sessionId, tools: [], mcp_servers: [] };
  const terminal = { type: "result", subtype: "success", is_error: false, session_id: sessionId, num_turns: 1, result: '{"verdict":"clear"}' };
  const observe = async (events, cleanupVerified = true) => {
    await writeFile(join(dir, "process.json"), JSON.stringify({ runId: admissionId, state: "exited", cleanupVerified, exitCode: 0 }));
    await writeFile(join(dir, "events.jsonl"), events.map(row => JSON.stringify(row)).join("\n"));
    const worker = await workerResult(admissionId);
    return { ...worker, invocation: invocationFromWorker(worker) };
  };
  const live = new AbortController().signal;
  const valid = await observe([init, terminal]);
  assert.equal(valid.invocation.profile, reviewProfile);
  assert.deepEqual(JSON.parse(reviewArtifact(task, admissionId, valid, live)),
    { version: 1, verdict: "clear", candidateSha256: task.brief.messageId });
  assert.equal(reviewArtifact(task, randomUUID(), valid, live), undefined);
  assert.equal(reviewArtifact(task, admissionId, valid, AbortSignal.abort()), undefined);
  const reused = candidate.implementation.sessionId;
  for (const events of [[init, terminal, terminal], [{ ...init, tools: ["Read"] }, terminal],
    [{ ...init, session_id: reused }, { ...terminal, session_id: reused }],
    [init, { ...terminal, result: '{"verdict":"blocked"}' }], [init, { ...terminal, result: "clear" }],
    [init, { ...terminal, result: '{"verdict":"blocked","verdict":"clear"}' }],
    [init, { ...terminal, result: JSON.stringify({ verdict: "clear", tree: candidate.tree }) }]]) {
    assert.equal(reviewArtifact(task, admissionId, await observe(events), live), undefined);
  }
  assert.equal(reviewArtifact(task, admissionId, await observe([init, terminal], false), live), undefined);
});
