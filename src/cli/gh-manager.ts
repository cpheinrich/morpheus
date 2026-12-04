import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { Decision, type LiveState, type Plan, planDecision, planNoDecision, planRoute, planTriage, planTriageNoDecision } from "../gh-manager/decision.js";
import { type Outcome, renderDigest } from "../gh-manager/digest.js";
import { applyEvidence, evidenceUrl } from "../gh-manager/evidence.js";
import { configuredFleetPilot, configuredFleetTarget, fleetArtifactTarget, matchesFleetTarget, readFleetDecision, routeFleetPilot, type FleetTarget } from "../gh-manager/fleet-pilot.js";
import { scheduledRepairWorkflow } from "../gh-manager/fleet-repair-controller.js";
import { assertRepository, execute, publishEvidence, fetchLiveState, fetchMarker, fetchPreviewSources, fetchOpenPullRequests, fetchPolicy, postDigest } from "../gh-manager/github.js";
import { GH_MANAGER_POLICY_PATH, GhManagerPolicy } from "../gh-manager/policy.js";
import { resolvePreview } from "../gh-manager/preview.js";
import { OVERLAY_PATH, sessionPrompt } from "../gh-manager/prompt.js";
import { isWorkInProgress, routePullRequest, type Routed, SAFE_REF, sweep, TRIAGE_REASON } from "../gh-manager/sweep.js";
import { authorRecordProblem, managerRecordProblem, sessionPushed } from "../gh-manager/verify.js";
import { execFileSync } from "node:child_process";
import { git } from "../review/local.js";

/**
 * `morpheus gh-manager` — the commands the operations workflow strings together.
 *
 *   sweep  <owner/repo>                        route every open pull request, no model
 *   routes <owner/repo> <sweep.json>           carry out the routes that need no session
 *   prompt <owner/repo> <pr> <sweep.json>      print the brief for one session
 *   preview-url <owner/repo> <pr> [sha]        the web preview built from a commit (default HEAD)
 *   apply  <owner/repo> <pr> <sweep.json> [decision.json]
 *                                              check a session's decision and act on it
 *   digest <owner/repo> <sweep.json> <outcomes-dir>
 *                                              post the run summary to the log issue
 *
 * Each reads `GH_TOKEN` from the environment. The workflow gives `sweep` and
 * `prompt` a read token and the rest a write token; nothing here mints one.
 */

interface SweepFile {
  repo: string;
  at: string;
  policy: GhManagerPolicy;
  routed: Routed[];
  fleetTarget?: FleetTarget;
  fleetRepair?: number | undefined;
}

function write(path: string | undefined, text: string): void {
  if (!path) { console.log(text); return; }
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
}

function output(name: string, value: string): void {
  const file = process.env["GITHUB_OUTPUT"];
  if (file) appendFileSync(file, `${name}=${value}\n`);
}

function runUrl(): string {
  const { GITHUB_SERVER_URL: server, GITHUB_REPOSITORY: repository, GITHUB_RUN_ID: run } = process.env;
  return server && repository && run ? `${server}/${repository}/actions/runs/${run}` : "a local run";
}

function readSweep(path: string | undefined): SweepFile {
  if (!path) throw new Error("a sweep file is required");
  const raw = JSON.parse(readFileSync(path, "utf8")) as SweepFile;
  return { ...raw, policy: GhManagerPolicy.parse(raw.policy) };
}

function describe(plan: Plan): string[] {
  return plan.operations.map(op => op.kind === "add-label" || op.kind === "remove-label" ? `${op.kind} ${op.label}` : op.kind === "rerun" ? `rerun ${op.runIds.length} cancelled run(s)` : op.kind);
}

function firstLine(error: unknown): string {
  const stderr = (error as { stderr?: string | Buffer }).stderr;
  return (stderr ? stderr.toString() : error instanceof Error ? error.message : String(error)).trim().split("\n")[0] ?? "unknown error";
}

