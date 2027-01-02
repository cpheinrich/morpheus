import { publishTask } from "../pm/work-station.js";
import { cleanupTask, worktreeStatus, pruneStaleWorktrees } from "../pm/cleanup.js";
import { offlineDeclared } from "../session/gate.js";
import { guard } from "./context.js";
import { assertCurrentSource } from "../session/start.js";
import { prepareTask, resumeTask, bindTask, unbindMissingTask } from "../session/tasks.js";
import { execFile } from "node:child_process";
import { readdir, readFile, realpath, stat } from "node:fs/promises";
import { basename, dirname, isAbsolute, join, relative } from "node:path";
import { promisify } from "node:util";
import { INBOX_DIR, TEAM_RESERVED } from "../paths.js";
import { findDuplicateIds, parseArtifact, type ParseIssue } from "../pm/parse.js";
import { block as blockItem, BlockError, unblock as unblockItem } from "../pm/block.js";
import { migrate } from "../pm/migrate-ids.js";
import {
  renderGoals,
  renderRequests,
  writeIndex,
  writeStaticRoadmapReadme,
} from "../pm/index-gen.js";
import { createItem } from "../pm/new-item.js";
import { linkQaBatch, lookupQaBatch, parseQaBatches } from "../pm/qa-batches.js";
import { QaBatchId, type QaBatch } from "../pm/schema.js";
import {
  IssueLinkError,
  linkIssue as linkIssueItem,
  parseIssueNumber,
} from "../pm/issues.js";
import { ageInDays, claim as claimItem, listClaims } from "../pm/claim.js";
import { ARTIFACTS, WorkTags, type ArtifactKind } from "../pm/schema.js";
import { taggedWork } from "../pm/tags.js";
import { formatReconcile, markShipped, reconcile } from "../pm/ship.js";
import { currentBranch, resolveTrunk } from "../session/git.js";
import { projectPolicy } from "../session/policy.js";
import { runSwiftPin } from "../ios/swift-pin.js";

const KINDS = Object.keys(ARTIFACTS) as ArtifactKind[];

/** A cheap context entrypoint: explicit subject metadata, never a model classification. */
export async function tagged(productDir: string, root: string, tags: string[], json: boolean): Promise<number> {
  const parsed = WorkTags.safeParse(tags);
  if (!parsed.success || parsed.data.length === 0) {
    console.error("Usage: morpheus pm tagged <tag> [<tag> ...] [--json] (matches all tags)");
    return 1;
  }
  const result = await taggedWork(root, productDir, parsed.data);
  if (json) console.log(JSON.stringify(result, null, 2));
  else {
    for (const item of result.items) console.log(`${item.kind}\t${item.path}\t${item.tags.join(", ")}\t${item.summary}`);
    if (!result.items.length) console.log("No explicitly tagged records match. Untagged history is not classified.");
    if (result.unclassifiedWorklogs) console.log(`${result.unclassifiedWorklogs} worklog(s) have no subject tags and remain unclassified.`);
    for (const issue of result.issues) console.error(`${issue.path}: ${issue.message}`);
  }
  return result.issues.length ? 1 : 0;
}
const INDEXED_KINDS = ["goals", "requests"] as const;
type IndexedKind = (typeof INDEXED_KINDS)[number];

const exec = promisify(execFile);

async function exists(path: string): Promise<boolean> {
  try {
    await stat(path);
    return true;
  } catch {
    return false;
  }
}

/**
 * Whose inbox to write into, when `--owner` was not given.
 *
 * Only answered when there is exactly one inbox. With two people in a repo,
 * guessing puts a blocker in front of the wrong person and it goes unread —
 * refusing and asking costs one flag.
 */
async function inboxOwners(root: string): Promise<string[]> {
  try {
    return (await readdir(join(root, INBOX_DIR)))
      .filter((f) => f.endsWith(".md") && !TEAM_RESERVED.has(f.toLowerCase()))
      .map((file) => basename(file, ".md"))
      .sort();
  } catch {
    return [];
  }
}

/**
 * Commit and push exactly the given paths.
 *
 * Returns false rather than throwing when git is unavailable or the push is
 * rejected: the records are already on disk at that point, and losing them to
 * an exception because the network was down would be the worse outcome. The
 * caller says so out loud instead of reporting a success it did not have.
 */
type RecordCommit = "pushed" | "committed" | "nothing";

/**
 * Commit and push, reporting **which** step got there.
 *
 * One `try` around all three conflated "not a git repo" with "the push was
 * rejected", and the difference matters: committed-but-unpushed leaves a clean
 * working tree, so the dirty-file check in `pm claims` cannot see it and an
 * escalation that reached nobody is invisible forever. That is the same
 * failure the offline completion path exists to prevent, by the route that
 * happens *by accident* rather than by declaration.
 */
async function commitRecords(
  root: string,
  paths: string[],
  message: string,
): Promise<RecordCommit> {
  try {
    await exec("git", ["add", "--", ...paths], { cwd: root });
    await exec("git", ["commit", "-m", message], { cwd: root });
  } catch {
    return "nothing";
  }
  try {
    await exec("git", ["push"], { cwd: root });
    return "pushed";
  } catch {
    return "committed";
  }
}

