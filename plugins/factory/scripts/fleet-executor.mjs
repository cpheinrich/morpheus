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
import { implementationProfile, repairPatchName, repairPatchType, repairReviewName, repairReviewType,
  reviewProfile } from "../src/fleet-manager-repair.mjs";
import { assertRepairCheckout, assertRepairRoute, assertReviewInvocation, repairComparisonRef, reviewArtifact, reviewPacket,
  validateRepairPatch } from "../src/fleet-repair-worker.mjs";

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

function repairCheckoutBinding(enrollment, source, checkout) {
  if (checkout?.mirror !== enrollment.sourceMirror || checkout.comparisonRef !== repairComparisonRef ||
      checkout.comparisonRevision !== source.baseSha)
    throw new Error("Manager repair checkout pins differ from enrollment");
}

async function executionCheckout(config, source, checkout) {
  if (source.workspace) return checkoutWorkspace(config.cwd, config.fleetWorkspace, source.workspace, checkout?.attemptId, config.sandbox, true);
  if (config.fleetWorkspace) throw new Error("Workspace binding required");
  await checkManagerMirror(config, checkout);
  const repair = config.fleetManagerRepair?.enrollment;
  if (repair) repairCheckoutBinding(repair, source, checkout);
  const cwd = source.checkout === "git"
    ? await studioCheckout(config.cwd, checkout, source.revision, true) : config.cwd;
  if (repair) await assertRepairCheckout(cwd, repair, source);
  return { cwd };
}

async function prepare({ task, admissionId, resume, prompt, gatewayBaseUrl, checkout, inputs, binding }) {
  const config = await readWorkerConfig(configPath);
  const { gateway } = fleetWorkerRoute(config, task.selection);
  const claude = gateway.provider === "claude";
  assertManagerRoute(config, task.source, gateway.provider, resume, inputs);
  assertInspectionRoute(config, task.source, gateway.provider, resume, inputs);
  const enrollment = config.fleetManagerRepair?.enrollment;
  assertPacketAdmission(enrollment, task, resume, inputs, binding, admissionId);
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
  if (config.fleetManagerTriage || config.fleetManagerRepair) return {
    handoff: prompt, checkout: cwd, claudeGateway: gateway.baseUrl,
    ...(config.fleetManagerRepair && { repairTask: task }),
  };
  if (config.fleetInspection) return { checkout: cwd, inspection: true,
    handoff: `${prompt}\n\nInspect the exact admitted Git SHA ${task.source.revision} using the read-only Codebase Memory and pinned Morpheus Context tools. Report relevant paths and coverage gaps in the structured summary. Return findings as text.` };
  return prepareArtifacts(config, { cwd, paths, checkout, prompt, admissionId, claude, gateway });
}

function assertPacketAdmission(enrollment, task, resume, inputs, binding, admissionId) {
  const admitted = assertRepairRoute(enrollment, task, resume, inputs);
  if (enrollment?.profile !== reviewProfile) return;
  if (!inputs || task.id !== binding?.taskId || task.attempt.id !== binding?.attemptId)
    throw new Error("Manager review requires the exact bound attempt and inputs");
  assertReviewInvocation(admitted, binding, admissionId);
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
    ...(prepared.repairTask && { repairTask: prepared.repairTask }),
    ...(prepared.credentialEnrollment ? { credentialEnrollment: prepared.credentialEnrollment } : {}) };
  const inputs = job.inputs;
  if (inputs) binding.inputManifest = createHash("sha256").update(JSON.stringify(inputs.manifest)).digest("hex");
  const outcome = await gatewayWorker(configPath, handoff, resume, admissionId, controller.signal, prepared.checkout, binding, job.task.selection, inputs);
  if (prepared.repairTask?.source.profile === reviewProfile) return reviewResult(job, prepared.checkout, binding, outcome);
  return publishInvocation(outputDir, outcome);
}

function artifactFailure(summary) {
  return { diagnosticCode: "executor_invocation_failed", result: { outcome: "failed", summary } };
}

