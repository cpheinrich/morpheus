import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  prepareFleetRepair, repairCandidateDigest, repairImplementationBrief, repairMessageId, repairReviewBrief,
  verifyFleetRepair, type RepairCandidate, type RepairFleetClient, type RepairRequest, type RepairSubmission,
} from "../src/gh-manager/fleet-repair.js";
import { buildRepairReviewEvidence } from "../src/gh-manager/fleet-repair-git.js";

const scheduledAt = "2026-12-02T12:00:00Z";
const date = { GIT_AUTHOR_DATE: scheduledAt, GIT_COMMITTER_DATE: scheduledAt };
const hash = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");
const id = (n: number) => `abc00000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const patchName = "repair.patch";
const reviewName = "review.json";
const temporary: string[] = [];

afterEach(() => {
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

function gitState({ checkout, origin }: ReturnType<typeof setup>) {
  return {
    head: git(checkout, "rev-parse", "HEAD"), refs: git(checkout, "show-ref"),
    files: git(checkout, "status", "--porcelain"), index: git(checkout, "ls-files", "--stage"),
    objects: git(checkout, "count-objects", "-v"), origin: git(origin, "show-ref"),
  };
}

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
