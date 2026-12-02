import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { lstat, mkdir, mkdtemp, readdir, readFile, realpath, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { configureController, verifyController } from "../src/fleet-controller-setup.mjs";

const profile = {
  endpoint: "https://fleet.example.invalid",
  databaseId: "fleet-demo",
  firebase: { apiKey: "AIza" + "x".repeat(35), projectId: "fleet-demo", appId: "1:123:web:abc" },
  repositories: [{ project: "app", repository: "demo/application" }, { project: "lib", repository: "demo/library" }],
};
const email = "collaborator@example.invalid";
const password = "synthetic password";
const readPassword = async () => password;
const readiness = project => ({ project, selection: { provider: "codex" }, slots: [{ placementCandidate: project === "app" }] });
const expected = [{ project: "app", placementCandidate: true }, { project: "lib", placementCandidate: false }];
const git = (...args) => execFileSync("git", args, { stdio: "ignore" });

async function fixture(t) {
  const root = await realpath(await mkdtemp(join(tmpdir(), "factory-collaborator-")));
  t.after(() => rm(root, { force: true, recursive: true }));
  const app = join(root, "app checkout"), lib = join(root, "lib checkout"), directory = join(root, "factory home");
  for (const [path, origin] of [[app, "git@github.com:demo/Application.git"], [lib, "https://github.com/demo/library.git"]]) {
    git("init", "-q", path);
    git("-C", path, "remote", "add", "origin", origin);
  }
  const alias = join(root, "app alias");
  await symlink(app, alias);
  return { app, lib, directory, path: join(directory, "fleet-controller.json"), paths: new Map([["app", alias], ["lib", lib]]) };
}

test("configuration verifies each exact project, saves canonical owner-only paths, and keeps activation off", async t => {
  const f = await fixture(t);
  const calls = [];
  let closed = 0;
  const connect = async config => {
    assert.equal(config.email, email);
    assert.equal(config.password, password);
    assert.deepEqual(config.projects, { app: f.app, lib: f.lib });
    return { async call(op, body) {
      calls.push([op, body]);
      if (body.project === "outside") throw Object.assign(new Error("not enrolled"), { status: 403 });
      return readiness(body.project);
    }, async close() { closed++; } };
  };
  assert.deepEqual(await configureController(f.path, profile, f.paths, email, readPassword, connect), expected);
  assert.equal((await lstat(f.path)).mode & 0o777, 0o600);
  assert.equal((await lstat(f.directory)).mode & 0o777, 0o700);
  const bytes = await readFile(f.path);
  assert.equal(JSON.parse(bytes).password, password);
  await assert.rejects(lstat(join(f.directory, "config.json")), { code: "ENOENT" });
  assert.deepEqual(await verifyController(f.path, "outside", connect), expected);
  assert.deepEqual(calls, ["app", "lib", "app", "lib", "outside"].map(project => ["readiness", { project, provider: "codex" }]));
  assert.equal(closed, 2);
  await assert.rejects(verifyController(f.path, "app", connect), /out-of-scope/);
  await assert.rejects(verifyController(f.path, "unknown", connect), /expected 403/);
  const unused = () => assert.fail("existing enrollment must be refused before password or sign-in");
  await assert.rejects(configureController(f.path, profile, f.paths, email, unused, unused), /already exists/);
  assert.deepEqual(await readFile(f.path), bytes);
});

test("unsafe profile and mismatched origins fail before reading a password or signing in", async t => {
  const f = await fixture(t);
  const unused = () => assert.fail("invalid enrollment must fail before sign-in");
  for (const input of [
    { ...profile, endpoint: "http://fleet.example.invalid" },
    { ...profile, endpoint: "https://user@fleet.example.invalid" },
    { ...profile, endpoint: "https://fleet.example.invalid?key=hidden" },
    { ...profile, password },
    { ...profile, firebase: { ...profile.firebase, private_key: password } },
  ]) await assert.rejects(configureController(f.path, input, f.paths, email, unused, unused), /^Error: Invalid Fleet operator profile\.$/);
  await assert.rejects(configureController(f.path, profile, new Map([["app", f.lib], ["lib", f.app]]), email, unused, unused), /operator-supplied origin/);
  git("-C", f.lib, "config", "--add", "remote.origin.url", "https://github.com/demo/another.git");
  await assert.rejects(configureController(f.path, profile, f.paths, email, unused, unused), /operator-supplied origin for lib/);
  await assert.rejects(lstat(f.directory), { code: "ENOENT" });
});

test("failed sign-in, a denied second project, and a concurrent enrollment preserve local state", async t => {
  const f = await fixture(t);
  const run = connect => configureController(f.path, profile, f.paths, email, readPassword, connect);
  await assert.rejects(run(async () => { throw new Error(password); }), /^Error: Factory sign-in failed\./);
  let close = false;
  await assert.rejects(run(async () => ({ async call(_, { project }) {
    if (project === "lib") throw Object.assign(new Error(password), { status: 403 });
    return readiness(project);
  }, async close() { close = true; } })), /^Error: Factory Codex readiness could not be verified for lib\.$/);
  assert.equal(close, true);
  await assert.rejects(lstat(f.directory), { code: "ENOENT" });
  await assert.rejects(run(async () => {
    await mkdir(f.directory, { mode: 0o700 });
    await writeFile(f.path, "concurrent enrollment", { mode: 0o600 });
    return { async call(_, { project }) { return readiness(project); }, async close() {} };
  }), /already exists/);
  assert.equal(await readFile(f.path, "utf8"), "concurrent enrollment");
  assert.deepEqual(await readdir(f.directory), ["fleet-controller.json"]);
});
