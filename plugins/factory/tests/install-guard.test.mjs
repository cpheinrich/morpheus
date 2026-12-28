import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, rm, lstat, writeFile, utimes, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { withInstallReservation } from "../scripts/install-guard.mjs";
import { call } from "../src/client.mjs";
import http from "node:http";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), "install-guard-"));
  const prior = process.env.FACTORY_HOME;
  process.env.FACTORY_HOME = root;
  t.after(async () => {
    if (prior === undefined) delete process.env.FACTORY_HOME;
    else process.env.FACTORY_HOME = prior;
    await rm(root, { recursive: true, force: true });
  });
  return root;
}
async function released(root) {
  for (const name of ["bridge.sock", "startup.lock"])
    await assert.rejects(lstat(join(root, name)), { code: "ENOENT" });
}

test("an idle bridge shuts down before the reservation permits installation", async t => {
  const root = await fixture(t), methods = [];
  const server = http.createServer(async (request, response) => {
    let body = "";
    for await (const chunk of request) body += chunk;
    methods.push(JSON.parse(body).method);
    response.end(JSON.stringify({ result: { stopping: true } }));
    server.close();
  });
  t.after(() => server.close());
  await new Promise(resolve => server.listen(join(root, "bridge.sock"), resolve));
  await withInstallReservation([root], async () => {
    assert.equal(server.listening, false);
    await assert.rejects(call("start", {}), /installation is in progress/);
  });
  assert.deepEqual(methods, ["shutdown"]);
  await released(root);
});

for (const reply of [{ error: "Unknown bridge operation" }, { result: { stopping: true } }])
  test(`unconfirmed bridge exit refuses before mutation: ${JSON.stringify(reply)}`, async t => {
    const root = await fixture(t);
    const server = http.createServer((request, response) => {
      request.resume();
      response.end(JSON.stringify(reply));
    });
    t.after(() => new Promise(resolve => server.close(resolve)));
    await new Promise(resolve => server.listen(join(root, "bridge.sock"), resolve));
    await assert.rejects(withInstallReservation([root], () => assert.fail("install ran")), /installation refused/i);
    assert.equal(server.listening, true);
    assert.equal((await lstat(join(root, "bridge.sock"))).isSocket(), true);
    await assert.rejects(lstat(join(root, "startup.lock")), { code: "ENOENT" });
  });

for (const worker of [false, true]) test(`a stale socket is reclaimed only without an unfinished worker (${worker})`, async t => {
  const root = await fixture(t), socket = join(root, "bridge.sock");
  await promisify(execFile)("python3", ["-c", "import socket,sys; s=socket.socket(socket.AF_UNIX); s.bind(sys.argv[1]); s.close()", socket]);
  const before = await lstat(socket);
  if (worker) {
    const run = join(root, "runs", "11111111-1111-1111-1111-111111111111");
    await mkdir(run, { recursive: true });
    await writeFile(join(run, "process.json"), JSON.stringify({ state: "running" }));
    await assert.rejects(withInstallReservation([root], () => assert.fail("install ran")), /installation refused/);
    assert.equal((await lstat(socket)).ino, before.ino);
  } else {
    assert.equal(await withInstallReservation([root], () => "installed"), "installed");
    await released(root);
  }
});

test("old clients cannot reclaim even an aged startup lock during installation", async t => {
  const root = await fixture(t);
  await withInstallReservation([root], async () => {
    const old = new Date(Date.now() - 60000);
    await utimes(join(root, "startup.lock"), old, old);
    await assert.rejects(call("start", {}), /installation is in progress/);
    assert.equal((await lstat(join(root, "startup.lock"))).isDirectory(), true);
    await assert.rejects(lstat(join(root, "service.log")), { code: "ENOENT" });
    await assert.rejects(withInstallReservation([root], () => assert.fail("second install ran")), /installation refused/);
  });
  await released(root);
});

test("a pre-existing startup lock is never reclaimed by age", async t => {
  const root = await fixture(t), lock = join(root, "startup.lock");
  await mkdir(lock);
  const old = new Date(0);
  await utimes(lock, old, old);
  await assert.rejects(withInstallReservation([root], () => assert.fail("install ran")), /installation refused/);
  assert.equal((await lstat(lock)).mtimeMs, 0);
});

test("rollback failure releases the reservation and a later install succeeds", async t => {
  const root = await fixture(t);
  await assert.rejects(withInstallReservation([root], () => { throw new Error("rollback failed"); }), /rollback failed/);
  await released(root);
  assert.equal(await withInstallReservation([root], () => "installed"), "installed");
  await released(root);
});

test("a later blocked home releases earlier reservations and preserves its socket path", async t => {
  const root = await fixture(t), legacy = join(root, "legacy");
  await mkdir(legacy);
  await writeFile(join(legacy, "bridge.sock"), "unresolved socket owner");
  await assert.rejects(withInstallReservation([root, legacy], () => assert.fail("install ran")), /installation refused/);
  await released(root);
  assert.equal(await readFile(join(legacy, "bridge.sock"), "utf8"), "unresolved socket owner");
  await assert.rejects(lstat(join(legacy, "startup.lock")), { code: "ENOENT" });
});

for (const state of ["starting", "running", "unknown", "exited"]) test(`worker record ${state} has an explicit install disposition`, async t => {
  const root = await fixture(t), run = join(root, "runs", "11111111-1111-1111-1111-111111111111");
  await mkdir(run, { recursive: true });
  const bytes = JSON.stringify({ state });
  await writeFile(join(run, "process.json"), bytes);
  if (state === "exited") assert.equal(await withInstallReservation([root], () => "installed"), "installed");
  else await assert.rejects(withInstallReservation([root], () => assert.fail("install ran")), /installation refused/);
  assert.equal(await readFile(join(run, "process.json"), "utf8"), bytes);
  await released(root);
});

test("unreadable worker records preserve evidence and aliases reserve only once", async t => {
  const root = await fixture(t), run = join(root, "runs", "11111111-1111-1111-1111-111111111111");
  await mkdir(run, { recursive: true });
  await writeFile(join(run, "process.json"), "{");
  await assert.rejects(withInstallReservation([root], () => assert.fail("install ran")), SyntaxError);
  await released(root);
  await rm(join(run, "process.json"));
  const alias = root + "-alias";
  await symlink(root, alias);
  t.after(() => rm(alias));
  assert.equal(await withInstallReservation([root, alias], () => "installed"), "installed");
  await released(root);
});
