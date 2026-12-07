import { createHash, randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { z } from "zod";
import { fleetModel, fleetProvider, workerSpeed } from "./config.mjs";
import { claimTask, fleetQueueReason, freshHeartbeat, leaseMs, renewAttempt, requeueUnstartedTask, settleAttempt } from "./fleet-claims.mjs";
import { answerQuestion, askQuestion, cancelTask, claudeQueueKey, inputQueueKey, reserveSubmission, submitTask } from "./fleet-mailbox.mjs";
import { fleetDiagnostic, invocationReceipt, receiptPath } from "./fleet-receipt.mjs";
import { workspaceIntent, workspaceLaunch } from "./fleet-workspace.mjs";
import { dashboardMetadata, reportedPullRequests } from "./fleet-display.mjs";
import { readFleetWork } from "./fleet-work.mjs";
import { fleetReadiness } from "./fleet-readiness.mjs";
import { hasClaudeHeadroom, quotaObservation } from "./fleet-quota.mjs";
import { assertInputBytes, inputManifest, inputName, inputUploadFields, uploadInput, validateStoredInputs } from "./fleet-inputs.mjs";
import { managerProject, managerProfile, managerRequest } from "./fleet-manager-triage.mjs";
import { inspectionProfile } from "./fleet-inspection.mjs";
import { clearReviewJson, implementationProfile, independentRepairInvocation, repairBrief, repairPatchName, repairProfile,
  repairReviewName, repairReviewType, repairSource, repairSubmission, repairWorker, reviewProfile, stageRepairPatch,
  validRepairEnrollment } from "./fleet-manager-repair.mjs";
import { warmSourceOperation } from "./fleet-warm-source.mjs";
import { deepSourceOperation } from "./fleet-source-tools.mjs";

const id = z.string().regex(/^[a-zA-Z0-9_-]{1,128}$/);
const digest = /^[0-9a-f]{64}$/;
const revision = z.string().regex(/^[0-9a-f]{40}$/);
const name = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/);
const message = z.string().refine((value) => value.trim() && Buffer.byteLength(value) <= 65536);
const shortText = z.string().max(8192);
const maxBytes = 8 * 1024 * 1024;
const bodyLimit = Math.ceil(maxBytes / 3) * 4 + 4096;
const taskFields = { taskId: id };
const attemptFields = { ...taskFields, attemptId: id };
const scope = { rootId: id, ...taskFields };
const worker = {
  heartbeat: z.object({ available: z.boolean(), capacity: z.number().int().min(0).max(1048576), quota: quotaObservation.optional(),
    privateInputs: z.boolean().optional(), repairProfile: repairProfile.optional() }),
  claim: z.object({ ...attemptFields, privateInputs: z.boolean().optional(), repairProfile: repairProfile.optional() }),
  inspect: z.object(attemptFields),
  input: z.object({ ...attemptFields, name: inputName }),
  renew: z.object(attemptFields),
  question: z.object({ ...attemptFields, questionId: id, text: message }),
  finish: z.object({
    ...attemptFields,
    outcome: z.enum(["TASK_STATE_COMPLETED", "TASK_STATE_FAILED", "TASK_STATE_CANCELED", "TASK_STATE_SUBMITTED"]),
    result: z.object({ summary: shortText, diagnosticCode: fleetDiagnostic.optional(), artifacts: z.array(name).max(8).optional(), pullRequests: reportedPullRequests.optional() }).nullable(),
    cleanupVerified: z.boolean(),
    admissionId: z.uuid().optional(),
    invocation: invocationReceipt.optional(),
  }).refine(validFinishReceipt),
  upload: z.object({
    ...attemptFields, name, type: z.string().regex(/^[a-z0-9.+-]+\/[a-z0-9.+-]+$/).max(100),
    bytes: z.base64().max(bodyLimit - 4096),
  }),
};
const submission = z.object({ rootId: id, messageId: id, text: message, project: id, revision, workspace: workspaceIntent.optional(), provider: fleetProvider.optional(), model: fleetModel.optional(), speed: workerSpeed.optional(), display: dashboardMetadata.optional(), inputs: inputManifest.optional() });
const controller = {
  submit: submission,
  submit_manager_triage: submission,
  submit_manager_repair: z.strictObject({ op: z.literal("submit_manager_repair"), rootId: id, messageId: id,
    text: message, project: id, revision, profile: repairProfile }),
  upload_input: z.object({ rootId: id, messageId: id, project: id, ...inputUploadFields }),
  get: z.object(scope),
  readiness: z.object({ rootId: id, project: id, provider: fleetProvider.optional() }),
  answer: z.object({ ...scope, attemptId: id, questionId: id, messageId: id, text: message }),
  cancel: z.object(scope),
  download: z.object({ ...scope, name }),
};

