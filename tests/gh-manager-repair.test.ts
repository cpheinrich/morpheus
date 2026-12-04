import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, isAbsolute, join, sep } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  applyFleetRepair, prepareFleetRepair, repairCandidateDigest, repairImplementationBrief, repairMessageId, repairReviewBrief,
  verifyFleetRepair, type GuardedFleetRepair, type RepairCandidate, type RepairFleetClient, type RepairRequest, type RepairSubmission,
} from "../src/gh-manager/fleet-repair.js";
import { buildRepairReviewEvidence } from "../src/gh-manager/fleet-repair-git.js";
import { applyScheduledFleetRepair, requestScheduledFleetRepair, scheduledRepairProof, scheduledRepairRun,
  scheduledRepairWorkflow } from "../src/gh-manager/fleet-repair-controller.js";
import type { LiveRepairState } from "../src/gh-manager/fleet-repair.js";

const scheduledAt = "2026-12-02T12:00:00Z";
const date = { GIT_AUTHOR_DATE: scheduledAt, GIT_COMMITTER_DATE: scheduledAt };
const hash = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");
const id = (n: number) => `abc00000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const patchName = "repair.patch";
const reviewName = "review.json";
const temporary: string[] = [];
const realExec = vi.hoisted(() => vi.importActual<typeof import("node:child_process")>("node:child_process"));
vi.mock("node:child_process", async () => {
  const actual = await realExec;
  return { ...actual, execFileSync: vi.fn(actual.execFileSync) };
});

afterEach(() => {
  vi.mocked(execFileSync).mockReset();
  for (const path of temporary.splice(0)) rmSync(path, { recursive: true, force: true });
});

function git(cwd: string, ...args: string[]) {
  return execFileSync("git", ["-C", cwd, ...args], {
    env: { PATH: process.env.PATH, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1", ...date },
    stdio: ["ignore", "pipe", "pipe"], encoding: "utf8",
  });
}

function put(root: string, path: string, content: string) {
  const full = join(root, path);
  mkdirSync(dirname(full), { recursive: true });
  writeFileSync(full, content);
}

function sourceFixture(options: {
  original?: string;
  protectedPaths?: readonly string[];
  visual?: boolean;
  actions?: { repair?: boolean; review?: boolean };
} = {}) {
  const root = mkdtempSync(join(tmpdir(), "manager-repair-test ' space-"));
  temporary.push(root);
  const checkout = join(root, "source");
  const origin = join(root, "origin");
  const author = join(root, "private-author");
  mkdirSync(checkout);
  git(checkout, "init", "--initial-branch=owner-change", "--template=");
  git(checkout, "config", "user.name", "Fixture");
  git(checkout, "config", "user.email", "fixture@example.invalid");
  put(checkout, ".github/morpheus-gh-manager.json", JSON.stringify({
    version: 1, protectedPaths: options.protectedPaths ?? [], actions: options.actions,
  }));
  put(checkout, "src/result.txt", "base\n");
  put(checkout, "src/other.txt", "other\n");
  if (options.visual) put(checkout, "morpheus.json", JSON.stringify({ review: {
    visualEvidence: { enabled: true, include: ["src/result.txt"], exclude: [] },
  } }));
  git(checkout, "add", ".");
  git(checkout, "commit", "-m", "Base");
  const baseSha = git(checkout, "rev-parse", "HEAD").trim();
  const original = options.original ?? "src/result.txt";
  put(checkout, original, "broken\n");
  git(checkout, "add", ".");
  git(checkout, "commit", "-m", "Original PR");
  const head = git(checkout, "rev-parse", "HEAD").trim();
  git(root, "clone", "--bare", "--no-local", checkout, origin);
  git(checkout, "remote", "add", "origin", origin);
  git(root, "clone", "--no-local", origin, author);
  const request: RepairRequest = {
    runId: "123", scheduledAt,
    target: { repo: "example/product", ownerId: 9, pr: 31, base: "main", baseSha, headRef: "owner-change", head },
    allowedPaths: ["src/result.txt"],
  };
  return { checkout, origin, author, request };
}

function makePatch(author: string, path = "src/result.txt", updated = "repaired\n") {
  put(author, path, updated);
  git(author, "add", "--", path);
  return stagedPatch(author);
}

function stagedPatch(author: string) {
  return Buffer.from(git(author, "diff", "--cached", "--binary", "--no-renames", "HEAD"));
}

function fleetResult(sequence: number, brief: string, head: string, name: string, bytes: Buffer) {
  const submission: RepairSubmission = { rootId: "example-fleet", taskId: id(sequence), contextId: "a".repeat(64) };
  const lastAttempt = { id: id(sequence + 1), hostId: "mac", slotId: "standard" };
  const source = { project: submission.rootId, revision: head, checkout: "git" };
  const selection = { provider: "claude", gateway: "standard", model: "synthetic" };
  const state = "TASK_STATE_COMPLETED";
  const artifact = {
    name, objectName: `factory/${submission.taskId}/${lastAttempt.id}/${name}`,
    size: bytes.length, sha256: hash(bytes), generation: "987654321001", type: "application/octet-stream",
  };
  const snapshot = {
    task: {
      id: submission.taskId, contextId: submission.contextId, state, attempt: null, source, selection,
      eligibleSlots: [lastAttempt.slotId], lastAttempt,
      brief: { messageId: repairMessageId(brief), role: "ROLE_USER", text: brief },
      result: { artifacts: [artifact] },
    },
    receipt: {
      taskId: submission.taskId, attemptId: lastAttempt.id, admissionId: id(sequence + 2), sessionId: id(sequence + 3),
      hostId: lastAttempt.hostId, slotId: lastAttempt.slotId, state, launch: "session", terminationVerified: true,
      profile: `manager-repair-${name === patchName ? "implementation" : "review"}-v1`, source, selection,
    },
  };
  return { submission, snapshot, file: { artifact: { ...artifact }, bytes: bytes.toString("base64") } };
}

type FleetResult = ReturnType<typeof fleetResult>;

function transport(...results: FleetResult[]) {
  const calls: string[] = [];
  const client: RepairFleetClient = {
    async call(op, scope) {
      calls.push(`${op}:${scope.taskId}`);
      const result = results.find(row => row.submission.taskId === scope.taskId && row.submission.rootId === scope.rootId);
      return op === "get" ? result?.snapshot : result?.file;
    },
  };
  return { calls, client };
}

function setup(options?: Parameters<typeof sourceFixture>[0], path?: string, buildPatch = makePatch) {
  const fixture = sourceFixture(options);
  const { author, checkout, request } = fixture;
  if (path) request.allowedPaths = [path];
  const patch = buildPatch(author, path);
  const implementation = fleetResult(10, repairImplementationBrief(request), request.target.head, patchName, patch);
  const input = { checkout, request, current: { ...request.target }, implementation: implementation.submission };
  return { ...fixture, patch, implementation, input };
}

function review(candidate: RepairCandidate, digest = repairCandidateDigest(candidate), verdict = "clear", sequence = 20) {
  return fleetResult(sequence, repairReviewBrief(candidate), candidate.request.target.head, reviewName,
    Buffer.from(JSON.stringify({ version: 1, verdict, candidateSha256: digest })));
}

async function prepare(fixture: ReturnType<typeof setup>): Promise<RepairCandidate> {
  const { input, implementation } = fixture;
  const result = await prepareFleetRepair(input, transport(implementation).client);
  if (result.status !== "prepared") throw new Error(`Expected candidate, got ${result.reason}`);
  return result.candidate;
}

function gitState({ checkout, origin }: Pick<ReturnType<typeof setup>, "checkout" | "origin">) {
  return {
    head: git(checkout, "rev-parse", "HEAD"), refs: git(checkout, "show-ref"),
    files: git(checkout, "status", "--porcelain"), index: git(checkout, "ls-files", "--stage"),
    objects: git(checkout, "count-objects", "-v"), origin: git(origin, "show-ref"),
  };
}

type ControllerInput = Parameters<typeof requestScheduledFleetRepair>[0];
type ControllerDeps = Parameters<typeof requestScheduledFleetRepair>[1];
type ControllerClient = Awaited<ReturnType<ControllerDeps["connect"]>>;
type RoleBody = Parameters<ControllerClient["submit"]>[0];
type TaskScope = Parameters<ControllerClient["wait"]>[0];

function controllerFixture() {
  const fixture = setup();
  const { request, checkout, patch } = fixture;
  const { target, allowedPaths, runId } = request;
  const { repo, pr, ownerId, head, headRef, base, baseSha } = target;
  const callerRepository = "example/operations";
  const callerWorkflow = ".github/workflows/manager.yml";
  const project = "example-repair";
  const controllerUid = "manager-controller";
  const implementation = { uid: "implementer", hostId: "mac-a", slotId: "slot-a", provider: "claude" };
  const reviewer = { uid: "reviewer", hostId: "mac-b", slotId: "slot-b", provider: "claude" };
  const config = { project, controllerUid, approval: { target: { ...target }, allowedPaths: [...allowedPaths] },
    implementation, review: reviewer, callerRepository, callerWorkflow };
  const caller = { eventName: "schedule", repository: callerRepository, ref: "refs/heads/main", sha: "a".repeat(40), runId };
  const run = {
    id: Number(runId), event: "schedule", path: callerWorkflow, head_branch: "main", head_sha: caller.sha, created_at: scheduledAt,
    repository: { full_name: callerRepository }, head_repository: { full_name: callerRepository },
  };
  const sweep = { repo, routed: [{ number: pr, headSha: head, route: "session", reason: "needs-judgment" }] };
  const input = { checkout, enabled: true, dryRun: false, config, runContext: caller, sweep } satisfies ControllerInput;
  const live: LiveRepairState = { open: true, baseSha, policy: git(checkout, "show", `${baseSha}:.github/morpheus-gh-manager.json`), facts: {
    number: pr, title: "Owner change", author: "owner", authorId: ownerId, authorAssociation: "OWNER",
    headRepository: repo, baseRepository: repo, baseRef: base, headRefName: headRef, headSha: head,
    isDraft: false, isCrossRepository: false, autoMerge: false, mergeable: "MERGEABLE", checks: [], labels: [],
    createdAt: "2026-11-20T12:00:00Z", headCommittedAt: "2026-11-20T12:00:00Z",
  } };
  const contextId = hash(Buffer.from(`${controllerUid}\0${project}`));
  const makeRole = (body: RoleBody) => controllerRole(fixture, body, { project, contextId, implementation, reviewer, patch });
  const roles = new Map<string, ReturnType<typeof makeRole>>();
  const submit = vi.fn(async (body: RoleBody) => {
    let role = roles.get(body.messageId);
    if (!role) {
      role = makeRole(body);
      roles.set(body.messageId, role);
    }
    return structuredClone({ task: role.snapshot.task });
  });
  const find = (scope: TaskScope) => [...roles.values()].find(role => role.snapshot.task.id === scope.taskId && scope.rootId === project);
  const wait = vi.fn(async (scope: TaskScope): Promise<unknown> => structuredClone(find(scope)?.snapshot));
  const call = vi.fn(async (op: "get" | "download", scope: TaskScope) => {
    const role = find(scope);
    return structuredClone(op === "get" ? role?.snapshot : role?.file);
  });
  const close = vi.fn(async () => {});
  const readLive = vi.fn(async (): Promise<LiveRepairState | undefined> => structuredClone(live));
  const readRun = vi.fn(async (): Promise<unknown> => structuredClone(run));
  const connect = vi.fn(async () => ({ uid: controllerUid, submit, wait, call, close }));
  const deps = { readRun, readLive, connect, now: () => new Date(scheduledAt) };
  return { fixture, input, config, caller, run, sweep, live, deps, submit, wait, call, close, find, roles,
    execute: () => requestScheduledFleetRepair(input, deps) };
}

function controllerRole(fixture: ReturnType<typeof setup>, body: RoleBody, options: {
  project: string; contextId: string; implementation: { uid: string; hostId: string; slotId: string; provider: string };
  reviewer: { uid: string; hostId: string; slotId: string; provider: string }; patch: Buffer;
}) {
  const { request } = fixture;
  const { head: revision, ...target } = request.target;
  const { project, contextId, patch } = options;
  const reviewing = body.profile === "manager-repair-review-v1";
  const { provider, ...worker } = reviewing ? options.reviewer : options.implementation;
  const result = reviewing ? review(JSON.parse(body.text).candidate as RepairCandidate)
    : fleetResult(10, repairImplementationBrief(request), revision, patchName, patch);
  const { task, receipt } = result.snapshot;
  const type = reviewing ? "application/json" : "text/x-diff";
  task.result.artifacts[0]!.type = type;
  result.file.artifact.type = type;
  const source = { project, revision, checkout: "git", profile: receipt.profile, ...target,
    allowedPaths: request.allowedPaths, runId: request.runId, scheduledAt: request.scheduledAt };
  const selection = { provider, gateway: "standard", model: "synthetic" };
  const { hostId, slotId } = worker;
  const lastAttempt = { ...task.lastAttempt, hostId, slotId };
  const inputs = reviewing ? [{
    name: patchName, type: "text/x-diff", size: patch.length, sha256: hash(patch), generation: "555",
    objectName: `factory-inputs/${contextId}/${project}/${body.messageId}/repair.patch`,
  }] : undefined;
  const snapshot = { task: { ...task, source, contextId, selection, inputs, lastAttempt, repairWorker: worker, eligibleSlots: [slotId] },
    receipt: { ...receipt, source, selection, hostId, slotId } };
  return { snapshot, file: result.file };
}

describe("dormant scheduled repair controller", () => {
  it("binds the run and both acknowledged roles, then verifies the same sealed patch on replay", async () => {
    const f = controllerFixture();
    const before = gitState(f.fixture);
    const result = await f.execute();
    expect(result.status).toBe("verified");
    if (result.status !== "verified") throw new Error(result.reason);
    const { admission, candidate, sealedPatch } = result;
    const { request, checkout, patch } = f.fixture;
    expect(admission.request).toEqual(request);
    const rebuilt = buildRepairReviewEvidence(checkout, request, patch);
    if ("hold" in rebuilt) throw new Error(rebuilt.hold);
    expect({ tree: candidate.tree, head: candidate.head }).toEqual({ tree: rebuilt.tree, head: rebuilt.head });
    expect(sealedPatch).toMatchObject({ name: patchName, generation: "555", sha256: hash(patch), size: patch.length });
    const texts = [repairImplementationBrief(request), repairReviewBrief(candidate)];
    const profiles = ["manager-repair-implementation-v1", "manager-repair-review-v1"];
    expect(f.submit.mock.calls.map(([body]) => body)).toEqual(texts.map((text, index) => ({
      project: f.config.project, rootId: f.config.project, text, messageId: repairMessageId(text), revision: request.target.head,
      profile: profiles[index],
    })));
    const rootId = f.config.project;
    const implementationScope = { rootId, taskId: id(10) };
    const reviewScope = { rootId, taskId: id(20) };
    expect(f.wait.mock.calls).toEqual([[implementationScope], [reviewScope]]);
    expect(f.call.mock.calls).toEqual([
      ["get", implementationScope], ["download", { ...implementationScope, name: patchName }],
      ["get", implementationScope], ["download", { ...implementationScope, name: patchName }],
      ["get", reviewScope], ["download", { ...reviewScope, name: reviewName }],
    ]);
    expect(f.deps.readRun).toHaveBeenCalledExactlyOnceWith(f.config.callerRepository, request.runId);
    expect(f.deps.readLive.mock.calls).toHaveLength(3);
    expect(await f.execute()).toEqual(result);
    expect(f.roles.size).toBe(2);
    expect(f.submit.mock.calls.slice(2)).toEqual(f.submit.mock.calls.slice(0, 2));
    expect(f.close.mock.calls).toEqual([[], []]);
    expect(gitState(f.fixture)).toEqual(before);
  });

  it.each([{ enabled: false }, { dryRun: true }])("holds without reads, submissions or writes for %o", async flags => {
    const f = controllerFixture();
    const before = gitState(f.fixture);
    expect(await requestScheduledFleetRepair({ ...f.input, ...flags }, f.deps)).toEqual({ status: "hold", reason: "disabled" });
    expect(f.deps.readRun.mock.calls).toEqual([]);
    expect(f.deps.connect.mock.calls).toEqual([]);
    expect(gitState(f.fixture)).toEqual(before);
  });

  it.each<[string, (config: ReturnType<typeof controllerFixture>["config"]) => void]>([
    ["a UID shared by both roles", config => { config.review.uid = config.implementation.uid; }],
    ["the controller UID shared by implementation", config => { config.implementation.uid = config.controllerUid; }],
    ["the controller UID shared by review", config => { config.review.uid = config.controllerUid; }],
    ["a slot shared by both roles", config => { config.review.slotId = config.implementation.slotId; }],
  ])("rejects config with %s before reading the run", async (_case, change) => {
    const f = controllerFixture();
    change(f.config);
    expect(await f.execute()).toEqual({ status: "hold", reason: "outside-approval" });
    expect(f.deps.readRun).not.toHaveBeenCalled();
    expect(f.deps.connect).not.toHaveBeenCalled();
  });

  it.each([
    { route: "skip", reason: "session-budget" }, { route: "session", reason: "triage", fleet: "triage" },
    { route: "merge", reason: "reviewed-and-green" }, { route: "session", reason: "confirm-before-merge" },
    { headSha: "b".repeat(40) }, { number: 32 },
  ])("leaves ordinary Manager routes alone for %o", async change => {
    const f = controllerFixture();
    Object.assign(f.sweep.routed[0]!, change);
    const before = structuredClone(f.sweep);
    expect(await f.execute()).toEqual({ status: "hold", reason: "outside-route" });
    expect(f.sweep).toEqual(before);
    expect(f.deps.connect.mock.calls).toEqual([]);
  });

  it.each([
    ["a different caller repository", { repository: "example/other-operations" }],
    ["a non-schedule event", { eventName: "workflow_dispatch" }],
  ] as const)("rejects run context with %s before reading the run", async (_case, change) => {
    const f = controllerFixture();
    Object.assign(f.caller, change);
    expect(await f.execute()).toEqual({ status: "hold", reason: "outside-schedule" });
    expect(f.deps.readRun).not.toHaveBeenCalled();
  });

  it.each([
    { id: 124 }, { event: "workflow_dispatch" }, { head_branch: "feature" }, { head_sha: "b".repeat(40) },
    { created_at: "2026-12-02T12:00:00-05:00" }, { path: ".github/workflows/another.yml" },
    { head_repository: { full_name: "example/fork" } },
  ])("denies a switched or missing authenticated schedule fact %o", async change => {
    const f = controllerFixture();
    Object.assign(f.run, change);
    expect(await f.execute()).toEqual({ status: "hold", reason: "outside-schedule" });
    expect(f.deps.readLive.mock.calls).toEqual([]);
    expect(f.deps.connect.mock.calls).toEqual([]);
  });

  it("holds a live policy that differs from the checked-out base before submitting", async () => {
    const f = controllerFixture();
    f.live.policy = JSON.stringify({ version: 1, protectedPaths: ["src/other.txt"] });
    expect(await f.execute()).toEqual({ status: "hold", reason: "policy-changed" });
    expect(f.submit).not.toHaveBeenCalled();
  });

  it.each([
    { authorId: 10, authorAssociation: "COLLABORATOR", authorPermission: "write" },
    { headRepository: "other/product", isCrossRepository: true }, { baseRepository: "other/product" },
    { headRefName: "other-owner-change" }, { number: 32 }, { headSha: "c".repeat(40) },
  ])("holds when fresh GitHub facts change approved scope %o", async change => {
    const f = controllerFixture();
    Object.assign(f.live.facts, change);
    expect(await f.execute()).toEqual({ status: "hold", reason: "stale-pr" });
    expect(f.deps.connect.mock.calls).toEqual([]);
  });

  it("holds on an unauthenticated controller, a moved base and stale local checkout", async () => {
    const f = controllerFixture();
    const client = await f.deps.connect();
    f.deps.connect.mockResolvedValueOnce({ ...client, uid: "other-controller" });
    expect(await f.execute()).toEqual({ status: "hold", reason: "controller-mismatch" });
    expect(f.close.mock.calls).toEqual([[]]);
    f.live.baseSha = "c".repeat(40);
    expect(await f.execute()).toEqual({ status: "hold", reason: "stale-pr" });
    git(f.fixture.checkout, "switch", "--detach", f.fixture.request.target.baseSha);
    expect(await f.execute()).toEqual({ status: "hold", reason: "stale-checkout" });
    expect(f.submit.mock.calls).toEqual([]);
  });

  it("holds a cancelled submit acknowledgement before waiting", async () => {
    const f = controllerFixture();
    const submit = f.submit.getMockImplementation()!;
    f.submit.mockImplementationOnce(async body => {
      const { task } = await submit(body);
      return { task: { ...task, cancelRequestedAt: 123 } };
    });
    expect(await f.execute()).toEqual({ status: "hold", reason: "cancelled" });
    expect(f.submit.mock.calls.map(([body]) => body.profile)).toEqual(["manager-repair-implementation-v1"]);
    expect(f.wait).not.toHaveBeenCalled();
    expect(f.call).not.toHaveBeenCalled();
  });

  it.each([
    ["pending", { pending: true }, "pending"],
    ["cancelled", { state: "TASK_STATE_CANCELED" }, "cancelled"],
    ["cancel requested", { cancelRequestedAt: 123 }, "cancelled"],
    ["failed", { state: "TASK_STATE_FAILED" }, "task-not-completed"],
    ["substituted", { id: id(99) }, "task-mismatch"],
  ] as const)("does not advance after a %s implementation", async (_case, change, reason) => {
    const f = controllerFixture();
    f.wait.mockImplementationOnce(async scope => ({ ...change, task: { ...f.find(scope)?.snapshot.task, ...change } }));
    expect(await f.execute()).toEqual({ status: "hold", reason });
    expect(f.submit.mock.calls).toHaveLength(1);
    expect(f.call.mock.calls).toEqual([]);
  });

  it.each(["attempt", "termination", "role", "provider", "source"] as const)("holds before review without implementation %s proof", async missing => {
    const f = controllerFixture();
    f.call.mockImplementationOnce(async (_op, scope) => {
      const snapshot = structuredClone(f.find(scope)!.snapshot);
      if (missing === "attempt") snapshot.task.lastAttempt.hostId = "another-host";
      if (missing === "termination") snapshot.receipt.terminationVerified = false;
      if (missing === "role") snapshot.task.repairWorker.uid = "another-uid";
      if (missing === "provider") snapshot.task.selection.provider = "codex";
      if (missing === "source") snapshot.task.source.allowedPaths = ["src/other.txt"];
      return snapshot;
    });
    expect(await f.execute()).toEqual({ status: "hold", reason: "implementation-unverified" });
    expect(f.submit.mock.calls).toHaveLength(1);
  });

  it.each<[string, (task: ReturnType<typeof controllerRole>["snapshot"]["task"]) => void]>([
    ["the implementation task ID", task => { task.id = id(10); }],
    ["a sealed-input object name outside the project", task => {
      const input = task.inputs![0]!;
      input.objectName = input.objectName.replace("/example-repair/", "/other-project/");
    }],
  ])("rejects a review submit acknowledgement with %s before waiting for review", async (_case, change) => {
    const f = controllerFixture();
    const submit = f.submit.getMockImplementation()!;
    f.submit.mockImplementationOnce(submit).mockImplementationOnce(async body => {
      const acknowledgement = await submit(body);
      change(acknowledgement.task);
      return acknowledgement;
    });
    expect(await f.execute()).toEqual({ status: "hold", reason: "submission-mismatch" });
    expect(f.submit.mock.calls.map(([body]) => body.profile)).toEqual([
      "manager-repair-implementation-v1", "manager-repair-review-v1",
    ]);
    const implementationScope = { rootId: f.config.project, taskId: id(10) };
    expect(f.wait).toHaveBeenCalledExactlyOnceWith(implementationScope);
    expect(f.call.mock.calls).toEqual([
      ["get", implementationScope], ["download", { ...implementationScope, name: patchName }],
    ]);
  });

  it.each(["generation", "digest", "slot", "session", "verdict"] as const)("holds when independent review changes %s evidence", async modified => {
    const f = controllerFixture();
    const originalCall = f.call.getMockImplementation()!;
    f.call.mockImplementation(async (op, scope) => {
      if (op !== "get" || scope.taskId !== id(20)) return originalCall(op, scope);
      const snapshot = structuredClone(f.find(scope)!.snapshot);
      if (modified === "generation") snapshot.task.inputs![0]!.generation = "556";
      if (modified === "digest") snapshot.task.inputs![0]!.sha256 = "b".repeat(64);
      if (modified === "slot") snapshot.task.lastAttempt.slotId = f.config.implementation.slotId;
      if (modified === "session") snapshot.receipt.sessionId = id(13);
      if (modified === "verdict") snapshot.receipt.terminationVerified = false;
      return snapshot;
    });
    const reason = modified === "session" ? "non-independent-review" : "review-unverified";
    expect(await f.execute()).toEqual({ status: "hold", reason });
    expect(f.submit.mock.calls).toHaveLength(2);
  });

  it("holds a moved head between roles or after both receipts", async () => {
    const f = controllerFixture();
    const stale = { ...f.live, facts: { ...f.live.facts, headSha: "d".repeat(40) } };
    f.deps.readLive.mockResolvedValueOnce(f.live).mockResolvedValueOnce(stale);
    expect(await f.execute()).toEqual({ status: "hold", reason: "stale-pr" });
    expect(f.submit.mock.calls).toHaveLength(1);
    f.submit.mockClear();
    f.deps.readLive.mockResolvedValueOnce(f.live).mockResolvedValueOnce(f.live).mockResolvedValueOnce(stale);
    expect(await f.execute()).toEqual({ status: "hold", reason: "stale-pr" });
    expect(f.submit.mock.calls).toHaveLength(2);
  });

  it("holds if the caller is cancelled during the final live read", async () => {
    const f = controllerFixture();
    const abort = new AbortController();
    f.deps.readLive.mockResolvedValueOnce(f.live).mockResolvedValueOnce(f.live).mockImplementationOnce(async () => {
      abort.abort();
      return f.live;
    });
    expect(await requestScheduledFleetRepair({ ...f.input, signal: abort.signal }, f.deps)).toEqual({
      status: "hold", reason: "cancelled",
    });
    expect(f.wait.mock.calls.map(([scope]) => scope.taskId)).toEqual([id(10), id(20)]);
    expect(f.close.mock.calls).toEqual([[]]);
  });
});

async function applyFixture() {
  const fixture = setup();
  const { request, implementation, origin, checkout } = fixture;
  const { repo, pr, ownerId, headRef, head, baseSha } = request.target;
  git(origin, "update-ref", "refs/heads/main", baseSha);
  git(origin, "tag", "existing", baseSha);
  git(origin, "symbolic-ref", "HEAD", "refs/heads/main");
  const candidate = await prepare(fixture);
  const verdict = review(candidate);
  for (const result of [implementation, verdict]) {
    const { head: revision, ...target } = request.target;
    Object.assign(result.snapshot.task.source, {
      revision, ...target, profile: result.snapshot.receipt.profile,
      runId: request.runId, scheduledAt, allowedPaths: request.allowedPaths,
    });
  }
  const input: GuardedFleetRepair = {
    checkout, token: "synthetic_installation_token",
    admission: { request, project: implementation.submission.rootId, implementation: implementation.submission, review: verdict.submission },
  };
  const pull = {
    number: pr, title: "Owner change", state: "open", draft: false, created_at: "2026-11-20T12:00:00Z",
    user: { id: ownerId, login: "owner" }, author_association: "OWNER",
    head: { sha: head, ref: headRef, repo: { full_name: repo, id: 123 } },
    base: { sha: baseSha, ref: "main", repo: { full_name: repo, id: 123 } },
    labels: [] as { name: string }[], auto_merge: null as unknown, mergeable: true,
  };
  const repository = { id: 123, full_name: repo, default_branch: "main", archived: false, disabled: false };
  const base = { ref: "refs/heads/main", object: { sha: baseSha, type: "commit" } };
  const policyPath = `repos/${repo}/contents/.github/morpheus-gh-manager.json?ref=${baseSha}`;
  const api = new Map<string, unknown>([
    [`repos/${repo}`, repository], [`repos/${repo}/pulls/${pr}`, pull], [`repos/${repo}/git/ref/heads/main`, base],
    [policyPath, git(checkout, "show", `${baseSha}:.github/morpheus-gh-manager.json`)],
    [`repos/${repo}/commits/${head}`, { commit: { committer: { date: pull.created_at } }, author: null, parents: [] }],
    [`repos/${repo}/commits/${head}/check-runs?per_page=100`, [[{ check_runs: [] }]]],
    [`repos/${repo}/commits/${head}/status?per_page=100`, [[{ statuses: [] }]]],
    [`repos/${repo}/issues/${pr}/comments?per_page=100`, [[]]],
  ]);
  return { ...fixture, input, candidate, verdict, pull, repository, base, api, policyPath };
}

type ApplyFixture = Awaited<ReturnType<typeof applyFixture>>;

async function stubApply(fixture: ApplyFixture, options: {
  beforePush?: () => void; loseResponse?: boolean; skipPush?: boolean; failReadback?: boolean;
} = {}) {
  const { execFileSync: realGit } = await realExec;
  const url = `https://github.com/${fixture.request.target.repo}.git`;
  const calls: string[][] = [];
  const reads: string[] = [];
  const configDirs = new Set<string>();
  const tempRoot = realpathSync.native(tmpdir());
  const cwd = realpathSync.native(process.cwd());
  const checkout = realpathSync.native(fixture.checkout);
  vi.mocked(execFileSync).mockImplementation((file, argv, config) => {
    const args = argv as string[];
    const env = (config as { env: NodeJS.ProcessEnv }).env;
    if (file === "gh") {
      expect(args.slice(0, 3)).toEqual(["api", "--hostname", "github.com"]);
      expect(env["GH_TOKEN"]).toBe(fixture.input.token);
      expect(env["HOME"]).toBeUndefined();
      const configDir = env["GH_CONFIG_DIR"] ?? "";
      expect(isAbsolute(configDir)).toBe(true);
      expect(dirname(configDir)).toBe(tempRoot);
      expect([cwd, checkout].some(root => configDir === root || configDir.startsWith(join(root, sep)))).toBe(false);
      expect(statSync(configDir).mode & 0o777).toBe(0o700);
      expect(readdirSync(configDir)).toEqual([]);
      expect(configDirs.has(configDir)).toBe(false);
      configDirs.add(configDir);
      const path = args.at(-1)!;
      reads.push(path);
      const value = fixture.api.get(path);
      if (value === undefined) throw new Error("synthetic unavailable GET");
      return typeof value === "string" ? value : JSON.stringify(value);
    }
    if (!args.includes(url)) return realGit(file, args, config);
    expect(file).toBe("/usr/bin/git");
    expect(env["GIT_CONFIG_NOSYSTEM"]).toBe("1");
    expect(env["GIT_CONFIG_GLOBAL"]).toBe("/dev/null");
    expect(env["GIT_CONFIG_KEY_0"]).toBe("http.https://github.com/.extraHeader");
    expect(env["GIT_CONFIG_VALUE_0"]).toBe(`Authorization: Basic ${Buffer.from(`x-access-token:${fixture.input.token}`).toString("base64")}`);
    expect(args.slice(2, 6)).toEqual(["-c", "core.hooksPath=/dev/null", "-c", "http.followRedirects=false"]);
    expect(args.join(" ")).not.toContain(fixture.input.token);
    calls.push(args.slice(6));
    if (args.includes("push")) {
      options.beforePush?.();
      if (options.skipPush) return Buffer.alloc(0);
    }
    if (options.failReadback && calls.length === 3) throw new Error("synthetic unavailable ref read");
    const result = realGit(file, args.map(arg => arg === url ? fixture.origin : arg), config);
    if (args.includes("push") && options.loseResponse) throw new Error("synthetic lost push response");
    return result;
  });
  const { client } = transport(fixture.implementation, fixture.verdict);
  return { calls, reads, configDirs, apply: () => applyFleetRepair(fixture.input, fixture.candidate, client) };
}

