import { spawn } from "node:child_process";
import { invocationReceipt, notLaunched } from "./fleet-receipt.mjs";
import { enrolledWorkspace } from "./fleet-workspace-checkout.mjs";
import { fetchRepairRevision, fetchWorkspaceRevision, fetchStudioRevision } from "./fleet-source.mjs";
import { realpathSync, statSync } from "node:fs";
import { once } from "node:events";
import { isAbsolute } from "node:path";
import { createInterface } from "node:readline";
import { downloadTaskInputs } from "./fleet-inputs.mjs";
import { managerProfile } from "./fleet-manager-triage.mjs";
import { clearReviewJson, repairPatchName, repairPatchType, repairReviewName, repairReviewType, reviewProfile,
  independentRepairInvocation } from "./fleet-manager-repair.mjs";
import { assertRepairRoute, repairComparisonRef, repairWorkerConfig } from "./fleet-repair-worker.mjs";

const maxLine = 12 * 1024 * 1024;
const noLaunch = (admissionId) => ({ terminationVerified: true, invocation: notLaunched(admissionId), result: { outcome: "failed", summary: "Studio did not start the worker." } });

function validExecution(config) {
  return /^[a-z_][a-z0-9_-]*$/.test(config.account) && config.account !== "root" &&
    [config.node, config.script, config.workerConfig].every((path) => typeof path === "string" && isAbsolute(path)) &&
    /^[a-zA-Z0-9_-]{1,128}$/.test(config.project) &&
    (config.sourceMirror === undefined || isAbsolute(config.sourceMirror));
}

async function readExecution(stdout, stop) {
  const lines = createInterface({ input: stdout, crlfDelay: Infinity });
  let outcome;
  const artifacts = [];
  let invalid = false;
  for await (const line of lines) {
    try {
      if (line.length > maxLine) throw new Error("Oversized Studio output");
      const value = JSON.parse(line);
      if (value.outcome && !outcome) outcome = value.outcome;
      else if (value.artifact && artifacts.length < 8) artifacts.push(value.artifact);
      else throw new Error("Unexpected Studio output");
    } catch {
      invalid = true;
      stop();
    }
  }
  return { outcome, artifacts, invalid };
}

async function publish(call, output, task, signal, canPublish = () => true, admissionId) {
  const { artifacts, outcome } = output;
  const permitted = () => !signal.aborted && canPublish();
  if (task.repairWorker && !validRepairOutput(output, task, admissionId, permitted)) {
    if (!artifacts.length && outcome.result?.outcome === "failed") return outcome;
    return { ...outcome, result: { outcome: "failed", summary: "Studio did not receive a verified Manager repair result." } };
  }
  const deadline = outcome.diagnosticCode === "deadline_reached";
  if (!permitted() || !artifacts.length || (outcome.result?.outcome !== "completed" && !deadline)) return outcome;
  const names = [];
  try {
    for (const file of artifacts) {
      if (!permitted()) return outcome;
      const result = await call("upload", { ...file, taskId: task.id, attemptId: task.attempt.id });
      names.push(result.name);
    }
  } catch {
    if (deadline) return { ...outcome, result: { ...outcome.result, artifacts: names } };
    return { ...outcome, result: { outcome: "failed", summary: "Studio could not publish the declared artifacts." } };
  }
  return { ...outcome, result: { ...outcome.result, artifacts: names } };
}

function validRepairOutput({ artifacts, outcome }, task, admissionId, permitted) {
  const { terminationVerified, invocation, diagnosticCode, result } = outcome;
  const proof = invocationReceipt.safeParse(invocation).data;
  if (!permitted() || terminationVerified !== true || diagnosticCode || proof?.launch !== "session" ||
      proof.admissionId !== admissionId || proof.profile !== task.source.profile ||
      result?.outcome !== "completed" || artifacts.length !== 1) return false;
  const [file] = artifacts;
  if (proof.profile !== reviewProfile) return file.name === repairPatchName && file.type === repairPatchType;
  const expected = Buffer.from(clearReviewJson(task.brief.messageId)).toString("base64");
  return proof.sessionId === outcome.sessionId && file.name === repairReviewName && file.type === repairReviewType &&
    file.bytes === expected && independentRepairInvocation(task, { invocation: proof, attemptId: task.attempt.id });
}

function startExecutor(config) {
  return spawn("/usr/bin/sudo", [
    "-n", "-H", "-u", config.account, "--", config.node, config.script, config.workerConfig, config.project,
  ], {
    env: { PATH: "/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin", LANG: "en_US.UTF-8" },
    stdio: ["pipe", "pipe", "ignore"],
  });
}

async function invoke(config, input, signal) {
  let child;
  try { child = startExecutor(config); }
  catch { return null; }
  child.stdin.on("error", () => {});
  const exited = once(child, "close").catch(() => [-1]);
  const stop = () => { if (!child.stdin.writableEnded) child.stdin.end("stop\n"); };
  child.stdin.write(JSON.stringify(input) + "\n");
  signal?.addEventListener("abort", stop, { once: true });
  if (signal?.aborted) stop();
  try {
    const [[code], output] = await Promise.all([exited, readExecution(child.stdout, stop)]);
    if (code === 0 && !output.invalid) return output;
    return null;
  } finally {
    signal?.removeEventListener("abort", stop);
    child.stdin.destroy();
  }
}