function validFinishReceipt(input) {
  if (input.outcome === "TASK_STATE_SUBMITTED")
    return input.cleanupVerified && input.admissionId === undefined && input.invocation?.launch === "never-launched" && input.invocation.admissionId === null;
  if (!input.invocation) return input.admissionId === undefined;
  if (!input.cleanupVerified || input.invocation.admissionId !== (input.admissionId ?? null)) return false;
  return input.invocation.launch !== "never-launched" || input.outcome !== "TASK_STATE_COMPLETED";
}

const hash = (value) => createHash("sha256").update(value).digest("hex");
const objectName = ({ taskId, attemptId, name }) => `factory/${taskId}/${attemptId}/${name}`;
const taskRef = (db, id) => db.doc(`factoryTasks/${id}`);
const messageRef = (db, task, id) => db.doc(`factoryTasks/${task}/messages/${id}`);
const maxAgeMs = 45_000;

function failure(status, message) {
  return Object.assign(new Error(message), { status });
}

async function loadTask(db, taskId, authorized) {
  const task = (await taskRef(db, taskId).get()).data();
  if (!task || !authorized(task)) throw failure(404, "Unknown Factory task");
  return task;
}

function enrolledProject(config, principal, name) {
  return principal.projects.includes(name) && Object.hasOwn(config.projects, name) && config.projects[name];
}

function projectSelection(config, project, provider, model, replay = false) {
  const claude = config.claudeSelection;
  const useClaude = provider === "claude" || (!provider && claude && model === claude.model);
  if (!useClaude) return project?.selection;
  if (project?.revision !== "git" || project.inspectionController) return undefined;
  return replay || Object.values(config.users).some(user => user.role === "worker" && project.eligibleSlots.includes(user.slotId)) ? claude : undefined;
}

// Standard stays the legacy selection without a speed field, so existing submissions replay
// unchanged. A new submission without a speed takes the service's Codex default; a replay keeps
// its recorded speed and rejects a conflicting explicit speed before replay comparison. Fast
// is admitted only once the operator enables it for compatible workers, and never for Claude.
function selectionSpeed(config, selection, requested, prior) {
  const admitted = prior?.selection?.speed ?? "standard";
  if (prior && requested != null && requested !== admitted)
    throw failure(409, `Fleet message ID was already submitted at ${admitted} speed`);
  if (selection.provider !== "codex") {
    if (requested === "fast") throw failure(403, "Fleet Claude workers run at Standard speed");
    return selection;
  }
  const speed = prior ? admitted : requested ?? config.codexSpeed ?? "standard";
  if (speed === "standard") return selection;
  if (!prior && config.codexSpeed !== "fast") throw failure(403, "Codex Fast is not enabled for this Fleet enrollment");
  return { ...selection, speed };
}

export const taskWorkspaceLeaseError = "Task workspace leases require single-repository Git enrollment";

export function validTaskWorkspaceLease({ workspaceLease, revision, workspace }) {
  return workspaceLease === undefined || (workspaceLease === "task" && revision === "git" && !workspace);
}

