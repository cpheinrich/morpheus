import { execFileSync } from "node:child_process";
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, sep } from "node:path";
import type { LiveState, Operation } from "./decision.js";
import type { PreviewSources } from "./preview.js";
import { EVIDENCE_TAG_PREFIX, type EvidenceItem, evidencePath, evidenceUrl } from "./evidence.js";
import { GH_MANAGER_LOGIN, GH_MANAGER_POLICY_PATH, type GhManagerPolicy, LOG_LABEL, parsePolicy, TRUSTED_ASSOCIATIONS } from "./policy.js";
import { type CheckState, type ManagerMarker, parseMarker, type PullRequestFacts } from "./sweep.js";

/**
 * Everything that talks to GitHub, through `gh` and its ambient `GH_TOKEN`.
 *
 * REST rather than GraphQL throughout: REST reports an App as
 * `morpheus-gh-manager[bot]` everywhere, where GraphQL drops the suffix in some
 * fields and not others, and every identity comparison in this module is
 * against that login.
 */

const REPOSITORY = /^[A-Za-z0-9][A-Za-z0-9-]*\/[A-Za-z0-9._-]+$/;

export function assertRepository(repo: string): string {
  if (!REPOSITORY.test(repo)) throw new Error(`"${repo}" is not an owner/name repository`);
  return repo;
}

function gh(args: string[], input?: string, token?: string): string {
  let configDir: string | undefined;
  try {
    if (token !== undefined) {
      const tempRoot = realpathSync.native(tmpdir());
      const cwd = realpathSync.native(process.cwd());
      if (tempRoot === cwd || tempRoot.startsWith(join(cwd, sep))) {
        throw new Error("The OS temp directory must be outside the gh working directory");
      }
      configDir = mkdtempSync(join(tempRoot, "morpheus-gh-config-"));
    }
    return execFileSync("gh", args, { encoding: "utf8", stdio: ["pipe", "pipe", "pipe"], maxBuffer: 64 * 1024 * 1024,
      ...(input !== undefined ? { input } : {}),
      ...(token === undefined ? {} : {
        env: { PATH: process.env.PATH, GH_TOKEN: token, GH_PROMPT_DISABLED: "1", GH_CONFIG_DIR: configDir },
        timeout: 30_000,
      }),
    }).trim();
  } finally {
    if (configDir !== undefined) rmSync(configDir, { recursive: true, force: true });
  }
}

function api<T>(path: string, ...args: string[]): T {
  return JSON.parse(gh(["api", path, ...args])) as T;
}

/** Every page of a list endpoint, concatenated. `--slurp` wraps the pages in an outer array. */
function readApi(path: string, args: string[], token?: string): string {
  const host = token === undefined ? [] : ["--hostname", "github.com"];
  return gh(["api", ...host, ...args, path], undefined, token);
}

function readJson<T>(path: string, token?: string): T {
  return JSON.parse(readApi(path, [], token)) as T;
}

function pages<T>(path: string, token?: string): T[] {
  return (JSON.parse(readApi(path, ["--paginate", "--slurp"], token)) as T[][]).flat();
}

function status(error: unknown): string {
  const stderr = (error as { stderr?: string | Buffer }).stderr;
  return typeof stderr === "string" ? stderr : stderr ? stderr.toString("utf8") : String(error);
}

/**
 * The repository's opt-in policy on its default branch.
 *
 * `null` means the file is absent — the repository has not opted in, and the
 * manager does nothing there. Any other failure throws: an unreadable or
 * invalid policy must not read as "no policy", or a typo would silently turn
 * the manager off and nobody would be told.
 */
export function fetchPolicy(repo: string): GhManagerPolicy | null {
  let raw: string;
  try {
    raw = gh(["api", `repos/${repo}/contents/${GH_MANAGER_POLICY_PATH}`, "-H", "Accept: application/vnd.github.raw+json"]);
  } catch (error) {
    if (/HTTP 404/.test(status(error))) return null;
    throw new Error(`could not read ${GH_MANAGER_POLICY_PATH} from ${repo}: ${status(error)}`);
  }
  return parsePolicy(raw);
}

