import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { credentials, POINTER } from "../src/credentials/index.js";

let root: string;
const run = (...args: string[]) => credentials(args, root);
const init = () => run("init", "--gsm", "example-shared", "SAMPLE", "CERT:file");

beforeEach(() => {
  root = realpathSync(mkdtempSync(join(tmpdir(), "gsm-test-")));
  execFileSync("git", ["init", "-q"], { cwd: root });
  writeFileSync(join(root, "gcloud"), `#!/bin/sh
echo "$*" >> "$TMPDIR/calls"
case "$*" in
  *--secret=SAMPLE*) printf 'c3ludGhldGljCg==\\n';;
  *--secret=CERT*) printf '_wA=';;
  *--data-file=-*) cat > "$TMPDIR/received";;
  *) exit 4;;
esac
`, { mode: 0o700 });
  vi.stubEnv("PATH", root + ":" + process.env.PATH);
  vi.stubEnv("TMPDIR", root);
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  rmSync(root, { recursive: true, force: true });
});

it("stores only metadata, refuses replacements and supports offline status and list", () => {
  expect(init()).toBe(0);
  expect(run("init", "--gsm", "another-group", "OTHER")).toBe(1);
  expect(JSON.parse(readFileSync(join(root, POINTER), "utf8"))).toEqual({
    provider: "google-secret-manager", project: "example-shared", credentials: ["SAMPLE", { file: "CERT" }],
  });
  expect(run("status")).toBe(0);
  expect(console.log).toHaveBeenCalledWith("Google Secret Manager project: example-shared");
  expect(run("list")).toBe(0);
  expect(console.log).toHaveBeenCalledWith("SAMPLE\nCERT");
  expect(existsSync(join(root, "calls"))).toBe(false);
});

it("checks only declared names on each call and always supplies the project", () => {
  init();
  for (const action of ["doctor", "setup", "sync"]) expect(run(action)).toBe(0);
  const calls = readFileSync(join(root, "calls"), "utf8").trim().split("\n");
  expect(calls).toHaveLength(6);
  for (const [i, call] of calls.entries()) {
    expect(call).toContain("versions access latest --secret=" + (i % 2 ? "CERT" : "SAMPLE"));
    expect(call).toContain("--project=example-shared");
  }
  expect(JSON.stringify(vi.mocked(console.log).mock.calls)).not.toContain("synthetic");
});

it("preserves bytes, arguments, exit status and cleans the private file on failure", async () => {
  init();
  vi.stubEnv("SAMPLE", "stale");
  expect(await run("run", "--", process.execPath, "-e", `
    const fs = require("fs"), file = process.env.CERT;
    if (process.env.SAMPLE !== "synthetic\\n" || process.argv[1] !== "--help") process.exit(2);
    if (fs.readFileSync(file).toString("hex") !== "ff00" || (fs.statSync(file).mode & 0o777) !== 0o600) process.exit(3);
    fs.writeFileSync("path", file);
    process.exit(7);
  `, "--", "--help")).toBe(7);
  expect(existsSync(readFileSync(join(root, "path"), "utf8"))).toBe(false);
  expect(process.env.SAMPLE).toBe("stale");
});

it("fails closed on a partial fetch without surfacing cloud stderr or running the child", async () => {
  run("init", "--gsm", "example-shared", "CERT:file", "MISSING");
  writeFileSync(join(root, "gcloud"), '#!/bin/sh\ncase "$*" in *--secret=CERT*) echo _wA=;; *) echo synthetic-sensitive >&2; exit 1;; esac\n');
  expect(await run("run", "--", "touch", "started")).toBe(1);
  expect(existsSync(join(root, "started"))).toBe(false);
  expect(readdirSync(root).filter(p => p.startsWith("morpheus-secrets-"))).toEqual([]);
  expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain("synthetic-sensitive");
});

it("rejects duplicate bindings, flags, binary environment values and unexpected writes", () => {
  for (const args of [["--project=other", "SAMPLE"], ["example-shared", "A", "A:file"], ["example-shared", "../x"], ["example-shared"]]) {
    expect(run("init", "--gsm", ...args)).toBe(1);
  }
  expect(run("init", "--gsm", "example-shared", "CERT")).toBe(0);
  for (const args of [["set", "UNKNOWN"], ["set", "CERT", "value"], ["setup", "--create"], ["run", "true"], ["run", "--"]]) {
    expect(run(...args)).toBe(1);
  }
  expect(existsSync(join(root, "calls"))).toBe(false);
  expect(run("doctor")).toBe(1);
});

it("creates or rotates from redirected input without putting values in argv or output", () => {
  init();
  const entry = resolve("src/credentials/index.ts");
  for (const create of [true, false]) {
    const args = ["set", "CERT", ...(create ? ["--create"] : [])];
    const input = Buffer.from([255, 0, 10, 1]);
    const result = spawnSync(process.execPath, ["--import", import.meta.resolve("tsx"), "--input-type=module", "-e",
      `import {credentials} from "${entry}"; process.exitCode = credentials(${JSON.stringify(args)})`],
      { cwd: root, input, encoding: "utf8" });
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toBe("Stored CERT in example-shared.\n");
    expect(readFileSync(join(root, "received"))).toEqual(input);
  }
  const calls = readFileSync(join(root, "calls"), "utf8").trim().split("\n");
  expect(calls[0]).toContain("create CERT --replication-policy=automatic --data-file=-");
  expect(calls[1]).toContain("versions add CERT --data-file=-");
});

it("fails before invoking a provider for mixed or unrecognized configurations", () => {
  init();
  const file = join(root, POINTER);
  const config = JSON.parse(readFileSync(file, "utf8"));
  for (const extra of [{ repository: "https://github.com/example/store.git" }, { provider: "other" }]) {
    writeFileSync(file, JSON.stringify({ ...config, ...extra }));
    expect(run("setup")).toBe(1);
  }
  expect(existsSync(join(root, "calls"))).toBe(false);
});

function invocation(args: string[]): string[] {
  const entry = resolve("src/credentials/index.ts");
  return ["--import", import.meta.resolve("tsx"), "--input-type=module", "-e",
    `import {credentials} from "${entry}"; process.exitCode = await credentials(${JSON.stringify(args)})`];
}

it("reads a delayed pipe to EOF and writes exactly one complete version", () => {
  init();
  const result = spawnSync("/bin/sh", ["-c", '(printf a; sleep 0.8; printf b) | "$@"', "pipe",
    process.execPath, ...invocation(["set", "SAMPLE"])], { cwd: root, encoding: "utf8" });
  expect(result.status, result.stderr).toBe(0);
  expect(readFileSync(join(root, "received"), "utf8")).toBe("ab");
  expect(readFileSync(join(root, "calls"), "utf8").trim().split("\n")).toHaveLength(1);
});

it.each(["SIGINT", "SIGTERM"])("removes private files after %s during the command", signal => {
  init();
  const result = spawnSync(process.execPath, invocation(["run", "--", process.execPath, "-e", `
    require("fs").writeFileSync("path", process.env.CERT);
    process.kill(process.ppid, "${signal}");
    setTimeout(() => process.exit(0), 800);
  `]), { cwd: root, timeout: 8000, encoding: "utf8" });
  expect(result.status, result.stderr).toBe(1);
  expect(existsSync(readFileSync(join(root, "path"), "utf8"))).toBe(false);
});