function launchFor(config, principal, uid, input, prior, managerTriage) {
  const project = enrolledProject(config, principal, input.project);
  if (project?.managerRepair) throw failure(403, "Manager repair requires protected submission");
  if (managerTriage !== Boolean(project?.managerTriage))
    throw failure(403, "Manager triage submission requires protected project enrollment");
  const enrolled = projectSelection(config, project, input.provider, input.model, Boolean(prior));
  const fetchSource = project?.revision === "git";
  if (!project || !enrolled || (!fetchSource && project.revision !== input.revision) || (input.model && input.model !== enrolled.model))
    throw failure(403, "Project revision or model is outside the pilot enrollment");
  const selection = selectionSpeed(config, enrolled, input.speed, prior);
  if (input.project === managerProject) assertManagerEnrollment(config, principal, input, project, selection);
  const manager = project.managerTriage && configuredManagerSource(config, principal, uid, input, project, selection);
  if (project.inspectionController) assertInspectionEnrollment(config, principal, uid, input, project, selection);
  if (!validTaskWorkspaceLease(project)) throw failure(403, taskWorkspaceLeaseError);
  return {
    workspaceKey: project.workspaceKey, workspaceLease: project.workspaceLease, eligibleSlots: project.eligibleSlots,
    source: launchSource(config, principal, input, project, fetchSource, manager),
    selection,
  };
}

function launchSource(config, principal, input, project, fetchSource, manager) {
  const source = { project: input.project, revision: input.revision };
  if (fetchSource) source.checkout = "git";
  if (project.inspectionController) source.profile = inspectionProfile;
  if (manager) Object.assign(source, manager);
  if (input.workspace || project.workspace) {
    let workspace;
    try { workspace = workspaceLaunch(config, principal, input, project); }
    catch { throw failure(403, "Workspace intent is outside enrollment"); }
    if (!fetchSource) throw failure(403, "Workspace requires Git enrollment");
    source.workspace = workspace;
  }
  return source;
}

function assertInspectionEnrollment(config, principal, uid, input, project, selection) {
  const [slot] = project.eligibleSlots;
  const workers = Object.values(config.users).filter(user => user.role === "worker" && user.slotId === slot);
  const dedicatedProjects = principal.projects.every(name => config.projects[name]?.inspectionController === uid);
  if (uid !== project.inspectionController || !dedicatedProjects || project.eligibleSlots.length !== 1 ||
      project.revision !== "git" || project.workspace || input.workspace || input.inputs?.length ||
      selection.provider !== "codex" || workers.length !== 1 || Object.entries(config.projects).some(([name, other]) =>
        name !== input.project && other.eligibleSlots.includes(slot)))
    throw failure(403, "Inspection requires dedicated controller and Codex worker enrollment");
}

function assertManagerEnrollment(config, principal, input, project, selection) {
  const [slot] = project.eligibleSlots;
  const workers = Object.values(config.users).filter(user => user.role === "worker" && user.slotId === slot);
  if (principal.projects.length !== 1 || project.eligibleSlots.length !== 1 || project.revision !== "git" ||
      project.workspace || input.workspace || input.inputs?.length || input.rootId !== input.project || !input.display ||
      selection.provider !== "claude" || workers.length !== 1 || Object.entries(config.projects).some(([name, other]) =>
        name !== input.project && other.eligibleSlots.includes(slot)))
    throw failure(403, "Manager triage requires dedicated controller and worker enrollment");
}

function configuredManagerSource(config, principal, uid, input, project, selection) {
  const enrollment = project.managerTriage;
  if (uid !== enrollment.controllerUid || input.project !== enrollment.project || input.provider !== "claude" ||
      input.speed !== "standard" || project.workspaceLease || project.inspectionController ||
      input.messageId !== hash(input.text))
    throw failure(403, "Manager triage request is outside protected enrollment");
  assertManagerEnrollment(config, principal, input, project, selection);
  const { repo, ownerId, base } = enrollment;
  const fields = { profile: managerProfile, repo, ownerId, base };
  const source = { project: input.project, revision: input.revision, checkout: "git", ...fields };
  try {
    const { pr } = managerRequest(input.text, source, enrollment);
    if (input.display.pullRequests?.length !== 1 || input.display.pullRequests[0] !== pr)
      throw new Error("Manager display names a different PR");
    return { ...fields, pr };
  }
  catch { throw failure(403, "Manager triage request is outside protected enrollment"); }
}

async function signal(db, uids, log) {
  await Promise.all(uids.map(async (uid) => {
    try { await db.doc(`factorySignals/${uid}`).set({ version: randomUUID() }); }
    catch { log("Factory wake failed; clients reconcile from Firestore"); }
  }));
}

