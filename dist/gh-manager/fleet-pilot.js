import { createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { z } from "zod";
import { Decision } from "./decision.js";
import { TRIAGE_REASON } from "./sweep.js";
const REPO = "cpheinrich/morpheus";
const PROJECT = "morpheus-manager-triage";
const ROOT = PROJECT;
const PROFILE = "manager-triage-packet-v1";
export const FLEET_DECISION = "decision.json";
const artifactLimit = 16 * 1024;
const completed = "TASK_STATE_COMPLETED";
const id = z.string().regex(/^[A-Za-z0-9_-]{1,128}$/);
const hash = (bytes) => createHash("sha256").update(bytes).digest("hex");
const sha = z.string().regex(/^[a-f0-9]{40}$/);
const positive = z.number().int().positive();
const Target = z.strictObject({
    repo: z.literal(REPO), project: z.literal(PROJECT), ownerId: positive, pr: positive,
    head: sha, base: z.literal("main"), route: z.literal(TRIAGE_REASON),
});
export function fleetPilot(repo, config) {
    if (config.enabled !== "true")
        return undefined;
    const parseId = (value) => /^[1-9][0-9]*$/.test(value ?? "") ? positive.safeParse(Number(value)).data : undefined;
    const ownerId = parseId(config.owner);
    const pr = parseId(config.pr);
    if (repo !== REPO || !ownerId || !pr)
        throw new Error("Manager Fleet pilot requires cpheinrich/morpheus, a numeric GitHub owner ID and one PR number");
    return { ownerId, pr };
}
export function matchesFleetTarget(target, facts, route) {
    return facts.authorId === target.ownerId && facts.number === target.pr && facts.headSha === target.head
        && facts.headRepository === target.repo && facts.baseRepository === target.repo && facts.baseRef === target.base
        && !facts.isCrossRepository && route.number === target.pr && route.headSha === target.head
        && route.route === "session" && route.reason === target.route && route.attempts === 0;
}
export function routeFleetPilot(prs, routes, pilot) {
    if (!pilot)
        return { routed: routes };
    const byNumber = new Map(prs.map(pr => [pr.number, pr]));
    let target;
    const routed = routes.map(route => {
        if (route.route !== "session")
            return route;
        const facts = byNumber.get(route.number);
        if (!facts || !positive.safeParse(facts.authorId).success)
            throw new Error("GitHub did not report an authenticated author ID for a Manager session");
        if (facts.authorId !== pilot.ownerId)
            return route;
        const candidate = Target.safeParse({
            repo: REPO, project: PROJECT, ownerId: pilot.ownerId, pr: pilot.pr,
            head: route.headSha, base: "main", route: TRIAGE_REASON,
        }).data;
        if (!candidate || !matchesFleetTarget(candidate, facts, route))
            return { ...route, fleet: "hold" };
        target = candidate;
        return { ...route, fleet: "triage" };
    });
    return { routed, target };
}
export function fleetSubmission(value) {
    const target = Target.parse(value);
    const messageId = hash(JSON.stringify(target));
    const display = {
        title: `Triage Morpheus PR #${target.pr}`,
        summary: "Classify the scheduled draft from its exact Git revision.",
        pullRequests: [target.pr],
    };
    return { rootId: ROOT, messageId, text: JSON.stringify(target), display,
        project: PROJECT, revision: target.head, provider: "claude", speed: "standard" };
}
const Source = z.strictObject({ project: z.literal(PROJECT), revision: sha, checkout: z.literal("git") });
const Selection = z.strictObject({
    provider: z.literal("claude"), gateway: id, model: z.string().min(1).max(128), speed: z.literal("standard").optional(),
});
const Worker = z.object({ hostId: id, slotId: id });
const Receipt = Worker.extend({
    taskId: z.uuid(), attemptId: id, admissionId: z.uuid(), sessionId: z.uuid(),
    state: z.literal(completed), launch: z.literal("session"), terminationVerified: z.literal(true),
    profile: z.literal(PROFILE),
    source: Source, selection: Selection,
});
const Artifact = z.strictObject({
    name: z.literal(FLEET_DECISION), objectName: z.string(), type: z.literal("application/json"),
    generation: z.string().regex(/^[1-9][0-9]{0,31}$/),
    size: positive.max(artifactLimit), sha256: z.string().regex(/^[a-f0-9]{64}$/),
});
const Task = z.object({
    id: z.uuid(), state: z.string(), contextId: z.string().regex(/^[a-f0-9]{64}$/),
    source: Source, brief: z.object({ messageId: id, text: z.string(), role: z.literal("ROLE_USER") }), selection: Selection,
    eligibleSlots: z.tuple([id]),
});
const CompletedTask = Task.extend({
    state: z.literal(completed), attempt: z.null(),
    lastAttempt: Worker.extend({ id }),
    result: z.object({ artifacts: z.tuple([Artifact]) }),
});
const VerifiedResult = z.object({ task: CompletedTask, receipt: Receipt, bytes: z.base64().max(Math.ceil(artifactLimit / 3) * 4) });
const TriageDecision = Decision.pick({
    version: true, pr: true, head: true, summary: true, reasoning: true, missing: true, remainingChecks: true,
}).extend({ action: z.enum(["incomplete", "dormant", "wait"]) });
function matchesFleetSubmission(value, request) {
    const task = Task.safeParse(value).data;
    return task && task.source.revision === request.revision && task.brief.messageId === request.messageId
        && task.brief.text === request.text ? task : undefined;
}
function fleetResultBinding(value, target) {
    const result = VerifiedResult.omit({ bytes: true }).safeParse(value).data;
    if (!result)
        return undefined;
    const { task, receipt } = result;
    const artifact = task.result.artifacts[0];
    const last = task.lastAttempt;
    if (!matchesFleetSubmission(task, fleetSubmission(target)))
        return undefined;
    if (receipt.taskId !== task.id || receipt.attemptId !== last.id || receipt.hostId !== last.hostId
        || task.eligibleSlots[0] !== last.slotId
        || receipt.slotId !== last.slotId || !isDeepStrictEqual(receipt.source, task.source)
        || !isDeepStrictEqual(receipt.selection, task.selection))
        return undefined;
    return artifact.objectName === `factory/${task.id}/${last.id}/${FLEET_DECISION}` ? result : undefined;
}
export function readFleetDecision(value, target) {
    const result = fleetResultBinding(value, target);
    const encoded = VerifiedResult.shape.bytes.safeParse(value?.bytes).data;
    if (!result || !encoded)
        return undefined;
    const artifact = result.task.result.artifacts[0];
    const bytes = Buffer.from(encoded, "base64");
    if (bytes.length !== artifact.size || hash(bytes) !== artifact.sha256)
        return undefined;
    try {
        const decision = TriageDecision.safeParse(JSON.parse(bytes.toString("utf8"))).data;
        if (decision?.pr === target.pr && decision.head === target.head)
            return Decision.parse(decision);
    }
    catch { /* invalid JSON cannot reach apply */ }
    return undefined;
}
export async function requestManagerTriage(target, client) {
    const request = fleetSubmission(target);
    const submitted = await client.submit(request);
    const original = matchesFleetSubmission(submitted.task, request);
    if (!original)
        return { status: "submission-mismatch" };
    const scope = { rootId: request.rootId, taskId: original.id };
    const snapshot = await client.wait(scope);
    const task = matchesFleetSubmission(snapshot.task, request);
    if (snapshot.pending)
        return { status: "pending" };
    if (!task || task.id !== original.id || task.contextId !== original.contextId
        || !isDeepStrictEqual(task.selection, original.selection)
        || original.eligibleSlots[0] !== task.eligibleSlots[0])
        return { status: "task-mismatch" };
    if (["TASK_STATE_SUBMITTED", "TASK_STATE_WORKING"].includes(task.state))
        return { status: "pending" };
    if (task.state !== completed)
        return { status: "task-not-completed" };
    const binding = fleetResultBinding(snapshot, target);
    if (!binding)
        return { status: "unverified-receipt" };
    const file = await client.download({ ...scope, name: FLEET_DECISION });
    if (!isDeepStrictEqual(file.artifact, binding.task.result.artifacts[0]))
        return { status: "artifact-mismatch" };
    const result = { ...binding, bytes: file.bytes };
    if (!readFleetDecision(result, target))
        return { status: "unverified-artifact" };
    return { status: "verified", result };
}
//# sourceMappingURL=fleet-pilot.js.map