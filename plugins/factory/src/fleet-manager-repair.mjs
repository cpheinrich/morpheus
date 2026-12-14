import { createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { z } from "zod";
import { fleetProvider } from "./config.mjs";
import { assertInputBytes, inputManifest, uploadInput } from "./fleet-inputs.mjs";
import { managerProject } from "./fleet-manager-triage.mjs";

export const implementationProfile = "manager-repair-implementation-v1";
export const reviewProfile = "manager-repair-review-v1";
export const repairProfile = z.enum([implementationProfile, reviewProfile]);
const id = z.string().regex(/^[A-Za-z0-9_-]{1,128}$/);
const sha = z.string().regex(/^[a-f0-9]{40}$/);
const digest = z.string().regex(/^[a-f0-9]{64}$/);
const positive = z.number().int().positive();
const target = z.strictObject({
  repo: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9-]*\/(?!\.{1,2}$)[A-Za-z0-9._-]+$/).max(150),
  ownerId: positive, pr: positive, base: z.literal("main"), baseSha: sha,
  headRef: z.string().max(255).regex(/^[A-Za-z0-9._/-]+$/), head: sha,
});
const path = z.string().max(4096).regex(/^[A-Za-z0-9._/-]+$/).refine(value =>
  value.split("/").every(part => part && ![".", "..", ".git"].includes(part.toLowerCase())));
export const repairApproval = z.strictObject({
  target,
  allowedPaths: z.array(path).min(1).max(100).refine(paths => new Set(paths).size === paths.length),
});
const request = z.strictObject({
  runId: z.string().regex(/^[1-9][0-9]{0,127}$/), scheduledAt: z.iso.datetime({ precision: 0 }), ...repairApproval.shape,
});
const role = z.strictObject({ workerUid: id, provider: fleetProvider });
export const managerRepairEnrollment = z.strictObject({
  controllerUid: id, approval: repairApproval, implementation: role, review: role,
});

const patch = "repair.patch";
export const repairPatchName = patch;
export const repairPatchType = "text/x-diff";
export const repairReviewName = "review.json";
export const repairReviewType = "application/json";
export const clearReviewJson = candidateSha256 => JSON.stringify({ version: 1, verdict: "clear", candidateSha256 });
const artifact = z.strictObject({
  name: z.literal(patch), objectName: z.string().max(600), type: z.string().regex(/^[a-z0-9.+-]+\/[a-z0-9.+-]+$/).max(100),
  size: positive.max(8 * 1024 * 1024), generation: z.string().regex(/^[1-9][0-9]{0,31}$/), sha256: digest,
});
const identity = z.strictObject({
  rootId: id, taskId: z.uuid(), contextId: digest, attemptId: z.uuid(), admissionId: z.uuid(),
  sessionId: z.uuid(), hostId: id, slotId: id, artifact,
});
const implementationBrief = z.strictObject({ profile: z.literal(implementationProfile), request });
const reviewBrief = z.strictObject({ profile: z.literal(reviewProfile), candidate: z.strictObject({
  request, tree: sha, head: sha, implementation: identity,
}) });
const hash = value => createHash("sha256").update(value).digest("hex");
const denied = () => Object.assign(new Error("Manager repair request is outside protected enrollment"), { status: 403 });

export function repairBrief(input, approval) {
  let brief;
  try {
    brief = (input.profile === implementationProfile ? implementationBrief : reviewBrief).parse(JSON.parse(input.text));
  } catch { throw denied(); }
  const { target, allowedPaths } = brief.request ?? brief.candidate.request;
  if (JSON.stringify(brief) !== input.text || hash(input.text) !== input.messageId ||
      input.revision !== approval.target.head || !isDeepStrictEqual({ target, allowedPaths }, approval))
    throw denied();
  if (brief.candidate?.head === approval.target.head) throw denied();
  return brief;
}

export function repairWorker(config, enrollment, profile) {
  const { workerUid: uid } = enrollment[profile === implementationProfile ? "implementation" : "review"];
  const user = Object.hasOwn(config.users, uid) && config.users[uid];
  if (user?.role === "worker" && user.repairProfile === profile)
    return { uid, hostId: user.hostId, slotId: user.slotId };
}

function dedicatedWorker(config, projectName, worker) {
  return Object.values(config.users).filter(user => user.role === "worker" && user.slotId === worker.slotId).length === 1 &&
    Object.entries(config.projects).every(([name, project]) => name === projectName || !project.eligibleSlots.includes(worker.slotId));
}