function inspectReadiness(db, config, principal, { project: projectName, provider }, now) {
  const project = enrolledProject(config, principal, projectName);
  if (!project) throw failure(403, "Project is outside enrollment");
  const selection = projectSelection(config, project, provider);
  if (!selection) throw failure(403, "Worker provider is outside enrollment");
  return fleetReadiness(db, config.users, projectName, { ...project, selection }, now, maxAgeMs);
}

async function handleController(op, input, { db, config, principal, uid, objects, log, now }) {
  if (op === "readiness") return inspectReadiness(db, config, principal, input, now);
  const contextId = hash(`${uid}\0${input.rootId}`);
  const inputScope = { ...input, contextId };
  if (op === "upload_input") {
    const project = enrolledProject(config, principal, input.project);
    if (!project) throw failure(403, "Project is outside enrollment");
    if (project.inspectionController) throw failure(403, "Inspection does not accept private inputs");
    if (project.managerTriage) throw failure(403, "Manager triage does not accept private inputs");
    if (project.managerRepair) throw failure(403, "Manager repair does not accept private uploads");
    return uploadInput(objects, inputScope, input);
  }
  const notify = (slots) => signal(db, Object.keys(config.users).filter((key) =>
    slots.includes(config.users[key].slotId)), log);
  if (op === "submit" || op === "submit_manager_triage" || op === "submit_manager_repair") {
    const result = op === "submit_manager_repair" ? await submitRepair(db, config, principal, uid, inputScope, objects, now)
      : await submitTask(db, { ...inputScope, now,
        resolveLaunch: prior => launchFor(config, principal, uid, input, prior, op === "submit_manager_triage"),
        validateInputs: () => validateStoredInputs(objects, inputScope, input.inputs ?? []) });
    await notify(result.task.eligibleSlots);
    return result;
  }
  return handleControllerTask(op, input, { db, contextId, now, objects, notify });
}

async function handleControllerTask(op, input, { db, contextId, now, objects, notify }) {
  const task = await loadTask(db, input.taskId, (row) => row.contextId === contextId);
  if (op === "get") return controllerSnapshot(db, task, now);
  if (op === "download") {
    const artifact = task.result?.artifacts?.find(({ name }) => name === input.name);
    if (!artifact) throw failure(404, "Unknown Factory artifact");
    const bytes = await objects.download(artifact);
    if (bytes.length !== artifact.size || hash(bytes) !== artifact.sha256) throw new Error("Artifact integrity failure");
    return { artifact, bytes: bytes.toString("base64") };
  }
  if (op === "answer" && task.repairWorker) throw failure(403, "Manager repair requires a single invocation");
  const action = op === "answer" ? answerQuestion : cancelTask;
  const result = await action(db, { ...input, contextId, now });
  await notify(task.eligibleSlots);
  return result;
}

function repairLaunch(config, projectName, project, profile, run) {
  const enrollment = project.managerRepair;
  const role = enrollment[profile === implementationProfile ? "implementation" : "review"];
  const worker = repairWorker(config, enrollment, profile);
  return {
    eligibleSlots: [worker.slotId], workspaceKey: project.workspaceKey, workspaceLease: project.workspaceLease,
    repairWorker: worker, source: repairSource(projectName, profile, enrollment.approval, run),
    selection: projectSelection(config, project, role.provider),
  };
}

async function repairInputs(db, config, project, scope, candidate, objects, beforeSeal) {
  const id = candidate.implementation.taskId;
  const admitted = (await repairSubmission(db, implementationProfile, project.managerRepair.approval.target).get()).data();
  if (admitted?.taskId !== id) throw failure(403, "Review requires the admitted Manager repair implementation");
  const [task, receipt] = await Promise.all([taskRef(db, id).get(), db.doc(receiptPath(id)).get()]);
  const launch = repairLaunch(config, scope.project, project, implementationProfile, candidate.request);
  return stageRepairPatch({ previous: { task: task.data(), receipt: receipt.data() }, candidate, launch, scope, objects, beforeSeal });
}

async function assertRepairHeartbeat(db, launch, now, needsInputs) {
  const { uid, hostId, slotId } = launch.repairWorker;
  const slot = (await db.doc(`factorySlots/${slotId}`).get()).data();
  if (!freshHeartbeat(slot, now, maxAgeMs) || slot.hostId !== hostId || slot.repairWorkerUid !== uid ||
      slot.repairProfile !== launch.source.profile || (needsInputs && slot.privateInputs !== true))
    throw failure(403, "Manager repair requires a matching worker profile");
}

