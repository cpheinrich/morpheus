import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { mkdir, mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { implementationProfile, repairSource, reviewProfile } from "../src/fleet-manager-repair.mjs";
import { assertRepairRemote, fetchRepairRevision, studioCheckout } from "../src/fleet-source.mjs";
import { assertRepairRoute, repairComparisonRef, repairPacket, repairTurnPatch, repairWorkerConfig,
  validateRepairPatch } from "../src/fleet-repair-worker.mjs";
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
});