describe("guarded scheduled Fleet apply", () => {
  const ref = "refs/heads/owner-change";
  const readRef = (fixture: ApplyFixture) => git(fixture.origin, "rev-parse", ref).trim();

  it("writes only the verified child and holds a repeat even when the PR API still reports the old head", async () => {
    const fixture = await applyFixture();
    const { candidate, request, origin } = fixture;
    const sibling = join(dirname(origin), "other-origin");
    git(dirname(origin), "clone", "--bare", origin, sibling);
    git(fixture.checkout, "remote", "set-url", "origin", sibling);
    const before = gitState(fixture);
    const siblingBefore = git(sibling, "show-ref");
    const { apply, calls, reads, configDirs } = await stubApply(fixture);
    expect(await apply()).toMatchObject({
      status: "applied", candidate, candidateSha256: repairCandidateDigest(candidate), observedHead: candidate.head,
    });
    const url = `https://github.com/${request.target.repo}.git`;
    const read = ["ls-remote", "--exit-code", "--refs", "--", url, ref];
    expect(calls).toEqual([read, ["push", "--no-verify", "--no-follow-tags",
      `--force-with-lease=${ref}:${request.target.head}`, "--", url, `${candidate.head}:${ref}`], read]);
    expect(reads.at(-1)).toBe(fixture.policyPath);
    expect(git(origin, "rev-list", "--parents", "-n", "1", ref).trim()).toBe(`${candidate.head} ${request.target.head}`);
    expect(git(origin, "rev-parse", `${ref}^{tree}`).trim()).toBe(candidate.tree);
    expect(gitState(fixture)).toEqual({ ...before, origin: before.origin.replace(`${request.target.head} ${ref}`, `${candidate.head} ${ref}`) });
    expect(git(sibling, "show-ref")).toBe(siblingBefore);
    expect(await apply()).toMatchObject({ status: "hold", reason: "head-changed", observedHead: candidate.head });
    expect(calls.slice(3)).toEqual([read]);
    expect([...configDirs].filter(dir => existsSync(dir))).toEqual([]);
  });

  it("removes the private gh config after a failed policy read", async () => {
    const fixture = await applyFixture();
    fixture.api.delete(fixture.policyPath);
    const before = gitState(fixture);
    const { apply, calls, reads, configDirs } = await stubApply(fixture);
    expect(await apply()).toEqual({ status: "hold", reason: "live-state-unavailable" });
    expect(reads.at(-1)).toBe(fixture.policyPath);
    expect([...configDirs].filter(dir => existsSync(dir))).toEqual([]);
    expect(calls).toEqual([]);
    expect(gitState(fixture)).toEqual(before);
  });

  it.each(["advance", "reset", "delete"] as const)("never writes after a raced %s", async kind => {
    const fixture = await applyFixture();
    const { request, origin, checkout } = fixture;
    const next = kind === "advance"
      ? git(checkout, "commit-tree", `${request.target.head}^{tree}`, "-p", request.target.head, "-m", "Concurrent advance").trim()
      : kind === "reset" ? request.target.baseSha : null;
    let raced: ReturnType<typeof gitState> | undefined;
    const { apply, calls } = await stubApply(fixture, { beforePush() {
      if (kind === "advance") git(checkout, "push", origin, `${next}:${ref}`);
      else if (next) git(origin, "update-ref", ref, next);
      else git(origin, "update-ref", "-d", ref);
      raced = gitState(fixture);
    } });
    expect(await apply()).toMatchObject({ status: "hold", reason: "update-unconfirmed", observedHead: next });
    expect(gitState(fixture)).toEqual(raced);
    expect(calls.map(args => args[0])).toEqual(["ls-remote", "push", "ls-remote"]);
  });

  it.each([
    [{ loseResponse: true }, "applied", "candidate"],
    [{ skipPush: true }, "hold", "original"],
    [{ failReadback: true }, "hold", "unknown"],
  ] as const)("reports the observed ref with transport behavior %j", async (options, status, observed) => {
    const fixture = await applyFixture();
    const old = fixture.request.target.head;
    const { apply, calls } = await stubApply(fixture, options);
    const result = await apply();
    expect(result).toMatchObject({
      status, observedHead: observed === "original" ? old : observed === "unknown" ? null : fixture.candidate.head,
    });
    if (status === "hold") expect(result).toMatchObject({ reason: "update-unconfirmed" });
    expect(readRef(fixture)).toBe(observed === "original" ? old : fixture.candidate.head);
    expect(calls.map(args => args[0])).toEqual(["ls-remote", "push", "ls-remote"]);
  });

  it.each<[string, string, (fixture: ApplyFixture) => void]>([
    ["wrong sandbox", "outside-admission", f => { f.input.admission.project = "other"; }],
    ["default ref destination", "outside-admission", f => { f.request.target.headRef = "main"; }],
    ["another destination", "live-state-unavailable", f => { f.repository.full_name = "example/sibling"; }],
    ["another repository ID under the same name", "live-state-unavailable", f => { f.repository.id++; }],
    ["fork", "stale-pr", f => { f.pull.head.repo.full_name = "example/fork"; }],
    ["another PR", "stale-pr", f => {
      f.pull.number++;
      f.api.set(`repos/${f.request.target.repo}/issues/${f.pull.number}/comments?per_page=100`, [[]]);
    }],
    ["different ref", "stale-pr", f => { f.pull.head.ref = "another-ref"; }],
    ["changed default branch", "live-state-unavailable", f => { f.repository.default_branch = "trunk"; }],
    ["changed base", "stale-pr", f => {
      f.base.object.sha = f.pull.base.sha = f.request.target.head;
      f.api.set(f.policyPath.replace(f.request.target.baseSha, f.base.object.sha), f.api.get(f.policyPath));
    }],
    ["disabled policy", "policy-disabled", f => { f.api.set(f.policyPath, '{"version":1,"actions":{"repair":false}}'); }],
    ["changed policy", "policy-changed", f => { f.api.set(f.policyPath, '{"version":1,"protectedPaths":["src"]}'); }],
    ["different author ID", "stale-pr", f => { f.pull.user.id++; }],
    ["revoked authority", "stale-pr", f => { f.pull.author_association = "NONE"; }],
    ["draft", "stale-pr", f => { f.pull.draft = true; }],
    ["queued merge", "stale-pr", f => { f.pull.auto_merge = {}; }],
    ["missing auto-merge state", "live-state-unavailable", f => { f.pull.auto_merge = undefined; }],
    ["hold label", "stale-pr", f => { f.pull.labels.push({ name: "manager:needs-human" }); }],
    ["wrong original head", "stale-pr", f => {
      const prefix = `repos/${f.request.target.repo}/commits/`;
      for (const [path, data] of f.api) {
        if (path.startsWith(prefix + f.request.target.head)) f.api.set(path.replace(f.request.target.head, f.request.target.baseSha), data);
      }
      f.pull.head.sha = f.request.target.baseSha;
    }],
    ["wrong proposed parent", "candidate-changed", f => {
      f.candidate.head = git(f.checkout, "commit-tree", `${f.request.target.head}^{tree}`, "-p", f.request.target.baseSha, "-m", "Wrong parent").trim();
    }],
    ["wrong proposed tree", "candidate-changed", f => { f.candidate.tree = "d".repeat(40); }],
    ["wrong implementation receipt", "implementation-unverified", f => { f.implementation.snapshot.receipt.profile = "other"; }],
    ["wrong review receipt", "review-unverified", f => { f.verdict.snapshot.receipt.sessionId = "invalid"; }],
    ["wrong protected receipt scope", "review-unverified", f => { Object.assign(f.verdict.snapshot.task.source, { ownerId: 10 }); }],
    ["wrong review digest", "review-not-clear", f => { f.verdict.file = review(f.candidate, "f".repeat(64)).file;
      f.verdict.snapshot.task.result.artifacts = [f.verdict.file.artifact]; }],
  ])("holds for %s with no Git transport or ref changes", async (_case, reason, change) => {
    const fixture = await applyFixture();
    change(fixture);
    const before = gitState(fixture);
    const { apply, calls } = await stubApply(fixture);
    expect(await apply()).toEqual({ status: "hold", reason });
    expect(calls).toEqual([]);
    expect(gitState(fixture)).toEqual(before);
  });
});

