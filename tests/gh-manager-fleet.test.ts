import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ghManagerApply, ghManagerPrompt, ghManagerSweep } from "../src/cli/gh-manager.js";
import { fleetPilot, fleetSubmission, fleetSubmitOperation, readFleetDecision, requestManagerTriage, routeFleetPilot, type FleetTarget } from "../src/gh-manager/fleet-pilot.js";
import { scheduledRepairWorkflow } from "../src/gh-manager/fleet-repair-controller.js";
import { execute, fetchLiveState, fetchMarker, fetchOpenPullRequests, fetchPolicy } from "../src/gh-manager/github.js";
import { GhManagerPolicy } from "../src/gh-manager/policy.js";
import { parseMarker, sweep, type PullRequestFacts } from "../src/gh-manager/sweep.js";
import { sessionPushed } from "../src/gh-manager/verify.js";

vi.mock("../src/gh-manager/github.js", { spy: true });
vi.mock("../src/gh-manager/verify.js", { spy: true });

const repo = "cpheinrich/morpheus";
const head = "a".repeat(40);
const moved = "b".repeat(40);
const taskId = "11111111-1111-4111-8111-111111111111";
const attemptId = "22222222-2222-4222-8222-222222222222";
const policy = GhManagerPolicy.parse({ version: 1 });
const target: FleetTarget = { repo, project: "morpheus-manager-triage", ownerId: 101, pr: 17, head, base: "main", route: "triage" };
const second = { ...target, repo: "example/morpheus", project: "example-manager", ownerId: 303 };
const now = new Date("2026-12-01T00:00:00Z");

function pr(overrides: Partial<PullRequestFacts> = {}): PullRequestFacts {
  return {
    number: 17, title: "Draft profile summary", author: "fixture-owner", authorId: 101, authorAssociation: "OWNER",
    headRepository: repo, baseRepository: repo, baseRef: "main", headRefName: "profile-summary", headSha: head,
    isDraft: true, isCrossRepository: false, headCommittedAt: "2026-11-01T00:00:00Z", createdAt: "2026-11-01T00:00:00Z",
    labels: [], autoMerge: false, mergeable: "MERGEABLE", checks: [], ...overrides,
  };
}

function completion(overrides: Record<string, unknown> = {}, selected = target) {
  const text = JSON.stringify({
    version: 1, pr: 17, head, action: "incomplete", summary: "The draft is incomplete.",
    reasoning: "The roadmap still requires an export.", missing: "Add the report export.", ...overrides,
  });
  const artifact = {
    name: "decision.json", type: "application/json", size: Buffer.byteLength(text),
    objectName: `factory/${taskId}/${attemptId}/decision.json`, generation: "12345678901234567890",
    sha256: createHash("sha256").update(text).digest("hex"),
  };
  const source = { project: selected.project, revision: head, checkout: "git",
    ...(selected === target ? {} : { profile: "manager-triage-packet-v1", repo: selected.repo, ownerId: selected.ownerId, base: selected.base, pr: selected.pr }) };
  const selection = { provider: "claude", model: "claude-test-model", gateway: "fixture-gateway" };
  const worker = { hostId: "fixture-host", slotId: "fixture-slot" };
  const request = fleetSubmission(selected);
  return {
    task: {
      id: taskId, contextId: "c".repeat(64), brief: { messageId: request.messageId, text: request.text, role: "ROLE_USER" },
      eligibleSlots: [worker.slotId],
      source, selection, state: "TASK_STATE_COMPLETED", attempt: null,
      lastAttempt: { ...worker, id: attemptId }, result: { artifacts: [artifact] },
    },
    receipt: {
      ...worker, source, selection, taskId, attemptId, state: "TASK_STATE_COMPLETED",
      launch: "session", terminationVerified: true, admissionId: "33333333-3333-4333-8333-333333333333",
      sessionId: "44444444-4444-4444-8444-444444444444", profile: "manager-triage-packet-v1",
    },
    bytes: Buffer.from(text).toString("base64"),
  };
}