function isKind(v: string): v is ArtifactKind {
  return (KINDS as string[]).includes(v);
}

interface Validated {
  issues: ParseIssue[];
  count: number;
}

/** Parse and validate one artifact kind without depending on a README view. */
async function validateKind(productDir: string, kind: ArtifactKind): Promise<Validated> {
  switch (kind) {
    case "roadmap": {
      const { items, issues } = await parseArtifact(productDir, "roadmap");
      return {
        issues: [...issues, ...findDuplicateIds(items)],
        count: items.length,
      };
    }
    case "goals": {
      const { items, issues } = await parseArtifact(productDir, "goals");
      return {
        issues: [...issues, ...findDuplicateIds(items)],
        count: items.length,
      };
    }
    case "requests": {
      const { items, issues } = await parseArtifact(productDir, "requests");
      return {
        issues: [...issues, ...findDuplicateIds(items)],
        count: items.length,
      };
    }
  }
}

interface RenderedIndex extends Validated {
  rendered: string;
}

/** Render only the low-churn goal and request indexes. Roadmap views read item files directly. */
async function renderIndexKind(productDir: string, kind: IndexedKind): Promise<RenderedIndex> {
  switch (kind) {
    case "goals": {
      const { items, issues } = await parseArtifact(productDir, "goals");
      return {
        rendered: renderGoals(items),
        issues: [...issues, ...findDuplicateIds(items)],
        count: items.length,
      };
    }
    case "requests": {
      const { items, issues } = await parseArtifact(productDir, "requests");
      return {
        rendered: renderRequests(items),
        issues: [...issues, ...findDuplicateIds(items)],
        count: items.length,
      };
    }
  }
}

function report(issues: ParseIssue[]): void {
  for (const issue of issues) {
    console.error(`  ${issue.path}\n    ${issue.message}`);
  }
}

/** Validate every artifact under a product directory. Returns an exit code. */
export async function validate(productDir: string): Promise<number> {
  let total = 0;

  for (const kind of KINDS) {
    const { issues, count } = await validateKind(productDir, kind);
    if (issues.length) {
      console.error(`\n✗ ${ARTIFACTS[kind].label} — ${issues.length} issue(s)`);
      report(issues);
      total += issues.length;
    } else {
      console.log(`✓ ${ARTIFACTS[kind].label} — ${count} item(s)`);
    }
  }

  if (total) {
    console.error(`\n${total} issue(s) found.`);
    return 1;
  }
  console.log("\nAll project management files are valid.");
  return 0;
}

/** Retire legacy roadmap tables and regenerate the low-churn README indexes. */
export async function index(productDir: string, check = false): Promise<number> {
  let stale = 0;

  const roadmapDir = join(productDir, ARTIFACTS.roadmap.dir);
  if (await exists(roadmapDir)) {
    const changed = await writeStaticRoadmapReadme(roadmapDir, check);
    if (changed) {
      stale++;
      console.log(
        `${check ? "✗ stale  " : "updated  "}${roadmapDir}/README.md — removed generated table`,
      );
    } else {
      console.log(`unchanged ${roadmapDir}/README.md — static`);
    }
  }

  for (const kind of INDEXED_KINDS) {
    const { rendered, issues } = await renderIndexKind(productDir, kind);
    if (issues.length) {
      console.error(`✗ ${ARTIFACTS[kind].label} — fix validation issues first`);
      report(issues);
      return 1;
    }

    const dir = join(productDir, ARTIFACTS[kind].dir);

    // A kind a project does not use has no directory, and `parseDir` already
    // treats that as zero items. Writing an index into it would materialise a
    // directory nobody asked for — and `writeFile` cannot create the parent, so
    // before this the command died with a bare ENOENT.
    //
    // Darwin hit it by moving goals to `hq/strategy/goals/`, which left
    // `hq/product/goals/` absent. That is a legitimate layout: a company has
    // goals that are not product goals.
    if (!(await exists(dir))) {
      console.log(`skipped   ${dir}/README.md — directory not present`);
      continue;
    }

    const changed = await writeIndex(dir, rendered, check);

    if (changed) {
      stale++;
      console.log(`${check ? "✗ stale  " : "updated  "}${dir}/README.md`);
    } else {
      console.log(`unchanged ${dir}/README.md`);
    }
  }

  if (check && stale) {
    console.error(
      `\n${stale} README file(s) were out of date. Run \`morpheus pm index\` and commit the result.`,
    );
    return 1;
  }
  return 0;
}

/**
 * The project prefix, from morpheus.json beside the product directory.
 *
 * Required rather than defaulted: a wrong prefix silently creates ids that
 * collide with another project, which is worse than refusing.
 */
