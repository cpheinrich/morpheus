// Runs as the unprivileged execution account. The fixed argv paths are
// installed by the host operator; the supervisor supplies one JSON line.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { isDeepStrictEqual } from "node:util";
import { assertManagerRoute, cleanupWorkerInputs, enrolledSandbox, fleetWorkerRoute, gatewayWorker, readWorkerConfig, reconcileWorker, recoverWorkerAdmission } from "../src/gateway-worker.mjs";
import { ArtifactCountLimitError, artifactCountFailure, maxOutputArtifacts, readArtifactFiles, readCheckpointFiles } from "../src/fleet-artifacts.mjs";
import { checkoutWorkspace, checkoutSingleProjectCredentials, credentialEnrollment } from "../src/fleet-workspace-checkout.mjs";
import { assertManagerMirror, studioCheckout } from "../src/fleet-source.mjs";
import { invocationFromWorker, notLaunched } from "../src/fleet-receipt.mjs";
import { gitEnv } from "../src/workspace.mjs";
import { inputManifest, maxInputTotal } from "../src/fleet-inputs.mjs";
import { managerDecision, managerProfile } from "../src/fleet-manager-triage.mjs";
import { assertInspectionRoute, inspectionProfile } from "../src/fleet-inspection.mjs";

const [configPath, project] = process.argv.slice(2);
const input = createInterface({ input: process.stdin, crlfDelay: Infinity });
const controller = new AbortController();
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const lines = input[Symbol.asyncIterator]();

async function checkManagerMirror(config, checkout) {
  const enrollment = config.fleetManagerTriage?.enrollment;
  if (!enrollment) return;
  if (checkout?.mirror !== enrollment.sourceMirror) throw new Error("Manager mirror differs from worker enrollment");
  await assertManagerMirror(checkout.mirror, enrollment.repo);
}

async function executionCheckout(config, source, checkout) {
  if (source.workspace) return checkoutWorkspace(config.cwd, config.fleetWorkspace, source.workspace, checkout?.attemptId, config.sandbox, true);
  if (config.fleetWorkspace) throw new Error("Workspace binding required");
  await checkManagerMirror(config, checkout);
  const cwd = source.checkout === "git"
    ? await studioCheckout(config.cwd, checkout, source.revision, true) : config.cwd;
  return { cwd };
}

async function prepare({ task, admissionId, resume, prompt, gatewayBaseUrl, checkout, inputs }) {
  const config = await readWorkerConfig(configPath);
  const { gateway } = fleetWorkerRoute(config, task.selection);
  const claude = gateway.provider === "claude";
  assertManagerRoute(config, task.source, gateway.provider, resume, inputs);
  assertInspectionRoute(config, task.source, gateway.provider, resume, inputs);
  if (task.source.project !== project || gatewayBaseUrl?.replace(/\/+$/, "") !== gateway.baseUrl ||
      (claude && !checkout) ||
      !uuid.test(admissionId) || !await enrolledSandbox(config, task.source))
    throw new Error("Studio project or gateway model does not match this enrollment");
  const { cwd, paths } = await executionCheckout(config, task.source, checkout);
  const git = (path, ...args) => execFileSync("git", ["-C", path, ...args], { env: gitEnv(), encoding: "utf8", timeout: 5000 }).trim();
  // Preparation creates the checkouts; reopening them does not imply continuation.
  // Every repository must still be clean immediately before its first invocation.
  if (task.source.revision !== git(cwd, "rev-parse", "HEAD") ||
      (!resume && Object.values(paths ?? { primary: cwd }).some(path => git(path, "status", "--porcelain"))))
    throw new Error("Studio checkout does not match this admission");
  if (config.fleetManagerTriage) return { handoff: prompt, checkout: cwd, claudeGateway: gateway.baseUrl };
  if (config.fleetInspection) return { checkout: cwd, inspection: true,
    handoff: `${prompt}\n\nInspect the exact admitted Git SHA ${task.source.revision} using the read-only Codebase Memory and pinned Morpheus Context tools. Report relevant paths and coverage gaps in the structured summary. Return findings as text.` };
  return prepareArtifacts(config, { cwd, paths, checkout, prompt, admissionId, claude, gateway });
}

async function prepareArtifacts(config, { cwd, paths, checkout, prompt, admissionId, claude, gateway }) {
  const outputDir = join(cwd, `.factory-artifacts-${admissionId}`);
  await mkdir(outputDir, { mode: 0o700 });
  const handoff = `${prompt}${paths ? `\n\nAuthorized workspace checkouts: ${JSON.stringify(paths)}. Comparison refs are pinned in each checkout. Use morpheus credentials run -- <trusted-command> only for declared companions; keep all repositories on their normal review, CI and release path.` : ""}\n\nFor output artifacts, write files directly in ${outputDir}. Include each file in the final evidence array as artifact:<filename>. Use flat filenames and select at most ${maxOutputArtifacts} files, including the primary deliverable and any required handoff. Use any remaining slots for optional evidence. Each file must be at most 8 MiB. Before a long operation, atomically write checkpoint.json there as a JSON array of at most ${maxOutputArtifacts} completed artifact filenames to return if the invocation reaches its deadline. The checkpoint manifest itself does not belong in that array.`;
  return { outputDir, handoff, checkout: checkout ? cwd : undefined, claudeGateway: claude ? gateway.baseUrl : undefined,
    credentialEnrollment: credentialEnrollment(config) };
}

