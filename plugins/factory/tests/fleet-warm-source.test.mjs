import assert from "node:assert/strict";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { watch } from "node:fs";
import { chmod, lstat, mkdir, mkdtemp, readFile, readdir, realpath, rm, symlink, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { deleteApp, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { createSourceTokenVerifier } from "../scripts/fleet-source-service.mjs";
import { createFleetApi } from "../src/fleet-api.mjs";
import { createWarmSourceReader } from "../src/fleet-warm-source.mjs";

function git(cwd, ...args) {
  return execFileSync("/usr/bin/git", ["-C", cwd, ...args], {
    encoding: "utf8", stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}

async function fixture(t) {
  const root = await mkdtemp(join(await realpath(tmpdir()), "fleet-warm-source-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const upstream = join(root, "upstream"), mirror = join(root, "mirror.git"), scratch = join(root, "scratch");
  await mkdir(scratch, { mode: 0o700 });
  git(root, "init", "--initial-branch=main", "upstream");
  git(upstream, "config", "user.name", "Fixture");
  git(upstream, "config", "user.email", "fixture@example.test");
  await mkdir(join(upstream, "docs"));
  await writeFile(join(upstream, "README.md"), "# Pinned README\n");
  await writeFile(join(upstream, "docs", "notes.md"), "# Notes\n\nPinned guidance\n");
  await writeFile(join(upstream, "source file.txt"), "intro\n  needle [literal]\n");
  await writeFile(join(upstream, "-options.txt"), "-n flag is source\n");
  await writeFile(join(upstream, "binary"), "\0needle [literal]");
  await writeFile(join(upstream, "oversize"), "x".repeat(512 * 1024 + 1));
  await writeFile(join(root, "outside"), "outside secret\n");
  await symlink(join(root, "outside"), join(upstream, "link"));
  await symlink("source file.txt", join(upstream, "local-link"));
  git(upstream, "add", ".");
  git(upstream, "commit", "-m", "Pinned main");
  const pinned = git(upstream, "rev-parse", "HEAD");
  git(upstream, "update-index", "--add", "--cacheinfo", `160000,${pinned},submodule`);
  await writeFile(join(upstream, "source file.txt"), "new main tip\n");
  await writeFile(join(upstream, "docs", "notes.md"), "# Notes\n\nNew guidance\n");
  git(upstream, "commit", "-am", "Advance main");
  const main = git(upstream, "rev-parse", "HEAD");
  git(upstream, "switch", "-c", "authorized");
  await writeFile(join(upstream, "source file.txt"), "approved branch only\n");
  await writeFile(join(upstream, "docs", "branch.md"), "# Preview only\n");
  git(upstream, "add", "docs/branch.md");
  git(upstream, "commit", "-am", "Branch pin");
  const approved = git(upstream, "rev-parse", "HEAD");
  git(upstream, "switch", "-c", "other", "main");
  await writeFile(join(upstream, "source file.txt"), "other branch only\n");
  git(upstream, "commit", "-am", "Unrelated branch");
  const other = git(upstream, "rev-parse", "HEAD");
  git(root, "clone", "--mirror", upstream, mirror);
  git(mirror, "remote", "set-url", "origin", "/must-stay-offline");
  const route = { mirror, mainRef: "refs/heads/main", scratch, branches: { [approved]: "refs/heads/authorized" } };
  const operation = (revision, request, project = "fixture") => ({ op: "inspect_source", project, revision, request });
  return { root, upstream, mirror, scratch, pinned, main, approved, other, route, operation };
}

const status = { action: "status" };
const result = (revision, status, findings = [], project = "fixture") => ({ project, revision, status, findings });

test("main reads the exact pin from the existing bare mirror with literal search and no worktrees", async t => {
  const { mirror, scratch, pinned, main, route, operation } = await fixture(t);
  const reader = createWarmSourceReader({ fixture: route });
  const inspect = (revision, request) => reader(operation(revision, request));
  const before = git(mirror, "worktree", "list", "--porcelain");
  assert.deepEqual(await inspect(pinned, status), result(pinned, "available"));
  assert.deepEqual(await inspect(pinned, { action: "read", path: "source file.txt", line: 2 }), result(pinned, "available", [
    { path: "source file.txt", line: 1, text: "intro" }, { path: "source file.txt", line: 2, text: "  needle [literal]" },
  ]));
  assert.deepEqual(await inspect(pinned, { action: "search", query: "[literal]" }), result(pinned, "available", [
    { path: "source file.txt", line: 2, text: "  needle [literal]" },
  ]));
  assert.deepEqual(await inspect(pinned, { action: "search", query: "-n" }), result(pinned, "available", [
    { path: "-options.txt", line: 1, text: "-n flag is source" },
  ]));
  assert.deepEqual(await inspect(pinned, { action: "read", path: "README.md", from: 1, to: 1 }),
    result(pinned, "available", [{ path: "README.md", line: 1, text: "# Pinned README" }]));
  assert.deepEqual(await inspect(pinned, { action: "read", path: "docs/notes.md", from: 2, to: 4 }),
    result(pinned, "available", [{ path: "docs/notes.md", line: 2, text: "" },
      { path: "docs/notes.md", line: 3, text: "Pinned guidance" }]));
  assert.deepEqual(await inspect(main, { action: "search", query: "needle" }), result(main, "available"));
  assert.equal(git(mirror, "worktree", "list", "--porcelain"), before);
  assert.deepEqual(await readdir(scratch), []);
});

test("list returns bounded regular paths from each admitted commit", async t => {
  const { scratch, mirror, upstream, pinned, main, approved, other, route, operation } = await fixture(t);
  const reader = createWarmSourceReader({ fixture: route });
  const list = (revision, prefix) => reader(operation(revision, { action: "list", prefix }));
  const before = git(mirror, "worktree", "list", "--porcelain");
  assert.deepEqual(await list(main), { project: "fixture", revision: main, status: "available",
    paths: ["-options.txt", "README.md", "binary", "docs/notes.md", "oversize", "source file.txt"] });
  assert.deepEqual(await list(pinned, "docs/no"),
    { project: "fixture", revision: pinned, status: "available", paths: ["docs/notes.md"] });
  assert.deepEqual(await list(main, "docs/missing/"),
    { project: "fixture", revision: main, status: "available", paths: [] });
  assert.deepEqual(await list(approved, "docs/"),
    { project: "fixture", revision: approved, status: "available", paths: ["docs/branch.md", "docs/notes.md"] });
  assert.deepEqual(await list(other),
    { project: "fixture", revision: other, status: "unavailable", paths: [] });
  for (const prefix of ["../", "/", ".git/", "docs//", "docs/../", "docs\\notes", "docs/\n"])
    await assert.rejects(list(main, prefix));
  assert.equal(git(mirror, "worktree", "list", "--porcelain"), before);
  assert.deepEqual(await readdir(scratch), []);

  git(upstream, "switch", "main");
  const names = Array.from({ length: 101 }, (_, n) => `docs/file-${String(n).padStart(3, "0")}.md`);
  await Promise.all(names.map(path => writeFile(join(upstream, path), "Fixture\n")));
  await writeFile(join(upstream, "docs", "literal*.md"), "Fixture\n");
  await writeFile(join(upstream, "docs", "literal-a.md"), "Fixture\n");
  git(upstream, "add", "docs");
  git(upstream, "commit", "-m", "Bounded listing fixture");
  const refreshed = git(upstream, "rev-parse", "HEAD");
  git(mirror, "fetch", upstream, "refs/heads/main:refs/heads/main");
  assert.deepEqual(await list(refreshed, "docs/file-"),
    { project: "fixture", revision: refreshed, status: "available", paths: names.slice(0, 100) });
  assert.deepEqual(await list(refreshed, "docs/literal*"),
    { project: "fixture", revision: refreshed, status: "available", paths: ["docs/literal*.md"] });
});

test("admission checks project, exact commit, enrolled refs, and repository-local paths", async t => {
  const { mirror, pinned, main, approved, other, route, operation } = await fixture(t);
  const missing = "1".repeat(40);
  const reader = createWarmSourceReader({ fixture: { ...route, branches: { ...route.branches, [missing]: "refs/heads/authorized" } } });
  assert.deepEqual(await reader(operation(pinned, status, "other")), result(pinned, "unavailable", [], "other"));
  assert.deepEqual(await reader(operation(pinned, status, "constructor")), result(pinned, "unavailable", [], "constructor"));
  assert.deepEqual(await reader(operation("0".repeat(40), status)), result("0".repeat(40), "unavailable"));
  assert.deepEqual(await reader(operation(missing, status)), result(missing, "preparing"));
  assert.deepEqual(await reader(operation(other, status)), result(other, "unavailable"));
  assert.deepEqual(await reader(operation(git(mirror, "rev-parse", "refs/heads/main^{tree}"), status)),
    result(git(mirror, "rev-parse", "refs/heads/main^{tree}"), "unavailable"));
  await assert.rejects(reader(operation("refs/heads/main", status)));
  for (const path of ["../outside", "/etc/passwd", ".git/config", "dir/../../x", "dir\\outside", "dir//file"])
    await assert.rejects(reader(operation(pinned, { action: "read", path })));
  await assert.rejects(reader(operation(pinned, { action: "read", path: "source file.txt", line: 0 })));
  for (const range of [{ from: 1 }, { to: 2 }, { from: 2, to: 1 }, { from: 1, to: 21 }, { line: 1, from: 1, to: 1 }])
    await assert.rejects(reader(operation(pinned, { action: "read", path: "README.md", ...range })));
  assert.deepEqual(await reader(operation(pinned, { action: "read", path: "README.md", from: 1, to: 20 })),
    result(pinned, "available", [{ path: "README.md", line: 1, text: "# Pinned README" }]));
  await assert.rejects(reader({ ...operation(pinned, status), mirror }));
  for (const path of ["link", "local-link", "binary", "oversize", "missing", "submodule", "source*"])
    assert.deepEqual(await reader(operation(main, { action: "read", path })), result(main, "available"));
  assert.deepEqual(await reader(operation(pinned, { action: "search", query: "outside" })), result(pinned, "available"));
  git(mirror, "symbolic-ref", "refs/heads/fake-main", "refs/heads/authorized");
  const wrongMain = createWarmSourceReader({ fixture: { ...route, mainRef: "refs/heads/fake-main" } });
  assert.deepEqual(await wrongMain(operation(approved, status)), result(approved, "unavailable"));
  git(mirror, "update-ref", "refs/heads/authorized", main);
  assert.deepEqual(await reader(operation(approved, status)), result(approved, "unavailable"));
});

test("an approved branch gets a detached Git worktree, skips hooks and removes its scratch", async t => {
  const { root, mirror, scratch, approved, route, operation } = await fixture(t);
  const hookMarker = join(root, "hook-marker");
  await writeFile(join(mirror, "hooks", "post-checkout"), `#!/bin/sh\ntouch '${hookMarker}'\n`, { mode: 0o700 });
  await chmod(mirror, 0o500);
  const scratchEntries = new Set();
  const watcher = watch(scratch, (_event, name) => scratchEntries.add(name));
  const reader = createWarmSourceReader({ fixture: route });
  const before = git(mirror, "worktree", "list", "--porcelain");
  try {
    assert.deepEqual(await reader(operation(approved, { action: "search", query: "branch only" })), result(approved, "available", [
      { path: "source file.txt", line: 1, text: "approved branch only" },
    ]));
    assert.match([...scratchEntries].join("\n"), /^inspect-[A-Za-z0-9]+$/);
  } finally {
    watcher.close();
    await chmod(mirror, 0o700);
  }
  assert.equal(git(mirror, "worktree", "list", "--porcelain"), before);
  assert.deepEqual(await readdir(scratch), []);
  await assert.rejects(lstat(hookMarker), { code: "ENOENT" });
  assert.equal(await readFile(join(root, "outside"), "utf8"), "outside secret\n");
  const redirected = join(root, "redirected");
  await symlink(scratch, redirected);
  const unsafe = createWarmSourceReader({ fixture: { ...route, scratch: redirected } });
  assert.deepEqual(await unsafe(operation(approved, { action: "read", path: "source file.txt" })), result(approved, "unavailable"));
});

test("a supervisor can refresh main independently and broad searches keep complete bounded findings", async t => {
  const { mirror, upstream, main, route, operation } = await fixture(t);
  const reader = createWarmSourceReader({ fixture: route });
  git(upstream, "switch", "main");
  await writeFile(join(upstream, "a.txt"), "needle\n");
  await writeFile(join(upstream, "z-heavy.txt"), `needle ${"y".repeat(1_100_000)}\n`.repeat(2));
  git(upstream, "add", "a.txt", "z-heavy.txt");
  git(upstream, "commit", "-m", "Supervisor refresh fixture");
  const refreshed = git(upstream, "rev-parse", "HEAD");
  assert.deepEqual(await reader(operation(refreshed, status)), result(refreshed, "unavailable"));
  git(mirror, "fetch", "--atomic", "--no-tags", "--no-recurse-submodules", "--no-auto-maintenance", "--refmap=",
    upstream, "refs/heads/main:refs/heads/main");
  assert.deepEqual(await reader(operation(refreshed, { action: "search", query: "needle" })), result(refreshed, "available", [
    { path: "a.txt", line: 1, text: "needle" },
    { path: "z-heavy.txt", line: 1, text: `needle ${"y".repeat(493)}` },
  ]));
  assert.deepEqual(await reader(operation(main, { action: "search", query: "needle" })), result(main, "available"));
});

test("Fleet /v1 gives dedicated Firebase identities only their source operation and projects", async t => {
  const { mirror, pinned, route, operation } = await fixture(t);
  const reader = createWarmSourceReader({ fixture: route, second: route });
  const calls = [];
  const config = { users: {
    voice: { role: "source_reader", projects: ["fixture"] },
    otherVoice: { role: "source_reader", projects: ["second"] },
    controller: { role: "controller", projects: ["fixture"] },
    worker: { role: "worker", hostId: "studio", slotId: "slot" },
    viewer: { role: "viewer", project: "fixture" },
  } };
  const handler = createFleetApi({
    config, inspectSource: input => { calls.push(input); return reader(input); },
    verifyToken: async token => {
      if (token === "invalid") throw new Error("Expired token fixture");
      return { uid: token };
    },
  });
  const server = createServer(handler);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve())));
  const url = `http://127.0.0.1:${server.address().port}/v1`;
  const post = async (token, body) => {
    const headers = { "Content-Type": "application/json" };
    if (token) headers.Authorization = `Bearer ${token}`;
    const response = await fetch(url, { method: "POST", headers, body: JSON.stringify(body) });
    assert.equal(response.headers.get("cache-control"), "no-store");
    return [response.status, await response.json()];
  };
  const request = operation(pinned, { action: "search", query: "[literal]" });
  const listing = operation(pinned, { action: "list", prefix: "docs/" });
  for (const token of [undefined, "invalid"])
    assert.equal((await post(token, request))[0], 401);
  for (const token of ["unenrolled", "controller", "worker", "viewer", "otherVoice"])
    assert.equal((await post(token, request))[0], 403);
  assert.equal((await post("voice", operation(pinned, status, "second")))[0], 403);
  assert.equal((await post("otherVoice", listing))[0], 403);
  assert.equal((await post("voice", { op: "submit", project: "fixture", revision: pinned }))[0], 403);
  assert.equal((await post("voice", { op: "download", taskId: "task", rootId: "root", name: "file" }))[0], 403);
  assert.equal((await post("voice", { ...request, mirror }))[0], 400);
  assert.equal((await post("voice", { ...request, request: { ...request.request, path: "source file.txt" } }))[0], 400);
  assert.equal((await post("voice", { ...request, request: { action: "read", path: "../outside" } }))[0], 400);
  assert.equal((await post("voice", { ...listing, request: { action: "list", prefix: "docs/", checkout: "elsewhere" } }))[0], 400);
  assert.equal((await post("voice", { ...request, extra: "x".repeat(4096) }))[0], 413);
  assert.deepEqual(calls, []);
  assert.deepEqual(await post("voice", request), [200, result(pinned, "available", [
    { path: "source file.txt", line: 2, text: "  needle [literal]" },
  ])]);
  assert.deepEqual(await post("voice", listing), [200,
    { project: "fixture", revision: pinned, status: "available", paths: ["docs/notes.md"] }]);
  assert.deepEqual(calls, [request, listing]);
});

const signedIdentity = { uid: "voice-uid", auth_time: 12, firebase: { sign_in_provider: "password" } };
const activeAccount = { localId: signedIdentity.uid, disabled: false, validSince: "12" };
const lookupResponse = account => Response.json({ users: [account] });

function sourceVerifier(lookupFetch, identity = signedIdentity) {
  return createSourceTokenVerifier({
    auth: { verifyIdToken: async (...args) => {
      assert.deepEqual(args, ["fixture-token", false]);
      return identity;
    } },
    users: { [signedIdentity.uid]: {} }, firebaseApiKey: "fixture-key", lookupFetch,
  });
}

test("source authentication checks the enrolled account with the same token and allows timestamp equality", async () => {
  const calls = [];
  const verify = sourceVerifier(async (url, request) => {
    calls.push(String(url));
    assert.equal(request.method, "POST");
    assert.equal(request.headers["Content-Type"], "application/json");
    assert.deepEqual(JSON.parse(request.body), { idToken: "fixture-token" });
    assert.equal(request.redirect, "error");
    assert.ok(request.signal instanceof AbortSignal);
    return lookupResponse(activeAccount);
  });
  assert.equal(await verify("fixture-token"), signedIdentity);
  assert.deepEqual(calls, ["https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=fixture-key"]);
  assert.equal(await sourceVerifier(async () => lookupResponse({ ...activeAccount, validSince: 11 }))("fixture-token"), signedIdentity);
});

test("anonymous, tenant and unenrolled identities do not reach Identity Platform", async () => {
  let calls = 0;
  const lookup = async () => { calls++; return lookupResponse(activeAccount); };
  for (const firebase of [{ sign_in_provider: "anonymous" }, { sign_in_provider: "password", tenant: "other" }]) {
    await assert.rejects(sourceVerifier(lookup, { ...signedIdentity, firebase })("fixture-token"), /Invalid source identity/);
  }
  const unenrolled = { ...signedIdentity, uid: "other-uid" };
  assert.equal(await sourceVerifier(lookup, unenrolled)("fixture-token"), unenrolled);
  assert.equal(calls, 0);
});

test("the Admin SDK rejects a different Firebase project before account lookup", async t => {
  const app = initializeApp({ projectId: "fixture-project" }, "source-project-test");
  t.after(() => deleteApp(app));
  const encode = value => Buffer.from(JSON.stringify(value)).toString("base64url");
  const header = encode({ alg: "RS256", kid: "fixture" });
  const claims = encode({ sub: signedIdentity.uid, aud: "other-project", iss: "https://securetoken.google.com/other-project" });
  let calls = 0;
  const verify = createSourceTokenVerifier({ auth: getAuth(app), users: { [signedIdentity.uid]: {} }, firebaseApiKey: "fixture-key",
    lookupFetch: async () => { calls++; return lookupResponse(activeAccount); } });
  await assert.rejects(verify(`${header}.${claims}.AA`), /incorrect "aud"/);
  assert.equal(calls, 0);
});

test("source authentication rejects revoked, disabled, mismatched and malformed accounts", async () => {
  for (const fields of [{ validSince: "13" }, { disabled: true }, { localId: "other-uid" },
    { disabled: undefined }, { validSince: undefined }, { validSince: "12.5" }, { validSince: "9007199254740993" }]) {
    const verify = sourceVerifier(async () => lookupResponse({ ...activeAccount, ...fields }));
    await assert.rejects(verify("fixture-token"), /Invalid source account/, JSON.stringify(fields));
  }
  for (const users of [undefined, [], [activeAccount, activeAccount]]) {
    const verify = sourceVerifier(async () => Response.json({ users }));
    await assert.rejects(verify("fixture-token"), /Invalid source account/);
  }
  await assert.rejects(sourceVerifier(async () => lookupResponse(activeAccount),
    { ...signedIdentity, auth_time: undefined })("fixture-token"), /Invalid source identity/);
});

test("source authentication fails closed on provider HTTP, JSON, network and timeout failures", async () => {
  const verify = sourceVerifier(async () => Response.json({ users: [activeAccount] }, { status: 503 }));
  await assert.rejects(verify("fixture-token"), /Source account lookup failed/);
  await assert.rejects(sourceVerifier(async () => new Response("not JSON"))("fixture-token"), SyntaxError);
  for (const error of [new TypeError("network error"), new DOMException("timed out", "TimeoutError")]) {
    const verify = sourceVerifier(async () => { throw error; });
    await assert.rejects(verify("fixture-token"), error);
  }
});

test("the host command starts on loopback with private configuration and requires Firebase auth", { timeout: 8000 }, async t => {
  const { root, route, pinned, operation } = await fixture(t);
  const reservation = createServer();
  reservation.listen(0, "127.0.0.1");
  await once(reservation, "listening");
  const port = reservation.address().port;
  reservation.close();
  await once(reservation, "close");
  const config = join(root, "source.json");
  const program = fileURLToPath(new URL("../scripts/fleet-source-service.mjs", import.meta.url));
  const options = { env: { PATH: "/usr/bin:/bin" } };
  const settings = { firebaseProjectId: "fixture-project", port,
    grants: { "voice-uid": ["fixture"] }, projects: { fixture: route } };
  for (const firebaseApiKey of [undefined, "invalid key"]) {
    await writeFile(config, JSON.stringify({ ...settings, firebaseApiKey }), { mode: 0o600 });
    const refused = spawnSync(process.execPath, [program, config], { ...options, encoding: "utf8", timeout: 2_000 });
    assert.equal(refused.status, 1);
    assert.equal(refused.stdout, "");
    assert.equal(refused.stderr.trim(), "Factory source inspection requires valid private configuration and Firebase authentication");
  }
  await writeFile(config, JSON.stringify({ ...settings, firebaseApiKey: "fixture-key" }), { mode: 0o600 });
  const child = spawn(process.execPath, [program, config], options);
  const closed = once(child, "close");
  t.after(async () => { child.kill(); await closed; });
  const [ready] = await Promise.race([once(child.stdout, "data"), closed]);
  assert.equal(String(ready).trim(), "Factory source inspection listening on loopback");
  const post = (headers) => fetch(`http://127.0.0.1:${port}/v1`, {
    method: "POST", headers, body: JSON.stringify(operation(pinned, status)),
  });
  const missing = await post({});
  assert.equal(missing.status, 401);
  assert.deepEqual(await missing.json(), { error: "Factory authentication required" });
  const invalid = await post({ Authorization: "Bearer invalid" });
  assert.equal(invalid.status, 401);
  assert.deepEqual(await invalid.json(), { error: "Invalid Factory identity" });
  child.kill("SIGTERM");
  assert.deepEqual(await closed, [0, null]);
});
