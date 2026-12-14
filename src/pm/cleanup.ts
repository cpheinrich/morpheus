import { lstat, mkdir, mkdtemp, readdir, readFile, realpath, rm } from "node:fs/promises";
import { execFile } from "node:child_process";
import { basename, isAbsolute, join, relative, resolve, sep } from "node:path";
import { tmpdir } from "node:os";
import { promisify } from "node:util";
import matter from "@11ty/gray-matter";
import { checkoutIdentity, fetchTrunk, sessionGit as git } from "../session/start.js";
import { listWorktrees, missingDirectory, type Worktree } from "../session/worktrees.js";
import { assertNoOtherTaskBindings, clearTaskBindings, moveTaskData, temporaryTasks } from "../session/tasks.js";
import { projectPolicy, sessionId } from "../session/policy.js";
import { readLease } from "../session/store.js";
import { resolveTrunk } from "../session/git.js";
import { FETCH_PRUNE, findClaims } from "./claim.js";
import { ROADMAP_ID, roadmapIdFromBranch } from "./id.js";
import { parseArtifact } from "./parse.js";
import { ARTIFACTS } from "./schema.js";
import { cleanupPr, type CleanupPr } from "./ship.js";

const oid = /^[a-f0-9]{40,64}$/;
const exec = promisify(execFile);

async function assertNoOpenProcesses(path: string): Promise<void> {
  // lsof includes shells with this cwd and editors/builds holding files below it.
  // Exit 1 with no output is its documented empty result; any other failure is unsafe.
  try {
    const { stdout } = await exec("lsof", ["-nP", "+D", path], { maxBuffer: 1024 * 1024 });
    if (stdout.trim()) throw new Error(`A process is using ${path}; retain the worktree.`);
  } catch (error) {
    if (error instanceof Error && error.message.includes("retain the worktree")) throw error;
    const failure = error as NodeJS.ErrnoException & { stdout?: string; stderr?: string };
    if (failure.stdout?.trim()) throw new Error(`A process is using ${path}; retain the worktree.`);
    if (String(failure.code) === "1" && !failure.stdout?.trim() && !failure.stderr?.trim()) return;
    throw new Error(`Cannot verify whether ${path} is in use; retain the worktree. ${failure.message}`);
  }
}

async function contained(root: string, ancestor: string, descendant: string, message: string): Promise<void> {
  if (!oid.test(ancestor) || !oid.test(descendant)) throw new Error("Incomplete commit evidence.");
  try { await git(root, ["merge-base", "--is-ancestor", ancestor, descendant]); }
  catch { throw new Error(message); }
}

async function clean(target: Worktree, common: string): Promise<void> {
  if (await missingDirectory(target.path)) throw new Error(`Stale registration: ${target.path} is missing. Use pm worktrees prune; its branch will be preserved.`);
  const identity = await checkoutIdentity(target.path);
  if (!identity.linked) throw new Error(`Never remove canonical checkout ${target.path}.`);
  if (identity.root !== target.path || identity.common !== common) throw new Error("Worktree identity changed; retain and inspect manually.");
  if (target.locked !== undefined) throw new Error(`Locked worktree ${target.path}: ${target.locked}`);
  // Do not trim porcelain: the first column identifies staged changes.
  const unsafe = await localData(target.path);
  if (unsafe.length) throw new Error(`Dirty worktree ${target.path}; preserve all files:\n${unsafe.join("\n")}`);
}

async function localData(path: string): Promise<string[]> {
  // `git worktree remove` deletes ignored files even without --force. The
  // package install cache is reproducible; everything else is preserved.
  const status = await git(path, ["status", "--porcelain=v1", "--untracked-files=all", "--ignored=matching", "--ignore-submodules=none", "-z"], false);
  const managedLocalOnly = await onlyManagedLocal(path);
  const searchOnly = status.includes("!! local/context-search/\0")
    && await lstat(join(path, "local/context-search")).then(stat => stat.isDirectory(), () => false);
  return status.split("\0").filter(Boolean).filter(entry =>
    !/^!! (?:.*\/)?node_modules\/?$/.test(entry) && !(entry === "!! local/" && managedLocalOnly)
      && !(entry === "!! local/context-search/" && searchOnly));
}