async function projectPrefix(productDir: string): Promise<string | null> {
  // hq/product -> hq -> repo root
  const root = dirname(dirname(productDir));
  try {
    const raw = JSON.parse(await readFile(join(root, "morpheus.json"), "utf8")) as {
      prefix?: string;
    };
    return raw.prefix ?? null;
  } catch {
    return null;
  }
}

function creationMetadata(kind: string, opts: { tags?: string[]; qaBatches?: string[] }) {
  const tags = WorkTags.safeParse(opts.tags ?? []);
  if (!tags.success || (tags.data.length && kind !== "roadmap")) {
    console.error("--tag requires unique lowercase subject tags on a roadmap item (for example --tag engineering --tag devops).");
    return null;
  }
  const batches = parseQaBatches(opts.qaBatches ?? []);
  if (!batches.success || (batches.data.length && kind !== "roadmap")) {
    console.error("Use --qa-batch UUID,REFERENCE,PROJECT,PLATFORM on roadmap items, once per UUID.");
    return null;
  }
  return { tags: tags.data, qaBatches: batches.data };
}

/** Create a new item and print its path. */
export async function create(
  productDir: string,
  kind: string,
  title: string,
  opts: { priority?: string; goal?: string; slug?: string; issue?: string; tags?: string[]; qaBatches?: string[]; offline?: boolean },
  cwd: string,
): Promise<number> {
  if (!isKind(kind)) {
    console.error(`Unknown kind "${kind}". Expected one of: ${KINDS.join(", ")}`);
    return 1;
  }
  if (!title) {
    console.error("A title is required.");
    return 1;
  }

  const metadata = creationMetadata(kind, opts);
  if (!metadata) return 1;
  const issue = opts.issue === undefined ? undefined : parseIssueNumber(opts.issue);
  if (issue === null) {
    console.error(`--issue must be a positive GitHub issue number; received "${opts.issue}".`);
    return 1;
  }
  if (issue !== undefined && kind !== "roadmap") {
    console.error("--issue is only valid for roadmap items.");
    return 1;
  }

  const prefix = await projectPrefix(productDir);
  if (!prefix) {
    console.error(
      'No "prefix" in morpheus.json. Add a 2-4 letter uppercase prefix — it namespaces\n' +
        "every id in this repo so they cannot collide with another project.",
    );
    return 1;
  }

  const { path, id, blind } = await createItem({
    productDir,
    kind,
    prefix,
    title,
    cwd,
    priority: opts.priority,
    goal: opts.goal,
    slug: opts.slug,
    ...metadata,
    ...(issue !== undefined ? { issues: [issue] } : {}),
  });
  console.log(`Created ${path}`);
  if (blind) {
    console.warn(
      `\x1b[33mCould not reach origin, so ${id} was allocated from local files alone.\x1b[0m\n` +
        `\x1b[2mAnother session may already hold it on a branch. Run \`morpheus pm claims\`\n` +
        `once you have a connection — \`pm claim\` will refuse the id if it is taken.\x1b[0m`,
    );
  }
  if (kind !== "roadmap") return index(productDir);
  await publishTask(cwd, productDir, "created", id, title, opts.offline);
  return 0;
}

export async function linkBatch(dir: string, args: string[]): Promise<number> {
  const parsed = parseQaBatches(args.slice(1));
  if (!args[0] || args.length !== 2 || !parsed.success) {
    console.error("Usage: morpheus pm link-qa-batch <ID> UUID,REFERENCE,PROJECT,PLATFORM");
    return 1;
  }
  try {
    const batch = parsed.data[0]!;
    const written = await linkQaBatch(dir, args[0], batch);
    console.log(`${args[0]} ${written ? "linked to" : "already links"} ${batch.reference} (${batch.id}).`);
    return 0;
  } catch (error) {
    console.error((error as Error).message);
    return 1;
  }
}

export async function batchLookup(dir: string, args: string[], json: boolean): Promise<number> {
  if (args.length !== 1 || !QaBatchId.safeParse(args[0]).success) {
    console.error("Usage: morpheus pm qa-batch <UUID> [--json]");
    return 1;
  }
  try {
    const result = await lookupQaBatch(process.cwd(), dir, args[0]!);
    if (json) console.log(JSON.stringify(result, null, 2));
    else {
      for (const c of result.claims) console.log(`${c.id}\tclaimed\t${c.branch}`);
      for (const item of result.items) console.log(`${item.id}\t${item.status}\t${item.title}`);
      for (const path of result.worklogs) console.log(path);
      report(result.issues);
    }
    return result.issues.length ? 1 : 0;
  } catch (error) {
    console.error((error as Error).message);
    return 1;
  }
}

function printBatches(batches?: QaBatch[]): void {
  for (const b of batches ?? []) console.log(`  ${b.reference}  ${b.id}  ${b.project}  ${b.platform}`);
}