function workflowFixture(f: ReturnType<typeof controllerFixture>) {
  const { repository, ref, sha, runId } = f.caller;
  const run = { ...f.run, run_attempt: 1, status: "in_progress", repository: { ...f.run.repository, private: true } };
  const workflow = scheduledRepairWorkflow({
    GH_MANAGER_FLEET_REPAIR: "true", GH_MANAGER_DRY_RUN: "false", GITHUB_EVENT_NAME: "schedule",
    GITHUB_REPOSITORY: repository, GITHUB_REF: ref, GITHUB_SHA: sha, GITHUB_RUN_ID: runId, GITHUB_RUN_ATTEMPT: "1",
    GITHUB_WORKFLOW_REF: `${repository}/${f.config.callerWorkflow}@${ref}`, MORPHEUS_SHA: sha,
    GH_MANAGER_REPAIR_APPROVAL: JSON.stringify({ ...f.config, callerSha: sha, toolingSha: sha }),
  });
  if (!workflow) throw new Error("fixture must match the protected caller");
  return { workflow, run };
}

describe("protected scheduled repair proof", () => {
  it("requires the current first private natural schedule attempt", () => {
    const f = controllerFixture();
    const { workflow, run } = workflowFixture(f);
    expect(scheduledRepairRun(workflow, run)).toEqual(f.fixture.request);
    for (const change of [
      { id: 124 }, { run_attempt: 2 }, { event: "workflow_dispatch" }, { status: "completed" },
      { path: ".github/workflows/other.yml" }, { repository: { ...run.repository, private: false } },
    ]) expect(scheduledRepairRun(workflow, { ...run, ...change })).toBeUndefined();
    expect(scheduledRepairRun({ ...workflow, context: { ...workflow.context, attempt: "2" } }, run)).toBeUndefined();
  });

  it.each(["verified", "stale-proof", "sealed-replaced", "review-replaced", "cancelled", "pending"])(
    "attempts the expected-head write only with verified proof (%s)", async scenario => {
      const f = controllerFixture();
      const { workflow, run } = workflowFixture(f);
      const verified = await f.execute();
      if (verified.status !== "verified") throw new Error(verified.reason);
      const proof = scheduledRepairProof(workflow, verified);
      const fixture = await applyFixture();
      const { calls } = await stubApply(fixture);
      const before = gitState(fixture);
      const review = f.find({ rootId: f.config.project, taskId: proof.review })!;
      if (scenario === "stale-proof") proof.binding = "b".repeat(64);
      if (scenario === "sealed-replaced") review.snapshot.task.inputs![0]!.generation = "556";
      if (scenario === "review-replaced") review.snapshot.receipt.sessionId = id(99);
      if (scenario === "cancelled") Object.assign(review.snapshot.task, { cancelRequestedAt: scheduledAt });
      if (scenario === "pending") review.snapshot.task.state = "TASK_STATE_WORKING";
      f.submit.mockClear();
      const applied = await applyScheduledFleetRepair({ workflow, run, proof, checkout: f.fixture.checkout,
        token: fixture.input.token }, { uid: f.config.controllerUid, call: f.call });
      expect(f.submit).not.toHaveBeenCalled();
      if (scenario === "verified") {
        const { target } = f.fixture.request;
        const url = `https://github.com/${target.repo}.git`;
        const ref = `refs/heads/${target.headRef}`;
        const read = ["ls-remote", "--exit-code", "--refs", "--", url, ref];
        expect(applied).toMatchObject({ status: "applied", observedHead: verified.candidate.head });
        expect(calls).toEqual([read, ["push", "--no-verify", "--no-follow-tags", `--force-with-lease=${ref}:${target.head}`,
          "--", url, `${verified.candidate.head}:${ref}`], read]);
      } else {
        expect(applied).toEqual({ status: "hold", reason: scenario === "stale-proof" ? "outside-admission" : "review-unverified" });
        expect(calls).toEqual([]);
        expect(gitState(fixture)).toEqual(before);
      }
    },
  );
});

