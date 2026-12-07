import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { lstat, mkdir, mkdtemp, readdir, readFile, realpath, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { test } from "node:test";
import { deleteApp, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { createFleetApi } from "../src/fleet-api.mjs";
import { sendFleetPasswordReset } from "../src/fleet-client.mjs";
import { configureController, requestPasswordReset, verifyController } from "../src/fleet-controller-setup.mjs";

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
  assert.deepEqual(calls, ["app", "lib", "app", "lib", "outside"].map(project =>
    ["readiness", { rootId: "factory-collab-config-verification", project, provider: "codex" }]));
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

// Sends the setup's own request bodies through the real API handler, exactly as requestFleet
// serializes them, so a field the service schema requires cannot be omitted unnoticed.
test("setup readiness requests satisfy the live service schema for granted and denied projects", async t => {
  const f = await fixture(t);
  const slot = { hostId: "host", capacity: 1, available: true, observedAt: 100 };
  const project = { revision: "git", eligibleSlots: ["slot"], selection: { provider: "codex", gateway: "fixture", model: "fixture-model" } };
  const handler = createFleetApi({
    db: { doc: () => ({ get: async () => ({ data: () => slot }) }) },
    config: { projects: { app: project, lib: project, outside: project },
      users: { collaborator: { role: "controller", projects: ["app", "lib"] }, worker: { role: "worker", hostId: "host", slotId: "slot" } } },
    objects: {}, verifyToken: async uid => ({ uid }), clock: () => 100, log: () => {},
  });
  const statuses = [];
  const connect = async () => ({ async call(op, body) {
    const request = Object.assign(Readable.from([Buffer.from(JSON.stringify({ ...body, op }))]),
      { headers: { authorization: "Bearer collaborator" }, method: "POST", url: "/v1" });
    const response = { statusCode: 200, setHeader() {}, end(payload) { this.value = JSON.parse(payload); } };
    await handler(request, response);
    statuses.push([body.project, response.statusCode]);
    if (response.statusCode !== 200) throw Object.assign(new Error(response.value.error), { status: response.statusCode });
    return response.value;
  }, async close() {} });
  const ready = [{ project: "app", placementCandidate: false }, { project: "lib", placementCandidate: false }];
  assert.deepEqual(await configureController(f.path, profile, f.paths, email, readPassword, connect), ready);
  assert.deepEqual(await verifyController(f.path, "outside", connect), ready);
  assert.deepEqual(statuses, [["app", 200], ["lib", 200], ["app", 200], ["lib", 200], ["outside", 403]]);
});

test("Fleet API denies invalid Firebase identities and returns a redacted 503 for verifier outages", async t => {
  const app = initializeApp({ projectId: "demo-fleet" }, "fleet-api-auth-test");
  t.after(() => deleteApp(app));
  const token = "malformed-fixture-token";
  const denied = [401, { error: "Invalid Factory identity" }];
  const unavailable = [503, { error: "Factory identity verification temporarily unavailable" }];
  const reject = (code, message = `Private verifier details for ${token}`) => async () => {
    throw Object.assign(new Error(message), { code, status: 402 });
  };
  const calls = [];
  const activity = [];
  for (const [verify, expected] of [
    [value => getAuth(app).verifyIdToken(value, true), denied],
    [reject("auth/id-token-revoked"), denied],
    [reject("auth/id-token-expired"), denied],
    [reject("auth/user-disabled"), denied],
    [reject("auth/user-not-found"), denied],
    [reject("app/network-error"), unavailable],
    [reject("auth/internal-error"), unavailable],
    [reject("auth/argument-error", `Error fetching public keys for Google certs: ${token}`), unavailable],
    [reject(undefined), unavailable],
  ]) {
    const api = createFleetApi({ verifyToken: value => { calls.push(value); return verify(value); },
      db: { doc: path => activity.push(path) }, log: (...args) => activity.push(args) });
    const request = { method: "POST", url: "/v1", headers: { authorization: `Bearer ${token}` },
      async *[Symbol.asyncIterator]() { activity.push("read body"); yield "{}"; } };
    const response = { setHeader() {}, end(body) { this.value = JSON.parse(body); } };
    await api(request, response);
    assert.deepEqual([response.statusCode, response.value], expected);
  }
  assert.deepEqual(calls, Array(9).fill(token));
  assert.deepEqual(activity, []);
});

test("password reset validates the profile and email before requesting one Firebase reset", async () => {
  const sent = [];
  const reset = async (...args) => { sent.push(args); };
  await requestPasswordReset(profile, email, reset);
  assert.deepEqual(sent, [[profile.firebase, email]]);
  const unused = () => assert.fail("invalid input must not request a reset");
  await assert.rejects(requestPasswordReset({ ...profile, password }, email, unused), /^Error: Invalid Fleet operator profile\.$/);
  await assert.rejects(requestPasswordReset(profile, "not-an-email", unused), /^Error: Provide a valid Fleet sign-in email\.$/);
  await assert.rejects(requestPasswordReset(profile, `${email}\n`, unused), /valid Fleet sign-in email/);
  await assert.rejects(requestPasswordReset(profile, email, async () => { throw new Error(`Firebase rejected ${email}`); }),
    /^Error: Firebase password reset request failed\. Check the Fleet profile and email\.$/);
});

test("the Firebase reset helper passes a profile-bound auth instance and email to the SDK", async () => {
  const sent = [];
  await sendFleetPasswordReset(profile.firebase, email, async (auth, address) => {
    sent.push([auth.app.options.apiKey, auth.app.options.projectId, address]);
  });
  assert.deepEqual(sent, [[profile.firebase.apiKey, profile.firebase.projectId, email]]);
  await assert.rejects(sendFleetPasswordReset(profile.firebase, email, async () => { throw new Error("mock failure"); }), /mock failure/);
});