/** Add issue-closure intent to an item that already exists. */
export async function linkIssue(productDir: string, id: string, rawIssue: string): Promise<number> {
  if (!id) {
    console.error("Usage: morpheus pm link-issue <ROADMAP-ID> <ISSUE-NUMBER>");
    return 1;
  }
  const issue = parseIssueNumber(rawIssue);
  if (issue === null) {
    console.error(`Issue number must be a positive decimal integer; received "${rawIssue}".`);
    return 1;
  }

  try {
    const result = await linkIssueItem(productDir, id, issue);
    console.log(
      result.written
        ? `Linked ${id.toUpperCase()} to GitHub issue #${issue}.`
        : `${id.toUpperCase()} already links GitHub issue #${issue}.`,
    );
    return 0;
  } catch (error) {
    if (error instanceof IssueLinkError) {
      console.error(error.message);
      return 1;
    }
    throw error;
  }
}

/** Claim a roadmap item by staking its branch on the remote. */
export async function claim(productDir: string, id: string, cwd: string, sessionId = process.env.CODEX_THREAD_ID, offline = false, ios = false): Promise<number> {
  if (!id) {
    console.error("Usage: morpheus pm claim <ID> [--ios]");
    return 1;
  }
  try {
    if (offlineDeclared(offline)) throw new Error("New claims require a verified remote; offline claiming is refused.");
    const target = await prepareTask(cwd, productDir, id.toUpperCase());
    if (target) {
      console.log(`Prepared task worktree. WORK IN: ${target}`);
      await bindTask(target, id.toUpperCase(), sessionId, true);
      console.log("Read its AGENTS.md and required context records, run morpheus context refresh there, then repeat this pm claim command there. No branch has been claimed yet.");
      return 0;
    }
    const { refused } = await guard(cwd, "pm claim", "external");
    if (refused !== null) return refused;
    await assertCurrentSource(cwd);
    const r = await claimItem(productDir, id.toUpperCase(), cwd);
    await publishTask(cwd, productDir, "claimed", r.id, r.title);
    console.log(`Claimed ${r.id} — ${r.title}`);
    printBatches(r.qaBatches);
    console.log(`Branch ${r.branch} pushed; status set to in-progress.`);
    await bindTask(cwd, r.id, sessionId);
    if (ios) runSwiftPin(cwd, "prepare");
    if (r.shipped?.length) {
      console.log(
        `\x1b[2mAlso marked shipped, riding along in this branch: ${r.shipped.join(", ")}\x1b[0m`,
      );
    }
    return 0;
  } catch (err) {
    if (err instanceof Error) {
      console.error(err.message);
      return 1;
    }
    throw err;
  }
}

/** Reuse an explicitly named task's existing branch and checkout. */
export async function resume(id: string, cwd: string, sessionId = process.env.CODEX_THREAD_ID): Promise<number> {
  try {
    const target = await resumeTask(cwd, id.toUpperCase(), sessionId);
    console.log(`Resuming ${id.toUpperCase()}. WORK IN: ${target}`);
    console.log("Run morpheus context brief there to fetch current trunk; preserve task edits and integrate explicitly if behind. Re-read records and refresh. If blocked, use morpheus pm unblock after its recorded need is answered.");
    return 0;
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    return 1;
  }
}

export async function unbind(id: string, cwd: string, sessionId = process.env.CODEX_THREAD_ID): Promise<number> {
  try {
    await unbindMissingTask(cwd, id.toUpperCase(), sessionId);
    console.log(`Cleared this session's missing worktree association for ${id.toUpperCase()}.`);
    return 0;
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    return 1;
  }
}

/**
 * List live claims, oldest activity flagged as possibly stale.
 *
 * Blocked claims are labelled rather than hidden. They hold a branch on
 * purpose — the partial work is on it — but reading them as active work is
 * exactly backwards: nothing moves them without an answer, and a claim that has
 * been sitting for nine days looks abandoned when it is in fact waiting.
 */
export async function claims(
  productDir: string,
  cwd: string,
  staleDays = 7,
): Promise<number> {
  const all = await listClaims(cwd, productDir);
  if (all.length === 0) {
    console.log("No items are currently claimed.");
    return 0;
  }

  const { items } = await parseArtifact(productDir, "roadmap");
  const blocked = new Map(
    items.filter((i) => i.data.status === "blocked").map((i) => [i.data.id, i.data.needs]),
  );

  printClaimRows(all, blocked, staleDays);

  await printUnsentRecords(cwd, [...blocked.keys()], productDir);
  return 0;
}

