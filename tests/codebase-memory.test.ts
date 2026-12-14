import { mkdir, mkdtemp, realpath, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import {
  CODEBASE_MEMORY_PACKAGE,
  CODEBASE_MEMORY_VERSION,
  codebaseMemoryStatus,
  formatCodebaseMemoryStatus,
  installCodebaseMemory,
  runCommand,
  type CodebaseMemoryCommandResult,
  type CodebaseMemoryCommandRunner,
} from "../src/codebase-memory.js";

const ok = (stdout = ""): CodebaseMemoryCommandResult => ({ code: 0, stdout, stderr: "" });
const failed = (stderr: string): CodebaseMemoryCommandResult => ({ code: 1, stdout: "", stderr });
const envelope = (value: unknown): string =>
  JSON.stringify({ content: [], structuredContent: value, isError: false });

interface FakeState {
  nativeAvailable: boolean;
  version?: string;
  autoIndex: boolean;
  autoWatch: boolean;
  indexed: boolean;
  indexedHead: string;
  installerFailure?: string;
}

// The codebase-memory CLI's answers, whether invoked natively or through the installer's npx form.
function cbmAnswer(root: string, state: FakeState, cbmArgs: string[]) {
  if (cbmArgs[0] === "--version") {
    return ok(`codebase-memory-mcp ${state.version ?? CODEBASE_MEMORY_VERSION}\n`);
  }
  if (cbmArgs[0] === "install") {
    state.nativeAvailable = true;
    state.version = CODEBASE_MEMORY_VERSION;
    return state.installerFailure ? failed(state.installerFailure) : ok();
  }
  if (cbmArgs[0] === "config" && cbmArgs[1] === "set") {
    if (cbmArgs[2] === "auto_index") state.autoIndex = true;
    if (cbmArgs[2] === "auto_watch") state.autoWatch = true;
    return ok();
  }
  if (cbmArgs[0] === "config" && cbmArgs[1] === "list") {
    return ok(
      `Configuration:\n  auto_index = ${state.autoIndex}\n  auto_watch = ${state.autoWatch}\n`,
    );
  }
  if (cbmArgs.includes("index_repository")) {
    state.indexed = true;
    state.indexedHead = "abc123";
    return ok(envelope({ project: "test-project", status: "ready" }));
  }
  if (cbmArgs.includes("list_projects")) {
    return ok(
      envelope({
        projects: state.indexed
          ? [{ name: "test-project", root_path: resolve(root) }]
          : [],
      }),
    );
  }
  if (cbmArgs.includes("index_status")) {
    return ok(
      envelope({
        project: "test-project",
        root_path: resolve(root),
        status: "ready",
        git: { head_sha: state.indexedHead },
      }),
    );
  }
  return undefined;
}

function gitAnswer(root: string, command: string, args: string[], cwd: string | undefined) {
  if (command === "git" && args.join(" ") === "rev-parse --show-toplevel") return ok(`${cwd}\n`);
  if (command === "git" && args.join(" ") === "rev-parse HEAD") {
    return ok(cwd === resolve(root) ? "abc123\n" : "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa\n");
  }
  if (command === "git" && args.join(" ") === "status --porcelain --untracked-files=all") return ok();
  if (command === "git" && args[0] === "ls-remote") {
    return ok("aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa\trefs/heads/main\n");
  }
  if (
    command === "git" &&
    args.join(" ") ===
      "merge-base --is-ancestor aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
  ) {
    return ok();
  }
  return undefined;
}

function fakeRunner(root: string, state: FakeState, calls: string[]): CodebaseMemoryCommandRunner {
  return async (command, args, cwd) => {
    calls.push([command, ...args].join(" "));
    const isNative = command === "codebase-memory-mcp";
    const cbmArgs = isNative ? args : args.slice(5);
    if (isNative && !state.nativeAvailable) return failed("not found");
    return cbmAnswer(root, state, cbmArgs) ?? gitAnswer(root, command, args, cwd) ?? failed(`unexpected command: ${command} ${args.join(" ")}`);
  };
}

let root: string;
let home: string;

beforeEach(async () => {
  root = await realpath(await mkdtemp(join(tmpdir(), "morpheus-cbm-root-")));
  home = await mkdtemp(join(tmpdir(), "morpheus-cbm-home-"));
  await mkdir(join(home, ".codex"), { recursive: true });
  await writeFile(
    join(home, ".codex", "config.toml"),
    '[mcp_servers.codebase-memory-mcp]\ncommand = "codebase-memory-mcp"\n',
  );
});

describe("codebase-memory operational mode", () => {
  it("accepts only an exact ready checkout with automatic maintenance", async () => {
    const calls: string[] = [];
    const state: FakeState = {
      nativeAvailable: true,
      autoIndex: true,
      autoWatch: true,
      indexed: true,
      indexedHead: "abc123",
    };

    const status = await codebaseMemoryStatus(root, {
      home,
      runner: fakeRunner(root, state, calls),
    });

    expect(status).toMatchObject({
      ready: true,
      configuredClients: ["Codex"],
      projectIndexed: true,
      projectFresh: true,
    });
    expect(calls.some((call) => call.includes("index_repository"))).toBe(false);
  });

  it("reports an index whose recorded HEAD is stale", async () => {
    const state: FakeState = {
      nativeAvailable: true,
      autoIndex: true,
      autoWatch: true,
      indexed: true,
      indexedHead: "older",
    };
    const status = await codebaseMemoryStatus(root, {
      home,
      runner: fakeRunner(root, state, []),
    });

    expect(status.ready).toBe(false);
    expect(status.projectFresh).toBe(false);
    expect(status.issues).toContain("the index does not match this checkout's current HEAD");
  });

  it("rejects an installed Morpheus CLI that does not contain current main", async () => {
    const state: FakeState = {
      nativeAvailable: true,
      autoIndex: true,
      autoWatch: true,
      indexed: true,
      indexedHead: "abc123",
    };
    const base = fakeRunner(root, state, []);
    const runner: CodebaseMemoryCommandRunner = async (command, args, cwd) => {
      if (command === "git" && args[0] === "ls-remote") {
        return ok("bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb\trefs/heads/main\n");
      }
      if (command === "git" && args[0] === "merge-base") return failed("not an ancestor");
      return base(command, args, cwd);
    };
    const result = await installCodebaseMemory(root, { home, runner });
    const status = result.status;

    expect(status.morpheusFresh).toBe(false);
    expect(status.codebaseMemoryReady).toBe(true);
    expect(status.ready).toBe(false);
    expect(
      status.issues.some((issue) => issue.includes("the installed Morpheus CLI does not contain current main")),
    ).toBe(true);
    expect(result.changed).toBe(false);
  });

  it("bootstraps the pinned package and reaches operational mode", async () => {
    const calls: string[] = [];
    const state: FakeState = {
      nativeAvailable: false,
      autoIndex: false,
      autoWatch: false,
      indexed: false,
      indexedHead: "",
    };
    const result = await installCodebaseMemory(root, {
      home,
      runner: fakeRunner(root, state, calls),
    });

    expect(result.status.ready).toBe(true);
    expect(result.changed).toBe(true);
    expect(calls).toContain(
      `npm exec --yes --package=${CODEBASE_MEMORY_PACKAGE} -- codebase-memory-mcp install -y`,
    );
    expect(calls.some((call) => call.includes("config set auto_index true"))).toBe(true);
    expect(calls.some((call) => call.includes("config set auto_watch true"))).toBe(true);
    expect(calls.some((call) => call.includes("index_repository") && call.includes("--mode full")))
      .toBe(true);
  });

  it("replaces an installed version that is behind the reviewed pin", async () => {
    const calls: string[] = [];
    const state: FakeState = {
      nativeAvailable: true,
      version: "0.9.0",
      autoIndex: true,
      autoWatch: true,
      indexed: true,
      indexedHead: "abc123",
    };
    const result = await installCodebaseMemory(root, {
      home,
      runner: fakeRunner(root, state, calls),
    });

    expect(result.status.ready).toBe(true);
    expect(result.status.version).toBe(CODEBASE_MEMORY_VERSION);
    expect(calls).toContain(
      `npm exec --yes --package=${CODEBASE_MEMORY_PACKAGE} -- codebase-memory-mcp install -y`,
    );
  });

  it("surfaces an installer ownership warning without hiding functional success", async () => {
    const state: FakeState = {
      nativeAvailable: true,
      version: "0.9.0",
      autoIndex: false,
      autoWatch: false,
      indexed: false,
      indexedHead: "",
      installerFailure: "client file is owned by a local customization",
    };
    const result = await installCodebaseMemory(root, {
      home,
      runner: fakeRunner(root, state, []),
    });

    expect(result.status.ready).toBe(true);
    expect(result.installerWarning).toContain("owned by a local customization");
  });
  it("indexes a new checkout without reinstalling or rewriting healthy device settings", async () => {
    const calls: string[] = [];
    const state: FakeState = { nativeAvailable: true, autoIndex: true, autoWatch: true,
      indexed: false, indexedHead: "" };
    const result = await installCodebaseMemory(root, { home, runner: fakeRunner(root, state, calls) });
    expect(result.status.ready).toBe(true);
    expect(calls.filter(call => call.includes(" install ") || call.includes("config set"))).toEqual([]);
    expect(calls.filter(call => call.includes("index_repository"))).toEqual([
      `codebase-memory-mcp cli --json index_repository --repo-path ${root} --mode full`,
    ]);
  });

  it.each([
    { code: 1, stdout: "", stderr: "index worker timed out" },
    { code: 0, stdout: JSON.stringify({ isError: true, content: [{ type: "text", text: "database locked" }] }), stderr: "" },
  ])("retains exact-index failures in rendered output: %j", async failure => {
    const state: FakeState = { nativeAvailable: true, autoIndex: true, autoWatch: true,
      indexed: false, indexedHead: "" };
    const base = fakeRunner(root, state, []);
    const runner: CodebaseMemoryCommandRunner = (command, args, cwd) =>
      args.includes("index_repository") ? Promise.resolve(failure) : base(command, args, cwd);
    const result = await installCodebaseMemory(root, { home, runner });
    expect(result.status.ready).toBe(false);
    const output = formatCodebaseMemoryStatus(result.status, result.installerWarning);
    expect(output).toContain("index_repository");
    expect(output).toContain(failure.code === 1 ? "index worker timed out" : "database locked");
  });

  it("retains each failed setting and announces work before invoking it", async () => {
    const progress: string[] = [];
    const state: FakeState = { nativeAvailable: true, autoIndex: false, autoWatch: false,
      indexed: false, indexedHead: "" };
    const base = fakeRunner(root, state, []);
    const runner: CodebaseMemoryCommandRunner = async (command, args, cwd) => {
      if (args[0] === "config" && args[1] === "set") return failed(`${args[2]} permission denied`);
      if (args.includes("index_repository")) expect(progress.at(-1)).toContain("Indexing exact checkout");
      return base(command, args, cwd);
    };
    const result = await installCodebaseMemory(root, { home, runner, onProgress: message => progress.push(message) });
    expect(progress[0]).toBe("Checking codebase-memory device and exact checkout...");
    expect(result.status.ready).toBe(false);
    expect(result.installerWarning).toContain("auto_index permission denied");
    expect(result.installerWarning).toContain("auto_watch permission denied");
  });

  it("distinguishes a failed project lookup from an absent index", async () => {
    const state: FakeState = { nativeAvailable: true, autoIndex: true, autoWatch: true,
      indexed: true, indexedHead: "abc123" };
    const base = fakeRunner(root, state, []);
    const runner: CodebaseMemoryCommandRunner = (command, args, cwd) =>
      args.includes("list_projects") ? Promise.resolve(failed("daemon unavailable")) : base(command, args, cwd);
    const status = await codebaseMemoryStatus(root, { home, runner });
    expect(status.ready).toBe(false);
    expect(status.issues).toContain("list_projects failed: daemon unavailable");
    expect(status.issues).not.toContain("this exact checkout has no codebase-memory index");
  });

  it("preserves process termination diagnostics when stderr is empty", async () => {
    const result = await runCommand(process.execPath, ["-e", "process.kill(process.pid, 'SIGTERM')"], root);
    expect(result.code).toBe(1);
    expect(result.stderr).toContain("Command failed");
    expect(result.stdout).toBe("");
  });

  it("finds an exact index beyond a clamped first page without reinstalling", async () => {
    const calls: string[] = [];
    const state: FakeState = { nativeAvailable: true, autoIndex: true, autoWatch: true,
      indexed: true, indexedHead: "abc123" };
    const base = fakeRunner(root, state, calls);
    const offsets: string[] = [];
    const runner: CodebaseMemoryCommandRunner = async (command, args, cwd) => {
      if (args.includes("list_projects")) {
        const offset = args.includes("--offset") ? args[args.indexOf("--offset") + 1] : "0";
        offsets.push(offset ?? "missing");
        if (offset === "0") return ok(envelope({ projects: Array.from({ length: 100 }, (_, n) =>
          ({ name: `other-${n}`, root_path: `/other/${n}` })), has_more: true, returned: 100, limit: 100 }));
        expect(offset).toBe("100");
      }
      return base(command, args, cwd);
    };
    const result = await installCodebaseMemory(root, { home, runner });
    expect(result.status.projectFresh).toBe(true);
    expect(result.changed).toBe(false);
    expect(offsets).toEqual(["0", "100"]);
    expect(calls.some(call => call.includes("install -y") || call.includes("index_repository"))).toBe(false);
  });

  it.each(["failure", "empty"])("does not report an absent index after a %s next page", async mode => {
    const state: FakeState = { nativeAvailable: true, autoIndex: true, autoWatch: true,
      indexed: true, indexedHead: "abc123" };
    const base = fakeRunner(root, state, []);
    const runner: CodebaseMemoryCommandRunner = async (command, args, cwd) => {
      if (!args.includes("list_projects")) return base(command, args, cwd);
      const offset = args.includes("--offset") ? args[args.indexOf("--offset") + 1] : "0";
      if (offset === "0") return ok(envelope({ projects: [{ name: "other", root_path: "/other" }], has_more: true }));
      expect(offset).toBe("1");
      return mode === "failure" ? failed("page unavailable") : ok(envelope({ projects: [], has_more: true }));
    };
    const status = await codebaseMemoryStatus(root, { home, runner });
    expect(status.ready).toBe(false);
    expect(status.issues).toContain(mode === "failure" ? "list_projects failed: page unavailable" : "list_projects returned an empty page with more results pending");
    expect(status.issues).not.toContain("this exact checkout has no codebase-memory index");
  });

});