function sourceBinding(config, task) {
  if (task.source.project !== config.project || !config.sourceMirror) throw new Error("Source is not enrolled");
  return { mirror: config.sourceMirror, attemptId: task.attempt.id };
}

function attemptBinding(task) {
  return { taskId: task.id, attemptId: task.attempt.id, ...(task.source.workspace ? { workspace: task.source.workspace } : {}) };
}

function checkoutFor(config, task) {
  if (task.source.workspace) return { attemptId: task.attempt.id };
  if (task.source.checkout !== "git") return;
  const checkout = sourceBinding(config, task);
  if (config.fleetManagerRepair)
    Object.assign(checkout, { comparisonRef: repairComparisonRef, comparisonRevision: task.source.baseSha });
  return checkout;
}

function taskMetadata(task) {
  const { source, selection, repairWorker, brief, answerId, questionId, inputs } = task;
  return { source, selection, ...(repairWorker && { repairWorker, brief, answerId, questionId, inputs }),
    ...(source.profile === reviewProfile && { id: task.id, contextId: task.contextId, attempt: { id: task.attempt.id } }) };
}

async function executionInput(config, call, { task, admissionId, resume, prompt, signal }) {
  const metadata = taskMetadata(task);
  const common = { admissionId, resume, prompt, binding: attemptBinding(task),
    gatewayBaseUrl: task.selection.provider === "claude" ? config.claudeGatewayBaseUrl : config.gatewayBaseUrl,
    checkout: checkoutFor(config, task) };
  if (!task.inputs?.length) return { ...common, task: metadata };
  const inputFiles = await downloadTaskInputs(call, task, signal);
  return { ...common, op: "execute-with-inputs", inputTask: { ...metadata, inputs: task.inputs }, inputFiles };
}

export function createStudioExecutor(config, call, checkQuota) {
  if (!validExecution(config)) throw new Error("Invalid Studio execution configuration");
  const repair = config.fleetManagerRepair && repairWorkerConfig.parse(config.fleetManagerRepair);
  if (repair && (repair.project !== config.project || repair.sourceMirror !== config.sourceMirror ||
      config.fleetWorkspace || !config.claudeGatewayBaseUrl))
    throw new Error("Invalid Studio repair execution configuration");
  return {
    async qualifyRepair(uid) {
      if (!repair) return;
      if (uid !== repair.worker.uid) throw new Error("Studio repair worker principal differs from enrollment");
      const output = await invoke(config, { op: "qualify-repair", enrollment: repair, gatewayBaseUrl: config.claudeGatewayBaseUrl },
        AbortSignal.timeout(5000));
      if (output?.outcome?.qualified !== true) throw new Error("Studio repair worker qualification failed");
      return repair.profile;
    },
    async prepare(task, signal) {
      if (signal.aborted) return false;
      let checkout;
      try {
        assertRepairRoute(repair, task);
        if (repair) {
          checkout = checkoutFor(config, task);
          await fetchRepairRevision(checkout.mirror, task.source);
        } else if (task.source.workspace) {
          const { workspace, config: host } = enrolledWorkspace(config.fleetWorkspace, task.source.workspace, config.fleetWorkspace?.policy.sandbox);
          checkout = { attemptId: task.attempt.id };
          for (const repo of workspace.repositories) {
            if (signal.aborted) return false;
            await fetchWorkspaceRevision(host.mirrors[repo.project], repo);
          }
        } else {
          if (config.fleetWorkspace) throw new Error("Workspace binding required");
          checkout = sourceBinding(config, task);
          const manager = task.source.profile === managerProfile ? task.source : undefined;
          Object.assign(checkout, await fetchStudioRevision(checkout.mirror, task.source.revision, manager));
        }
      } catch { return { prepared: false, diagnosticCode: "source_fetch_failed" }; }
      // The journal remains in preparation during this quota check and local
      // checkout. Interrupted preparation cannot have launched a provider.
      if (task.selection?.provider === "claude") {
        try { await checkQuota(task.selection); }
        catch { return { quotaHeld: true }; }
      }
      if (signal.aborted) return false;
      const output = await invoke(config, { op: "prepare", source: task.source, checkout,
        ...(repair && { task: taskMetadata(task) }) }, signal);
      return output?.outcome?.prepared === true ? true : { prepared: false, diagnosticCode: output ? "checkout_failed" : "executor_invocation_failed" };
    },
    async execute(args) {
      const { task, admissionId, signal } = args;
      if (signal.aborted) return noLaunch(admissionId);
      try {
        if (task.selection.provider !== "claude") await checkQuota(task.selection);
      } catch {
        return { terminationVerified: true, invocation: notLaunched(admissionId), result: { outcome: "failed", summary: "Studio gateway quota is unavailable or above the Factory limit." } };
      }
      if (signal.aborted) return noLaunch(admissionId);
      if (task.source.workspace) {
        try { enrolledWorkspace(config.fleetWorkspace, task.source.workspace, config.fleetWorkspace?.policy.sandbox); }
        catch { return { ...noLaunch(admissionId), diagnosticCode: "workspace_policy_mismatch" }; }
      } else if (config.fleetWorkspace) return { ...noLaunch(admissionId), diagnosticCode: "workspace_policy_mismatch" };
      let input;
      try {
        assertRepairRoute(repair, task, args.resume);
        input = await executionInput(config, call, args);
      }
      catch { return { ...noLaunch(admissionId), result: { outcome: "failed", summary: "Studio could not verify private task inputs or source binding." } }; }
      if (signal.aborted) return noLaunch(admissionId);
      const output = await invoke(config, input, signal);
      if (!output) return { terminationVerified: false, diagnosticCode: "executor_invocation_failed" };
      if (output.outcome?.terminationVerified !== true) return { terminationVerified: false };
      return publish(call, output, task, signal, undefined, admissionId);
    },
    async cleanupInputs({ admissionId, ...binding }) {
      const output = await invoke(config, { op: "cleanup-inputs", admissionId, binding });
      return output?.outcome?.removed === true;
    },
    async recover(admissionId, task, restore) {
      let recovery;
      if (restore?.canPublish() && task.source.profile !== reviewProfile) {
        try {
          assertRepairRoute(repair, task);
          recovery = { source: task.source, checkout: checkoutFor(config, task),
            ...(repair && { task: taskMetadata(task) }) };
        } catch { /* Without a matching enrollment only cleanup can be recovered. */ }
      }
      const output = await invoke(config, { op: "recover", admissionId, binding: attemptBinding(task), recovery }, recovery ? restore.signal : undefined);
      const outcome = output?.outcome;
      if (outcome?.admissionId !== admissionId || outcome.terminationVerified !== true) return false;
      return recovery && restore.canPublish() && outcome.invocation?.launch === "session"
        ? publish(call, output, task, restore.signal, restore.canPublish, admissionId) : outcome;
    },
  };
}