type Claim = Awaited<ReturnType<typeof listClaims>>[number];
/** One row per claim, sized from the data, then the stale and blocked tallies. */
function printClaimRows(all: Claim[], blocked: Map<string, string | undefined>, staleDays: number): void {
  // Sized from the data, not a constant. The widths were picked for `MO-045`
  // and a timestamp id is twenty characters, so every row after the first long
  // one lost its columns.
  const idWidth = Math.max(8, ...all.map((c) => c.id.length));
  const branchWidth = Math.min(48, Math.max(...all.map((c) => c.branch.length)));

  const now = new Date();
  for (const c of all) {
    const age = c.at ? ageInDays(c.at, now) : undefined;
    // A blocked claim is never stale — the clock is on the reader, not the agent.
    const isBlocked = blocked.has(c.id);
    const stale = !isBlocked && age !== undefined && age >= staleDays;
    const when = age === undefined ? "" : age === 0 ? "today" : `${age}d ago`;
    console.log(
      `${stale ? "!" : isBlocked ? "⊘" : " "} ${c.id.padEnd(idWidth)} ${c.branch.padEnd(branchWidth)} ${(c.by ?? "").padEnd(18)} ${when}`,
    );
    printBatches(c.qaBatches);
    if (isBlocked) {
      console.log(`  \x1b[2mblocked — needs: ${blocked.get(c.id) ?? "(unrecorded)"}\x1b[0m`);
    }
  }

  const staleCount = all.filter(
    (c) => !blocked.has(c.id) && c.at && ageInDays(c.at, now) >= staleDays,
  ).length;
  if (staleCount) {
    console.log(`\n${staleCount} claim(s) with no activity for ${staleDays}+ days (marked !).`);
  }
  if (blocked.size) {
    console.log(`${blocked.size} blocked (⊘) — waiting on an answer, not on an agent.`);
  }
}

async function printUnsentRecords(cwd: string, blockedIds: string[], productDir: string): Promise<void> {
  // An offline `pm block` writes its records and skips the push, and its only
  // other trace is a yellow line that has already scrolled past. A block
  // nobody can see is not a block, so the state has to be visible somewhere
  // that gets read again — this is the "what is in flight" view, and it
  // already has the board in hand.
  const { paths: unsent, unavailable } = await unsentBlockRecords(
    cwd,
    blockedIds,
    productDir,
  );
  if (unavailable) {
    console.log(
      `\n\x1b[33mCould not ask git whether the blocked items' records have reached anyone.\n` +
        `Silence here would be indistinguishable from "they all did".\x1b[0m`,
    );
  } else if (unsent.length) {
    console.log(
      `\n\x1b[33mRecords for blocked items have not reached anyone — uncommitted, or committed\n` +
        `and unpushed. The escalation is on this machine only:\x1b[0m`,
    );
    for (const p of unsent) console.log(`  ${p}`);
    console.log(`\x1b[33mCommit and push all of them, including the inbox entry.\x1b[0m`);
  }
}

/**
 * Records of blocked items that have not reached anyone yet — still in the
 * working tree, or committed and unpushed.
 *
 * **Both states, because both are invisible to whoever answers.** Only
 * checking the working tree missed the commonest route: `commitRecords`
 * committing and the push being rejected leaves a *clean* tree.
 *
 * Matching is deliberately narrow, and each part of it was a false report
 * first:
 *
 * - **Case-insensitive**, because `pm block` writes the worklog with
 *   `id.toLowerCase()` while the board holds the id uppercase.
 * - **An inbox counts only if its escalation has never reached a remote.**
 *   The inbox entry *is* the escalation and its path carries no id, so it
 *   cannot be matched by path — but neither "under `hq/team/`" nor "names a
 *   blocked id" narrows the right axis: `pm block` is what writes the id
 *   there, and the `❗` stays until the cycle archives it, which cannot happen
 *   while the item is blocked. Both reduce to *the inbox is dirty*, and fire
 *   on the routine cycle AGENTS.md mandates at the end of every session.
 *   The question is whether the pushed copy already carries the id.
 * - **`git log HEAD --not --remotes`, not `@{u}..HEAD`.** Two problems in
 *   one line. A two-dot *diff* is tree-to-tree, so a branch merely *behind*
 *   reported every upstream file as "on this machine only" — the same mistake
 *   `trunkChanges` was fixed for. And an upstream-relative range answers the
 *   wrong question: on a fresh branch with no upstream, records pushed long
 *   ago from `main` are not unsent. "In no remote" is the question, and it
 *   needs no upstream to ask.
 */
export interface UnsentRecords {
  paths: string[];
  /**
   * git could not be asked. The last place the `null`/`[]` split had not
   * reached, and once the tracked-modification path started working it became
   * the only remaining route to a silent report — in the check whose whole
   * purpose is that a dropped escalation cannot be silent.
   */
  unavailable: boolean;
}

