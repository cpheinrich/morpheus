import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { checkLocalReview, resolveReviewBase } from "../review/local.js";
import { checkManagerReview, usesManagerReview } from "../review/manager.js";
import { parseMarker } from "../gh-manager/sweep.js";
import { checkPr, formatFindings } from "../check/pr.js";
import {
  unreadableVisualEvidencePolicy,
  visualEvidencePolicy,
  type VisualEvidencePolicy,
} from "../check/visual-evidence.js";

/**
 * Resolve PR context from the environment.
 *
 * In GitHub Actions everything is available from the event payload and env.
 * Locally we fall back to git so the same check can be run before pushing.
 */
function gitOutput(args: string[]): string {
  try {
    // stderr piped rather than inherited: a base ref that does not resolve is
    // an answer this function returns, not a message the user should see
    // mid-check.
    return execFileSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
  } catch {
    return "";
  }
}

function currentBranch(): string {
  return (
    process.env["GITHUB_HEAD_REF"] ||
    process.env["MORPHEUS_BRANCH"] ||
    gitOutput(["rev-parse", "--abbrev-ref", "HEAD"])
  );
}

function changedFiles(base: string): string[] {
  const out = gitOutput(["diff", "--name-only", `${base}...HEAD`]);
  return out ? out.split("\n").filter(Boolean) : [];
}

/**
 * What moved on the base branch since this one left it.
 *
 * **Not `HEAD...base`.** On `pull_request` GitHub checks out
 * `refs/pull/N/merge`, a merge commit whose *first parent is the base tip* —
 * so `merge-base(HEAD, base)` is `base` itself and that diff is empty every
 * time. It would have reported nothing forever and looked like a clean trunk,
 * which is the absent-reads-as-fine shape in the one check meant to catch it.
 *
 * The fork point has to come from the PR **head**: `HEAD^2` on a merge ref,
 * `HEAD` on a normal checkout or a local run.
 */
export function trunkChanges(base: string): string[] {
  const head = gitOutput(["rev-parse", "--verify", "--quiet", "HEAD^2"]) || "HEAD";
  const fork = gitOutput(["merge-base", base, head]);
  if (!fork) return [];
  const out = gitOutput(["diff", "--name-only", `${fork}..${base}`]);
  return out ? out.split("\n").filter(Boolean) : [];
}

function prBody(): string {
  // Actions writes the event payload to disk; read the body from it.
  const eventPath = process.env["GITHUB_EVENT_PATH"];
  if (eventPath) {
    try {
      const payload = JSON.parse(readFileSync(eventPath, "utf8")) as {
        pull_request?: { body?: string | null };
      };
      return payload.pull_request?.body ?? "";
    } catch {
      /* fall through to the env override */
    }
  }
  return process.env["MORPHEUS_PR_BODY"] ?? "";
}

function prTitle(): string {
  const eventPath = process.env["GITHUB_EVENT_PATH"];
  if (eventPath) {
    try {
      const payload = JSON.parse(readFileSync(eventPath, "utf8")) as {
        pull_request?: { title?: string | null };
      };
      return payload.pull_request?.title ?? "";
    } catch {
      /* fall through to the env override */
    }
  }
  return process.env["MORPHEUS_PR_TITLE"] ?? "";
}

/** Read only commits contributed by the PR head, excluding integrated trunk commits. */
export function prCommitMessages(base: string, head: string, cwd = process.cwd()): string[] | null {
  try {
    const output = execFileSync("git", ["log", "--format=%B%x00", "--right-only", `${base}...${head}`], {
      cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"],
    });
    return output.split("\0").map((message) => message.trim()).filter(Boolean);
  } catch {
    return null;
  }
}

function prAuthor(): string | undefined {
  const eventPath = process.env["GITHUB_EVENT_PATH"];
  if (eventPath) {
    try {
      const payload = JSON.parse(readFileSync(eventPath, "utf8")) as {
        pull_request?: { user?: { login?: string } };
      };
      return payload.pull_request?.user?.login;
    } catch {
      /* fall through to the env override */
    }
  }
  return process.env["MORPHEUS_PR_AUTHOR"];
}

function projectVisualEvidencePolicy(): VisualEvidencePolicy {
  try {
    return visualEvidencePolicy(JSON.parse(readFileSync("morpheus.json", "utf8")) as unknown);
  } catch (error) {
    return unreadableVisualEvidencePolicy(
      error instanceof Error ? error.message : String(error),
    );
  }
}

export function securityImportVerified(env: NodeJS.ProcessEnv): boolean {
  return env["GITHUB_REPOSITORY_ID"] === "1315563549" && env["MORPHEUS_SECURITY_IMPORT_VERIFIED"] === "true";
}

export async function pr(productDir: string, base: string): Promise<number> {
  let reviewEvent: { pull_request?: { head?: { sha?: string }; labels?: { name: string }[]; manager_label_actor?: string | null; manager_clearance?: string | null } } = {};
  try { reviewEvent = JSON.parse(readFileSync(process.env["GITHUB_EVENT_PATH"] ?? "", "utf8")); } catch { /* local overrides below */ }
  const head = reviewEvent.pull_request?.head?.sha ?? gitOutput(["rev-parse", "HEAD"]);
  let target: string;
  try {
    target = resolveReviewBase(process.cwd(), base);
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    return 1;
  }
  const labels = reviewEvent.pull_request?.labels?.map(l => l.name) ?? (process.env["MORPHEUS_PR_LABELS"] ?? "").split(",").map(s => s.trim());
  // The GitHub Manager's label selects its own, narrower record. Who applied the label is not
  // in the pull request payload; the workflow reads it from the issue events and passes it here.
  const labelActor = reviewEvent.pull_request?.manager_label_actor ?? process.env["MORPHEUS_MANAGER_LABEL_ACTOR"] ?? undefined;
  // The App's newest comment that clears a head. The workflow selects it by author; the marker
  // inside it names the commit, and that is what binds the label to something the App reviewed.
  const clearance = reviewEvent.pull_request?.manager_clearance ?? process.env["MORPHEUS_MANAGER_CLEARANCE"] ?? "";
  const clearedHead = parseMarker(clearance)?.cleared;
  const review = { root: process.cwd(), body: prBody(), labels, head, base: target };
  const files = changedFiles(target);
  const findings = await checkPr({
    agentReview: usesManagerReview(labels) ? checkManagerReview({ ...review, labelActor, clearedHead }) : checkLocalReview(review),
    // The separate CI proof job reads live GitHub App receipts with read-only checks access.
    // This flag is accepted only in Morpheus's own workflow; other repositories cannot opt in.
    securityImportVerified: securityImportVerified(process.env),
    body: prBody(),
    title: prTitle(),
    commitMessages: prCommitMessages(target, head),
    author: prAuthor(),
    branch: currentBranch(),
    changedFiles: files,
    trunkChanges: trunkChanges(target),
    visualEvidence: projectVisualEvidencePolicy(),
    productDir,
  });

  console.log(formatFindings(findings));

  const errors = findings.filter((f) => f.level === "error").length;
  if (errors) {
    console.error(`\n${errors} blocking issue(s).`);
    return 1;
  }
  return 0;
}