async function submitRepairReview(db, config, project, scope, candidate, launch, objects, now, submissionRef) {
  const { contextId, messageId } = scope;
  const { source, selection, repairWorker } = launch;
  const reservation = { contextId, messageId, source, selection, repairWorker };
  const validateWorker = () => assertRepairHeartbeat(db, launch, now, true);
  const inputs = await repairInputs(db, config, project, scope, candidate, objects,
    () => reserveSubmission(db, submissionRef, reservation, validateWorker));
  return submitTask(db, { ...scope, launch, inputs, now, submissionRef, reservation,
    validateInputs: async () => {
      await validateWorker();
      await validateStoredInputs(objects, scope, inputs);
    } });
}

async function submitRepair(db, config, principal, uid, scope, objects, now) {
  const project = enrolledProject(config, principal, scope.project);
  const enrollment = project?.managerRepair;
  if (!enrollment || uid !== enrollment.controllerUid || scope.rootId !== scope.project ||
      !validRepairEnrollment(config, scope.project, project))
    throw failure(403, "Manager repair requires protected project enrollment");
  const { request, candidate } = repairBrief(scope, enrollment.approval);
  const launch = repairLaunch(config, scope.project, project, scope.profile, request ?? candidate.request);
  const submissionRef = repairSubmission(db, scope.profile, enrollment.approval.target);
  if (candidate) return submitRepairReview(db, config, project, scope, candidate, launch, objects, now, submissionRef);
  return submitTask(db, { ...scope, launch, now, submissionRef,
    validateInputs: () => assertRepairHeartbeat(db, launch, now, false) });
}

async function controllerSnapshot(db, task, now) {
  const [question, receipt, queueReason] = await Promise.all([
    task.questionId ? messageRef(db, task.id, task.questionId).get().then((doc) => doc.data()) : null,
    task.lastAttempt && !task.attempt ? db.doc(receiptPath(task.id)).get().then((doc) => doc.data()) : null,
    task.state === "TASK_STATE_SUBMITTED" ? fleetQueueReason(db, task, now, maxAgeMs) : null,
  ]);
  const snapshot = { task, question, ...(queueReason ? { queueReason } : {}) };
  if (receipt && receipt.attemptId === task.lastAttempt?.id) {
    const key = receipt.state === "TASK_STATE_SUBMITTED" ? "previousAttemptReceipt" : "receipt";
    snapshot[key] = receipt;
  }
  return snapshot;
}

async function heartbeat(db, { hostId, slotId, repairProfile }, uid, input, now) {
  if (input.repairProfile !== undefined && input.repairProfile !== repairProfile)
    throw failure(403, "Worker profile is outside enrollment");
  const slot = db.doc(`factorySlots/${slotId}`);
  const previous = await db.runTransaction(async (tx) => {
    const prior = (await tx.get(slot)).data();
    if (prior && prior.hostId !== hostId) throw failure(409, "Factory slot belongs to another host");
    tx.set(slot, { hostId, available: input.available, capacity: input.capacity, observedAt: now,
      quota: input.quota ?? null, privateInputs: input.privateInputs === true,
      ...(repairProfile && { repairProfile: input.repairProfile ?? null, repairWorkerUid: uid }) }, { merge: true });
    return prior;
  });
  if (!input.available || (repairProfile && !input.repairProfile)) return { tasks: [] };
  const providers = ["codex"];
  if (hasClaudeHeadroom(input.quota, now)) providers.push("claude");
  if (previous?.lastProvider === "codex") providers.reverse();
  const queues = providers.flatMap(provider => {
    const legacy = provider === "codex" ? slotId : claudeQueueKey(slotId);
    if (!input.privateInputs) return [legacy];
    const withInputs = inputQueueKey(legacy);
    return previous?.lastClaimHadInputs?.[provider] === false ? [withInputs, legacy] : [legacy, withInputs];
  });
  const pending = await Promise.all(queues.map(key => db.collection("factoryTasks").where("queuedSlots", "array-contains", key).limit(16).get()));
  return { tasks: Array.from({ length: 16 }, (_, i) => pending.flatMap(({ docs }) => docs[i]?.id ?? [])).flat() };
}