export async function unsentBlockRecords(
  cwd: string,
  blockedIds: string[],
  productDir: string,
): Promise<UnsentRecords> {
  if (!blockedIds.length) return { paths: [], unavailable: false };
  const ids = blockedIds.map((id) => id.toLowerCase());

  // **Lines are not trimmed.** `git status --porcelain` is `XY<space>PATH`
  // with a *space* meaning "unmodified in this position", so a worktree-only
  // change emits ` M path` — and `.slice(3)` below is correct only on the raw
  // line. Trimming first ate the first two characters of every tracked
  // modification: `hq/team/x.md` became `q/team/x.md`, whose `dirname` is not
  // `INBOX_DIR`, so the inbox — the one record that carries information —
  // silently dropped out of a report saying "including the inbox entry".
  // `rev-parse` and `log --name-only` emit no leading whitespace, so nothing
  // else needed the trim.
  const at = async (dir: string, args: string[]): Promise<string[] | null> => {
    try {
      const { stdout } = await exec("git", args, { cwd: dir, timeout: 10_000 });
      return stdout.split("\n").filter((l) => l.trim()).map((l) => l.replace(/\s+$/, ""));
    } catch {
      return null;
    }
  };

  /**
   * Every git call runs **from the repo root**, and every path this function
   * touches is repo-root-relative.
   *
   * `--porcelain` and `--name-only` emit root-relative paths whatever
   * directory git runs in, but a `--` pathspec is read *relative to cwd*, and
   * `join(cwd, path)` is a third coordinate system. Three separate defects in
   * this one function came from mixing them — the inbox read going ENOENT and
   * being swallowed, and the `rev-list` pathspec silently matching nothing.
   * One root removes the class rather than the instances.
   */
  const rootDir = (await at(cwd, ["rev-parse", "--show-toplevel"]))?.[0] ?? cwd;
  const lines = (args: string[]): Promise<string[] | null> => at(rootDir, args);

  // `-uall`, because plain `--porcelain` collapses an untracked directory to
  // one entry — a first block in a fresh checkout reports `hq/` and names none
  // of the three records.
  const status = await lines(["status", "--porcelain", "-uall"]);
  const dirty = (status ?? []).map((l) => l.slice(3).trim());

  // Reachable from no remote at all — which is the actual question, and needs
  // no upstream to ask. It covers a branch with no tracking ref (where an
  // upstream-relative range answers nothing) without also calling records that
  // were pushed from `main` long ago unsent.
  const log = await lines(["log", "--name-only", "--pretty=format:", "HEAD", "--not", "--remotes"]);
  const unpushed = log ?? [];
  if (status === null || log === null) return { paths: [], unavailable: true };

  const candidates = [...new Set([...dirty, ...unpushed])].filter(Boolean);
  const named = candidates.filter((path) => ids.some((id) => path.toLowerCase().includes(id)));
  const indexPath = await roadmapIndexPath(rootDir, productDir);
  const indexes = candidates.filter((path) => path === indexPath);
  const inboxes = await unsentInboxes(candidates.filter((path) => !named.includes(path)), ids, rootDir, lines);

  return { paths: [...new Set([...named, ...indexes, ...inboxes])].sort(), unavailable: false };
}

async function roadmapIndexPath(rootDir: string, productDir: string): Promise<string> {
  // `pm block` refreshes this generated view after changing the item. Its path
  // carries no item id, so the ordinary record matcher cannot discover it.
  const productRoot = isAbsolute(productDir) ? productDir : join(rootDir, productDir);
  const comparableRoot = await realpath(rootDir).catch(() => rootDir);
  const comparableProduct = await realpath(productRoot).catch(() => productRoot);
  const indexPath = relative(
    comparableRoot,
    join(comparableProduct, "roadmap", "README.md"),
  ).replaceAll("\\", "/");
  return indexPath;
}

async function unsentInboxes(candidates: string[], ids: string[], rootDir: string, lines: (args: string[]) => Promise<string[] | null>): Promise<string[]> {
  // An inbox has no id in its path, so ask its contents instead. `hq/team/`
  // also holds the roster, a README and meeting notes, none of which are ever
  // an escalation.
  const inboxes: string[] = [];
  for (const path of candidates) {
    const name = basename(path).toLowerCase();
    if (dirname(path) !== INBOX_DIR || !name.endsWith(".md") || TEAM_RESERVED.has(name)) continue;

    const body = await readFile(join(rootDir, path), "utf8").catch(() => null);
    // Unreadable is not "names no escalation". An inbox that exists and cannot
    // be read is listed rather than dropped — the check exists for this file,
    // so failing closed on it is the only safe direction.
    if (body === null) {
      inboxes.push(path);
      continue;
    }

    const here = ids.filter((id) => body.toLowerCase().includes(id));
    if (!here.length) continue;

    // The newest version of this file that reached a remote. An id already in
    // it is an escalation that reached whoever answers — the local copy is a
    // routine cycle carrying a still-open item forward, not a dropped one.
    const pushedAt = (await lines(["rev-list", "-1", "--remotes", "--", path]))?.[0];
    const pushed = pushedAt
      ? ((await lines(["show", `${pushedAt}:${path}`])) ?? []).join("\n").toLowerCase()
      : "";
    if (here.some((id) => !pushed.includes(id))) inboxes.push(path);
  }
  return inboxes;
}

/**
 * Mark an item blocked, and commit the three records it writes.
 *
 * The git half lives here rather than in `pm/block.ts` so the writes stay
 * testable without a repository. Only the files it wrote are staged: `add -A`
 * would sweep whatever else is in the tree into a commit nobody intended, which
 * is the same reason `claim` stages explicitly.
 */
export interface BlockOutcome {
  code: number;
  /**
   * What this call wrote, with the content it read first, empty on every
   * failure path. The caller re-fingerprints these into its context receipt —
   * passing anything it did not write would have the receipt assert a record
   * was read that this session neither read nor wrote, and re-fingerprinting
   * without `before` would absorb a reply that landed inside the term.
   */
  written: { path: string; before: string | null }[];
}

