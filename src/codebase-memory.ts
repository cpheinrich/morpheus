import { execFile } from "node:child_process";
import { readFile, realpath } from "node:fs/promises";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { promisify } from "node:util";
import {
  MORPHEUS_PACKAGE_ROOT,
  morpheusInstallStatus,
} from "./self.js";

const exec = promisify(execFile);

/**
 * Pin the bootstrap package rather than piping a moving shell script into a
 * trusted device. The npm wrapper verifies and caches the matching native
 * runtime; updating this value is an ordinary reviewed Morpheus change.
 */
export const CODEBASE_MEMORY_PACKAGE = "codebase-memory-mcp@0.10.8";
export const CODEBASE_MEMORY_VERSION = CODEBASE_MEMORY_PACKAGE.slice(
  CODEBASE_MEMORY_PACKAGE.lastIndexOf("@") + 1,
);

export interface CodebaseMemoryCommandResult {
  code: number;
  stdout: string;
  stderr: string;
}

export type CodebaseMemoryCommandRunner = (
  command: string,
  args: string[],
  cwd: string,
) => Promise<CodebaseMemoryCommandResult>;

export const runCommand: CodebaseMemoryCommandRunner = async (command, args, cwd) => {
  try {
    const { stdout, stderr } = await exec(command, args, {
      cwd,
      // Full indexes and a first native-runtime download can legitimately
      // exceed two minutes on a large repository or a new device. This is a
      // bounded device bootstrap, not an interactive doctor subprocess.
      timeout: 15 * 60_000,
      maxBuffer: 20 * 1024 * 1024,
    });
    return { code: 0, stdout, stderr };
  } catch (error) {
    const failed = error as Error & {
      code?: number | string;
      stdout?: string;
      stderr?: string;
    };
    return {
      code: typeof failed.code === "number" ? failed.code : 1,
      stdout: failed.stdout ?? "",
      stderr: failed.stderr || failed.message,
    };
  }
};

export interface Invocation {
  command: string;
  prefix: string[];
}

const nativeInvocation: Invocation = { command: "codebase-memory-mcp", prefix: [] };
const npmInvocation: Invocation = {
  command: "npm",
  prefix: [
    "exec",
    "--yes",
    `--package=${CODEBASE_MEMORY_PACKAGE}`,
    "--",
    "codebase-memory-mcp",
  ],
};

async function invoke(
  runner: CodebaseMemoryCommandRunner,
  invocation: Invocation,
  args: string[],
  cwd: string,
): Promise<CodebaseMemoryCommandResult> {
  return runner(invocation.command, [...invocation.prefix, ...args], cwd);
}

function structured<T>(stdout: string): T | null {
  try {
    const envelope = JSON.parse(stdout.trim()) as {
      structuredContent?: T;
      content?: Array<{ type?: string; text?: string }>;
    };
    if (envelope.structuredContent) return envelope.structuredContent;
    const text = envelope.content?.find((part) => part.type === "text")?.text;
    return text ? (JSON.parse(text) as T) : null;
  } catch {
    return null;
  }
}

/** Both subprocess failures and successful CLI transports can carry a failed MCP call. */
function commandFailure(result: CodebaseMemoryCommandResult): string | undefined {
  let protocolError = false;
  let detail = result.stderr || result.stdout;
  try {
    const response = JSON.parse(result.stdout) as { isError?: boolean; content?: Array<{ text?: string }> };
    protocolError = response.isError === true;
    if (protocolError) detail = response.content?.map(part => part.text ?? "").join("\n") || detail;
  } catch { /* Ordinary commands need not produce JSON. */ }
  if (result.code === 0 && !protocolError) return undefined;
  return detail.trim().split("\n").slice(-8).join("\n").slice(0, 2000)
    || `command exited ${result.code} without diagnostics`;
}

function enabled(config: string, key: string): boolean | null {
  const match = new RegExp(`^\\s*${key}\\s*=\\s*(true|false)\\s*$`, "m").exec(config);
  return match ? match[1] === "true" : null;
}

