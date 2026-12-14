import { execFile } from "node:child_process";
import { chmod, lstat, mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { isAbsolute, join } from "node:path";
import { promisify } from "node:util";
import { z } from "zod";

const exec = promisify(execFile);
const projectId = z.string().regex(/^[A-Za-z0-9_-]{1,128}$/);
const revisionId = z.string().regex(/^[0-9a-f]{40}$/);
const branchRef = z.string().regex(/^refs\/(?:heads|remotes\/origin)\/[A-Za-z0-9._/-]{1,160}$/);
const safePath = (path) => !/[\\\x00-\x1f\x7f]/.test(path) &&
  path.split("/").every(part => part && ![".", "..", ".git"].includes(part.toLowerCase()));
const sourcePath = z.string().min(1).max(1024).refine(safePath);
const sourcePrefix = z.string().max(1024).refine(prefix => !prefix || safePath(prefix.replace(/\/$/, "")));
const directoryPath = z.string().refine(path => isAbsolute(path) && !/[\x00-\x1f\x7f]/.test(path));
const maxFindings = 20;
const lineNumber = z.number().int().min(1).max(10_000_000);
const readRequest = z.strictObject({
  action: z.literal("read"), path: sourcePath, line: lineNumber.optional(),
  from: lineNumber.optional(), to: lineNumber.optional(),
}).refine(({ line, from, to }) => {
  if (from === undefined && to === undefined) return true;
  return line === undefined && from !== undefined && to !== undefined && to >= from && to - from < maxFindings;
}, "Use either line or an inclusive from/to range of at most 20 lines");
const request = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("status") }),
  z.strictObject({ action: z.literal("search"), query: z.string().max(256).refine(q => q.trim() && !/[\x00-\x1f\x7f]/.test(q)) }),
  readRequest,
  z.strictObject({ action: z.literal("list"), prefix: sourcePrefix.optional() }),
]);
export const warmSourceOperation = z.strictObject({
  op: z.literal("inspect_source"), project: projectId, revision: revisionId, request,
});
export const warmSourceEnrollment = z.record(projectId, z.strictObject({
  mirror: directoryPath, mainRef: branchRef,
  branches: z.record(revisionId, branchRef).default({}),
  scratch: directoryPath.optional(),
}));

const gitEnv = {
  PATH: "/usr/bin:/bin", LC_ALL: "C", GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: "/dev/null",
  GIT_GRAFT_FILE: "/dev/null", GIT_NO_REPLACE_OBJECTS: "1", GIT_OPTIONAL_LOCKS: "0",
  GIT_NO_LAZY_FETCH: "1", GIT_ALLOW_PROTOCOL: "",
};
const maxPaths = 100;
const maxBlob = 512 * 1024;
const textDecoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });

function gitAt(location, deadline) {
  return async (...args) => {
    const timeout = Math.ceil(deadline - performance.now());
    if (timeout <= 0) throw new Error("Warm source deadline exceeded");
    return (await exec("/usr/bin/git", ["-c", "core.hooksPath=/dev/null", "-c", "core.fsmonitor=false",
      "-c", "gc.auto=0", "-c", "maintenance.auto=false", "--literal-pathspecs", ...location, ...args], {
      env: gitEnv, encoding: "buffer", timeout, killSignal: "SIGKILL", maxBuffer: 2 * 1024 * 1024,
    })).stdout;
  };
}

async function text(git, ...args) {
  return (await git(...args)).toString("utf8").trimEnd();
}

async function readRef(git, ref) {
  await git("check-ref-format", ref);
  const result = await text(git, "for-each-ref", "--format=%(refname) %(objecttype) %(objectname) %(symref)", ref);
  const entry = result.split("\n").find(row => row.startsWith(`${ref} `));
  if (!entry) return null;
  const [, type, sha, symbolic] = entry.split(" ");
  if (type !== "commit" || !revisionId.safeParse(sha).success || symbolic) throw new Error("Invalid warm source ref");
  return sha;
}

async function isAncestor(git, revision, tip) {
  try { await git("merge-base", "--is-ancestor", revision, tip); return true; }
  catch (error) { if (error.code === 1) return false; throw error; }
}

async function sourceRoute(git, config, revision) {
  const main = await readRef(git, config.mainRef);
  const branch = Object.hasOwn(config.branches, revision) && config.branches[revision];
  if (!main) return "preparing";
  if (await text(git, "cat-file", "-t", revision).catch(error => {
    if (error.code === 128) return "missing";
    throw error;
  }) !== "commit") return branch ? "preparing" : "unavailable";
  if (await isAncestor(git, revision, main)) return "main";
  if (!branch || !config.scratch || branch === config.mainRef) return "unavailable";
  const tip = await readRef(git, branch);
  if (!tip) return "preparing";
  return await isAncestor(git, revision, tip) ? "branch" : "unavailable";
}

function finding(path, line, value) {
  return { path, line, text: Array.from(value).slice(0, 500).join("") };
}

async function readLines(git, revision, { path, line, from, to }) {
  const entry = await text(git, "ls-tree", "-l", "--full-tree", revision, "--", path);
  const blob = /^100(?:644|755) blob ([a-f0-9]{40}) +([0-9]+)\t/.exec(entry);
  if (!blob || Number(blob[2]) > maxBlob) return [];
  const bytes = await git("cat-file", "blob", blob[1]);
  if (bytes.includes(0)) return [];
  let content;
  try { content = textDecoder.decode(bytes); } catch { return []; }
  const lines = content ? content.replace(/\r?\n$/, "").split(/\r?\n/) : [];
  const start = from === undefined ? Math.max(0, (line ?? 1) - 6) : from - 1;
  const end = to ?? (line === undefined ? maxFindings : line + 5);
  if (line !== undefined && line > lines.length) return [];
  return lines.slice(start, end)
    .map((value, index) => finding(path, start + index + 1, value));
}