describe("Fleet pilot admission", () => {
  const config = { enabled: "true", owner: "101", pr: "17" };
  const pilot = fleetPilot(repo, config);

  it("leaves native and deterministic routes as swept by default", () => {
    const prs = [pr(), pr({ number: 18, authorId: 202, isDraft: false, labels: ["agent-reviewed"] })];
    const base = sweep(prs, policy, now);
    expect(base.map(route => [route.number, route.route])).toEqual([[17, "session"], [18, "merge"]]);
    expect(routeFleetPilot(prs, base, fleetPilot(repo, { ...config, enabled: "false" }))).toEqual({ routed: base });
  });

  it("only admits the exact owner triage and holds the owner's other session routes", () => {
    const prs = [pr(), pr({ number: 18 }), pr({ number: 19, isDraft: false }), pr({ number: 20, authorId: 202 })];
    const base = sweep(prs, policy, now);
    const result = routeFleetPilot(prs, base, pilot);
    expect(result.target).toEqual(target);
    expect(result.routed.map(route => [route.number, route.route, route.fleet])).toEqual([
      [17, "session", "triage"], [18, "session", "hold"], [19, "session", "hold"], [20, "session", undefined],
    ]);
  });

  it.each([
    { authorId: 202 },
    { headRepository: "other/morpheus" },
    { baseRepository: "other/morpheus" },
    { isCrossRepository: true },
    { baseRef: "release" },
    { authorAssociation: "NONE" },
    { headSha: "invalid-head" },
    { isDraft: false },
    { autoMerge: true },
  ] satisfies Partial<PullRequestFacts>[])("does not submit a PR with %j", overrides => {
    const prs = [pr(overrides)];
    expect(routeFleetPilot(prs, sweep(prs, policy, now), pilot).target).toBeUndefined();
  });

  it("refuses invalid trusted configuration or absent authenticated identity", () => {
    expect(() => fleetPilot("other/morpheus", config)).toThrow("enrolled repository and Fleet project");
    expect(() => fleetPilot("other/morpheus", { ...config, project: target.project })).toThrow("enrolled repository and Fleet project");
    expect(() => fleetPilot(repo, { ...config, owner: "0" })).toThrow("numeric GitHub owner ID");
    expect(() => fleetPilot(repo, { ...config, pr: "1.5" })).toThrow("one PR number");
    const prs = [pr({ authorId: undefined })];
    expect(() => routeFleetPilot(prs, sweep(prs, policy, now), pilot)).toThrow("authenticated author ID");
  });

  it("does not bypass the native cooldown, triage policy or session budget", () => {
    const recent = [pr({ headCommittedAt: "2026-11-30T23:00:00Z" })];
    const disabled = GhManagerPolicy.parse({ version: 1, actions: { triage: false } });
    const capped = GhManagerPolicy.parse({ version: 1, maxSessionsPerRun: 1 });
    const prs = [pr(), pr({ number: 18, isDraft: false, authorId: 202 })];
    expect(routeFleetPilot(recent, sweep(recent, policy, now), pilot).target).toBeUndefined();
    expect(routeFleetPilot([pr()], sweep([pr()], disabled, now), pilot).target).toBeUndefined();
    expect(routeFleetPilot(prs, sweep(prs, capped, now), pilot).routed.map(route => route.reason)).toEqual([
      "session-budget", "needs-judgment",
    ]);
  });
});

