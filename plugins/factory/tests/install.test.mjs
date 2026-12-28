import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, cp, writeFile, mkdir, readFile, readdir, rm, lstat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, basename } from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import http from "node:http";
const exec = promisify(execFile);
test("dependency-free installer reaches its package-manager bootstrap", async (t) => {
  if (process.platform !== "darwin") return;
  const root = await mkdtemp(join(tmpdir(), "clean-install-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const source = join(root, "factory");
  await cp(new URL("..", import.meta.url), source, {
    recursive: true,
    filter: (p) => !["node_modules", ".git"].includes(basename(p)),
  });
  const bin = join(root, "bin");
  await mkdir(bin);
  await writeFile(
    join(bin, "pnpm"),
    "#!/bin/sh\necho reached-staged-bootstrap >&2\nexit 19\n",
    { mode: 0o700 },
  );
  const personal = join(root, "personal home");
  await mkdir(personal);
  await assert.rejects(
    exec(process.execPath, [join(source, "scripts", "install.mjs"), "--codex-only"], {
      env: {
        ...process.env,
        HOME: personal,
        CODEX_HOME: join(personal, ".codex"),
        FACTORY_HOME: join(personal, "factory-state"),
        PATH: bin + ":" + process.env.PATH,
      },
      timeout: 10000,
    }),
    (e) => {
      assert.match(e.stderr, /reached-staged-bootstrap/);
      assert.doesNotMatch(e.stderr, /ERR_MODULE_NOT_FOUND/);
      return true;
    },
  );
  await assert.rejects(lstat(join(personal, ".agents")), { code: "ENOENT" });
  await assert.rejects(lstat(join(personal, "plugins")), { code: "ENOENT" });
});

async function registrationCalls(log) {
  let bytes;
  try { bytes = await readFile(log, "utf8"); }
  catch (error) {
    if (error.code === "ENOENT") return [];
    throw error;
  }
  return bytes.trim() ? bytes.trim().split("\n").map(line => JSON.parse(line)) : [];
}

// A package with a selectable cache probe, installed against a fake `codex` that records
// each registration call with the source and catalog it saw, and replaces the cache on add.
async function runInstall(t, { listed, source: hadSource = true, catalog: original, cache, prepare, succeeds = false }) {
  // These macOS fixtures nest Unix sockets below HOME; the runner's default
  // /var/folders temporary directory exceeds the socket path limit after nesting.
  const root = await mkdtemp("/tmp/factory-rollback-");
  t.after(() => rm(root, { recursive: true, force: true }));
  const source = join(root, "package path"), personal = join(root, "personal home"), bin = join(root, "bin");
  const destination = join(personal, "plugins", "factory");
  const catalog = join(personal, ".agents", "plugins", "marketplace.json");
  const cacheRoot = join(personal, ".codex", "plugins", "cache", "team-local", "factory");
  const log = join(root, "codex-calls");
  for (const path of [bin, join(source, "scripts"), join(source, ".codex-plugin"), join(source, "src"),
    join(personal, "plugins"), join(catalog, "..")])
    await mkdir(path, { recursive: true });
  for (const script of ["install.mjs", "install-lib.mjs", "install-guard.mjs"])
    await cp(new URL(`../scripts/${script}`, import.meta.url), join(source, "scripts", script));
  if (original) await writeFile(catalog, original);
  await writeFile(join(source, ".codex-plugin", "plugin.json"), '{"name":"factory","version":"0.1.0"}');
  if (hadSource) {
    await mkdir(join(destination, "src"), { recursive: true });
    await writeFile(join(destination, "src", "installation.mjs"), priorStamp);
  }
  if (cache) {
    await mkdir(join(cacheRoot, cache.version, ".codex-plugin"), { recursive: true });
    await mkdir(join(cacheRoot, cache.version, "src"));
    await writeFile(join(cacheRoot, cache.version, ".codex-plugin", "plugin.json"),
      JSON.stringify({ name: "factory", version: cache.manifestVersion ?? cache.version }));
    await writeFile(join(cacheRoot, cache.version, "src", "installation.mjs"), cachedStamp);
  }
  await writeFile(join(source, "scripts", "check.mjs"), "");
  await writeFile(join(source, "scripts", "probe.mjs"), succeeds ? 'export async function probe() {}' : 'export async function probe() { throw new Error("fixture cache probe failed"); }');
  await writeFile(join(bin, "pnpm"), "#!/bin/sh\nexit 0\n", { mode: 0o700 });
  await writeFile(join(bin, "claude"), "#!/bin/sh\necho Claude called >&2\nexit 21\n", { mode: 0o700 });
  await writeFile(join(bin, "codex"), `#!/usr/bin/env node
const fs = require("node:fs");
const argv = process.argv.slice(2);
const path = ${JSON.stringify(destination)};
const read = file => { try { return fs.readFileSync(file, "utf8"); } catch { return null; } };
if (argv[1] === "marketplace") {
  console.log(JSON.stringify({ marketplaces: ["team-local", "personal"].map(name => ({ name, root: ${JSON.stringify(personal)} })) }));
} else {
  fs.appendFileSync(${JSON.stringify(log)}, JSON.stringify([argv, read(path + "/src/installation.mjs"), fs.existsSync(${JSON.stringify(catalog)})]) + "\\n");
  if (argv[1] === "list") console.log(JSON.stringify({ installed: ${JSON.stringify(listed)}, available: [] }));
  else {
    if (argv[1] === "add") fs.rmSync(${JSON.stringify(cacheRoot)}, { recursive: true, force: true });
    console.log(JSON.stringify({ pluginId: "factory@team-local", installedPath: path }));
  }
}
`, { mode: 0o700 });
  await prepare?.({ root, personal, destination, cacheRoot, catalog });
  let stderr;
  const invocation = exec(process.execPath, [join(source, "scripts", "install.mjs"), "--codex-only"], {
    env: { ...process.env, HOME: personal, CODEX_HOME: join(personal, ".codex"), FACTORY_HOME: join(personal, "factory-state"), TMPDIR: root, PATH: bin + ":" + process.env.PATH },
    timeout: 10000,
  });
  if (succeeds) ({ stderr } = await invocation);
  else await assert.rejects(invocation, (error) => {
    assert.doesNotMatch(error.stderr, /rollback failed|Claude called/);
    stderr = error.stderr;
    return true;
  });
  const calls = await registrationCalls(log);
  const leftovers = (await readdir(join(personal, "plugins"))).filter(name => name.startsWith(".factory-install-"));
  assert.deepEqual(leftovers, []);
  return { stderr, calls, destination, catalog };
}
const priorStamp = 'export const installationId = "old installation";';
const cachedStamp = 'export const installationId = "cached installation";';
const newStamp = /^export const installationId = "codex\.\d+";/;
const teamCatalog = '{"name":"team-local","plugins":[{"name":"other","source":{"source":"local","path":"./another tool"}},{"name":"factory","source":{"source":"local","path":"./plugins/factory"}}]}';
const list = ["plugin", "list", "--marketplace", "team-local", "--json"];
const add = ["plugin", "add", "factory@team-local", "--json"];
const remove = ["plugin", "remove", "factory@team-local", "--json"];
const entry = version => ({ pluginId: "factory@team-local", marketplaceName: "team-local", version, installed: true, enabled: true });

test("a failed Codex cache probe restores the prior source, catalog and registration", async (t) => {
  if (process.platform !== "darwin") return;
  const { stderr, calls, destination, catalog } = await runInstall(t, { listed: [entry("0.1.0+codex.1")], catalog: teamCatalog });
  assert.match(stderr, /fixture cache probe failed/);
  assert.deepEqual(calls.map(([argv]) => argv), [list, add, add]);
  assert.equal(calls[0][1], priorStamp);
  assert.match(calls[1][1], newStamp);
  assert.equal(calls[2][1], priorStamp);
  assert.equal(await readFile(join(destination, "src", "installation.mjs"), "utf8"), priorStamp);
  assert.equal(await readFile(catalog, "utf8"), teamCatalog);
});

test("a failed install leaves an unregistered source copy unregistered", async (t) => {
  if (process.platform !== "darwin") return;
  const { calls, destination, catalog } = await runInstall(t, { listed: [], catalog: teamCatalog });
  assert.deepEqual(calls.map(([argv]) => argv), [list, add, remove]);
  assert.equal(await readFile(join(destination, "src", "installation.mjs"), "utf8"), priorStamp);
  assert.equal(await readFile(catalog, "utf8"), teamCatalog);
});

test("a failed install restores a registration whose source was deleted from its cached copy", async (t) => {
  if (process.platform !== "darwin") return;
  const { calls, destination, catalog } = await runInstall(t, {
    listed: [entry("0.1.0+codex.1")], source: false, catalog: teamCatalog, cache: { version: "0.1.0+codex.1" },
  });
  assert.deepEqual(calls.map(([argv]) => argv), [list, add, add]);
  assert.equal(calls[0][1], null);
  assert.match(calls[1][1], newStamp);
  assert.equal(calls[2][1], cachedStamp);
  await assert.rejects(lstat(destination), { code: "ENOENT" });
  assert.equal(await readFile(catalog, "utf8"), teamCatalog);
});

test("an unverifiable cached copy stops the install before Codex replaces it", async (t) => {
  if (process.platform !== "darwin") return;
  const { stderr, calls, destination, catalog } = await runInstall(t, {
    listed: [entry("0.1.0+codex.1")], source: false, catalog: teamCatalog,
    cache: { version: "0.1.0+codex.1", manifestVersion: "0.1.0+codex.2" },
  });
  assert.match(stderr, /cannot be verified \(manifest mismatch\).*codex plugin remove factory@team-local/);
  assert.deepEqual(calls.map(([argv]) => argv), [list]);
  await assert.rejects(lstat(destination), { code: "ENOENT" });
  assert.equal(await readFile(catalog, "utf8"), teamCatalog);
});

test("a failed first install removes its registration before its new catalog", async (t) => {
  if (process.platform !== "darwin") return;
  const { calls, destination, catalog } = await runInstall(t, { listed: [], source: false });
  assert.deepEqual(calls.map(([argv]) => argv), [
    ["plugin", "list", "--marketplace", "personal", "--json"],
    ["plugin", "add", "factory@personal", "--json"],
    ["plugin", "remove", "factory@personal", "--json"],
  ]);
  assert.deepEqual(calls.map(([, , hadCatalog]) => hadCatalog), [true, true, true]);
  await assert.rejects(lstat(destination), { code: "ENOENT" });
  await assert.rejects(lstat(catalog), { code: "ENOENT" });
});

for (const legacy of [false, true]) test(`active ${legacy ? "legacy" : "Factory"} bridge keeps its original cache through a refused install`, async (t) => {
  if (process.platform !== "darwin") return;
  let finish;
  const result = await runInstall(t, {
    listed: [entry("0.1.0+codex.1")], catalog: teamCatalog, cache: { version: "0.1.0+codex.1" },
    prepare: async ({ personal, cacheRoot }) => {
      const state = legacy ? join(personal, ".local", "share", "codex-claude") : join(personal, "factory-state");
      await mkdir(state, { recursive: true });
      if (legacy) await mkdir(join(personal, "plugins", "codex-claude"));
      const prompt = join(cacheRoot, "0.1.0+codex.1", "handoff.md");
      await writeFile(prompt, "old worker handoff");
      // A worker already using the old service opens its lazy resource after the update.
      const server = http.createServer(async (request, response) => {
        request.resume();
        if (request.url === "/rpc") response.end(JSON.stringify({ error: "Active Claude runs prevent a bridge upgrade." }));
        else response.end(await readFile(prompt, "utf8"));
      });
      t.after(() => new Promise(resolve => server.close(resolve)));
      const socketPath = join(state, "bridge.sock");
      await new Promise(resolve => server.listen(socketPath, resolve));
      finish = () => new Promise((resolve, reject) => {
        const request = http.get({ socketPath, path: "/finish" }, response => {
          let text = "";
          response.on("data", chunk => text += chunk);
          response.on("end", () => resolve(text));
        });
        request.on("error", reject);
      });
    },
  });
  assert.match(result.stderr, /Factory installation refused/);
  assert.deepEqual(result.calls, []);
  assert.equal(await readFile(result.catalog, "utf8"), teamCatalog);
  assert.equal(await readFile(join(result.destination, "src", "installation.mjs"), "utf8"), priorStamp);
  assert.equal(await finish(), "old worker handoff");
});

test("an idle installation completes and releases its startup reservation", async t => {
  if (process.platform !== "darwin") return;
  let state;
  const { calls, destination } = await runInstall(t, {
    listed: [], catalog: teamCatalog, succeeds: true,
    prepare: async ({ personal }) => { state = join(personal, "factory-state"); },
  });
  assert.deepEqual(calls.map(([argv]) => argv), [list, add]);
  assert.match(await readFile(join(destination, "src", "installation.mjs"), "utf8"), newStamp);
  for (const name of ["startup.lock", "bridge.sock"])
    await assert.rejects(lstat(join(state, name)), { code: "ENOENT" });
});
