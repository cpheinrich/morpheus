import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, cp, writeFile, mkdir, readFile, rm, lstat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, basename } from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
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

test("a failed Codex cache probe restores the prior source, catalog and registration", async (t) => {
  if (process.platform !== "darwin") return;
  const root = await mkdtemp(join(tmpdir(), "factory-rollback-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const source = join(root, "package path"), personal = join(root, "personal home"), bin = join(root, "bin");
  const destination = join(personal, "plugins", "factory");
  const catalog = join(personal, ".agents", "plugins", "marketplace.json");
  const log = join(root, "codex-calls");
  for (const path of [bin, join(source, "scripts"), join(source, ".codex-plugin"), join(source, "src"),
    join(destination, "src"), join(catalog, "..")])
    await mkdir(path, { recursive: true });
  for (const script of ["install.mjs", "install-lib.mjs"])
    await cp(new URL(`../scripts/${script}`, import.meta.url), join(source, "scripts", script));
  const original = '{"name":"team-local","plugins":[{"name":"other","source":{"source":"local","path":"./another tool"}},{"name":"factory","source":{"source":"local","path":"./plugins/factory"}}]}';
  await writeFile(catalog, original);
  await writeFile(join(source, ".codex-plugin", "plugin.json"), '{"name":"factory","version":"0.1.0"}');
  const priorStamp = 'export const installationId = "old installation";';
  await writeFile(join(destination, "src", "installation.mjs"), priorStamp);
  await writeFile(join(source, "scripts", "check.mjs"), "");
  await writeFile(join(source, "scripts", "probe.mjs"), 'export async function probe() { throw new Error("fixture cache probe failed"); }');
  await writeFile(join(bin, "pnpm"), "#!/bin/sh\nexit 0\n", { mode: 0o700 });
  await writeFile(join(bin, "claude"), "#!/bin/sh\necho Claude called >&2\nexit 21\n", { mode: 0o700 });
  await writeFile(join(bin, "codex"), `#!/usr/bin/env node
const fs = require("node:fs");
const argv = process.argv.slice(2);
if (argv[1] === "marketplace") {
  console.log(JSON.stringify({ marketplaces: [{ name: "team-local", root: ${JSON.stringify(personal)} }] }));
} else {
  const path = ${JSON.stringify(destination)};
  fs.appendFileSync(${JSON.stringify(log)}, JSON.stringify([argv, fs.readFileSync(path + "/src/installation.mjs", "utf8")]) + "\\n");
  console.log(JSON.stringify({ pluginId: "factory@team-local", installedPath: path }));
}
`, { mode: 0o700 });
  await assert.rejects(exec(process.execPath, [join(source, "scripts", "install.mjs"), "--codex-only"], {
    env: { ...process.env, HOME: personal, CODEX_HOME: join(personal, ".codex"), TMPDIR: root, PATH: bin + ":" + process.env.PATH },
    timeout: 10000,
  }), (error) => {
    assert.match(error.stderr, /fixture cache probe failed/);
    assert.doesNotMatch(error.stderr, /rollback failed|Claude called/);
    return true;
  });
  const calls = (await readFile(log, "utf8")).trim().split("\n").map(line => JSON.parse(line));
  const add = ["plugin", "add", "factory@team-local", "--json"];
  assert.deepEqual(calls.map(([argv]) => argv), [add, add]);
  assert.match(calls[0][1], /^export const installationId = "codex\.\d+";/);
  assert.equal(calls[1][1], priorStamp);
  assert.equal(await readFile(join(destination, "src", "installation.mjs"), "utf8"), priorStamp);
  assert.equal(await readFile(catalog, "utf8"), original);
});