async function upload(objects, input) {
  const bytes = Buffer.from(input.bytes, "base64");
  if (bytes.length > maxBytes) throw failure(413, "Factory artifact is too large");
  const descriptor = { name: input.name, objectName: objectName(input), type: input.type, size: bytes.length, sha256: hash(bytes) };
  return objects.put(descriptor, bytes);
}

async function storedResult(objects, input) {
  if (!input.result) return null;
  const names = input.result.artifacts ?? [];
  if (new Set(names).size !== names.length) throw failure(400, "Duplicate Factory artifact name");
  const artifacts = await Promise.all(names.map((name) => objects.metadata(objectName({ ...input, name }))));
  if (artifacts.some((file) => !file || !digest.test(file.sha256))) throw failure(400, "Missing Factory artifact");
  return { summary: input.result.summary, artifacts, ...(input.result.diagnosticCode ? { diagnosticCode: input.result.diagnosticCode } : {}), ...(input.result.pullRequests?.length && { pullRequests: input.result.pullRequests }) };
}

function attemptOwner(attempt, { attemptId, hostId, slotId, uid }) {
  return attempt?.id === attemptId && attempt.hostId === hostId && attempt.slotId === slotId &&
    (!attempt.inputWorkerUid || attempt.inputWorkerUid === uid);
}

function validManagerCompletion(binding) {
  const names = binding.result?.artifacts;
  return binding.invocation?.profile === managerProfile && names?.length === 1 && names[0] === "decision.json";
}

function validRepairCompletion(task, binding) {
  const { profile } = task.source;
  const artifact = profile === implementationProfile ? repairPatchName : repairReviewName;
  return binding.invocation?.launch === "session" && binding.invocation.profile === profile &&
    isDeepStrictEqual(binding.result?.artifacts, [artifact]);
}

function authorizedWorker(task, { uid, hostId, slotId }, principal) {
  if (!task.repairWorker) return !principal.repairProfile;
  return task.source.profile === principal.repairProfile && isDeepStrictEqual(task.repairWorker, { uid, hostId, slotId });
}

function matchesCurrentRepairLaunch(task, config) {
  if (!task.repairWorker) return true;
  const { project: name, profile } = task.source;
  const project = config.projects[name];
  if (!project?.managerRepair || !validRepairEnrollment(config, name, project)) return false;
  const launch = repairLaunch(config, name, project, profile, task.source);
  return isDeepStrictEqual(task.source, launch.source) && isDeepStrictEqual(task.selection, launch.selection) &&
    isDeepStrictEqual(task.repairWorker, launch.repairWorker);
}

async function finishAttempt(db, binding, objects, authorize) {
  if (binding.outcome === "TASK_STATE_SUBMITTED") return { settled: await requeueUnstartedTask(db, binding) };
  const task = await loadTask(db, binding.taskId, task => authorize(task) &&
    (attemptOwner(task.attempt, binding) || attemptOwner(task.lastAttempt, binding)));
  if (task.lastAttempt && !task.attempt) return { settled: true };
  assertRepairReceipt(task, binding);
  if (binding.outcome === "TASK_STATE_COMPLETED") assertCompletion(task, binding);
  const result = binding.cleanupVerified ? await storedResult(objects, binding) : null;
  if (binding.outcome === "TASK_STATE_COMPLETED" && task.source.profile === reviewProfile && result)
    assertStoredReview(task, result.artifacts[0]);
  return { settled: await settleAttempt(db, { ...binding, result }) };
}

function assertStoredReview(task, artifact) {
  const expected = clearReviewJson(task.brief.messageId);
  if (artifact.type !== repairReviewType || artifact.size !== Buffer.byteLength(expected) || artifact.sha256 !== hash(expected))
    throw failure(400, "Manager review artifact differs from the admitted candidate verdict");
}

function assertRepairReceipt(task, binding) {
  const profile = binding.invocation?.profile;
  if (!repairProfile.safeParse(profile).success) return;
  if (!task.repairWorker || task.source.profile !== profile || !independentRepairInvocation(task, binding))
    throw failure(400, "Manager repair receipt requires a matching independent invocation");
}