async function listPaths(git, revision, prefix = "") {
  // Git narrows the tree to the containing directory. The final segment can be a partial filename.
  const directory = prefix.slice(0, prefix.lastIndexOf("/") + 1);
  let output;
  try {
    output = await git("ls-tree", "-rz", "--full-tree", revision, "--", ...(directory ? [directory] : []));
  } catch (error) {
    if (error.code !== "ERR_CHILD_PROCESS_STDIO_MAXBUFFER") throw error;
    output = error.stdout;
  }
  const paths = [];
  for (const [, name] of output.toString("latin1").matchAll(/(?:^|\0)100(?:644|755) blob [a-f0-9]{40}\t([^\0]+)(?=\0)/g)) {
    let path;
    try { path = textDecoder.decode(Buffer.from(name, "latin1")); } catch { continue; }
    if (!path.startsWith(prefix) || !sourcePath.safeParse(path).success) continue;
    paths.push(path);
    if (paths.length === maxPaths) break;
  }
  return paths;
}

async function searchLines(git, revision, query) {
  let output;
  try {
    output = (await git("grep", "-z", "-n", "-F", "-I", "--no-textconv", "--no-recurse-submodules",
      "--no-color", "--threads=1", `--max-count=${maxFindings}`, "-e", query, revision, "--"));
  } catch (error) {
    if (error.code === 1) return [];
    if (error.code !== "ERR_CHILD_PROCESS_STDIO_MAXBUFFER") throw error;
    output = error.stdout; // Only newline-terminated records in the captured prefix can be returned.
  }
  const findings = [];
  for (const [, name, line, value] of output.toString("utf8").matchAll(/([^\0]+)\0([1-9][0-9]*)\0([^\n]*)\n/gy)) {
    const path = name.slice(revision.length + 1);
    if (!name.startsWith(`${revision}:`) || !sourcePath.safeParse(path).success || value.includes("\0")) continue;
    findings.push(finding(path, Number(line), value.replace(/\r$/, "")));
    if (findings.length === maxFindings) break;
  }
  return findings;
}

async function inspect(git, revision, input) {
  if (input.action === "list") return { paths: await listPaths(git, revision, input.prefix) };
  if (input.action === "read") return { findings: await readLines(git, revision, input) };
  if (input.action === "search") return { findings: await searchLines(git, revision, input.query) };
  return {};
}

async function inspectDetached(config, deadline, revision, input) {
  const scratch = await lstat(config.scratch);
  if (!scratch.isDirectory() || scratch.uid !== process.getuid() || (scratch.mode & 0o077) ||
      await realpath(config.scratch) !== config.scratch) throw new Error("Unsafe warm source scratch");
  const directory = await mkdtemp(join(config.scratch, "inspect-"));
  const gitDir = join(directory, "git");
  const worktree = join(directory, "source");
  try {
    // Keep worktree metadata out of the shared mirror and read its objects through an alternate.
    await gitAt([], deadline)("init", "--bare", "--template=", "--object-format=sha1", gitDir);
    await writeFile(join(gitDir, "objects", "info", "alternates"), `${join(config.mirror, "objects")}\n`, { flag: "wx" });
    const privateGit = gitAt([`--git-dir=${gitDir}`], deadline);
    // Metadata-only checkout avoids candidate links and checkout filters.
    await privateGit("worktree", "add", "--detach", "--no-checkout", worktree, revision);
    await chmod(join(worktree, ".git"), 0o400);
    await chmod(worktree, 0o500);
    const isolated = gitAt(["-C", worktree], deadline);
    if (await text(isolated, "rev-parse", "HEAD") !== revision) throw new Error("Warm source pin changed");
    return await inspect(isolated, revision, input);
  } finally {
    await chmod(worktree, 0o700).catch(() => {});
    await rm(directory, { recursive: true, force: true });
  }
}

async function inspectMirror(route, revision, input) {
  if (await realpath(route.mirror) !== route.mirror) return { status: "unavailable" };
  const deadline = performance.now() + 4000;
  const location = [`--git-dir=${route.mirror}`];
  const git = gitAt(location, deadline);
  if (await text(git, "rev-parse", "--is-bare-repository") !== "true") return { status: "unavailable" };
  const kind = await sourceRoute(git, route, revision);
  if (kind === "preparing" || kind === "unavailable") return { status: kind };
  const payload = kind === "branch" && input.action !== "status"
    ? await inspectDetached(route, deadline, revision, input)
    : await inspect(git, revision, input);
  return { status: "available", ...payload };
}

export function createWarmSourceReader(projects) {
  const routes = warmSourceEnrollment.parse(projects);
  const busy = new Set();
  return async (operation) => {
    const { project, revision, request: input } = warmSourceOperation.parse(operation);
    const base = { project, revision, ...(input.action === "list" ? { paths: [] } : { findings: [] }) };
    if (!Object.hasOwn(routes, project)) return { ...base, status: "unavailable" };
    const route = routes[project];
    if (busy.has(route.mirror)) return { ...base, status: "preparing" };
    busy.add(route.mirror);
    try { return { ...base, ...await inspectMirror(route, revision, input) }; }
    catch { return { ...base, status: "unavailable" }; }
    finally { busy.delete(route.mirror); }
  };
}