/**
 * Carry a plan out, stopping at the first failure so a half-applied plan is reported as one.
 *
 * The plan's comment comes first and carries the marker, so a failure further on has already
 * been counted as an attempt. That comment says what was *about* to happen, so a failure is
 * followed by a second comment saying what did not: the audit trail must not claim an
 * auto-merge that was refused.
 */
function carryOut(repo: string, number: number, plan: Plan, dryRun: boolean): Outcome {
  const did: string[] = [];
  const steps = describe(plan);
  for (const [index, op] of plan.operations.entries()) {
    try {
      if (!dryRun) execute(repo, number, op);
      did.push(steps[index]!);
    } catch (error) {
      // A rerun is a courtesy. GitHub refuses one for a run past its retention, which is exactly
      // the stale population this tool exists for, and that must not block the merge behind it.
      if (op.kind === "rerun") { did.push(`${steps[index]!} (refused, skipped)`); continue; }
      const failure = `${steps[index] ?? "plan"}: ${firstLine(error)}`;
      if (did.includes("comment")) {
        try { execute(repo, number, { kind: "comment", body: `### GitHub Manager — could not finish\n\nThe step \`${steps[index]}\` failed, so the action announced above was **not** completed. Done before it: ${did.join(", ")}. The next run will look again.` }); } catch { /* reported in the digest regardless */ }
      }
      return { number, verdict: plan.verdict, overridden: plan.overridden, did, error: failure };
    }
  }
  return { number, verdict: dryRun ? `${plan.verdict} (dry run)` : plan.verdict, overridden: plan.overridden, did };
}

export function ghManagerSweep(repoArg: string | undefined, out: string | undefined): number {
  const repo = assertRepository(repoArg ?? "");
  const pilot = configuredFleetPilot(repo, process.env);
  const policy = fetchPolicy(repo);
  if (!policy || !policy.enabled) {
    // Not opted in is an answer, and a different one from "nothing to do".
    console.log(`${repo} has ${policy ? "disabled the GitHub Manager in" : "no"} ${GH_MANAGER_POLICY_PATH}; nothing was inspected.`);
    output("enabled", "false");
    output("sessions", "[]");
    return 0;
  }
  const at = new Date();
  const prs = fetchOpenPullRequests(repo);
  const routes = sweep(prs, policy, at);
  const reserved = reservedRepair(repo, prs, routes);
  const { routed, target: fleetTarget } = routeFleetPilot(prs, routes, pilot, reserved);
  const file: SweepFile = { repo, at: at.toISOString(), policy, routed, fleetTarget, fleetRepair: reserved };
  write(out, JSON.stringify(file, null, 2));
  for (const r of routed) console.error(`#${r.number} ${r.route}: ${r.reason} — ${r.detail}`);
  output("enabled", "true");
  output("artifact-target", fleetArtifactTarget(repo));
  const sessions = routed.filter(r => r.route === "session" && r.number !== reserved);
  output("sessions", JSON.stringify(sessions.filter(r => !r.fleet).map(r => r.number)));
  output("apply-sessions", JSON.stringify(sessions.map(r => r.number)));
  if (fleetTarget) output("fleet-request", JSON.stringify(fleetTarget));
  if (reserved !== undefined) output("fleet-repair-reserved", "true");
  output("model", policy.model);
  return 0;
}

function reservedRepair(repo: string, prs: ReturnType<typeof fetchOpenPullRequests>, routes: Routed[]) {
  let workflow;
  try { workflow = scheduledRepairWorkflow(process.env); }
  catch { throw new Error("Manager Fleet repair approval is unavailable or invalid"); }
  const target = workflow?.config.approval.target;
  if (target?.repo !== repo || target.headRef.toLowerCase() === target.base) return undefined;
  const pr = prs.find(row => row.number === target.pr);
  const route = routes.find(row => row.number === target.pr);
  if (pr?.authorId === target.ownerId && pr.isCrossRepository === false && pr.headRepository === repo &&
      pr.baseRepository === repo && pr.baseRef === target.base && pr.headRefName === target.headRef &&
      route?.headSha === target.head && route.route === "session" && route.reason === "needs-judgment") return target.pr;
}