function mirrorIdentity(path) {
  const { dev, ino } = statSync(path, { bigint: true });
  return `${dev}:${ino}`;
}

function additionalRoute(primary, fields, project) {
  const { account, sourceMirror, workerConfig, fleetWorkspace } = fields ?? {};
  const route = { ...primary, account, sourceMirror, workerConfig, project };
  delete route.fleetWorkspace;
  delete route.fleetManagerRepair;
  if (fleetWorkspace) route.fleetWorkspace = fleetWorkspace;
  return route;
}

export function createStudioExecutors(config, call, checkQuota, create = createStudioExecutor) {
  const { additionalGitProjects = {}, ...primary } = config;
  assertAdditionalRoutes(primary, additionalGitProjects);
  const fallback = create(primary, call, checkQuota);
  const git = additionalExecutors(primary, additionalGitProjects, route => create(route, call, checkQuota));
  const select = ({ source } = {}) => {
    if (source?.project === primary.project) return fallback;
    if (source?.checkout === "git") return git.get(source.project);
  };

  return {
    async qualifyRepair(uid) {
      return fallback.qualifyRepair?.(uid);
    },
    async prepare(task, signal) {
      return select(task)?.prepare(task, signal) ?? false;
    },
    async execute(input) {
      return select(input.task)?.execute(input) ?? noLaunch(input.admissionId);
    },
    async recover(admissionId, task, restore) {
      return select(task)?.recover(admissionId, task, restore) ?? false;
    },
    async cleanupInputs(admissionId, binding, source) {
      return select({ source })?.cleanupInputs({ admissionId, ...binding }) ?? false;
    },
  };
}

function assertAdditionalRoutes(primary, additionalGitProjects) {
  if (!additionalGitProjects || Object.getPrototypeOf(additionalGitProjects) !== Object.prototype)
    throw new Error("Invalid additional Studio Git projects");
  if (primary.fleetManagerRepair && Object.keys(additionalGitProjects).length)
    throw new Error("Manager repair requires a dedicated Studio route");
}

function additionalExecutors(primary, additionalGitProjects, create) {
  const git = new Map();
  const accounts = new Set([primary.account]);
  const mirrors = new Set();
  if (primary.sourceMirror && Object.keys(additionalGitProjects).length)
    mirrors.add(mirrorIdentity(primary.sourceMirror));
  for (const [project, fields] of Object.entries(additionalGitProjects)) {
    const route = additionalRoute(primary, fields, project);
    const { account, sourceMirror } = route;
    if (project === primary.project || typeof account !== "string" || accounts.has(account) ||
        typeof sourceMirror !== "string" || !validExecution(route))
      throw new Error("Invalid or duplicate additional Studio Git route");
    const canonical = realpathSync(sourceMirror);
    const identity = mirrorIdentity(canonical);
    if (mirrors.has(identity)) throw new Error("Duplicate Studio Git mirror");
    git.set(project, create({ ...route, sourceMirror: canonical }));
    accounts.add(account);
    mirrors.add(identity);
  }
  return git;
}