async function onlyManagedLocal(root: string): Promise<boolean> {
  const local = join(root, "local");
  try {
    if (!(await lstat(local)).isDirectory()) return false;
    const names = await readdir(local);
    if (!names.length || names.some(name => name !== "sessions" && name !== "context-search")) return false;
    if (names.includes("context-search") && !(await lstat(join(local, "context-search"))).isDirectory()) return false;
    return !names.includes("sessions") || await onlyGeneratedLease(root);
  } catch { return false; }
}

async function archiveSearchState(root: string, common: string): Promise<void> {
  const state = join(root, "local", "context-search");
  const stat = await lstat(state).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return undefined;
    throw error;
  });
  if (!stat) return;
  if (await git(root, ["ls-files", "--", "local/context-search/"])) return;
  const ignored = await git(root, ["check-ignore", "--quiet", "--", "local/context-search/"]).then(
    () => true, (error: { code?: number }) => { if (error.code === 1) return false; throw error; },
  );
  if (!ignored) return;
  if (!stat.isDirectory() || await realpath(state) !== state) throw new Error("Context search state changed; retain worktree.");
  const archives = join(common, "morpheus-context-archives");
  await mkdir(archives, { mode: 0o700, recursive: true });
  if (await realpath(archives) !== archives) throw new Error("Context search archive must stay in Git metadata.");
  const destination = await mkdtemp(join(archives, "worktree-"));
  // Preserve the entire directory so no trace or unexpected local file is lost.
  await moveTaskData(state, join(destination, "context-search"));
}

/**
 * The ignored local files Morpheus itself creates for context freshness: the
 * lease `refresh` writes, the record snapshot beside it, and the read log the
 * read hook appends. Nothing else under `local/` qualifies.
 */
async function onlyGeneratedLease(root: string): Promise<boolean> {
  const local = join(root, "local");
  const sessions = join(local, "sessions");
  const lease = `${sessionId(root)}.json`;
  const generated = new Set([lease, `${sessionId(root)}.records.json`, "reads.jsonl"]);
  try {
    if (!(await lstat(local)).isDirectory() || !(await lstat(sessions)).isDirectory()) return false;
    const names = await readdir(sessions);
    const scoped = new RegExp(`^rollout-${sessionId(root)}-[a-f0-9]{16}(?:\\.records)?\\.json$`);
    if (!names.length || names.some(name => !generated.has(name) && !scoped.test(name))) return false;
    for (const name of names) if (!(await lstat(join(sessions, name))).isFile()) return false;
    const leases = names.filter(name => name.endsWith(".json") && !name.endsWith(".records.json"));
    const checks = await Promise.all(leases.map(name => readLease(root, name.slice(0, -5))));
    return checks.every(({ lease: read, issue }) => !issue && read?.receipt.worktree === root);
  } catch { return false; }
}

async function assertItem(root: string, productRel: string, id: string, trunkSha: string, detached: boolean): Promise<void> {
  const parsed = await parseArtifact(join(root, productRel), "roadmap");
  const items = parsed.items.filter(item => item.data.id === id);
  if (parsed.issues.length || items.length !== 1) throw new Error(`Cannot resolve exactly one valid roadmap item ${id} in the worktree.`);
  const allowed = detached ? ["backlog", "in-progress", "review", "shipped", "dropped"] : ["review", "shipped"];
  if (!allowed.includes(items[0]!.data.status)) throw new Error(`${id} is ${items[0]!.data.status}; retain the worktree.`);
  // Observe canonical status too: a clean old task checkout cannot hide a newer blocker/reopen.
  const paths = (await git(root, ["ls-tree", "-r", "--name-only", "-z", trunkSha, "--", `${productRel}/roadmap/`])).split("\0")
    .filter(path => basename(path) === `${id}.md` || basename(path).startsWith(`${id}-`));
  if (!paths.length && detached) return; // unclaimed intake may never have reached trunk
  if (paths.length !== 1) throw new Error(`Cannot resolve exactly one ${id} on observed trunk.`);
  const canonical = ARTIFACTS.roadmap.schema.parse(matter(await git(root, ["show", `${trunkSha}:${paths[0]}`])).data);
  if (canonical.id !== id || !allowed.includes(canonical.status)) throw new Error(`${id} is ${canonical.status} on observed trunk; retain the worktree.`);
}