export async function block(
  productDir: string,
  root: string,
  id: string,
  opts: { needs?: string; owner?: string; context?: string; push?: boolean; offline?: boolean },
): Promise<BlockOutcome> {
  const nothing = (code: number): BlockOutcome => ({ code, written: [] });

  if (!blockArgumentsValid(id, opts.needs)) return nothing(1);

  const policy = await projectPolicy(root);
  const trunk = await resolveTrunk(root, policy.trunk);
  const branch = await currentBranch(root);
  if (opts.push !== false && branch === trunk.branch) {
    console.error(
      `Refusing to block ${id.toUpperCase()} on the protected trunk branch "${branch}". ` +
        "`pm block` commits and pushes its coordination records so other sessions can see them.\n" +
        `Run \`morpheus pm claim ${id.toUpperCase()}\`, or check out its existing claimed branch, ` +
        "then block it there. Nothing was written.",
    );
    return nothing(1);
  }

  const owner = await blockOwner(root, opts.owner);
  if (!owner) return nothing(1);

  try {
    const r = await blockItem({
      productDir,
      root,
      id: id.toUpperCase(),
      needs: opts.needs,
      owner,
      ...(opts.context ? { context: opts.context } : {}),
    });

    console.log(`\x1b[33m${r.id} → blocked\x1b[0m — ${r.title}`);
    await publishTask(root, productDir, "blocked", r.id, r.title, opts.offline);
    if (r.alreadyBlocked) console.log("Updated the existing block reason.");
    console.log(`Needs: ${opts.needs.trim()}`);
    for (const p of r.written) console.log(`  wrote ${p}`);
    if (r.inboxCreated) console.log(`  (created a new inbox for ${owner})`);

    await publishBlock(root, r.id, r.written, opts.needs, opts.push);

    console.log(
      `\nThe branch stays claimed. When answered: \`morpheus pm unblock ${r.id}\`.`,
    );
    // `before: null` is a positive claim — `noteWrite` maps it to `ABSENT` —
    // so it is only made for the inbox, where `block()` actually knows. The
    // other two records are omitted rather than described falsely: the
    // roadmap item existed before it was rewritten, and saying otherwise
    // would be a claim about a file this call never measured.
    const inboxPath = r.inboxPath;
    return {
      code: 0,
      written: inboxPath ? [{ path: inboxPath, before: r.inboxBefore }] : [],
    };
  } catch (err) {
    if (err instanceof BlockError) {
      console.error(err.message);
      return nothing(1);
    }
    throw err;
  }
}

function blockArgumentsValid(id: string, needs: string | undefined): needs is string {
  if (!id) {
    console.error('Usage: morpheus pm block MO-051 --needs "what would unblock this"');
    return false;
  }
  if (!needs?.trim()) {
    console.error(
      'A --needs is required: morpheus pm block MO-051 --needs "which model, and whose\n' +
        'subscription pays for it".\n\n' +
        '"Blocked on Chris" is not a need — say what would actually unblock it.',
    );
    return false;
  }
  return true;
}

/** The inbox the block belongs in: the one given, or the only person inbox. */
async function blockOwner(root: string, explicit: string | undefined): Promise<string | undefined> {
  const owners = explicit ? [] : await inboxOwners(root);
  const owner = explicit ?? (owners.length === 1 ? owners[0] : undefined);
  if (!owner) {
    const found = owners.length
      ? ` Found ${owners.length} inboxes: ${owners.join(", ")}.`
      : " Found no person inboxes.";
    console.error(
      `Could not tell whose inbox this belongs in.${found}\n` +
        "Pass --owner <github-handle>, or leave exactly one person inbox under hq/team/.",
    );
    return undefined;
  }
  return owner;
}

/** Commits and pushes the block's records, or says plainly that it is on this machine only. */
async function publishBlock(root: string, id: string, written: string[], needs: string, push: boolean | undefined): Promise<void> {
  if (push === false) {
    // Offline. The records are written, which is what keeps `pm block`
    // reachable when a session most needs it — but a block nobody can see
    // is not yet a block, and saying so is the difference between a
    // deferred step and a silently dropped one.
    console.log(
      "\x1b[33mOffline: written to disk and not pushed. The block is not visible to other\n" +
        "sessions yet — commit and push it when you reconnect.\x1b[0m",
    );
  } else {
    const outcome = await commitRecords(
      root,
      written,
      `chore(${id}): blocked — ${needs.trim().slice(0, 60)}`,
    );
    if (outcome === "pushed") {
      console.log("Committed and pushed — the block is visible to every other session.");
    } else if (outcome === "committed") {
      console.log(
        "\x1b[33mCommitted, but the push failed — the block is not visible to other sessions.\n" +
          "Push when you can; `morpheus pm claims` will keep saying so.\x1b[0m",
      );
    } else {
      console.log(
        "\x1b[33mCommitted nothing: not a git repo, or the commit failed. The records are on disk.\x1b[0m",
      );
    }
  }
}