export function ghManagerRoutes(repoArg: string | undefined, sweepPath: string | undefined, outDir: string | undefined, dryRun: boolean): number {
  const repo = assertRepository(repoArg ?? "");
  const file = readSweep(sweepPath);
  let failed = 0;
  for (const routed of file.routed.filter(r => r.route === "merge" || r.route === "close" || r.route === "escalate" || r.route === "hold")) {
    const live = fetchLiveState(repo, routed.number);
    const plan = live.open ? planRoute(routed, live, { policy: file.policy, attempts: routed.attempts, now: new Date(), runUrl: runUrl() }) : { verdict: "wait" as const, overridden: "already closed", operations: [] };
    const outcome = carryOut(repo, routed.number, plan, dryRun);
    if (outcome.error) failed++;
    console.error(`#${routed.number} ${outcome.verdict}: ${outcome.did.join(", ") || "nothing to do"}${outcome.error ? ` — FAILED ${outcome.error}` : ""}`);
    if (outDir) write(join(outDir, `outcome-${routed.number}.json`), JSON.stringify(outcome, null, 2));
  }
  return failed ? 1 : 0;
}

function overlay(repo: string): string | undefined {
  try {
    return execFileSync("gh", ["api", `repos/${repo}/contents/${OVERLAY_PATH}`, "-H", "Accept: application/vnd.github.raw+json"], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  } catch (error) {
    // Absent is the common case. Anything else is reported, because a project that wrote
    // additions and silently had them dropped would never learn why they were ignored.
    const stderr = String((error as { stderr?: string | Buffer }).stderr ?? "");
    if (!/HTTP 404/.test(stderr)) throw new Error(`could not read ${OVERLAY_PATH} from ${repo}: ${stderr.trim()}`);
    return undefined;
  }
}

export function ghManagerPrompt(repoArg: string | undefined, prArg: string | undefined, sweepPath: string | undefined, out: string | undefined): number {
  const repo = assertRepository(repoArg ?? "");
  const number = Number(prArg);
  const file = readSweep(sweepPath);
  const routed = file.routed.find(r => r.number === number && r.route === "session" && !r.fleet && r.number !== file.fleetRepair);
  if (!routed) throw new Error(`#${prArg} was not routed to a session by this sweep`);
  const live = fetchLiveState(repo, number);
  // The sweep head is the "before" the apply step measures the session's commits against. A
  // branch that moved since the sweep has someone else on it, and their commits must not be
  // counted as the session's.
  if (live.headSha !== routed.headSha) throw new Error(`#${number} moved after the sweep (${routed.headSha.slice(0, 12)} to ${live.headSha.slice(0, 12)}); no session is started`);
  // Both names go into a command the session is told to run.
  if (!SAFE_REF.test(live.branch) || !SAFE_REF.test(live.base)) throw new Error(`#${number} has a branch or base name the manager will not put in a brief`);
  const decisionPath = process.env["GH_MANAGER_DECISION"];
  if (!decisionPath) throw new Error("GH_MANAGER_DECISION must name where the session writes its decision");
  // Beside the decision, so the one artifact upload carries both to the apply job.
  const evidenceDir = join(dirname(decisionPath), `evidence-${number}`);
  mkdirSync(evidenceDir, { recursive: true });
  write(out, sessionPrompt({
    repo,
    number,
    branch: live.branch,
    base: live.base,
    sweepDetail: routed.detail,
    attempts: routed.attempts,
    runRef: `${runUrl()} (pull request ${number})`,
    decisionPath,
    evidenceDir,
    cli: process.env["MORPHEUS_CLI"] ?? "morpheus",
    policy: file.policy,
    overlay: overlay(repo),
    ...(routed.reason === TRIAGE_REASON ? { mode: "triage" as const } : {}),
  }));
  output("branch", live.branch);
  output("head", live.headSha);
  return 0;
}

export function ghManagerApply(repoArg: string | undefined, prArg: string | undefined, sweepPath: string | undefined, decisionPath: string | undefined, out: string | undefined, dryRun: boolean): number {
  const repo = assertRepository(repoArg ?? "");
  const number = Number(prArg);
  const file = readSweep(sweepPath);
  if (file.repo !== repo) throw new Error("the sweep names a different repository");
  const routed = file.routed.find(r => r.number === number);
  if (!routed) throw new Error(`#${prArg} is not in this sweep`);
  if (number === file.fleetRepair) return reportApply(repo, number, fleetWait("reserved for scheduled Fleet repair"), out, dryRun);
  const ctx = { policy: file.policy, attempts: routed.attempts, now: new Date(), runUrl: runUrl() };
  const pilot = configuredFleetPilot(repo, process.env);
  if (routed.fleet) {
    const target = configuredFleetTarget(file.fleetTarget, pilot);
    const plan = dryRun || process.env["GITHUB_EVENT_NAME"] !== "schedule"
      ? fleetWait("Fleet triage requires a live scheduled run") : fleetApplyPlan(repo, routed, target, ctx);
    return reportApply(repo, number, plan, out, dryRun);
  }

  const { decision: initialDecision, problem } = sessionDecision(decisionPath, number);
  let decision = initialDecision;
  const live = fetchLiveState(repo, number, decision?.supersededBy);
  if (pilot && (!live.facts.authorId || live.facts.authorId === pilot.ownerId)) {
    return reportApply(repo, number, fleetWait("the live author is outside the native session route"), out, dryRun);
  }
  const plan: Plan = !live.open
    ? { verdict: "wait", overridden: "the pull request closed or merged during the session", operations: [] }
    : routed.reason === TRIAGE_REASON
      ? planTriageApply(live, routed, ctx, decision, problem, decisionPath, number)
      : planWithLiveWipGuard(live, routed, ctx, () => {
      // This callback is never entered for WIP, so a late WIP signal cannot publish evidence.
      if (decision && decisionPath) {
        decision = applyEvidence(decision, {
          dir: join(dirname(decisionPath), `evidence-${number}`),
          liveHead: live.headSha,
          open: live.open,
          dryRun,
          publish: items => publishEvidence(repo, number, items),
          preview: items => items.map(item => ({ file: item.file, caption: item.caption, url: evidenceUrl(repo, "0".repeat(40), number, item) })),
        });
      }
      // A checkout of the target verifies the session's commits and review record with Git.
      const checkout = process.env["GH_MANAGER_CHECKOUT"];
      if (checkout && decision) {
        const trunk = `origin/${live.base}`;
        live.sessionPushed = sessionPushed(checkout, routed.headSha, live.headSha, trunk);
        if (decision.usedManagerReview) live.recordProblem = managerRecordProblem(checkout, decision.body ?? live.body, live.headSha, trunk);
        else if (!live.labels.includes("agent-reviewed")) {
          live.authorRecordProblem = authorRecordProblem(checkout, decision.body ?? live.body, live.headSha, trunk);
          live.authorRecordValid = live.authorRecordProblem === undefined;
        }
      } else if (decision?.usedManagerReview) {
        live.recordProblem = "no checkout was available to validate it";
      } else if (decision && !live.labels.includes("agent-reviewed")) {
        live.authorRecordProblem = "no checkout was available to validate it";
      }
      // No decision and no result means no session ran. A started session without a decision
      // counts as an attempt. Both cases are reached only for a ready pull request.
      if (!decision && !sessionStarted(decisionPath, number)) return { verdict: "wait", overridden: "no session ran for this pull request", operations: [] };
      return decision ? planDecision(decision, live, ctx) : planNoDecision(problem, live, ctx);
    });
  return reportApply(repo, number, plan, out, dryRun);
}

function sessionDecision(path: string | undefined, number: number): { decision?: Decision; problem: string } {
  if (!path || !existsSync(path)) return { problem: "no decision file was written" };
  try {
    const decision = Decision.parse(JSON.parse(readFileSync(path, "utf8")));
    return decision.pr === number ? { decision, problem: "" } : { problem: `the decision is for #${decision.pr}` };
  } catch (error) {
    return { problem: `the decision file is invalid (${error instanceof Error ? error.message.split("\n")[0] : String(error)})` };
  }
}

function reportApply(repo: string, number: number, plan: Plan, out: string | undefined, dryRun: boolean): number {
  const outcome = carryOut(repo, number, plan, dryRun);
  console.error(`#${number} ${outcome.verdict}: ${outcome.did.join(", ") || "nothing to do"}${outcome.overridden ? ` (overridden: ${outcome.overridden})` : ""}${outcome.error ? ` — FAILED ${outcome.error}` : ""}`);
  write(out, JSON.stringify(outcome, null, 2));
  return outcome.error ? 1 : 0;
}

function fleetWait(why: string): Plan {
  return { verdict: "wait", overridden: why, operations: [] };
}

function fleetApplyPlan(repo: string, route: Routed, target: FleetTarget | undefined, ctx: Parameters<typeof planTriage>[2]): Plan {
  if (!target || !matchesFleetRoute(repo, route, target)) {
    return fleetWait("this owner session is outside the Fleet triage pilot");
  }
  const decision = loadFleetDecision(target, process.env["GH_MANAGER_FLEET_RESULT"]);
  if (!decision) return fleetWait("Fleet has no verified triage result");
  if (decision.action === "wait") return fleetWait("Fleet triage returned wait");
  const policy = fetchPolicy(repo);
  if (!policy?.enabled) return fleetWait("the live Manager policy is disabled or absent");
  const live = fetchLiveState(repo, route.number);
  if (!live.open || !matchesFleetTarget(target, live.facts, routePullRequest(live.facts, policy, ctx.now))) {
    return fleetWait("the live pull request no longer matches the Fleet triage admission");
  }
  if (fetchMarker(repo, target.pr, target.head)) return fleetWait("the live head has already spent a triage attempt");
  const checkout = process.env["GH_MANAGER_CHECKOUT"];
  if (!checkout || sessionPushed(checkout, target.head, live.headSha, `origin/${target.base}`) !== "nothing") {
    return fleetWait("the Fleet triage head could not be verified in the apply checkout");
  }
  return planTriage(decision, { ...live, sessionPushed: "nothing" }, { ...ctx, policy });
}

function matchesFleetRoute(repo: string, route: Routed, target: FleetTarget): boolean {
  return route.fleet === "triage" && target.repo === repo && target.pr === route.number && target.head === route.headSha
    && route.reason === target.route && route.route === "session" && route.attempts === 0;
}

function loadFleetDecision(target: FleetTarget, path: string | undefined): Decision | undefined {
  try {
    if (path && statSync(path).size <= 64 * 1024) return readFleetDecision(JSON.parse(readFileSync(path, "utf8")), target);
  } catch { /* missing or invalid Fleet evidence holds without applying */ }
  return undefined;
}

/**
 * A triage session's decision. No evidence is published and no review record is read: triage
 * changes nothing on the branch, and that is verified here with Git before anything is planned.
 */
export function planTriageApply(live: LiveState & { base: string }, routed: Routed, ctx: Parameters<typeof planTriage>[2], decision: Decision | undefined, problem: string, decisionPath: string | undefined, number: number): Plan {
  if (!decision && !sessionStarted(decisionPath, number)) return { verdict: "wait", overridden: "no session ran for this pull request", operations: [] };
  // Read whether the branch changed whether or not a decision was written: a session that pushed
  // and then wrote nothing must not slip past as a quiet no-decision.
  const checkout = process.env["GH_MANAGER_CHECKOUT"];
  if (checkout) live.sessionPushed = sessionPushed(checkout, routed.headSha, live.headSha, `origin/${live.base}`);
  return decision ? planTriage(decision, live, ctx) : planTriageNoDecision(problem, live, ctx);
}

/** Check the live WIP signal before any evidence publication or session fallback. */
export function planWithLiveWipGuard(live: LiveState, routed: Routed, ctx: Parameters<typeof planRoute>[2], proceed: () => Plan): Plan {
  return isWorkInProgress(live) ? planRoute({ ...routed, route: "hold" }, live, ctx) : proceed();
}

function sessionStarted(decisionPath: string | undefined, number: number): boolean {
  return Boolean(decisionPath && existsSync(join(dirname(decisionPath), `session-result-${number}.json`)));
}

export function ghManagerDigest(repoArg: string | undefined, sweepPath: string | undefined, outcomesDir: string | undefined, dryRun: boolean): number {
  const repo = assertRepository(repoArg ?? "");
  const file = readSweep(sweepPath);
  const outcomes: Outcome[] = outcomesDir && existsSync(outcomesDir)
    ? readdirSync(outcomesDir, { recursive: true }).map(String).filter(name => /(^|\/)outcome-\d+\.json$/.test(name)).map(name => JSON.parse(readFileSync(join(outcomesDir, name), "utf8")) as Outcome)
    : [];
  const markdown = renderDigest({ repo, runUrl: runUrl(), at: new Date(file.at), routed: file.routed, outcomes });
  if (dryRun) { console.log(markdown); return 0; }
  const issue = postDigest(repo, markdown);
  console.error(`Digest posted to ${repo}#${issue}.`);
  const summary = process.env["GITHUB_STEP_SUMMARY"];
  if (summary) appendFileSync(summary, `## ${repo}\n\n${markdown}\n`);
  return 0;
}

/** Preview the apply step's record check against the committed checkout and exact proposed body. */
export function ghManagerCheckRecord(base: string | undefined, bodyFile: string | undefined, cwd = process.cwd()): number {
  if (!base || !bodyFile) throw new Error("Usage: morpheus gh-manager check-record <base-ref> --body-file <file>");
  const root = git(cwd, ["rev-parse", "--show-toplevel"]);
  const head = git(root, ["rev-parse", "HEAD"]);
  const trunk = git(root, ["rev-parse", "--verify", "--end-of-options", `${base}^{commit}`]);
  const problem = managerRecordProblem(root, readFileSync(bodyFile, "utf8"), head, trunk);
  if (problem) { console.error(problem); return 1; }
  console.log(`Manager review preflight passed at ${head} against ${trunk}.`);
  return 0;
}

/**
 * Print the preview URL(s) for a commit, one per line. Exit 0 when ready, 2 while Vercel is still
 * building or has not yet described the commit, 1 when there is no preview to capture.
 */
export function ghManagerPreviewUrl(repoArg: string | undefined, prArg: string | undefined, shaArg: string | undefined): number {
  const repo = assertRepository(repoArg ?? "");
  const pr = Number(prArg);
  if (!Number.isInteger(pr) || pr <= 0) throw new Error(`"${prArg ?? ""}" is not a pull request number`);
  const sha = shaArg ?? execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim();
  if (!/^[0-9a-f]{40}$/.test(sha)) throw new Error(`"${sha}" is not a full commit SHA`);
  const preview = resolvePreview(fetchPreviewSources(repo, pr, sha));
  if (preview.kind === "ready") {
    console.error(`Preview for ${sha.slice(0, 7)} from ${preview.source === "deployment" ? "GitHub deployment records" : "Vercel's commit status and its pull request comment"}.`);
    console.log(preview.urls.join("\n"));
    return 0;
  }
  console.error(preview.reason);
  return preview.kind === "pending" ? 2 : 1;
}