interface RestPull {
  number: number;
  title: string;
  body: string | null;
  draft: boolean;
  created_at: string;
  user: { login: string; id?: number };
  author_association: string;
  head: { sha: string; ref: string; repo: { full_name: string; id?: number } | null };
  base: { ref: string; sha?: string; repo: { full_name: string; id?: number } };
  labels: { name: string }[];
  auto_merge: unknown;
  mergeable?: boolean | null;
  /** REST's lower-case merge state: `behind`, `dirty`, `clean`, `blocked`, `unstable`, `unknown`. */
  mergeable_state?: string;
  merged?: boolean;
  state: string;
}

interface CheckRun { name: string; status: string; conclusion: string | null; started_at: string | null; html_url: string | null }

function checkState(run: CheckRun): CheckState {
  if (run.status !== "completed") return "pending";
  switch (run.conclusion) {
    case "success": return "success";
    case "skipped": return "skipped";
    case "neutral": return "neutral";
    case "cancelled": return "cancelled";
    // failure, timed_out, action_required, stale, startup_failure: none of them passed.
    default: return "failure";
  }
}

/** The latest run of each named check on a commit, plus commit statuses (Vercel and friends). */
export function fetchChecks(repo: string, sha: string, token?: string): PullRequestFacts["checks"] {
  const runs = pages<{ check_runs: CheckRun[] }>(`repos/${repo}/commits/${sha}/check-runs?per_page=100`, token).flatMap(page => page.check_runs);
  const latest = new Map<string, CheckRun>();
  for (const run of runs) {
    const seen = latest.get(run.name);
    // A re-run and a superseded run share a name; only the newest speaks for the check.
    if (!seen || (run.started_at ?? "") > (seen.started_at ?? "")) latest.set(run.name, run);
  }
  const checks: PullRequestFacts["checks"] = [...latest.values()].map(run => {
    const runId = /\/actions\/runs\/(\d+)/.exec(run.html_url ?? "")?.[1];
    return { name: run.name, state: checkState(run), ...(runId ? { runId: Number(runId) } : {}) };
  });
  // Paged like the check runs: a failing status past the first page must not read as green.
  const statuses = pages<{ statuses: { context: string; state: string }[] }>(`repos/${repo}/commits/${sha}/status?per_page=100`, token).flatMap(page => page.statuses);
  const seen = new Set<string>();
  for (const s of statuses) {
    // One entry per context, whatever the paging returns.
    if (seen.has(s.context)) continue;
    seen.add(s.context);
    checks.push({ name: s.context, state: s.state === "success" ? "success" : s.state === "pending" ? "pending" : "failure" });
  }
  return checks;
}

/** The manager's most recent marker on a pull request, from its own comments only. */
export function fetchMarker(repo: string, number: number, triageHead?: string, token?: string): ManagerMarker | undefined {
  const comments = pages<{ user: { login: string } | null; body: string | null }>(`repos/${repo}/issues/${number}/comments?per_page=100`, token);
  // Only the App's comments count. Anyone can type the marker; nobody else can post as the App.
  return comments.filter(c => c.user?.login === GH_MANAGER_LOGIN).map(c => parseMarker(c.body ?? ""))
    .findLast(m => m !== undefined && (triageHead === undefined || (m.head === triageHead && m.triage === true && m.attempts > 0)));
}

function mergeableState(pull: RestPull): PullRequestFacts["mergeable"] {
  return pull.mergeable === true ? "MERGEABLE" : pull.mergeable === false ? "CONFLICTING" : "UNKNOWN";
}