describe("Fleet result binding", () => {
  it("preserves the legacy canonical bytes and SHA-256 even when input fields are reordered", () => {
    const request = fleetSubmission({ head, ...Object.fromEntries(Object.entries(target).filter(([key]) => key !== "head")) });
    expect(request).toMatchObject({
      rootId: "morpheus-manager-triage",
      text: '{"repo":"cpheinrich/morpheus","project":"morpheus-manager-triage","ownerId":101,"pr":17,"head":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","base":"main","route":"triage"}',
      messageId: "aee3e8aea6d42f67db43b84e569fc016b176b9f466160bd198436d031bd666a7",
    });
    expect(fleetSubmitOperation(target)).toBe("submit");
  });

  it("requires the profiled source for the second repository", () => {
    const result = completion({}, second);
    expect(fleetSubmitOperation(second)).toBe("submit_manager_triage");
    expect(readFleetDecision(result, second)?.action).toBe("incomplete");
    for (const fields of [{ profile: undefined }, { repo }, { project: target.project }, { ownerId: 101 }, { pr: 18 }]) {
      const source = { ...result.task.source, ...fields };
      expect(readFleetDecision({ ...result, task: { ...result.task, source }, receipt: { ...result.receipt, source } }, second)).toBeUndefined();
    }
  });
  it("submits identical bytes and key across ticks and scopes reads to the original task", async () => {
    const result = completion();
    const submit = vi.fn().mockResolvedValue({ task: result.task });
    const wait = vi.fn().mockResolvedValue(result);
    const download = vi.fn().mockResolvedValue({ artifact: result.task.result.artifacts[0], bytes: result.bytes });
    const client = { submit, wait, download };
    expect(await requestManagerTriage(target, client)).toEqual({ status: "verified", result });
    expect(await requestManagerTriage({ ...target }, client)).toEqual({ status: "verified", result });
    expect(submit.mock.calls).toEqual([[fleetSubmission(target)], [fleetSubmission(target)]]);
    const scope = { rootId: target.project, taskId };
    expect(wait.mock.calls).toEqual([[scope], [scope]]);
    expect(download.mock.calls).toEqual([[{ ...scope, name: "decision.json" }], [{ ...scope, name: "decision.json" }]]);
    expect(fleetSubmission({ ...target, head: moved }).messageId).not.toBe(fleetSubmission(target).messageId);
    expect(fleetSubmission(target)).toMatchObject({ provider: "claude", speed: "standard", display: {
      title: "Triage Morpheus PR #17", summary: "Classify the scheduled draft from its exact Git revision.", pullRequests: [17],
    } });
    expect(Object.keys(fleetSubmission(target)).sort()).toEqual(["display", "messageId", "project", "provider", "revision", "rootId", "speed", "text"]);
  });

  it.each([
    ["missing receipt", (f: ReturnType<typeof completion>) => ({ task: f.task, bytes: f.bytes })],
    ["wrong task", (f: ReturnType<typeof completion>) => ({ ...f, receipt: { ...f.receipt, taskId: f.receipt.sessionId } })],
    ["wrong attempt", (f: ReturnType<typeof completion>) => ({ ...f, receipt: { ...f.receipt, attemptId: "another-attempt" } })],
    ["wrong host", (f: ReturnType<typeof completion>) => ({ ...f, receipt: { ...f.receipt, hostId: "another-host" } })],
    ["unenrolled slot", (f: ReturnType<typeof completion>) => ({ ...f, task: { ...f.task, eligibleSlots: ["another-slot"] } })],
    ["missing profile", (f: ReturnType<typeof completion>) => ({ ...f, receipt: { ...f.receipt, profile: undefined } })],
    ["wrong source", (f: ReturnType<typeof completion>) => ({ ...f, receipt: { ...f.receipt, source: { ...f.receipt.source, revision: moved } } })],
    ["wrong project", (f: ReturnType<typeof completion>) => ({ ...f, task: { ...f.task, source: { ...f.task.source, project: "other" } } })],
    ["wrong provider", (f: ReturnType<typeof completion>) => ({ ...f, task: { ...f.task, selection: { ...f.task.selection, provider: "codex" } } })],
    ["unknown session", (f: ReturnType<typeof completion>) => ({ ...f, receipt: { ...f.receipt, launch: "unknown", sessionId: null } })],
    ["unverified cleanup", (f: ReturnType<typeof completion>) => ({ ...f, receipt: { ...f.receipt, terminationVerified: false } })],
    ["missing artifact", (f: ReturnType<typeof completion>) => ({ ...f, task: { ...f.task, result: { artifacts: [] } } })],
    ["wrong bytes", (f: ReturnType<typeof completion>) => ({ ...f, bytes: completion({ action: "dormant" }).bytes })],
  ] as const)("rejects %s", (_label, change) => {
    expect(readFleetDecision(change(completion()), target)).toBeUndefined();
  });

  it.each([
    { head: moved }, { pr: 18 }, { action: "merge" }, { action: "ready" }, { action: "escalate" }, { body: "replace the PR text" },
  ])("rejects decision fields %j even with a matching artifact digest", overrides => {
    expect(readFleetDecision(completion(overrides), target)).toBeUndefined();
  });

  it.each([
    ["TASK_STATE_FAILED", "task-not-completed"], ["TASK_STATE_SUBMITTED", "pending"], ["TASK_STATE_WORKING", "pending"],
    ["TASK_STATE_INPUT_REQUIRED", "task-not-completed"], ["TASK_STATE_CANCELED", "task-not-completed"],
  ])("does not download when the state is %s", async (state, status) => {
    const result = completion();
    const download = vi.fn();
    expect(await requestManagerTriage(target, {
      submit: vi.fn().mockResolvedValue({ task: result.task }),
      wait: vi.fn().mockResolvedValue({ ...result, task: { ...result.task, state } }),
      download,
    })).toEqual({ status });
    expect(download).not.toHaveBeenCalled();
  });

  it("refuses bytes downloaded from a different storage generation", async () => {
    const result = completion();
    expect(await requestManagerTriage(target, {
      submit: vi.fn().mockResolvedValue({ task: result.task }), wait: vi.fn().mockResolvedValue(result),
      download: vi.fn().mockResolvedValue({ artifact: { ...result.task.result.artifacts[0], generation: "9" }, bytes: result.bytes }),
    })).toEqual({ status: "artifact-mismatch" });
  });

  it("leaves transport failures for the workflow to hold", async () => {
    const wait = vi.fn();
    const download = vi.fn();
    await expect(requestManagerTriage(target, {
      submit: vi.fn().mockRejectedValue(new Error("fixture transport failure")), wait, download,
    })).rejects.toThrow("fixture transport failure");
    expect(wait).not.toHaveBeenCalled();
    expect(download).not.toHaveBeenCalled();
  });
});