async function emitArtifacts(outputDir, result, deadline) {
  if (controller.signal.aborted || (!deadline && result.outcome !== "completed")) return null;
  try {
    const files = deadline ? readCheckpointFiles(outputDir)
      : readArtifactFiles(outputDir, result.evidence.filter((item) => item.startsWith("artifact:")).map((item) => item.slice(9)));
    for await (const file of files)
      console.log(JSON.stringify({ artifact: { ...file, bytes: file.bytes.toString("base64") } }));
    return null;
  } catch (error) {
    return error instanceof ArtifactCountLimitError ? artifactCountFailure : "Studio could not read the declared artifacts.";
  }
}

async function execute(job) {
  let prepared;
  try { prepared = await prepare(job); }
  catch {
    const invocation = uuid.test(job.admissionId) ? notLaunched(job.admissionId) : undefined;
    return { terminationVerified: true, invocation, diagnosticCode: "checkout_failed", result: { outcome: "failed", summary: "Studio checkout or model failed the pilot admission check." } };
  }
  const { outputDir, handoff } = prepared;
  const { resume, admissionId } = job;
  if (JSON.stringify(job.binding?.workspace) !== JSON.stringify(job.task.source.workspace) ||
      (job.checkout && job.binding?.attemptId !== job.checkout.attemptId))
    return { terminationVerified: true, invocation: notLaunched(admissionId), diagnosticCode: "workspace_policy_mismatch", result: { outcome: "failed" } };
  const binding = { ...job.binding,
    ...(prepared.claudeGateway || prepared.credentialEnrollment || prepared.inspection ? { source: job.task.source } : {}),
    ...(prepared.claudeGateway ? { gatewayBaseUrl: prepared.claudeGateway } : {}),
    ...(prepared.credentialEnrollment ? { credentialEnrollment: prepared.credentialEnrollment } : {}) };
  const inputs = job.inputs;
  if (inputs) binding.inputManifest = createHash("sha256").update(JSON.stringify(inputs.manifest)).digest("hex");
  const outcome = await gatewayWorker(configPath, handoff, resume, admissionId, controller.signal, prepared.checkout, binding, job.task.selection, inputs);
  return publishInvocation(outputDir, outcome);
}

function artifactFailure(summary) {
  return { diagnosticCode: "executor_invocation_failed", result: { outcome: "failed", summary } };
}

async function publishInvocation(outputDir, outcome) {
  const invocation = invocationFromWorker(outcome);
  if (outcome.binding?.profile === managerProfile) return scopedResult(outcome, invocation);
  const deadline = outcome.diagnosticCode === "deadline_reached";
  const result = deadline ? { outcome: "failed" } : outcome.result;
  if (outcome.binding?.profile === inspectionProfile && !deadline && result)
    return { terminationVerified: outcome.terminationVerified, sessionId: outcome.sessionId, invocation,
      result: { ...result, evidence: [] } };
  const artifactError = outcome.terminationVerified && outputDir ? await emitArtifacts(outputDir, result, deadline) : null;
  if (!deadline && artifactError)
    return { terminationVerified: true, invocation, ...artifactFailure(artifactError) };
  return { terminationVerified: outcome.terminationVerified, sessionId: outcome.sessionId, invocation, result,
    ...(deadline ? { diagnosticCode: outcome.diagnosticCode } : {}) };
}

function scopedResult(outcome, invocation) {
  const proof = { terminationVerified: outcome.terminationVerified, invocation, sessionId: outcome.sessionId };
  const decision = invocation?.launch === "session" && outcome.result?.outcome === "completed" &&
    !controller.signal.aborted && managerDecision(outcome.result.summary, outcome.binding.fleet.source.revision,
      outcome.binding.managerPr ?? outcome.binding.fleet.source.pr);
  if (!decision) return { ...proof, result: { outcome: "failed", summary: "Manager triage produced no verified decision." } };
  const name = "decision.json";
  console.log(JSON.stringify({ artifact: { name, type: "application/json", bytes: Buffer.from(decision).toString("base64") } }));
  return { ...proof, result: { outcome: "completed", summary: "Manager triage returned a decision.", evidence: [`artifact:${name}`] } };
}

