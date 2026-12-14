import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { checkVisualEvidence, visualEvidencePolicy } from "../check/visual-evidence.js";
import { GH_MANAGER_POLICY_PATH, humanGatedPaths, parsePolicy } from "./policy.js";
import type { RepairRequest } from "./fleet-repair.js";

const gitEnv = {
  PATH: process.env.PATH, LC_ALL: "C", GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: "/dev/null",
  GIT_NO_REPLACE_OBJECTS: "1", GIT_NO_LAZY_FETCH: "1", GIT_TERMINAL_PROMPT: "0",
};
const runGit = (cwd: string, args: string[], env = gitEnv, input?: Buffer, executable = "git"): Buffer =>
  execFileSync(executable, ["-C", cwd, ...args], {
    env, input, stdio: ["pipe", "pipe", "pipe"], timeout: 30_000, maxBuffer: 8 * 1024 * 1024,
  });

type Git = (args: string[], input?: Buffer, extraEnv?: NodeJS.ProcessEnv) => Buffer;
const utf8 = (bytes: Buffer) => new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
const text = (git: Git, ...args: string[]) => utf8(git(args)).trimEnd();
const names = (git: Git, ...args: string[]) => utf8(git(args)).split("\0").slice(0, -1);
const pathsBetween = (git: Git, from: string, to: string) =>
  names(git, "diff-tree", "--no-commit-id", "-r", "--no-renames", "--name-only", "-z", from, to);

export type GitRepairHold = "stale-checkout" | "unsupported-base" | "policy-disabled" |
  "patch-does-not-apply" | "empty-patch" | "protected-path" | "out-of-scope" |
  "unsupported-file-mode" | "visual-evidence-required" | "git-unavailable";

function patchModesSupported(git: Git, head: string, tree: string): boolean {
  const entries = names(git, "diff-tree", "--no-commit-id", "-r", "--no-renames", "--raw", "-z", head, tree);
  return entries.every((entry, index) => index % 2 === 1 || /^:(?:000000|100644|100755) (?:000000|100644|100755) /.test(entry));
}

function inspectCandidate(git: Git, request: RepairRequest, tree: string): GitRepairHold | undefined {
  const { baseSha, head } = request.target;
  const policy = parsePolicy(text(git, "show", `${baseSha}:${GH_MANAGER_POLICY_PATH}`));
  if (!policy.enabled || !policy.actions.repair || !policy.actions.review) return "policy-disabled";
  const patchPaths = pathsBetween(git, head, tree);
  if (!patchPaths.length) return "empty-patch";
  // Both sides of renamed/deleted paths and paths removed from the original PR still count.
  const paths = [...new Set([...pathsBetween(git, baseSha, head), ...patchPaths])];
  if (humanGatedPaths(paths, policy).length) return "protected-path";
  const scope = new Set(request.allowedPaths);
  if (patchPaths.some(path => !scope.has(path))) return "out-of-scope";
  if (!patchModesSupported(git, head, tree)) return "unsupported-file-mode";
  const manifest = names(git, "ls-tree", "--name-only", "-z", baseSha, "--", "morpheus.json").length
    ? JSON.parse(text(git, "show", `${baseSha}:morpheus.json`)) as unknown : {};
  // This path has no trusted, exact-candidate visual inspection capability.
  if (checkVisualEvidence({ body: "", changedFiles: paths, policy: visualEvidencePolicy(manifest) })
    .some(finding => finding.level === "error")) return "visual-evidence-required";
}

type Candidate = { head: string; tree: string };

function repairBaseHold(git: Git, { baseSha, head }: RepairRequest["target"]): GitRepairHold | undefined {
  if (text(git, "rev-parse", "--verify", `${baseSha}^{commit}`) !== baseSha ||
      text(git, "rev-parse", "--verify", `${head}^{commit}`) !== head) return "stale-checkout";
  if (text(git, "merge-base", "--all", baseSha, head) !== baseSha) return "unsupported-base";
}

export function checkRepairCheckout(checkout: string, target: RepairRequest["target"]):
  { basePolicy: string } | { hold: GitRepairHold } {
  const git: Git = args => runGit(checkout, args, gitEnv, undefined, "/usr/bin/git");
  try {
    git(["check-ref-format", `refs/heads/${target.headRef}`]);
    if (text(git, "rev-parse", "--verify", "HEAD") !== target.head) return { hold: "stale-checkout" } as const;
    const hold = repairBaseHold(git, target);
    if (hold) return { hold };
    return { basePolicy: text(git, "show", `${target.baseSha}:${GH_MANAGER_POLICY_PATH}`).trim() };
  } catch {
    return { hold: "git-unavailable" } as const;
  }
}

function buildCandidate(git: Git, request: RepairRequest, patch: Buffer): Candidate | { hold: GitRepairHold } {
  const hold = repairBaseHold(git, request.target);
  if (hold) return { hold };
  const { head } = request.target;
  git(["read-tree", head]);
  try { git(["apply", "--cached", "--whitespace=nowarn", "-"], patch); }
  catch { return { hold: "patch-does-not-apply" } as const; }
  const tree = text(git, "write-tree");
  const refused = inspectCandidate(git, request, tree);
  if (refused) return { hold: refused };
  return { tree, head: text(git, "commit-tree", tree, "-p", head, "-m", "Apply scheduled Manager repair") };
}