describe("scheduled Fleet repair verification", () => {
  it("reconstructs review evidence from the same deterministic candidate and only its repair delta", async () => {
    const fixture = setup();
    const candidate = await prepare(fixture);
    const proof = buildRepairReviewEvidence(fixture.checkout, fixture.request, fixture.patch);
    expect(proof).toEqual({
      head: candidate.head, tree: candidate.tree,
      diff: expect.stringMatching(/^diff --git a\/src\/result.txt b\/src\/result.txt\n[\s\S]*\n-broken\n\+repaired\n$/),
    });
    expect(buildRepairReviewEvidence(fixture.checkout, fixture.request, Buffer.from("other bytes")))
      .toEqual({ hold: "patch-does-not-apply" });
  });

  it("uses the protected run, ref and literal path bounds at the caller", () => {
    const { request } = sourceFixture();
    const atLimit = { ...request, runId: "1".repeat(128), target: { ...request.target, headRef: "a".repeat(255) } };
    expect(JSON.parse(repairImplementationBrief(atLimit)).request).toEqual(atLimit);
    for (const invalid of [
      { runId: "01" }, { runId: "1".repeat(129) }, { target: { ...request.target, headRef: "a".repeat(256) } },
      { allowedPaths: ["a//b"] }, { allowedPaths: ["a/.Git/b"] }, { allowedPaths: ["a", "a"] },
    ]) expect(() => repairImplementationBrief({ ...request, ...invalid })).toThrow();
  });
  it("reconstructs the exact single-parent commit and tree and reads both private results again", async () => {
    const fixture = setup();
    const { author, implementation, input, patch, request } = fixture;
    put(fixture.checkout, "src/other.txt", "local dirty edit\n");
    const before = gitState(fixture);
    const tree = git(author, "write-tree").trim();
    const head = git(author, "-c", "user.name=Morpheus GitHub Manager", "-c", "user.email=manager@users.noreply.github.com",
      "commit-tree", tree, "-p", request.target.head, "-m", "Apply scheduled Manager repair").trim();
    const candidate = await prepare(fixture);
    expect(candidate).toEqual({
      request, head, tree, implementation: {
        ...implementation.submission, attemptId: id(11), admissionId: id(12), sessionId: id(13), hostId: "mac",
        slotId: "standard", artifact: { ...implementation.file.artifact, sha256: hash(patch) },
      },
    });
    const verdict = review(candidate);
    const { calls, client } = transport(implementation, verdict);
    expect(await verifyFleetRepair(input, candidate, verdict.submission, client)).toEqual({
      status: "verified", candidate, review: {
        ...verdict.submission, attemptId: id(21), admissionId: id(22), sessionId: id(23), hostId: "mac",
        slotId: "standard", artifact: verdict.file.artifact,
      },
    });
    expect(calls).toEqual([`get:${id(10)}`, `download:${id(10)}`, `get:${id(20)}`, `download:${id(20)}`]);
    expect(gitState(fixture)).toEqual(before);
  });

  it.each([
    ["head", "b".repeat(40)], ["baseSha", "c".repeat(40)], ["ownerId", 10],
    ["repo", "example/sibling"], ["headRef", "owner-sibling"], ["pr", 32],
  ] as const)("holds on a live %s change before accessing Fleet", async (field, changed) => {
    const fixture = setup();
    const { implementation, input } = fixture;
    const candidate = await prepare(fixture);
    const verdict = review(candidate);
    const { calls, client } = transport(implementation, verdict);
    const current = { ...input.current, [field]: changed };
    expect(await verifyFleetRepair({ ...input, current }, candidate, verdict.submission, client))
      .toEqual({ status: "hold", reason: "stale-pr" });
    expect(calls).toEqual([]);
  });

  it("holds for an ineligible PR and a checkout that moved", async () => {
    const fixture = setup();
    const { checkout, implementation, input } = fixture;
    const candidate = await prepare(fixture);
    const verdict = review(candidate);
    const { client } = transport(implementation, verdict);
    expect(await verifyFleetRepair({ ...input, current: undefined }, candidate, verdict.submission, client))
      .toEqual({ status: "hold", reason: "stale-pr" });
    git(checkout, "commit", "--allow-empty", "-m", "Concurrent local head");
    const before = gitState(fixture);
    expect(await verifyFleetRepair(input, candidate, verdict.submission, client))
      .toEqual({ status: "hold", reason: "stale-checkout" });
    expect(gitState(fixture)).toEqual(before);
  });

  it("holds for changed bytes, changed storage generation, and a replacement implementation", async () => {
    const fixture = setup();
    const { author, implementation, input, request } = fixture;
    const candidate = await prepare(fixture);
    const verdict = review(candidate);
    const before = gitState(fixture);
    implementation.file.bytes = Buffer.alloc(fixture.patch.length, 42).toString("base64");
    expect(await verifyFleetRepair(input, candidate, verdict.submission, transport(implementation, verdict).client))
      .toEqual({ status: "hold", reason: "implementation-unverified" });
    implementation.file.bytes = fixture.patch.toString("base64");
    implementation.file.artifact.generation = "987654321002";
    expect(await verifyFleetRepair(input, candidate, verdict.submission, transport(implementation, verdict).client))
      .toEqual({ status: "hold", reason: "implementation-unverified" });
    const replacement = fleetResult(12, repairImplementationBrief(request), request.target.head, patchName, makePatch(author, "src/result.txt", "other repair\n"));
    expect(await verifyFleetRepair({ ...input, implementation: replacement.submission }, candidate, verdict.submission,
      transport(replacement, verdict).client)).toEqual({ status: "hold", reason: "candidate-changed" });
    expect(gitState(fixture)).toEqual(before);
  });

  it("holds when review is replayed across scheduled runs, candidate bindings, or artifacts", async () => {
    const fixture = setup();
    const { implementation, input, request } = fixture;
    const candidate = await prepare(fixture);
    const foreign = { ...candidate, request: { ...request, runId: "234" } };
    const cases = [
      [review(foreign), "review-unverified"],
      [review({ ...candidate, head: request.target.head }), "review-unverified"],
      [review(candidate, repairCandidateDigest(foreign)), "review-not-clear"],
      [review(candidate, repairCandidateDigest(candidate), "findings"), "review-not-clear"],
    ] as const;
    for (const [verdict, reason] of cases) {
      expect(await verifyFleetRepair(input, candidate, verdict.submission, transport(implementation, verdict).client))
        .toEqual({ status: "hold", reason });
    }
  });

  it.each(["attemptId", "admissionId", "sessionId"] as const)("requires an independent review %s", async key => {
    const fixture = setup();
    const { implementation, input } = fixture;
    const candidate = await prepare(fixture);
    const verdict = review(candidate);
    verdict.snapshot.receipt[key] = candidate.implementation[key];
    if (key === "attemptId") {
      verdict.snapshot.task.lastAttempt.id = verdict.snapshot.receipt.attemptId;
      const objectName = `factory/${verdict.submission.taskId}/${verdict.snapshot.receipt.attemptId}/${reviewName}`;
      verdict.snapshot.task.result.artifacts[0]!.objectName = objectName;
      verdict.file.artifact.objectName = objectName;
    }
    expect(await verifyFleetRepair(input, candidate, verdict.submission, transport(implementation, verdict).client))
      .toEqual({ status: "hold", reason: "non-independent-review" });
  });

  it("treats UUID letter case as the same review invocation identity", async () => {
    const fixture = setup();
    const { implementation, input } = fixture;
    const candidate = await prepare(fixture);
    const verdict = review(candidate);
    verdict.snapshot.receipt.sessionId = candidate.implementation.sessionId.toUpperCase();
    expect(await verifyFleetRepair(input, candidate, verdict.submission, transport(implementation, verdict).client))
      .toEqual({ status: "hold", reason: "non-independent-review" });
  });

  it("rejects a mismatched or unverified review receipt before downloading", async () => {
    const fixture = setup();
    const { implementation, input } = fixture;
    const candidate = await prepare(fixture);
    const verdict = review(candidate);
    verdict.snapshot.receipt.terminationVerified = false;
    const { client, calls } = transport(implementation, verdict);
    expect(await verifyFleetRepair(input, candidate, verdict.submission, client)).toEqual({ status: "hold", reason: "review-unverified" });
    expect(calls).toEqual([`get:${id(10)}`, `download:${id(10)}`, `get:${id(20)}`]);
  });

  it.each([
    [{}, "AGENTS.md", "protected-path"],
    [{ original: ".github/original.yml" }, "src/result.txt", "protected-path"],
    [{ protectedPaths: ["src/other.txt"] }, "src/other.txt", "protected-path"],
    [{ visual: true }, "src/result.txt", "visual-evidence-required"],
  ] as const)("holds for candidate scope and evidence gates", async (options, path, reason) => {
    const fixture = setup(options, path);
    const before = gitState(fixture);
    expect(await prepareFleetRepair(fixture.input, transport(fixture.implementation).client)).toEqual({ status: "hold", reason });
    expect(gitState(fixture)).toEqual(before);
  });

  it.each(["symlink", "gitlink"] as const)("holds for a staged %s in the repair patch", async mode => {
    const fixture = setup({}, "src/link", (author, path = "src/link") => {
      if (mode === "symlink") {
        symlinkSync("other.txt", join(author, path));
        git(author, "-c", "core.symlinks=true", "add", "--", path);
      } else {
        const head = git(author, "rev-parse", "HEAD").trim();
        git(author, "update-index", "--add", "--cacheinfo", `160000,${head},${path}`);
      }
      return stagedPatch(author);
    });
    expect(await prepareFleetRepair(fixture.input, transport(fixture.implementation).client))
      .toEqual({ status: "hold", reason: "unsupported-file-mode" });
  });

  it.each(["repair", "review"] as const)("holds when the base policy disables %s", async action => {
    const fixture = setup({ actions: { [action]: false } });
    expect(await prepareFleetRepair(fixture.input, transport(fixture.implementation).client))
      .toEqual({ status: "hold", reason: "policy-disabled" });
  });

  it("holds when the base commit is a sibling of the PR head", async () => {
    const { checkout, request, patch } = setup();
    const base = request.target.baseSha;
    const baseSha = git(checkout, "commit-tree", `${base}^{tree}`, "-p", base, "-m", "Advanced base").trim();
    const target = { ...request.target, baseSha };
    const divergentRequest = { ...request, target };
    const implementation = fleetResult(10, repairImplementationBrief(divergentRequest), target.head, patchName, patch);
    const input = { checkout, request: divergentRequest, current: { ...target }, implementation: implementation.submission };
    expect(await prepareFleetRepair(input, transport(implementation).client))
      .toEqual({ status: "hold", reason: "unsupported-base" });
  });

  it("holds for broader scope and a conflicting patch without changing any Git state", async () => {
    const fixture = setup();
    const { author, input, request } = fixture;
    const brief = repairImplementationBrief(request);
    const before = gitState(fixture);
    const broader = fleetResult(10, brief, request.target.head, patchName, makePatch(author, "src/other.txt"));
    const conflicting = fleetResult(10, brief, request.target.head, patchName, Buffer.from(
      fixture.patch.toString("utf8").replace("-broken\n", "-does not match\n")));
    expect(await prepareFleetRepair(input, transport(broader).client)).toEqual({ status: "hold", reason: "out-of-scope" });
    expect(await prepareFleetRepair(input, transport(conflicting).client)).toEqual({ status: "hold", reason: "patch-does-not-apply" });
    expect(gitState(fixture)).toEqual(before);
  });
});