function admissionEnvelope(value) {
  const size = value ? Buffer.byteLength(value) : 0;
  if (!size || size > Math.ceil(maxInputTotal / 3) * 4 + 512 * 1024) return null;
  try {
    const job = JSON.parse(value);
    return size <= 512 * 1024 || job.op === "execute-with-inputs" ? job : null;
  }
  catch { return null; }
}

async function recover(job) {
  const prior = await recoverWorkerAdmission(configPath, job.admissionId, job.binding);
  const binding = prior.binding?.fleet;
  const sameAttempt = uuid.test(binding?.taskId) && uuid.test(binding?.attemptId)
    && binding.taskId === job.binding?.taskId && binding.attemptId === job.binding?.attemptId
    && JSON.stringify(binding.workspace) === JSON.stringify(job.binding?.workspace);
  if (binding && !sameAttempt) return { terminationVerified: false };
  // The same retained Fleet attempt can request the operator's fresh census.
  // It cannot signal a process or prove a different or still-live admission.
  const observed = sameAttempt && !prior.terminationVerified ? await reconcileWorker(job.admissionId) : prior;
  const proof = { terminationVerified: observed.terminationVerified, admissionId: observed.admissionId,
    invocation: sameAttempt ? invocationFromWorker(observed) : undefined };
  if (proof.invocation?.launch !== "session" || observed.result?.outcome !== "completed" || job.recovery?.source?.project !== project)
    return proof;
  return recoverCompleted(job, observed, proof).catch(() => proof);
}

async function recoverCompleted(job, observed, proof) {
  const { source, checkout } = job.recovery;
  const fleet = observed.binding.fleet;
  const admitted = fleet?.source;
  if (admitted && !isDeepStrictEqual(source, admitted)) return proof;
  const config = await readWorkerConfig(configPath);
  if (credentialEnrollment(config) !== fleet?.credentialEnrollment) return proof;
  assertManagerRoute(config, source, observed.binding.gateway?.provider);
  if (observed.binding?.profile === managerProfile) {
    if (!config.fleetManagerTriage || (source.profile === managerProfile && observed.binding.managerPr !== source.pr)) return proof;
    await checkManagerMirror(config, checkout);
    return { ...proof, ...scopedResult(observed, proof.invocation) };
  }
  if (config.fleetManagerTriage) return proof;
  const { cwd } = await executionCheckout(config, source, checkout);
  if (observed.binding.cwd !== cwd) return proof;
  if (observed.binding.profile === inspectionProfile) {
    assertInspectionRoute(config, source, "codex");
    return { ...proof, result: { ...observed.result, evidence: [] } };
  }
  if (config.fleetCredentials) await checkoutSingleProjectCredentials(cwd, source, config.fleetCredentials, true);
  const artifactError = await emitArtifacts(join(cwd, `.factory-artifacts-${job.admissionId}`), observed.result, false);
  if (artifactError === artifactCountFailure) return { ...proof, ...artifactFailure(artifactError) };
  return artifactError ? proof : { ...proof, result: observed.result };
}

async function dispatch(value) {
  const job = admissionEnvelope(value);
  if (!job) return { terminationVerified: true, result: { outcome: "failed", summary: "Invalid Studio admission envelope." } };
  if (job.op === "prepare") {
    if (job.source?.project !== project || job.source?.checkout !== "git") return { prepared: false };
    const config = await readWorkerConfig(configPath);
    assertManagerRoute(config, job.source, "claude");
    assertInspectionRoute(config, job.source, "codex");
    if (job.source.workspace)
      await checkoutWorkspace(config.cwd, config.fleetWorkspace, job.source.workspace, job.checkout?.attemptId, config.sandbox);
    else {
      if (config.fleetWorkspace) return { prepared: false };
      await checkManagerMirror(config, job.checkout);
      if (config.fleetManagerTriage?.enrollment && job.checkout?.comparisonRef !== "refs/remotes/origin/main")
        return { prepared: false };
      await studioCheckout(config.cwd, job.checkout, job.source.revision);
    }
    return { prepared: true };
  }
  if (job.op === "recover") return recover(job);
  if (job.op === "cleanup-inputs") return { removed: await cleanupWorkerInputs(configPath, job.admissionId, job.binding) };
  if (job.op === "execute-with-inputs") {
    const manifest = inputManifest.parse(job.inputTask?.inputs);
    return execute({ ...job, task: job.inputTask, inputs: { manifest, bytes: job.inputFiles } });
  }
  return execute(job);
}

try {
  const { value } = await lines.next();
  void lines.next().then(() => controller.abort(), () => controller.abort());
  console.log(JSON.stringify({ outcome: await dispatch(value) }));
} catch {
  console.log(JSON.stringify({ outcome: { terminationVerified: false, result: { outcome: "failed", summary: "Studio executor could not prove completion." } } }));
} finally {
  input.close();
  process.stdin.destroy();
}