async function remoteHead(root: string, branch: string): Promise<string | null> {
  const ref = `refs/heads/${branch}`;
  const output = await git(root, ["ls-remote", "--heads", "origin", ref]);
  if (!output) return null;
  const lines = output.split("\n");
  const [sha, name] = lines[0]!.split(/\s+/);
  if (lines.length !== 1 || name !== ref || !sha || !oid.test(sha)) throw new Error(`Ambiguous remote branch ${branch}.`);
  return sha;
}

export interface CleanupResult { path: string; branch?: string; pr?: number; dryRun: boolean }

type Identity = Awaited<ReturnType<typeof checkoutIdentity>>;
type Trunk = Awaited<ReturnType<typeof resolveTrunk>>;
type Fetched = Awaited<ReturnType<typeof fetchTrunk>>;
type Markers = Awaited<ReturnType<typeof temporaryTasks>>;

/** All irreversible operations follow fresh, exact PR evidence; ancestry to trunk alone is insufficient. */
export async function cleanupTask(cwd: string, productDir: string, id: string, dryRun = false, releaseStaleSessions = false): Promise<CleanupResult> {
  if (!ROADMAP_ID.test(id)) throw new Error(`Invalid roadmap ID: ${id}`);
  const identity = await checkoutIdentity(cwd);
  // checkoutIdentity canonicalizes macOS /var -> /private/var. Compare two
  // real paths so a valid product directory under tmpdir is not rejected.
  const productRel = relative(identity.root, await realpath(resolve(productDir)));
  if (!productRel || productRel.startsWith("..") || isAbsolute(productRel)) throw new Error("Product directory must be inside this repository.");
  const { trunk, fetched, markers, target } = await locateTask(cwd, identity, id);
  await clean(target, identity.common);
  await assertNoOtherTaskBindings(identity.common, target.path, process.env.CODEX_THREAD_ID, releaseStaleSessions);
  await assertNoOpenProcesses(target.path);
  if (target.branch === fetched.branch) throw new Error(`Policy violation: secondary worktree on trunk ${fetched.branch}.`);
  await assertItem(target.path, productRel, id, fetched.sha, target.detached);
  const { pr, remote } = target.detached
    ? await proveDetachedContained(cwd, target, markers, id, fetched)
    : await proveBranchMerged(cwd, target, trunk, fetched);
  const result = { path: target.path, branch: target.branch, pr: pr?.number, dryRun };
  if (dryRun) return result;
  if (identity.root === target.path) throw new Error("Run cleanup from another checkout, so it cannot remove the caller's working directory.");
  await removeTask(cwd, identity, target, remote, releaseStaleSessions);
  return result;
}

/** Fetches trunk and finds the one worktree (and at most one branch) holding the task. */
async function locateTask(cwd: string, identity: Identity, id: string): Promise<{ trunk: Trunk; fetched: Fetched; markers: Markers; target: Worktree }> {
  const trunk = await resolveTrunk(cwd, (await projectPolicy(cwd)).trunk);
  await git(cwd, [...FETCH_PRUNE]); // unlike reconciliation, failures here must never be swallowed
  if (trunk.remote !== "origin") await git(cwd, ["fetch", "--prune", "--no-tags", "--", trunk.remote]);
  const fetched = await fetchTrunk(cwd);
  const worktrees = await listWorktrees(cwd);
  const markers = await temporaryTasks(identity.common);
  const locals = (await git(cwd, ["for-each-ref", "--format=%(refname:strip=2)", "refs/heads/"])).split("\n").filter(b => roadmapIdFromBranch(b) === id);
  const branches = [...new Set([...locals, ...await findClaims(id, cwd), ...worktrees.filter(w => w.branch && roadmapIdFromBranch(w.branch) === id).map(w => w.branch!)])];
  const targets = worktrees.filter(w => (w.branch && branches.includes(w.branch)) || (w.detached && markers.some(m => m.root === w.path && m.task === id)));
  if (branches.length > 1 || targets.length !== 1 || (targets[0]!.detached && branches.length)) {
    throw new Error(`Ambiguous or missing task ${id}: ${branches.length} branches, ${targets.length} worktrees. Retain and resolve explicitly.`);
  }
  return { trunk, fetched, markers, target: targets[0]! };
}

