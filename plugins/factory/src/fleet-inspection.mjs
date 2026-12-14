import { execFile, spawn } from "node:child_process";
import { constants } from "node:fs";
import { access, lstat, mkdir, mkdtemp, realpath } from "node:fs/promises";
import { basename, isAbsolute, join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { promisify } from "node:util";
import { z } from "zod";
import { codexMcpArgs, requiredContextMcpArgs } from "./context-mcp.mjs";
import { operatorControls } from "./fleet-workspace-checkout.mjs";
import { within } from "./workspace.mjs";

export const inspectionProfile = "codebase-memory-scout-v1";
export const inspectionConfig = z.strictObject({
  project: z.string().regex(/^[a-zA-Z0-9_-]{1,128}$/),
  binary: z.string().refine(isAbsolute),
});
// Keep aligned with Morpheus's reviewed native package pin in src/codebase-memory.ts.
const version = "codebase-memory-mcp 0.10.8";
const scoutTools = ["list_projects", "index_status", "check_index_coverage", "search_graph",
  "trace_path", "get_code_snippet", "get_architecture"];
const exec = promisify(execFile);
const revision = /^[0-9a-f]{40}$/;
const gitEnv = { PATH: "/usr/bin:/bin", GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: "/dev/null",
  GIT_NO_REPLACE_OBJECTS: "1", GIT_OPTIONAL_LOCKS: "0" };

export function assertInspectionRoute(config, source, provider, resume, inputs) {
  if (source?.profile !== inspectionProfile && !config.fleetInspection) return;
  if (source?.profile !== inspectionProfile || !config.fleetInspection ||
      source.project !== config.fleetInspection.project || source.checkout !== "git" ||
      !revision.test(source.revision) || source.workspace || provider !== "codex" || resume || inputs)
    throw new Error("Codebase Memory inspection requires a dedicated Codex Git admission");
}

function closed(child) {
  return new Promise(resolve => child.once("close", resolve));
}

async function runFile(binary, args, options, signal) {
  signal?.throwIfAborted();
  const pending = exec(binary, args, { ...options, signal, killSignal: "SIGKILL" });
  const exited = closed(pending.child);
  // execFile abort uses SIGTERM even when its timeout uses SIGKILL.
  const abort = () => pending.child.kill("SIGKILL");
  signal?.addEventListener("abort", abort, { once: true });
  try { return (await pending).stdout.trimEnd(); }
  finally {
    signal?.removeEventListener("abort", abort);
    await exited;
  }
}

async function verifyRoot(root, sha, signal) {
  async function git(...args) {
    return runFile("/usr/bin/git", ["-c", "core.fsmonitor=false", ...args], {
      cwd: root, env: gitEnv, timeout: 5000, maxBuffer: 16 * 1024 * 1024,
    }, signal);
  }
  if (await realpath(root) !== root || !(await lstat(join(root, ".git"))).isDirectory() ||
      (await git("rev-parse", "--show-toplevel", "HEAD")).trimEnd() !== `${root}\n${sha}` ||
      await git("status", "--porcelain", "--untracked-files=no") ||
      await git("ls-files", "--others", "-z"))
    throw new Error("Inspection checkout changed");
  // Some graph reads open paths from the index. Refuse links that leave this checkout
  // before either graph or Context reads it, including ignored/untracked files above.
  const files = await git("ls-files", "--stage", "-z");
  for (const entry of files.split("\0")) {
    signal?.throwIfAborted();
    if (!entry.startsWith("120000 ")) continue;
    const target = await realpath(join(root, entry.slice(entry.indexOf("\t") + 1)));
    if (!within(target, root) || within(target, join(root, ".git")))
      throw new Error("Inspection checkout has an out-of-scope symlink");
  }
}

function result(stdout) {
  const value = JSON.parse(stdout);
  return value.structuredContent ?? JSON.parse(value.content[0].text);
}

export function createInspectionRuntime(admissionId) {
  // CBM appends its UID directory and socket name to this parent (104 bytes on macOS).
  const parent = process.platform === "darwin" ? "/private/tmp" : "/tmp";
  return mkdtemp(join(parent, `fleet-cbm-${admissionId.slice(0, 13)}-`));
}

export async function prepareInspection(config, source, directory, step, signal) {
  signal?.throwIfAborted();
  const { binary } = config.fleetInspection;
  step.summary = "Codebase Memory 0.10.8 is missing or is not an operator-protected executable.";
  await assertInspectionExecutable(binary);
  step.summary = "Inspection checkout requires a regular morpheus.json for pinned Morpheus Context.";
  const contextArgs = requiredContextMcpArgs(config.cwd);
  signal?.throwIfAborted();
  step.summary = "Codebase Memory could not create a private inspection runtime.";
  step.runtime = await createInspectionRuntime(basename(directory));
  return [...contextArgs, ...await indexInspection(binary, config.cwd, source.revision, step.runtime, step, signal)];
}

export async function assertInspectionExecutable(binary) {
  if (await realpath(binary) !== binary || !(await lstat(binary)).isFile() || !await operatorControls(binary))
    throw new Error("Unsafe source inspection executable");
  await access(binary, constants.R_OK | constants.X_OK);
}

async function waitForDaemon(run, daemon, signal) {
  const deadline = performance.now() + 5000;
  while (performance.now() < deadline && daemon.pid && daemon.exitCode === null && daemon.signalCode === null) {
    try {
      const status = await run(["daemon", "status"], 5000);
      if (status.split("\n").includes(`  pid: ${daemon.pid}`)) return;
      throw new Error("Unexpected inspection daemon");
    } catch (error) {
      // The native status command exits 1 while the private socket is coming up.
      if (error.code !== 1) throw error;
    }
    await delay(25, undefined, { signal });
  }
  throw new Error("Inspection daemon did not start");
}

async function indexWithDaemon(binary, options, run, root, sha, signal) {
  signal?.throwIfAborted();
  // In 0.10.8 the CLI otherwise launches an out-of-process, detached daemon.
  // Keep the private daemon alive until every CLI child has closed, including on abort.
  const daemon = spawn(binary, ["--cbm-daemon-internal", "--cbm-daemon-permanent"], { ...options, stdio: "ignore" });
  daemon.on("error", () => {}); // Missing spawn is reported by waitForDaemon.
  const exited = closed(daemon);
  try {
    await waitForDaemon(run, daemon, signal);
    await run(["cli", "--json", "index_repository", "--repo-path", root, "--mode", "full"], 120_000);
    const { projects } = result(await run(["cli", "--json", "list_projects", "--limit", "2"]));
    if (projects.length !== 1 || projects[0].root_path !== root) throw new Error("Unexpected graph scope");
    const status = result(await run(["cli", "--json", "index_status", "--project", projects[0].name, "--verbose"]));
    if (status.status !== "ready" || status.git?.head_sha !== sha) throw new Error("Graph revision differs from admission");
  } finally {
    daemon.kill();
    const force = setTimeout(() => daemon.kill("SIGKILL"), 2000);
    try { await exited; }
    finally { clearTimeout(force); }
  }
}

export async function indexInspection(binary, root, sha, runtime, step, signal) {
  const server = await prepareInspectionGraph(binary, root, sha, runtime, step, signal);
  return codexMcpArgs("codebase_memory", {
    ...server, required: true, startup_timeout_sec: 20, env_vars: [], enabled_tools: scoutTools,
    ...Object.fromEntries(scoutTools.map(name => [`tools.${name}.approval_mode`, "approve"])),
  });
}

export async function prepareInspectionGraph(binary, root, sha, runtime, step, signal) {
  signal?.throwIfAborted();
  if (await realpath(runtime) !== runtime || within(runtime, root) || within(root, runtime))
    throw new Error("Unsafe inspection cache location");
  const cache = join(runtime, "graph");
  await mkdir(cache, { mode: 0o700 });
  const env = { PATH: "/usr/bin:/bin", HOME: cache, TMPDIR: cache, CBM_CACHE_DIR: cache,
    CBM_RUNTIME_DIR: runtime, CBM_ALLOWED_ROOT: root };
  step.summary = "Codebase Memory executable does not match the 0.10.8 pin.";
  const options = { cwd: root, env };
  const run = (args, timeout = 10_000) =>
    runFile(binary, args, { ...options, timeout, maxBuffer: 4 * 1024 * 1024 }, signal);
  if (await run(["--version"]) !== version) throw new Error("Unexpected Codebase Memory version");
  step.summary = "Codebase Memory could not verify a fresh graph for the admitted checkout.";
  await verifyRoot(root, sha, signal);
  await run(["config", "set", "auto_watch", "false"]);
  await indexWithDaemon(binary, options, run, root, sha, signal);
  await verifyRoot(root, sha, signal);
  return {
    command: "/usr/bin/env", cwd: root,
    args: ["-i", ...Object.entries(env).map(([key, value]) => `${key}=${value}`), binary, "--tool-profile=scout"],
  };
}

export function inspectionCodexArgs() {
  const disabled = ["shell_tool", "unified_exec", "hooks", "apps", "plugins", "multi_agent", "multi_agent_v2",
    "image_generation", "computer_use", "in_app_browser", "remote_control", "view_image",
    "skill_mcp_dependency_install", "workspace_dependencies", "goals", "default_mode_request_user_input"];
  return ["--ignore-user-config", "--ignore-rules", "-c", "web_search=\"disabled\"",
    "--enable", "skip_host_skill_discovery",
    ...disabled.flatMap(name => ["--disable", name])];
}