describe("Fleet pilot CLI boundaries", () => {
  let directory: string;
  let sweepFile: string;
  let envelope: string;
  let outcome: string;
  let outputs: string;

  function live(overrides: Partial<PullRequestFacts> = {}) {
    const facts = pr(overrides);
    return {
      facts, open: true, branch: facts.headRefName, base: "main", sessionPushed: "unverified" as const,
      headSha: facts.headSha, title: facts.title, headRefName: facts.headRefName, isDraft: facts.isDraft,
      body: "", autoMerge: facts.autoMerge, labels: facts.labels, changedFiles: [], cancelledRunIds: [],
    };
  }

  beforeEach(() => {
    directory = mkdtempSync(join(tmpdir(), "manager-fleet-test-"));
    sweepFile = join(directory, "sweep.json");
    envelope = join(directory, "envelope.json");
    outcome = join(directory, "outcome.json");
    outputs = join(directory, "outputs");
    vi.stubEnv("GITHUB_OUTPUT", outputs);
    vi.stubEnv("GH_MANAGER_FLEET_PILOT", "true");
    vi.stubEnv("GH_MANAGER_FLEET_OWNER_ID", "101");
    vi.stubEnv("GH_MANAGER_FLEET_PR", "17");
    vi.stubEnv("GH_MANAGER_FLEET_RESULT", envelope);
    vi.stubEnv("GITHUB_EVENT_NAME", "schedule");
    vi.stubEnv("GH_MANAGER_CHECKOUT", directory);
    vi.mocked(fetchPolicy).mockReturnValue(policy);
    vi.mocked(fetchOpenPullRequests).mockReturnValue([pr(), pr({ number: 20, authorId: 202 })]);
    vi.mocked(fetchLiveState).mockReturnValue(live());
    vi.mocked(fetchMarker).mockReturnValue(undefined);
    vi.mocked(sessionPushed).mockReturnValue("nothing");
    vi.mocked(execute).mockImplementation(() => {});
    ghManagerSweep(repo, sweepFile);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetAllMocks();
    rmSync(directory, { recursive: true, force: true });
  });

  function apply(nativeDecision?: string) {
    expect(ghManagerApply(repo, "17", sweepFile, nativeDecision, outcome, false)).toBe(0);
    return JSON.parse(readFileSync(outcome, "utf8"));
  }

  it("excludes the owner from the native matrix and native prompt, even with missing Fleet evidence", () => {
    const output = readFileSync(outputs, "utf8").split("\n");
    expect(output).toContain("sessions=[20]");
    expect(output).toContain("apply-sessions=[17,20]");
    expect(output).toContain(`fleet-request=${JSON.stringify(target)}`);
    expect(() => ghManagerPrompt(repo, "17", sweepFile, undefined)).toThrow("was not routed to a session");
    const decision = join(directory, "decision-17.json");
    writeFileSync(decision, Buffer.from(completion().bytes, "base64"));
    writeFileSync(join(directory, "session-result-17.json"), "{}");
    expect(apply(decision)).toEqual({ number: 17, verdict: "wait", overridden: "Fleet has no verified triage result", did: [] });
    expect(execute).not.toHaveBeenCalled();
  });

  it("runs native sessions as before when unconfigured", () => {
    vi.stubEnv("GITHUB_OUTPUT", join(directory, "non-pilot-outputs"));
    vi.stubEnv("GH_MANAGER_FLEET_PILOT", "false");
    ghManagerSweep(repo, sweepFile);
    const output = readFileSync(join(directory, "non-pilot-outputs"), "utf8").split("\n");
    expect(output).toContain("sessions=[17,20]");
    expect(output).toContain("apply-sessions=[17,20]");
    expect(output.some(line => line.startsWith("fleet-request="))).toBe(false);
  });

  it.each([
    { name: "approved", matches: true },
    { name: "existing triage preset", matches: true, pilot: 18 },
    { name: "disabled", env: { GH_MANAGER_FLEET_REPAIR: "false" } },
    { name: "dry run", env: { GH_MANAGER_DRY_RUN: "true" } },
    { name: "manual event", env: { GITHUB_EVENT_NAME: "workflow_dispatch" } },
    { name: "wrong caller pin", matches: true, rejected: true, env: { GITHUB_SHA: moved } },
    { name: "wrong caller ref", matches: true, rejected: true, pilot: 17, env: { GITHUB_REF: "refs/heads/other" } },
    { name: "wrong tooling pin", matches: true, rejected: true, env: { MORPHEUS_SHA: moved } },
    { name: "moved head", facts: { headSha: moved } },
    { name: "wrong owner", facts: { authorId: 404 } },
    { name: "budget exhausted", budget: 0 },
  ])("reserves only an exact budgeted repair ($name)", ({ matches, rejected, env, facts, budget, pilot }) => {
    const approval = {
      callerRepository: "example/operations", callerWorkflow: ".github/workflows/manager.yml", callerSha: head, toolingSha: head,
      project: "repair", controllerUid: "controller", implementation: { uid: "impl", hostId: "a", slotId: "a", provider: "claude" },
      review: { uid: "review", hostId: "b", slotId: "b", provider: "claude" },
      approval: { target: { repo, ownerId: 101, pr: 17, base: "main", baseSha: head, headRef: "profile-summary", head },
        allowedPaths: ["src/result.ts"] },
    };
    const out = join(directory, "repair-outputs");
    for (const [key, value] of Object.entries({ GITHUB_OUTPUT: out, GH_MANAGER_FLEET_REPAIR: "true", GH_MANAGER_DRY_RUN: "false",
      GH_MANAGER_FLEET_PILOT: String(pilot !== undefined), GH_MANAGER_FLEET_PR: String(pilot ?? 17),
      GITHUB_REPOSITORY: "example/operations", GITHUB_REF: "refs/heads/main", GITHUB_SHA: head,
      GITHUB_WORKFLOW_REF: "example/operations/.github/workflows/manager.yml@refs/heads/main", GITHUB_RUN_ID: "123",
      GITHUB_RUN_ATTEMPT: "1", MORPHEUS_SHA: head, GH_MANAGER_REPAIR_APPROVAL: JSON.stringify(approval), ...env })) vi.stubEnv(key, value);
    if (budget !== undefined) vi.mocked(fetchPolicy).mockReturnValue({ ...policy, maxSessionsPerRun: budget });
    vi.mocked(fetchOpenPullRequests).mockReturnValue([pr({ title: "Ready owner change", isDraft: false, ...facts }),
      ...(pilot === 18 ? [pr({ number: 18 })] : []), pr({ number: 20, authorId: 202 })]);
    ghManagerSweep(repo, sweepFile);
    const output = readFileSync(out, "utf8").split("\n");
    const sessions = budget === 0 ? "[]" : matches ? "[20]" : "[17,20]";
    expect(output).toContain(`sessions=${sessions}`);
    expect(output).toContain(`apply-sessions=${pilot === 18 ? "[18,20]" : sessions}`);
    expect(output.filter(line => line.startsWith("fleet-request="))).toEqual(
      pilot === 18 ? [`fleet-request=${JSON.stringify({ ...target, pr: 18 })}`] : [],
    );
    expect(output.includes("fleet-repair-reserved=true")).toBe(matches === true);
    if (matches) {
      const workflow = scheduledRepairWorkflow(process.env);
      if (rejected) expect(workflow).toBeUndefined();
      else expect(workflow).toMatchObject({ config: { approval: approval.approval } });
      const file = JSON.parse(readFileSync(sweepFile, "utf8"));
      expect(file.fleetRepair).toBe(17);
      expect(file.routed.find((route: { number: number }) => route.number === 17)?.fleet).toBeUndefined();
      expect(() => ghManagerPrompt(repo, "17", sweepFile, undefined)).toThrow("was not routed to a session");
      expect(apply()).toEqual({ number: 17, verdict: "wait", overridden: "reserved for scheduled Fleet repair", did: [] });
      expect(execute).not.toHaveBeenCalled();
    }
  });

  it("uses the second repository's trusted caller configuration and live identity at apply", () => {
    const facts = { headRepository: second.repo, baseRepository: second.repo, authorId: second.ownerId };
    vi.stubEnv("GH_MANAGER_FLEET_PROJECT", second.project);
    vi.stubEnv("GH_MANAGER_FLEET_OWNER_ID", String(second.ownerId));
    vi.mocked(fetchOpenPullRequests).mockReturnValue([pr(facts), pr({ ...facts, number: 20, authorId: 202 })]);
    ghManagerSweep(second.repo, sweepFile);
    expect(readFileSync(outputs, "utf8")).toContain("artifact-target=~example~morpheus~");
    expect(readFileSync(outputs, "utf8")).toContain("artifact-target=morpheus");
    const file = JSON.parse(readFileSync(sweepFile, "utf8"));
    expect(file.fleetTarget).toEqual(second);
    expect(file.routed.map((route: { fleet?: string }) => route.fleet)).toEqual(["triage", undefined]);
    writeFileSync(envelope, JSON.stringify(completion({}, second)));
    vi.mocked(fetchLiveState).mockReturnValue(live(facts));
    const applySecond = (dryRun = false) => {
      ghManagerApply(second.repo, "17", sweepFile, undefined, outcome, dryRun);
      return JSON.parse(readFileSync(outcome, "utf8"));
    };
    for (const field of [{ repo }, { project: "wrong-project" }, { ownerId: 202 }, { pr: 20 }]) {
      writeFileSync(sweepFile, JSON.stringify({ ...file, fleetTarget: { ...second, ...field } }));
      expect(applySecond().did).toEqual([]);
    }
    writeFileSync(sweepFile, JSON.stringify(file));
    expect(applySecond(true).did).toEqual([]);
    vi.stubEnv("GITHUB_EVENT_NAME", "workflow_dispatch");
    expect(applySecond().did).toEqual([]);
    vi.stubEnv("GITHUB_EVENT_NAME", "schedule");
    vi.mocked(fetchLiveState).mockReturnValue(live({ ...facts, headSha: moved }));
    expect(applySecond().did).toEqual([]);
    vi.mocked(fetchLiveState).mockReturnValue(live({ ...facts, authorId: 202 }));
    expect(applySecond().did).toEqual([]);
    expect(execute).not.toHaveBeenCalled();
    vi.mocked(fetchLiveState).mockReturnValue(live(facts));
    expect(applySecond().did).toEqual(["comment", "add-label manager:incomplete"]);
    expect(fetchLiveState).toHaveBeenLastCalledWith(second.repo, 17);
    expect(sessionPushed).toHaveBeenLastCalledWith(directory, head, head, "origin/main");

    vi.mocked(execute).mockClear();
    delete file.routed[0].fleet;
    writeFileSync(sweepFile, JSON.stringify(file));
    expect(applySecond().did).toEqual([]);
    expect(execute).not.toHaveBeenCalled();
    const decision = join(directory, "decision-20.json");
    writeFileSync(decision, Buffer.from(completion({ pr: 20 }).bytes, "base64"));
    vi.mocked(fetchLiveState).mockReturnValue(live({ ...facts, number: 20, authorId: 202 }));
    ghManagerApply(second.repo, "20", sweepFile, decision, outcome, false);
    expect(JSON.parse(readFileSync(outcome, "utf8")).did).toEqual(["comment", "add-label manager:incomplete"]);
  });

  it("applies a verified result once through the existing triage plan", () => {
    writeFileSync(envelope, JSON.stringify(completion()));
    expect(apply()).toEqual({ number: 17, verdict: "incomplete", did: ["comment", "add-label manager:incomplete"] });
    const operations = vi.mocked(execute).mock.calls.map(([, , op]) => op);
    expect(operations.map(op => op.kind)).toEqual(["comment", "add-label"]);
    const marker = operations[0]?.kind === "comment" ? parseMarker(operations[0].body) : undefined;
    expect(marker).toMatchObject({ head, attempts: 1, triage: true, verdict: "incomplete" });
    // Even if someone removes a label, the accepted receipt has already spent its one attempt.
    vi.mocked(fetchLiveState).mockReturnValue(live({ marker }));
    vi.mocked(execute).mockClear();
    expect(apply()).toEqual({
      number: 17, verdict: "wait", overridden: "the live pull request no longer matches the Fleet triage admission", did: [],
    });
    expect(execute).not.toHaveBeenCalled();
  });

  it("holds a restored head with an earlier exact App triage marker", () => {
    writeFileSync(envelope, JSON.stringify(completion()));
    vi.mocked(fetchLiveState).mockReturnValue(live({ marker: { head: moved, triage: true, verdict: "dormant", attempts: 1, at: now.toISOString() } }));
    vi.mocked(fetchMarker).mockReturnValue({ head, triage: true, verdict: "incomplete", attempts: 1, at: now.toISOString() });
    expect(apply()).toEqual({ number: 17, verdict: "wait", overridden: "the live head has already spent a triage attempt", did: [] });
    expect(fetchMarker).toHaveBeenCalledWith(repo, 17, head);
    expect(execute).not.toHaveBeenCalled();
  });

  it.each([{ headSha: moved }, { authorId: 202 }, { baseRepository: "other/morpheus" }, { isDraft: false }])(
    "holds a completed receipt when live facts changed to %j", overrides => {
      writeFileSync(envelope, JSON.stringify(completion()));
      vi.mocked(fetchLiveState).mockReturnValue(live(overrides));
      expect(apply().did).toEqual([]);
      expect(execute).not.toHaveBeenCalled();
      expect(sessionPushed).not.toHaveBeenCalled();
    },
  );

  it("holds if the apply checkout cannot verify the head or live policy disabled triage", () => {
    writeFileSync(envelope, JSON.stringify(completion()));
    vi.mocked(sessionPushed).mockReturnValue("unverified");
    expect(apply()).toMatchObject({ verdict: "wait", overridden: "the Fleet triage head could not be verified in the apply checkout", did: [] });
    vi.mocked(fetchPolicy).mockReturnValue(GhManagerPolicy.parse({ version: 1, actions: { triage: false } }));
    expect(apply()).toMatchObject({ verdict: "wait", overridden: "the live pull request no longer matches the Fleet triage admission", did: [] });
    expect(execute).not.toHaveBeenCalled();
  });
});