async function proveDetachedContained(cwd: string, target: Worktree, markers: Markers, id: string, fetched: Fetched): Promise<{ pr: undefined; remote: null }> {
  const marker = markers.find(m => m.root === target.path && m.task === id)!;
  const own = await realpath(resolve(target.path, await git(target.path, ["rev-parse", "--git-dir"])));
  if (own !== marker.gitDir) throw new Error("Temporary marker does not match this checkout; manual action required.");
  await contained(cwd, target.head, fetched.sha, "Temporary detached HEAD is not reachable from observed trunk; retain it.");
  return { pr: undefined, remote: null };
}

/** The branch's PR merged into trunk, contains the local HEAD, and the remote branch holds nothing unmerged. */
async function proveBranchMerged(cwd: string, target: Worktree, trunk: Trunk, fetched: Fetched): Promise<{ pr: CleanupPr; remote: string | null }> {
  if (!target.branch) throw new Error("Unmarked detached worktree requires explicit human action.");
  const pr = await cleanupPr(cwd, target.branch, trunk.remote);
  if (pr.state !== "MERGED" || pr.baseRefName !== fetched.branch) throw new Error(`PR #${pr.number} is ${pr.state} into ${pr.baseRefName}; require MERGED into ${fetched.branch}.`);
  // Fetch objects missing after squash/auto-delete, then compare the immutable recorded OID.
  for (const sha of [pr.headRefOid, pr.mergeCommit.oid]) {
    if (!oid.test(sha)) throw new Error("Incomplete PR commit evidence.");
    await git(cwd, ["cat-file", "-e", `${sha}^{commit}`]).catch(() => git(cwd, ["fetch", "--no-tags", "--no-write-fetch-head", "--", trunk.remote, sha]));
  }
  await contained(cwd, target.head, pr.headRefOid, "Local HEAD is not contained in the merged PR head; local commits or unavailable ancestry require manual action.");
  await contained(cwd, pr.mergeCommit.oid, fetched.sha, "PR merge commit is not reachable from observed remote trunk.");
  const remote = await remoteHead(cwd, target.branch);
  if (remote) await contained(cwd, remote, pr.headRefOid, "Remote branch contains unmerged work or unavailable ancestry; retain it.");
  return { pr, remote };
}

/** Revalidates, then deletes the remote branch, the worktree and the local branch, in that order. */
async function removeTask(cwd: string, identity: Identity, target: Worktree, remote: string | null, releaseStaleSessions: boolean): Promise<void> {
  // Revalidate immediately before mutation. Git also refuses dirty/locked worktrees, without --force.
  const current = (await listWorktrees(cwd)).find(w => w.path === target.path);
  if (!current || current.head !== target.head || current.branch !== target.branch) throw new Error("Task changed during cleanup; retry after work stops.");
  await clean(current, identity.common);
  await assertNoOtherTaskBindings(identity.common, target.path, process.env.CODEX_THREAD_ID, releaseStaleSessions);
  await assertNoOpenProcesses(target.path);
  if (target.branch && await remoteHead(cwd, target.branch) !== remote) throw new Error("Remote branch changed during cleanup; retain and retry.");
  // Conditional remote deletion protects commits pushed after the proof. Do this before local
  // removal so a network/refusal failure leaves the local worktree available for recovery.
  if (target.branch && remote) await git(cwd, ["push", `--force-with-lease=refs/heads/${target.branch}:${remote}`, "origin", `:refs/heads/${target.branch}`]);
  if (target.branch && await remoteHead(cwd, target.branch) !== null) throw new Error("Remote branch still exists; retain local worktree.");
  await archiveSearchState(target.path, identity.common);
  await git(cwd, ["worktree", "remove", "--", target.path]);
  await clearTaskBindings(identity.common, target.path);
  if (target.branch) {
    // Removal releases Git's checkout guard. Check the branch has not moved before forced deletion.
    const head = await git(cwd, ["rev-parse", `refs/heads/${target.branch}`]);
    if (head !== target.head) throw new Error("Worktree removed, but local branch moved; branch retained for manual inspection.");
    await git(cwd, ["branch", "-D", "--", target.branch]);
  }
}