/** Return a blocked item to in-progress. */
export async function unblock(productDir: string, id: string): Promise<number> {
  if (!id) {
    console.error("Usage: morpheus pm unblock MO-051");
    return 1;
  }
  try {
    const r = await unblockItem(productDir, id.toUpperCase());
    console.log(`\x1b[32m${r.id} → in-progress\x1b[0m — ${r.title}`);
    console.log(
      "The inbox item is left alone: close it in the next cycle, where the answer is recorded.",
    );
    return 0;
  } catch (err) {
    if (err instanceof BlockError) {
      console.error(err.message);
      return 1;
    }
    throw err;
  }
}

/**
 * Move merged items to shipped.
 *
 * With no id, reconciles every `review` item against merged pull requests.
 * With ids, marks those directly — the escape hatch for work that shipped
 * without a PR this tool can see.
 */
export async function ship(
  productDir: string,
  ids: string[],
  cwd: string,
  check = false,
): Promise<number> {
  if (check && ids.length) {
    console.error("pm ship --check cannot be combined with item IDs. Run pm ship --check without IDs to inspect merged-PR reconciliation.");
    return 1;
  }
  if (ids.length) {
    for (const id of ids) {
      await markShipped(productDir, id);
      console.log(`\x1b[32m${id} → shipped\x1b[0m`);
    }
    return 0;
  }

  const result = await reconcile(productDir, cwd, { write: !check });
  console.log(formatReconcile(result));

  // `--check` is for CI, where a roadmap that disagrees with merged PRs is a
  // failure. Without it, finding nothing to do is a success.
  if (check) return result.outcomes.some((o) => o.kind === "shipped") ? 1 : 0;
  return 0;
}

/**
 * Migrate integer roadmap ids to the dated scheme (MO-057).
 *
 * `--check` plans and reports without writing, which is how a repo confirms it
 * is already migrated. The order check runs in both modes and refuses rather
 * than warns: a board whose order silently changed is worse than one that was
 * not migrated.
 */
export async function migrateIds(
  productDir: string,
  dryRun: boolean,
  repoRoot: string = process.cwd(),
): Promise<number> {
  const roadmapDir = join(productDir, "roadmap");

  let result;
  try {
    result = await migrate(roadmapDir, dryRun, join(repoRoot, ".agent", "worklog"), [
      join(repoRoot, "hq"),
      join(repoRoot, ".agent"),
    ]);
  } catch (err) {
    console.error(err instanceof Error ? err.message : String(err));
    return 1;
  }

  for (const p of result.problems) console.error(`✗ ${p}`);

  if (result.renames.length === 0) {
    console.log(`Nothing to migrate — ${result.skipped.length} item(s) already dated.`);
    return result.problems.length ? 1 : 0;
  }

  console.log(`${dryRun ? "Would migrate" : "Migrated"} ${result.renames.length} item(s):\n`);
  for (const r of result.renames) console.log(`  ${r.oldId.padEnd(10)} → ${r.newId}`);
  if (result.skipped.length) console.log(`\n${result.skipped.length} already dated, left alone.`);
  console.log("\nOrdering verified unchanged.");

  if (result.referencesUpdated.length) {
    console.log(`\n${result.referencesUpdated.length} worklog reference(s) repointed.`);
  }
  if (result.linksUpdated.length) {
    console.log(`${result.linksUpdated.length} file(s) had markdown links repaired.`);
  }
  if (!dryRun) console.log("Run `morpheus pm index` to refresh product README files.");
  return result.problems.length ? 1 : 0;
}

/** Explicit cleanup only; context startup never deletes work. */
export async function cleanup(productDir: string, id: string, cwd: string, dryRun = false, releaseStaleSessions = false): Promise<number> {
  try {
    if (offlineDeclared(false)) throw new Error("Cleanup requires fresh remote evidence; offline cleanup is refused.");
    const result = await cleanupTask(cwd, productDir, id.toUpperCase(), dryRun, releaseStaleSessions);
    console.log(`${dryRun ? "Safe to remove" : "Removed"}: ${result.path}${result.branch ? ` (${result.branch}, PR #${result.pr})` : " (prepared temporary worktree)"}`);
    if (dryRun) console.log("Dry run: no worktree, branch, or session binding deleted. Remote refs were fetched/pruned.");
    return 0;
  } catch (error) { console.error(error instanceof Error ? error.message : String(error)); return 1; }
}

export async function worktrees(cwd: string, action?: string, dryRun = false): Promise<number> {
  try {
    if (action && action !== "prune") throw new Error("Usage: morpheus pm worktrees [prune] [--dry-run]");
    if (action === "prune") console.log(await pruneStaleWorktrees(cwd, dryRun) || "No stale registrations pruned.");
    else console.log((await worktreeStatus(cwd)).join("\n"));
    return 0;
  } catch (error) { console.error(error instanceof Error ? error.message : String(error)); return 1; }
}