function openCandidate(checkout: string, request: RepairRequest, patch: Buffer, executable?: string):
  { candidate: Candidate; git: Git; close: () => void } | { hold: GitRepairHold } {
  try {
    const source: Git = args => runGit(checkout, args, gitEnv, undefined, executable);
    if (text(source, "rev-parse", "--verify", "HEAD") !== request.target.head) return { hold: "stale-checkout" };
    const objects = text(source, "rev-parse", "--path-format=absolute", "--git-path", "objects");
    const scratch = mkdtempSync(join(tmpdir(), "morpheus-manager-repair-"));
    const close = () => rmSync(scratch, { recursive: true, force: true });
    try {
      runGit(scratch, ["init", "--bare", "--template=", "--object-format=sha1"], gitEnv, undefined, executable);
      const env = {
        ...gitEnv, GIT_OBJECT_DIRECTORY: join(scratch, "objects"), GIT_INDEX_FILE: join(scratch, "index"),
        // Git's alternates syntax quotes each entry as a C string if it begins with a quote.
        GIT_ALTERNATE_OBJECT_DIRECTORIES: JSON.stringify(objects),
        GIT_AUTHOR_NAME: "Morpheus GitHub Manager", GIT_COMMITTER_NAME: "Morpheus GitHub Manager",
        GIT_AUTHOR_EMAIL: "manager@users.noreply.github.com", GIT_COMMITTER_EMAIL: "manager@users.noreply.github.com",
        GIT_AUTHOR_DATE: request.scheduledAt, GIT_COMMITTER_DATE: request.scheduledAt,
      };
      const git: Git = (args, input, extraEnv) => runGit(scratch, args, { ...env, ...extraEnv }, input, executable);
      const candidate = buildCandidate(git, request, patch);
      if ("hold" in candidate) {
        close();
        return candidate;
      }
      return { candidate, git, close };
    } catch (error) {
      close();
      throw error;
    }
  } catch {
    return { hold: "git-unavailable" };
  }
}

function withCandidate<T>(checkout: string, request: RepairRequest, patch: Buffer,
  read: (git: Git, candidate: Candidate) => T, executable?: string): T | { hold: GitRepairHold } {
  const store = openCandidate(checkout, request, patch, executable);
  if ("hold" in store) return store;
  try {
    try {
      return read(store.git, store.candidate);
    } finally {
      store.close();
    }
  } catch {
    return { hold: "git-unavailable" };
  }
}

export function buildRepairCandidate(checkout: string, request: RepairRequest, patch: Buffer) {
  return withCandidate(checkout, request, patch, (_git, candidate) => candidate);
}

function remoteHead(git: Git, destination: string, ref: string): string | undefined {
  try {
    const [head, name, ...extra] = text(git, "ls-remote", "--exit-code", "--refs", "--", destination, ref).split("\t");
    if (name === ref && /^[a-f0-9]{40}$/.test(head ?? "") && extra.length === 0) return head;
  } catch {
    // An unreadable or deleted ref cannot establish its head.
  }
}

function writeRepairCandidate(git: Git, { target }: RepairRequest, candidate: Candidate, token: string) {
  const ref = `refs/heads/${target.headRef}`;
  const destination = `https://github.com/${target.repo}.git`;
  git(["check-ref-format", ref]);
  const actual = text(git, "rev-list", "--parents", "-n", "1", candidate.head);
  if (actual !== `${candidate.head} ${target.head}` || text(git, "rev-parse", `${candidate.head}^{tree}`) !== candidate.tree) {
    return { status: "hold", reason: "candidate-changed" } as const;
  }
  const remote: Git = args => git(["-c", "core.hooksPath=/dev/null", "-c", "http.followRedirects=false", ...args], undefined, {
    GIT_CONFIG_COUNT: "1", GIT_CONFIG_KEY_0: "http.https://github.com/.extraHeader",
    GIT_CONFIG_VALUE_0: `Authorization: Basic ${Buffer.from(`x-access-token:${token}`).toString("base64")}`,
  });
  const before = remoteHead(remote, destination, ref);
  if (before !== target.head) return { status: "hold", reason: "head-changed", observedHead: before ?? null } as const;

  try {
    remote(["push", "--no-verify", "--no-follow-tags", `--force-with-lease=${ref}:${target.head}`,
      "--", destination, `${candidate.head}:${ref}`]);
  } catch {
    // A lost response can follow a successful update. Resolve once through the exact ref.
  }
  const observedHead = remoteHead(remote, destination, ref);
  if (observedHead === candidate.head) return { status: "applied", observedHead } as const;
  return { status: "hold", reason: "update-unconfirmed", observedHead: observedHead ?? null } as const;
}

export function openRepairCandidate(checkout: string, request: RepairRequest, patch: Buffer, executable?: string) {
  const store = openCandidate(checkout, request, patch, executable);
  if ("hold" in store) return store;
  const { candidate, git, close } = store;
  return {
    candidate: { ...candidate }, close,
    basePolicy: () => text(git, "show", `${request.target.baseSha}:${GH_MANAGER_POLICY_PATH}`).trim(),
    write: (token: string) => writeRepairCandidate(git, request, candidate, token),
  };
}

export function buildRepairReviewEvidence(checkout: string, request: RepairRequest, patch: Buffer) {
  return withCandidate(checkout, request, patch, (git, candidate) => {
    const diff = git(["diff", "--no-ext-diff", "--no-textconv", "--no-renames", "--no-color",
      "--full-index", "--text", "--src-prefix=a/", "--dst-prefix=b/", request.target.head, candidate.head, "--"]);
    if (diff.length > 48 * 1024 || diff.includes(0)) throw new Error("Unsupported Manager review diff");
    return { ...candidate, diff: utf8(diff) };
  }, "/usr/bin/git");
}