function assertCompletion(task, binding) {
  if (task.repairWorker && !validRepairCompletion(task, binding))
    throw failure(400, "Manager repair completion requires the exact invocation profile and role artifact");
  if ((task.source.project === managerProject || task.source.profile === managerProfile) && !validManagerCompletion(binding))
    throw failure(400, "Manager triage completion requires the packet profile and decision artifact");
  if (task.source.profile === inspectionProfile &&
      (binding.invocation?.profile !== inspectionProfile || binding.result?.artifacts?.length || binding.result?.pullRequests?.length))
    throw failure(400, "Inspection completion requires the scout profile and a text-only result");
}

async function withAnswer(db, task) {
  const answer = task.answerId ? (await messageRef(db, task.id, task.answerId).get()).data() : null;
  return { task, answer };
}

async function workerInput(db, objects, binding, clock, authorize) {
  const load = () => loadTask(db, binding.taskId, task =>
    authorize(task) && attemptOwner(task.attempt, binding) && task.attempt.inputWorkerUid === binding.uid);
  const read = async () => {
    const task = await load();
    if (task.state !== "TASK_STATE_WORKING" || task.cancelRequestedAt != null || task.attempt.leaseUntil <= clock())
      throw failure(409, "Factory attempt cannot read inputs");
    const file = task.inputs?.find(({ name }) => name === binding.name);
    if (!file) throw failure(404, "Unknown Factory input");
    return file;
  };
  const file = await read();
  const bytes = assertInputBytes(file, await objects.download(file));
  await read();
  return { input: file, bytes: bytes.toString("base64") };
}

async function handleWorker(op, input, { db, principal, uid, objects, now, clock, config, log }) {
  const { hostId, slotId } = principal;
  if (op === "heartbeat") return heartbeat(db, principal, uid, input, now);
  const authorize = task => authorizedWorker(task, { uid, hostId, slotId }, principal);
  const binding = { ...input, hostId, slotId, uid, now, leaseMs, maxAgeMs, authorize };
  if (op === "input") return workerInput(db, objects, binding, clock, authorize);
  const notify = () => signal(db, Object.keys(config.users).filter((uid) => config.users[uid].role === "controller"), log);
  if (op === "finish") {
    const result = await finishAttempt(db, { ...binding, clock }, objects, authorize);
    await notify();
    return result;
  }
  const owns = (task) => attemptOwner(task.attempt, binding);
  if (op === "claim") {
    const result = await claimTask(db, { ...binding, authorize: task => authorize(task) &&
      input.repairProfile === principal.repairProfile && matchesCurrentRepairLaunch(task, config) });
    if (!result.attempt) return result;
    return { ...result, task: await loadTask(db, input.taskId, owns) };
  }
  const task = await loadTask(db, input.taskId, (task) => authorize(task) && (owns(task) ||
    (op === "inspect" && attemptOwner(task.lastAttempt, binding))));
  if (op === "inspect") return withAnswer(db, task);
  if (op === "renew") return { renewed: await renewAttempt(db, binding), leaseMs };
  if (op === "upload") {
    if (task.source.profile === inspectionProfile) throw failure(403, "Inspection does not publish artifacts");
    if (task.cancelRequestedAt != null || task.attempt.leaseUntil <= now) throw failure(409, "Factory attempt cannot publish artifacts");
    if (task.source.profile === reviewProfile) assertReviewUpload(task, input, clock);
    return upload(objects, input);
  }
  if (task.repairWorker) throw failure(403, "Manager repair requires a single invocation");
  const result = await askQuestion(db, binding);
  await notify();
  return result;
}

function assertReviewUpload(task, input, clock) {
  if (task.state !== "TASK_STATE_WORKING" || task.attempt.leaseUntil <= clock())
    throw failure(409, "Factory review attempt cannot publish artifacts");
  const expected = Buffer.from(clearReviewJson(task.brief.messageId)).toString("base64");
  if (input.name !== repairReviewName || input.type !== repairReviewType || input.bytes !== expected)
    throw failure(400, "Manager review requires the exact clear verdict and candidate digest");
}