/** Local inventory: no fetch, no deletion. Missing directories are registrations, not completed tasks. */
export async function worktreeStatus(cwd: string): Promise<string[]> {
  const trunk = await resolveTrunk(cwd, (await projectPolicy(cwd)).trunk);
  const identity = await checkoutIdentity(cwd);
  const markers = await temporaryTasks(identity.common);
  const tempRoot = await realpath(tmpdir());
  const lines: string[] = [];
  for (const w of await listWorktrees(cwd)) {
    let status: string;
    if (await missingDirectory(w.path)) status = "stale registration (directory missing; branch retained)";
    else if (!(await checkoutIdentity(w.path)).linked) status = "canonical (never removed)";
    else if (w.branch === trunk.branch) status = `POLICY VIOLATION: secondary checkout on trunk ${trunk.branch}`;
    else {
      const dirty = await localData(w.path);
      status = dirty.length ? `dirty: ${dirty.join(", ")}` : w.detached
        ? markers.some(m => m.root === w.path) ? "temporary detached (requires trunk proof)" : "unmarked detached (manual action required)"
        : roadmapIdFromBranch(w.branch ?? "") ? "task (completion unverified; use cleanup <ID> --dry-run)" : "POLICY VIOLATION: secondary checkout has no task claim";
    }
    if (status !== "canonical (never removed)" && w.path.startsWith(`${tempRoot}${sep}`)) {
      status += "; system temp storage (OS may purge uncommitted work)";
    }
    lines.push(`${w.path} [${w.branch ?? "detached"}] ${status}${w.locked !== undefined ? `; locked: ${w.locked}` : ""}`);
  }
  return lines;
}

/** Inspect registrations from the caller, never from a potentially broken checkout. */
export async function pruneStaleWorktrees(cwd: string, dryRun = false): Promise<string> {
  const { common } = await checkoutIdentity(cwd);
  const admin = join(common, "worktrees");
  const entries = await readdir(admin, { withFileTypes: true }).catch(error => {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  });
  const lines: string[] = [];
  for (const worktree of await listWorktrees(cwd)) {
    if (worktree.locked !== undefined || !(await missingDirectory(worktree.path))) continue;
    // Git's global prune also drops registrations for surviving directories with
    // missing .git files. Locate only this absent checkout's administrative entry.
    const matches: string[] = [];
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const registration = join(admin, entry.name);
      const pointer = await readFile(join(registration, "gitdir"), "utf8").catch(error => {
        if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
        throw error;
      });
      if (pointer?.replace(/\n$/, "") === join(worktree.path, ".git")) matches.push(registration);
    }
    if (matches.length !== 1) throw new Error(`Cannot resolve exactly one registration for ${worktree.path}; retain and inspect manually.`);
    const registration = matches[0]!;
    if (!(await missingDirectory(join(registration, "locked"))) || !(await missingDirectory(worktree.path))) continue;
    // Never use `git worktree remove`: a checkout restored after the absence
    // check would be deleted, including ignored files. Only remove Git metadata;
    // rm does not follow child symlinks and no path in the checkout is passed to it.
    if (!dryRun) await rm(registration, { recursive: true });
    lines.push(`${dryRun ? "Would prune" : "Pruned"}: ${worktree.path} (branch retained)`);
  }
  return lines.join("\n");
}