export function validRepairEnrollment(config, projectName, project) {
  const repair = project.managerRepair;
  if (!repair) return true;
  if (projectName === managerProject || project.revision !== "git" || project.workspace ||
      project.inspectionController || project.managerTriage || project.eligibleSlots.length !== 2) return false;
  const principal = Object.hasOwn(config.users, repair.controllerUid) && config.users[repair.controllerUid];
  if (principal?.role !== "controller" || !isDeepStrictEqual(principal.projects, [projectName])) return false;
  const workers = repairProfile.options.map(profile => repairWorker(config, repair, profile));
  return workers.every(worker => worker && project.eligibleSlots.includes(worker.slotId) && dedicatedWorker(config, projectName, worker)) &&
    workers[0].slotId !== workers[1].slotId &&
    [repair.implementation, repair.review].every(({ provider }) => provider === "codex" || config.claudeSelection);
}

export function repairSubmission(db, profile, { repo, pr, head }) {
  // Only one brief per role for this GitHub PR and original head, even after a policy change.
  const key = hash(JSON.stringify([profile, repo.toLowerCase(), pr, head]));
  return db.doc(`factorySubmissions/${key}`);
}

export function repairSource(project, profile, approval, { runId, scheduledAt }) {
  const { target: { head: revision, ...target }, allowedPaths } = approval;
  return { project, revision, checkout: "git", profile, ...target, runId, scheduledAt, allowedPaths };
}

function implementationMatches(previous, claim, request, launch, scope) {
  const { task, receipt } = previous;
  if (claim.rootId !== scope.project || claim.contextId !== scope.contextId || task?.contextId !== scope.contextId ||
      task.id !== claim.taskId || task.state !== "TASK_STATE_COMPLETED" || task.attempt !== null || task.inputs?.length)
    return false;
  const text = JSON.stringify({ profile: implementationProfile, request });
  if (task.brief?.text !== text || task.brief?.messageId !== hash(text) || task.brief?.role !== "ROLE_USER" ||
      !isDeepStrictEqual(task.source, launch.source) || !isDeepStrictEqual(task.selection, launch.selection) ||
      !isDeepStrictEqual(task.repairWorker, launch.repairWorker) || !isDeepStrictEqual(task.eligibleSlots, launch.eligibleSlots))
    return false;
  return implementationReceiptMatches(task, receipt, claim, launch.repairWorker);
}

export const implementationPatchObject = ({ taskId, attemptId }) => `factory/${taskId}/${attemptId}/${patch}`;

function implementationReceiptMatches(task, receipt, claim, worker) {
  const last = task.lastAttempt;
  return receipt?.taskId === task.id && receipt.state === task.state && receipt.launch === "session" &&
    receipt.terminationVerified === true && receipt.profile === implementationProfile &&
    isDeepStrictEqual(receipt.source, task.source) && isDeepStrictEqual(receipt.selection, task.selection) &&
    last?.id === claim.attemptId && last.hostId === worker.hostId && last.slotId === worker.slotId &&
    receipt.hostId === last.hostId && receipt.slotId === last.slotId &&
    ["attemptId", "admissionId", "sessionId", "hostId", "slotId"].every(key => receipt[key] === claim[key]) &&
    isDeepStrictEqual(task.result?.artifacts, [claim.artifact]) &&
    claim.artifact.objectName === implementationPatchObject(claim);
}

export async function stageRepairPatch({ previous, candidate, launch, scope, objects, beforeSeal }) {
  const claim = candidate.implementation;
  if (!implementationMatches(previous, claim, candidate.request, launch, scope)) throw denied();
  const file = claim.artifact;
  if (!isDeepStrictEqual(await objects.metadata(file.objectName), file)) throw denied();
  let bytes;
  try { bytes = assertInputBytes(file, await objects.download(file)); }
  catch { throw denied(); }
  await beforeSeal();
  const sealed = await uploadInput(objects, scope, { name: patch, type: file.type, bytes: bytes.toString("base64") });
  return inputManifest.parse([sealed]);
}

export function independentRepairInvocation(task, binding) {
  if (task.source.profile === implementationProfile) return true;
  const claim = reviewBrief.parse(JSON.parse(task.brief.text)).candidate.implementation;
  const invocation = { ...binding.invocation, taskId: task.id, attemptId: binding.attemptId };
  return ["taskId", "attemptId", "admissionId", "sessionId"].every(key =>
    claim[key].toLowerCase() !== invocation[key].toLowerCase());
}