async function configuredClients(home: string): Promise<string[]> {
  const codexHome = process.env["CODEX_HOME"] || join(home, ".codex");
  const candidates = [
    ["Codex", join(codexHome, "config.toml")],
    ["Claude", join(home, ".claude.json")],
    ["Cursor", join(home, ".cursor", "mcp.json")],
  ] as const;
  const found: string[] = [];
  for (const [name, path] of candidates) {
    const content = await readFile(path, "utf8").catch(() => null);
    if (content?.includes("codebase-memory-mcp")) found.push(name);
  }
  return found;
}

interface ProjectRow {
  name: string;
  root_path: string;
}

interface Projects {
  projects: ProjectRow[];
  has_more?: boolean;
}

interface IndexStatus {
  status?: string;
  root_path?: string;
  git?: { head_sha?: string };
}

export interface CodebaseMemoryStatus {
  available: boolean;
  version?: string;
  autoIndex: boolean | null;
  autoWatch: boolean | null;
  configuredClients: string[];
  projectName?: string;
  projectIndexed: boolean;
  projectFresh: boolean | null;
  morpheusSource: string;
  morpheusFresh: boolean | null;
  codebaseMemoryReady: boolean;
  ready: boolean;
  issues: string[];
}

export interface CodebaseMemoryOptions {
  runner?: CodebaseMemoryCommandRunner;
  home?: string;
  invocation?: Invocation;
  packageRoot?: string;
  checkMorpheusRemote?: boolean;
  onProgress?: (message: string) => void;
}

/**
 * Read operational state without changing it. Morpheus installation freshness asks
 * origin unless `checkMorpheusRemote` is false; every codebase-memory check is
 * local.
 *
 * A project is operational only when the executable runs, at least one local
 * agent client names it, automatic indexing and watching are enabled, and the
 * exact checkout (worktrees included) has a ready index at its current HEAD.
 */

/** Automatic indexing and watching, each null when the config could not be listed. */
async function watchSettings(runner: CodebaseMemoryCommandRunner, invocation: Invocation, cwd: string, issues: string[]): Promise<{ autoIndex: boolean | null; autoWatch: boolean | null }> {
  const configResult = await invoke(runner, invocation, ["config", "list"], cwd);
  const autoIndex = configResult.code === 0 ? enabled(configResult.stdout, "auto_index") : null;
  const autoWatch = configResult.code === 0 ? enabled(configResult.stdout, "auto_watch") : null;
  if (autoIndex !== true) issues.push("automatic indexing is not enabled");
  if (autoWatch !== true) issues.push("background index watching is not enabled");
  return { autoIndex, autoWatch };
}

/** The upstream limit is capped; a missing first-page row is not an absent index. */
async function findCheckoutProject(runner: CodebaseMemoryCommandRunner, invocation: Invocation, cwd: string, issues: string[]): Promise<ProjectRow | undefined> {
  const canonicalRoot = await realpath(cwd).catch(() => cwd);
  let offset = 0;
  while (true) {
    const result = await invoke(runner, invocation,
      ["cli", "--json", "list_projects", "--limit", "100", "--offset", String(offset)], cwd);
    const failure = commandFailure(result);
    if (failure) {
      issues.push(`list_projects failed: ${failure}`);
      return undefined;
    }
    const page = structured<Projects>(result.stdout);
    if (!Array.isArray(page?.projects)) {
      issues.push("list_projects returned an unreadable response");
      return undefined;
    }
    const project = page.projects.find(candidate => candidate.root_path === canonicalRoot);
    if (project) return project;
    if (!page.has_more) {
      issues.push("this exact checkout has no codebase-memory index");
      return undefined;
    }
    if (page.projects.length === 0) {
      issues.push("list_projects returned an empty page with more results pending");
      return undefined;
    }
    offset += page.projects.length;
  }
}