async function publishInvocation(outputDir, outcome) {
  const invocation = invocationFromWorker(outcome);
  if (outcome.binding?.profile === managerProfile) return scopedResult(outcome, invocation);
  if (outcome.binding?.profile === implementationProfile) return repairResult(outcome, invocation);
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

async function repairResult(outcome, invocation) {
  const proof = { terminationVerified: outcome.terminationVerified, invocation, sessionId: outcome.sessionId };
  if (invocation?.launch === "session" && invocation.profile === implementationProfile &&
      outcome.result?.outcome === "completed" && !controller.signal.aborted) {
    if (outcome.result.summary === "")
      return { ...proof, result: { outcome: "failed", summary: "Manager repair found no supported repair." } };
    const patch = await verifiedRepairPatch(outcome.binding, outcome.result.summary).catch(() => null);
    if (patch && !controller.signal.aborted) {
      console.log(JSON.stringify({ artifact: { name: repairPatchName, type: repairPatchType, bytes: Buffer.from(patch).toString("base64") } }));
      return { ...proof, result: { outcome: "completed", summary: "Manager repair returned a validated patch.", evidence: [`artifact:${repairPatchName}`] } };
    }
  }
  return { ...proof, result: { outcome: "failed", summary: "Manager repair produced no verified patch." } };
}

async function reviewResult(job, checkout, fleet, outcome) {
  const invocation = invocationFromWorker(outcome);
  const proof = { terminationVerified: outcome.terminationVerified, invocation, sessionId: outcome.sessionId };
  const artifact = reviewArtifact(job.task, job.admissionId, { ...outcome, invocation }, controller.signal);
  if (artifact && isDeepStrictEqual(outcome.binding?.fleet, fleet) && outcome.binding.cwd === checkout &&
      await verifyReviewAfterTurn(job, checkout, outcome.binding).catch(() => false) && !controller.signal.aborted) {
    console.log(JSON.stringify({ artifact: { name: repairReviewName, type: repairReviewType, bytes: Buffer.from(artifact).toString("base64") } }));
    return { ...proof, result: { outcome: "completed", summary: "Manager review cleared the verified repair.", evidence: [`artifact:${repairReviewName}`] } };
  }
  return { ...proof, result: { outcome: "failed", summary: "Manager review did not clear the verified repair." } };
}

async function verifyReviewAfterTurn(job, checkout, binding) {
  const config = await readWorkerConfig(configPath);
  const repair = config.fleetManagerRepair;
  const { gateway } = fleetWorkerRoute(config, job.task.selection);
  if (!isDeepStrictEqual(gateway, binding.gateway) || repair?.enrollment.project !== project) return false;
  await reviewPacket(checkout, repair.enrollment, job.task, job.inputs, repair.buildReview);
  return true;
}

async function verifiedRepairPatch(binding, rawPatch) {
  const { cwd, fleet: { source, repairTask } } = binding;
  const config = await readWorkerConfig(configPath);
  const enrollment = config.fleetManagerRepair?.enrollment;
  assertRepairRoute(enrollment, repairTask);
  const { gateway } = fleetWorkerRoute(config, repairTask.selection);
  if (enrollment.project !== project || !isDeepStrictEqual(source, repairTask.source) ||
      !isDeepStrictEqual(gateway, binding.gateway)) return;
  await assertRepairCheckout(cwd, enrollment, source);
  return validateRepairPatch(cwd, source, rawPatch);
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
  const repair = config.fleetManagerRepair?.enrollment;
  assertRepairRoute(repair, job.recovery.task ?? { source });
  if (repair) return recoverRepair(config, job, observed, proof);
  if (observed.binding?.profile === managerProfile) {
    return recoverManager(config, checkout, source, observed, proof);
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

async function recoverManager(config, checkout, source, observed, proof) {
  if (!config.fleetManagerTriage || (source.profile === managerProfile && observed.binding.managerPr !== source.pr)) return proof;
  await checkManagerMirror(config, checkout);
  return { ...proof, ...scopedResult(observed, proof.invocation) };
}

async function recoverRepair(config, job, observed, proof) {
  const { source, checkout, task } = job.recovery;
  const { binding } = observed;
  if (binding.profile !== implementationProfile || checkout?.attemptId !== job.binding.attemptId ||
      !isDeepStrictEqual(task, binding.fleet.repairTask)) return proof;
  const { gateway } = fleetWorkerRoute(config, task.selection);
  if (!isDeepStrictEqual(binding.gateway, gateway)) return proof;
  const { cwd } = await executionCheckout(config, source, checkout);
  if (binding.cwd !== cwd) return proof;
  return { ...proof, ...await repairResult(observed, proof.invocation) };
}

async function qualifyRepair(job) {
  const config = await readWorkerConfig(configPath);
  const enrollment = config.fleetManagerRepair?.enrollment;
  if (enrollment?.project !== project || !isDeepStrictEqual(enrollment, job.enrollment) ||
      config.fleetClaude.gateway.baseUrl !== job.gatewayBaseUrl?.replace(/\/+$/, "")) return { qualified: false };
  await assertManagerMirror(enrollment.sourceMirror, enrollment.approval.target.repo);
  return { qualified: true };
}

async function prepareCheckout(job) {
  if (job.source?.project !== project || job.source?.checkout !== "git") return { prepared: false };
  const config = await readWorkerConfig(configPath);
  assertManagerRoute(config, job.source, "claude");
  assertInspectionRoute(config, job.source, "codex");
  const repair = config.fleetManagerRepair?.enrollment;
  assertRepairRoute(repair, job.task ?? { source: job.source });
  if (repair) {
    if (!isDeepStrictEqual(job.task.source, job.source)) return { prepared: false };
    fleetWorkerRoute(config, job.task.selection);
    repairCheckoutBinding(repair, job.source, job.checkout);
    await assertManagerMirror(repair.sourceMirror, job.source.repo);
  }
  if (job.source.workspace)
    await checkoutWorkspace(config.cwd, config.fleetWorkspace, job.source.workspace, job.checkout?.attemptId, config.sandbox);
  else {
    if (config.fleetWorkspace) return { prepared: false };
    await checkManagerMirror(config, job.checkout);
    if (config.fleetManagerTriage?.enrollment && job.checkout?.comparisonRef !== "refs/remotes/origin/main")
      return { prepared: false };
    const cwd = await studioCheckout(config.cwd, job.checkout, job.source.revision);
    if (repair) await assertRepairCheckout(cwd, repair, job.source);
  }
  return { prepared: true };
}

async function dispatch(value) {
  const job = admissionEnvelope(value);
  if (!job) return { terminationVerified: true, result: { outcome: "failed", summary: "Invalid Studio admission envelope." } };
  if (job.op === "qualify-repair") return qualifyRepair(job);
  if (job.op === "prepare") return prepareCheckout(job);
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