async function parseBody(request, limit = bodyLimit) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > limit) throw failure(413, "Factory request is too large");
    chunks.push(chunk);
  }
  try { return JSON.parse(Buffer.concat(chunks)); }
  catch { throw failure(400, "Invalid Factory JSON request"); }
}

const rejectedIdentityCodes = new Set([
  "auth/id-token-expired", "auth/id-token-revoked", "auth/invalid-id-token", "auth/user-disabled", "auth/user-not-found",
]);
// The pinned Admin SDK also wraps signing-key fetch errors as argument errors.
// Recognize only the explicit JWT validation messages within that code.
const rejectedTokenMessages = [
  /^Decoding Firebase ID token failed\./,
  /^verifyIdToken\(\) expects an ID token, but was given a (?:legacy )?custom token\./,
  /^Firebase ID token has (?:no "(?:kid|sub)"|an empty "sub"|a "sub"|incorrect (?:algorithm|"aud"|"iss")|invalid signature\.|"kid" claim which does not correspond)/,
];

function firebaseIdentityRejected(error) {
  if (rejectedIdentityCodes.has(error?.code)) return true;
  return error?.code === "auth/argument-error" &&
    rejectedTokenMessages.some(pattern => pattern.test(error.message));
}

async function authenticate(request, verifyToken, config) {
  const token = /^Bearer ([^\s]+)$/.exec(request.headers.authorization ?? "")?.[1];
  if (!token) throw failure(401, "Factory authentication required");
  let identity;
  try { identity = await verifyToken(token); }
  catch (error) {
    if (!firebaseIdentityRejected(error)) throw failure(503, "Factory identity verification temporarily unavailable");
  }
  if (!identity || !id.safeParse(identity.uid).success) throw failure(401, "Invalid Factory identity");
  const { uid } = identity;
  const principal = Object.hasOwn(config.users, uid) && config.users[uid];
  if (!principal) throw failure(403, "Factory identity is not enrolled");
  return { uid, principal };
}

const roles = {
  controller, worker, viewer: { work: z.strictObject({ op: z.literal("work") }) },
  source_reader: { inspect_source: z.union([warmSourceOperation, deepSourceOperation]) },
};

function parseOperation(body, role) {
  const schemas = Object.hasOwn(roles, role) ? roles[role] : {};
  const op = body?.op;
  if (typeof op !== "string" || !Object.hasOwn(schemas, op)) throw failure(403, "Factory operation is outside this role");
  const input = schemas[op].safeParse(body);
  if (!input.success) throw failure(400, "Invalid Factory operation fields");
  return { op, input: input.data };
}

function inspectWarmSource(inspectSource, principal, input) {
  if (!principal.projects.includes(input.project)) throw failure(403, "Project is outside source enrollment");
  if (!inspectSource) throw failure(503, "Factory source inspection is unavailable");
  return inspectSource(input);
}

export function createFleetApi({ db, verifyToken, config, objects, inspectSource, clock = Date.now, log = console.error }) {
  return async function api(request, response) {
    response.setHeader("Content-Type", "application/json");
    response.setHeader("Cache-Control", "no-store");
    try {
      if (request.method !== "POST" || request.url !== "/v1") throw failure(404, "Unknown Factory endpoint");
      const { uid, principal } = await authenticate(request, verifyToken, config);
      const sourceReader = principal.role === "source_reader";
      const { op, input } = parseOperation(await parseBody(request, sourceReader ? 4096 : bodyLimit), principal.role);
      if (sourceReader) {
        response.end(JSON.stringify(await inspectWarmSource(inspectSource, principal, input)));
        return;
      }
      if (principal.role === "viewer") {
        if (!Object.hasOwn(config.projects, principal.project))
          throw failure(403, "Factory viewer project is not enrolled");
        response.end(JSON.stringify(await readFleetWork(db, principal, clock())));
        return;
      }
      const handle = principal.role === "controller" ? handleController : handleWorker;
      response.end(JSON.stringify(await handle(op, input, { db, config, principal, uid, objects, log, clock, now: clock() })));
    } catch (error) {
      if (!error.status) log("Factory request failed", error.code ?? error.name);
      response.statusCode = error.status ?? 500;
      response.end(JSON.stringify({ error: error.status ? error.message : "Factory operation failed" }));
    }
  };
}