/** This exact checkout's index and whether it is at the current HEAD (null when that cannot be verified). */
async function checkoutIndex(runner: CodebaseMemoryCommandRunner, invocation: Invocation, cwd: string, codebaseIssues: string[]) {
  const project = await findCheckoutProject(runner, invocation, cwd, codebaseIssues);
  let projectFresh: boolean | null = null;
  if (project) {
    const [statusResult, headResult] = await Promise.all([
      invoke(
        runner,
        invocation,
        ["cli", "--json", "index_status", "--project", project.name, "--verbose"],
        cwd,
      ),
      runner("git", ["rev-parse", "HEAD"], cwd),
    ]);
    const status = statusResult.code === 0
      ? structured<IndexStatus>(statusResult.stdout)
      : null;
    if (!status || status.status !== "ready") {
      codebaseIssues.push(`the index for ${project.name} is not ready`);
    } else if (headResult.code !== 0 || !status.git?.head_sha) {
      projectFresh = null;
      codebaseIssues.push("the index exists, but its git freshness could not be verified");
    } else {
      projectFresh = status.git.head_sha === headResult.stdout.trim();
      if (!projectFresh) {
        codebaseIssues.push("the index does not match this checkout's current HEAD");
      }
    }
  }
  return { project, projectFresh };
}

export async function codebaseMemoryStatus(
  root: string,
  opts: CodebaseMemoryOptions = {},
): Promise<CodebaseMemoryStatus> {
  const runner = opts.runner ?? runCommand;
  const invocation = opts.invocation ?? nativeInvocation;
  const cwd = resolve(root);
  const source = resolve(opts.packageRoot ?? MORPHEUS_PACKAGE_ROOT);
  const morpheus = opts.checkMorpheusRemote === false
    ? { source, fresh: null }
    : await morpheusInstallStatus({ runner, packageRoot: source });
  const versionResult = await invoke(runner, invocation, ["--version"], cwd);
  if (versionResult.code !== 0) {
    return {
      available: false,
      autoIndex: null,
      autoWatch: null,
      configuredClients: [],
      projectIndexed: false,
      projectFresh: null,
      morpheusSource: morpheus.source,
      morpheusFresh: morpheus.fresh,
      codebaseMemoryReady: false,
      ready: false,
      issues: [
        `${invocation.command === "codebase-memory-mcp" ? "codebase-memory-mcp is not installed or not on PATH" : "the pinned npm bootstrap could not run"}`,
      ],
    };
  }

  const issues: string[] = [];
  const codebaseIssues: string[] = [];
  if (morpheus.fresh === false) {
    issues.push(`the installed Morpheus CLI does not contain current main (${morpheus.source})`);
  }
  const version = versionResult.stdout.trim().replace(/^codebase-memory-mcp\s+/, "");
  if (version !== CODEBASE_MEMORY_VERSION) {
    codebaseIssues.push(
      `codebase-memory-mcp ${version || "unknown"} does not match Morpheus's reviewed ${CODEBASE_MEMORY_VERSION} pin`,
    );
  }
  const { autoIndex, autoWatch } = await watchSettings(runner, invocation, cwd, codebaseIssues);

  const clients = await configuredClients(opts.home ?? homedir());
  if (!clients.length) {
    codebaseIssues.push("no supported local agent client is configured for the MCP server");
  }

  const { project, projectFresh } = await checkoutIndex(runner, invocation, cwd, codebaseIssues);

  return {
    available: true,
    version,
    autoIndex,
    autoWatch,
    configuredClients: clients,
    projectName: project?.name,
    projectIndexed: Boolean(project),
    projectFresh,
    morpheusSource: morpheus.source,
    morpheusFresh: morpheus.fresh,
    codebaseMemoryReady: codebaseIssues.length === 0,
    ready: issues.length === 0 && codebaseIssues.length === 0,
    issues: [...issues, ...codebaseIssues],
  };
}

export interface InstallResult {
  status: CodebaseMemoryStatus;
  changed: boolean;
  installerWarning?: string;
}