function pause(ms: number): void {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

/**
 * The author's permission on the repository, or undefined when it cannot be read. Asked only
 * when the association does not already establish trust, because the association is what the
 * App's token can see, and private organization membership is invisible to it.
 */
export function fetchAuthorPermission(repo: string, login: string, token?: string): string | undefined {
  try {
    return readJson<{ permission?: string }>(`repos/${repo}/collaborators/${encodeURIComponent(login)}/permission`, token).permission;
  } catch {
    // A failure to read is not a permission. It stays undefined, which the sweep does not trust.
    return undefined;
  }
}

export function fetchPullRequest(repo: string, number: number, token?: string): { pull: RestPull; facts: PullRequestFacts } {
  let pull = readJson<RestPull>(`repos/${repo}/pulls/${number}`, token);
  // GitHub computes mergeability lazily: the first read of a pull request nobody has looked at
  // answers null and starts the computation. Ask again briefly, or a conflicted pull request
  // with auto-merge on reads as "waiting" for ever. Still null after that stays UNKNOWN.
  for (let attempt = 0; attempt < 3 && pull.state === "open" && (pull.mergeable === null || pull.mergeable === undefined); attempt++) {
    pause(2000);
    pull = readJson<RestPull>(`repos/${repo}/pulls/${number}`, token);
  }
  const commit = readJson<{ commit: { committer: { date: string } }; author: { login: string } | null; parents: { sha: string }[] }>(`repos/${repo}/commits/${pull.head.sha}`, token);
  return {
    pull,
    facts: {
      number: pull.number,
      title: pull.title,
      author: pull.user.login,
      ...(pull.user.id !== undefined ? { authorId: pull.user.id } : {}),
      ...(pull.head.repo ? { headRepository: pull.head.repo.full_name } : {}),
      baseRepository: pull.base.repo.full_name,
      baseRef: pull.base.ref,
      authorAssociation: pull.author_association,
      ...(TRUSTED_ASSOCIATIONS.has(pull.author_association) ? {} : { authorPermission: fetchAuthorPermission(repo, pull.user.login, token) }),
      isDraft: pull.draft,
      isCrossRepository: pull.head.repo?.full_name !== pull.base.repo.full_name,
      headRefName: pull.head.ref,
      headSha: pull.head.sha,
      headCommittedAt: commit.commit.committer.date,
      headByManager: commit.author?.login === GH_MANAGER_LOGIN,
      ...(commit.parents.length === 2 ? { headFirstParent: commit.parents[0]!.sha } : {}),
      createdAt: pull.created_at,
      labels: pull.labels.map(l => l.name),
      autoMerge: pull.auto_merge !== null && pull.auto_merge !== undefined,
      mergeable: mergeableState(pull),
      behind: pull.mergeable_state === "behind",
      checks: fetchChecks(repo, pull.head.sha, token),
      marker: fetchMarker(repo, pull.number, undefined, token),
    },
  };
}

/** Repair reads use the same installation credential and GitHub host as the guarded writer. */
export function fetchFleetRepairState(repo: string, number: number, token: string) {
  const { pull, facts } = fetchPullRequest(repo, number, token);
  const repository = readJson<{ id: number; full_name: string; default_branch: string; archived: boolean; disabled: boolean }>(`repos/${repo}`, token);
  if (repository.full_name !== repo || repository.default_branch !== "main" || repository.archived !== false || repository.disabled !== false)
    return undefined;
  if (!Number.isSafeInteger(repository.id) || repository.id <= 0 || pull.head.repo?.id !== repository.id ||
      pull.base.repo.id !== repository.id || !Object.hasOwn(pull, "auto_merge")) return undefined;
  const ref = readJson<{ ref: string; object: { sha: string; type: string } }>(`repos/${repo}/git/ref/heads/main`, token);
  if (ref.ref !== "refs/heads/main" || ref.object.type !== "commit" || !/^[a-f0-9]{40}$/.test(ref.object.sha) || ref.object.sha !== pull.base.sha)
    return undefined;
  const policy = readApi(`repos/${repo}/contents/${GH_MANAGER_POLICY_PATH}?ref=${ref.object.sha}`,
    ["-H", "Accept: application/vnd.github.raw+json"], token);
  return { facts, open: pull.state === "open", baseSha: ref.object.sha, policy };
}

export function fetchOpenPullRequests(repo: string): PullRequestFacts[] {
  return pages<{ number: number }>(`repos/${repo}/pulls?state=open&per_page=100`).map(pull => fetchPullRequest(repo, pull.number).facts);
}

/**
 * Live state for the apply step, read after the session has ended. What the session pushed and
 * whether its record validates need a real checkout, so the caller fills those in; here they
 * start at the refusing values.
 */
export function fetchLiveState(repo: string, number: number, supersededBy?: number): LiveState & { open: boolean; branch: string; base: string; facts: PullRequestFacts } {
  const { pull, facts } = fetchPullRequest(repo, number);
  let supersededMerged: boolean | undefined;
  if (supersededBy !== undefined) {
    // A failed read stays undefined, which the plan treats as "not proven merged".
    try { supersededMerged = api<{ merged: boolean }>(`repos/${repo}/pulls/${supersededBy}`).merged === true; } catch { supersededMerged = undefined; }
  }
  return {
    facts,
    open: pull.state === "open",
    branch: pull.head.ref,
    base: pull.base.ref,
    sessionPushed: "unverified",
    headSha: facts.headSha,
    title: facts.title,
    headRefName: facts.headRefName,
    isDraft: facts.isDraft,
    labels: facts.labels,
    autoMerge: facts.autoMerge,
    behind: facts.behind,
    body: pull.body ?? "",
    changedFiles: pages<{ filename: string }>(`repos/${repo}/pulls/${number}/files?per_page=100`).map(f => f.filename),
    supersededMerged,
    cancelledRunIds: [...new Set(facts.checks.filter(c => c.state === "cancelled" && c.runId !== undefined).map(c => c.runId!))],
  };
}

const LABEL_COLORS: Record<string, string> = { "agent-reviewed": "0e8a16", "manager-reviewed": "0e8a16", "manager:needs-human": "d93f0b", "manager:stale": "c5def5", "manager:incomplete": "fbca04", "manager:dormant": "bfdadc", [LOG_LABEL]: "ededed" };

function withBodyFile<T>(body: string, run: (path: string) => T): T {
  const dir = mkdtempSync(join(tmpdir(), "gh-manager-"));
  try {
    const path = join(dir, "body.md");
    writeFileSync(path, body);
    return run(path);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** Carry out one operation. Text reaches `gh` as a file or an argument, never as shell. */
export function execute(repo: string, number: number, op: Operation): void {
  const pr = String(number);
  switch (op.kind) {
    case "set-body":
      withBodyFile(op.body, path => gh(["api", "--method", "PATCH", `repos/${repo}/pulls/${pr}`, "-F", `body=@${path}`]));
      return;
    case "ready":
      gh(["pr", "ready", pr, "--repo", repo]);
      return;
    case "add-label":
      gh(["label", "create", op.label, "--repo", repo, "--force", "--color", LABEL_COLORS[op.label] ?? "ededed"]);
      gh(["api", "--method", "POST", `repos/${repo}/issues/${pr}/labels`, "-f", `labels[]=${op.label}`]);
      return;
    case "remove-label":
      gh(["api", "--method", "DELETE", `repos/${repo}/issues/${pr}/labels/${encodeURIComponent(op.label)}`]);
      return;
    case "auto-merge":
      gh(["pr", "merge", pr, "--repo", repo, "--auto", "--squash"]);
      return;
    case "update-branch":
      gh(["api", "--method", "PUT", `repos/${repo}/pulls/${pr}/update-branch`, "-f", `expected_head_sha=${op.expectedHead}`]);
      return;
    case "disable-auto-merge":
      gh(["pr", "merge", pr, "--repo", repo, "--disable-auto"]);
      return;
    case "rerun":
      for (const id of op.runIds) gh(["run", "rerun", String(id), "--repo", repo, "--failed"]);
      return;
    case "close":
      gh(["pr", "close", pr, "--repo", repo]);
      return;
    case "comment":
      withBodyFile(op.body, path => gh(["pr", "comment", pr, "--repo", repo, "--body-file", path]));
      return;
  }
}

/**
 * Publish screenshots as one orphan commit tagged `gh-manager-evidence/<commit>`, and return each
 * file's URL through that tag. A tag rather than a branch: a branch push would start every
 * Git-connected deployment. The commit has no parent, so nothing in it can reach the product.
 */
export function publishEvidence(repo: string, pr: number, items: EvidenceItem[]): { file: string; caption: string; url: string }[] {
  // Identical captures share one content-addressed path; a tree may name each path only once.
  const unique = [...new Map(items.map(item => [evidencePath(pr, item), item])).values()];
  const tree = unique.map(item => {
    const sha = withBodyFile(item.bytes.toString("base64"), b64 => api<{ sha: string }>(`repos/${repo}/git/blobs`, "--method", "POST", "-F", `content=@${b64}`, "-f", "encoding=base64").sha);
    return ["-f", `tree[][path]=${evidencePath(pr, item)}`, "-f", "tree[][mode]=100644", "-f", "tree[][type]=blob", "-f", `tree[][sha]=${sha}`];
  }).flat();
  const treeSha = api<{ sha: string }>(`repos/${repo}/git/trees`, "--method", "POST", ...tree).sha;
  const commit = api<{ sha: string }>(`repos/${repo}/git/commits`, "--method", "POST", "-f", `message=Visual evidence for #${pr}, captured by morpheus-gh-manager`, "-f", `tree=${treeSha}`).sha;
  api(`repos/${repo}/git/refs`, "--method", "POST", "-f", `ref=refs/tags/${EVIDENCE_TAG_PREFIX}/${commit}`, "-f", `sha=${commit}`);
  return items.map(item => ({ file: item.file, caption: item.caption, url: evidenceUrl(repo, commit, pr, item) }));
}

/** Append a run digest to the repository's rolling log issue, creating the issue on first use. */
export function postDigest(repo: string, markdown: string): number {
  gh(["label", "create", LOG_LABEL, "--repo", repo, "--force", "--color", LABEL_COLORS[LOG_LABEL]!]);
  const existing = api<{ number: number; user: { login: string } }[]>(`repos/${repo}/issues?state=open&labels=${LOG_LABEL}&per_page=20`)
    .filter(issue => issue.user.login === GH_MANAGER_LOGIN);
  let number = existing[0]?.number;
  if (number === undefined) {
    const intro = "Every run of the GitHub Manager on this repository leaves one comment here: what it looked at, what it did, and why. Per-pull-request reasoning is in a comment on that pull request.\n\nPolicy: `.github/morpheus-gh-manager.json`. Runbook: https://github.com/cpheinrich/morpheus/blob/main/docs/runbooks/gh-manager.md";
    number = withBodyFile(intro, path => api<{ number: number }>(`repos/${repo}/issues`, "--method", "POST", "-f", "title=GitHub Manager log", "-F", `body=@${path}`, "-f", `labels[]=${LOG_LABEL}`).number);
  }
  withBodyFile(markdown, path => gh(["issue", "comment", String(number), "--repo", repo, "--body-file", path]));
  return number;
}

/**
 * What `resolvePreview` decides from, for one commit. A token without the Deployments permission
 * gets 403 on the deployments list; that is recorded as `"forbidden"`, not an error, because the
 * status-bound comment is the intended fallback.
 */
export function fetchPreviewSources(repo: string, pr: number, sha: string): PreviewSources {
  let deployments: PreviewSources["deployments"];
  try {
    const list = api<{ id: number; creator: { login: string } | null }[]>(`repos/${repo}/deployments?sha=${sha}&per_page=20`);
    deployments = list.map(d => {
      const latest = api<{ state: string; environment_url?: string }[]>(`repos/${repo}/deployments/${d.id}/statuses?per_page=1`)[0];
      return { creator: d.creator?.login ?? "", state: latest?.state, environmentUrl: latest?.environment_url };
    });
  } catch (error) {
    if (!/HTTP 403|HTTP 404|Resource not accessible/.test(status(error))) throw error;
    deployments = "forbidden";
  }
  const statuses = pages<{ context: string; state: string; target_url: string | null; creator: { login: string } | null }>(`repos/${repo}/commits/${sha}/statuses?per_page=100`)
    .map(s => ({ context: s.context, state: s.state, targetUrl: s.target_url ?? undefined, creator: s.creator?.login ?? "" }));
  const comments = pages<{ body: string | null; user: { login: string; type: string } | null }>(`repos/${repo}/issues/${pr}/comments?per_page=100`)
    .map(c => ({ author: c.user?.login ?? "", authorType: c.user?.type ?? "", body: c.body ?? "" }));
  return { deployments, statuses, comments };
}
