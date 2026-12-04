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
const runGit = (cwd: string, args: string[], env = gitEnv, input?: Buffer): Buffer =>
  execFileSync("git", ["-C", cwd, ...args], {
    env, input, stdio: ["pipe", "pipe", "pipe"], timeout: 30_000, maxBuffer: 8 * 1024 * 1024,
  });

type Git = (args: string[], input?: Buffer) => Buffer;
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

function buildCandidate(git: Git, request: RepairRequest, patch: Buffer) {
  const { baseSha, head } = request.target;
  if (text(git, "rev-parse", "--verify", `${baseSha}^{commit}`) !== baseSha ||
      text(git, "rev-parse", "--verify", `${head}^{commit}`) !== head) return { hold: "stale-checkout" } as const;
  if (text(git, "merge-base", "--all", baseSha, head) !== baseSha) return { hold: "unsupported-base" } as const;
  git(["read-tree", head]);
  try { git(["apply", "--cached", "--whitespace=nowarn", "-"], patch); }
  catch { return { hold: "patch-does-not-apply" } as const; }
  const tree = text(git, "write-tree");
  const hold = inspectCandidate(git, request, tree);
  if (hold) return { hold };
  return { tree, head: text(git, "commit-tree", tree, "-p", head, "-m", "Apply scheduled Manager repair") };
}

export function buildRepairCandidate(checkout: string, request: RepairRequest, patch: Buffer):
  { head: string; tree: string } | { hold: GitRepairHold } {
  try {
    const source: Git = args => runGit(checkout, args);
    if (text(source, "rev-parse", "--verify", "HEAD") !== request.target.head) return { hold: "stale-checkout" };
    const objects = text(source, "rev-parse", "--path-format=absolute", "--git-path", "objects");
    const scratch = mkdtempSync(join(tmpdir(), "morpheus-manager-repair-"));
    try {
      runGit(scratch, ["init", "--bare", "--template=", "--object-format=sha1"]);
      const env = {
        ...gitEnv, GIT_OBJECT_DIRECTORY: join(scratch, "objects"), GIT_INDEX_FILE: join(scratch, "index"),
        // Git's alternates syntax quotes each entry as a C string if it begins with a quote.
        GIT_ALTERNATE_OBJECT_DIRECTORIES: JSON.stringify(objects),
        GIT_AUTHOR_NAME: "Morpheus GitHub Manager", GIT_COMMITTER_NAME: "Morpheus GitHub Manager",
        GIT_AUTHOR_EMAIL: "manager@users.noreply.github.com", GIT_COMMITTER_EMAIL: "manager@users.noreply.github.com",
        GIT_AUTHOR_DATE: request.scheduledAt, GIT_COMMITTER_DATE: request.scheduledAt,
      };
      return buildCandidate((args, input) => runGit(scratch, args, env, input), request, patch);
    } finally {
      rmSync(scratch, { recursive: true, force: true });
    }
  } catch {
    return { hold: "git-unavailable" };
  }
}