/**
 * Bring this device and this exact checkout to operational mode.
 *
 * The upstream installer owns client-specific files. Morpheus owns the
 * operational policy layered on top: auto-index, auto-watch, a full index for
 * the checkout, and a functional verification. Installer ownership conflicts
 * are surfaced but do not erase a successful functional verification.
 */
export async function installCodebaseMemory(
  root: string,
  opts: CodebaseMemoryOptions = {},
): Promise<InstallResult> {
  const runner = opts.runner ?? runCommand;
  const cwd = resolve(root);
  opts.onProgress?.("Checking codebase-memory device and exact checkout...");
  const before = await codebaseMemoryStatus(cwd, { ...opts, runner });
  if (before.codebaseMemoryReady) return { status: before, changed: false };

  const pinned = before.available && before.version === CODEBASE_MEMORY_VERSION;
  const invocation = pinned ? nativeInvocation : npmInvocation;
  const diagnostics: string[] = [];
  const step = async (label: string, args: string[]) => {
    opts.onProgress?.(label);
    const result = await invoke(runner, invocation, args, cwd);
    const failure = commandFailure(result);
    if (failure) diagnostics.push(`${args.join(" ")}: ${failure}`);
  };

  // A new worktree needs its own index, not another device activation.
  if (!pinned || before.configuredClients.length === 0) {
    await step("Installing pinned runtime and agent configuration...", ["install", "-y"]);
  }
  if (before.autoIndex !== true) {
    await step("Enabling automatic indexing...", ["config", "set", "auto_index", "true"]);
  }
  if (before.autoWatch !== true) {
    await step("Enabling background watching...", ["config", "set", "auto_watch", "true"]);
  }
  await step(`Indexing exact checkout ${cwd} (up to 15 minutes)...`,
    ["cli", "--json", "index_repository", "--repo-path", cwd, "--mode", "full"]);

  opts.onProgress?.("Verifying exact checkout index at HEAD...");
  const status = await codebaseMemoryStatus(cwd, {
    ...opts,
    runner,
    invocation: opts.invocation ?? nativeInvocation,
  });
  return { status, changed: true, installerWarning: diagnostics.join("\n") || undefined };
}

export function formatCodebaseMemoryStatus(
  status: CodebaseMemoryStatus,
  installerWarning?: string,
): string {
  const yes = "\x1b[32m✓\x1b[0m";
  const no = "\x1b[31m✗\x1b[0m";
  const lines: string[] = [];
  lines.push(
    status.available
      ? `${yes} codebase-memory-mcp ${status.version ?? ""}`.trimEnd()
      : `${no} codebase-memory-mcp unavailable`,
  );
  lines.push(
    status.morpheusFresh === true
      ? `${yes} Morpheus CLI contains current main`
      : status.morpheusFresh === false
        ? `${no} Morpheus CLI does not contain current main (${status.morpheusSource})`
        : `\x1b[33m?\x1b[0m Morpheus CLI freshness could not be verified (${status.morpheusSource})`,
  );
  lines.push(
    status.configuredClients.length
      ? `${yes} Agent clients: ${status.configuredClients.join(", ")}`
      : `${no} No supported agent client configuration found`,
  );
  lines.push(
    status.autoIndex === true && status.autoWatch === true
      ? `${yes} Automatic indexing and watching enabled`
      : `${no} Automatic indexing or watching is not enabled`,
  );
  lines.push(
    status.projectIndexed && status.projectFresh === true
      ? `${yes} Exact checkout indexed at HEAD (${status.projectName})`
      : `${no} Exact checkout index is missing, stale, or unverifiable`,
  );
  if (installerWarning) {
    lines.push(
      "",
      "\x1b[33mBootstrap command diagnostics (functional verification below determines readiness).\x1b[0m",
      installerWarning,
    );
  }
  if (!status.ready) {
    lines.push("", ...status.issues.map((issue) => `  - ${issue}`));
  }
  return lines.join("\n");
}
