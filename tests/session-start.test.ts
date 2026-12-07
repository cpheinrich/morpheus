import * as fs from "node:fs/promises";
import * as leaseStore from "../src/session/store.js";
import * as sessionTrunk from "../src/session/git.js";
import { execFile, execFileSync } from "node:child_process";
import * as swiftPin from "../src/ios/swift-pin.js";
import { mkdir, mkdtemp, readFile, realpath, rm, rmdir, writeFile } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { promisify } from "node:util";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { prepareRepository, parseSessionInput, assertCurrentSource } from "../src/session/start.js";
import { prepareTask, resumeTask, bindTask, boundTask, taskWorktreeRoot } from "../src/session/tasks.js";
import { startSession } from "../src/cli/session-start.js";
import { refresh, check } from "../src/session/context.js";
import { claim, unbind } from "../src/cli/pm.js";
import type { MorpheusInstallStatus } from "../src/self.js";

vi.mock("node:fs/promises", async (importOriginal) => {
  const actual = await importOriginal<typeof import("node:fs/promises")>();
  return { ...actual, writeFile: vi.fn(actual.writeFile) };
});

const exec = promisify(execFile);
const git = async (cwd: string, ...args: string[]) => (await exec("git", args, { cwd })).stdout.trim();
const morpheus: MorpheusInstallStatus = { source: "copied", kind: "package", relation: "current", fresh: true, installedSha: null, remoteSha: null };
let dir: string, remote: string, source: string, local: string;
const id = "MO-26-09-13-17.08.15";
const rel = `hq/product/roadmap/${id}-task.md`;
const body = `---\nid: ${id}\ntitle: A task\nstatus: backlog\npriority: P1\nowner: agent\nprs: []\ncreated: 2026-09-13\nupdated: 2026-09-13\n---\n\nDo the task.\n`;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "session-start-"));
  vi.stubEnv("MORPHEUS_WORKTREE_ROOT", join(dir, "task-roots"));
  remote = join(dir, "remote.git"); source = join(dir, "author"); local = join(dir, "project");
  await git(dir, "init", "--bare", remote);
  await git(dir, "init", "-b", "main", source);
  await git(source, "config", "user.email", "test@example.com");
  await git(source, "config", "user.name", "Test");
  await mkdir(join(source, ".agent"));
  await mkdir(join(source, "hq/product/roadmap"), { recursive: true });
  await writeFile(join(source, "morpheus.json"), JSON.stringify({ name: "test", context: { trunk: "origin/main" } }));
  await writeFile(join(source, ".gitignore"), "local/\n");
  await writeFile(join(source, "CLAUDE.md"), "Instructions\n");
  await writeFile(join(source, ".agent/decisions.md"), "Decisions\n");
  await writeFile(join(source, ".agent/learned.md"), "Learned\n");
  await writeFile(join(source, "code.txt"), "old\n");
  await writeFile(join(source, rel), body);
  await git(source, "add", "."); await git(source, "commit", "-m", "initial");
  await git(source, "remote", "add", "origin", remote); await git(source, "push", "origin", "main");
  await git(dir, "clone", "--branch", "main", remote, local);
  await git(local, "config", "user.email", "test@example.com"); await git(local, "config", "user.name", "Test");
});
afterEach(async () => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  const listing = await git(local, "worktree", "list", "--porcelain");
  for (const path of listing.split("\n").filter(line => line.startsWith("worktree ")).map(line => line.slice(9))) {
    if (path === await realpath(local)) continue;
    await git(local, "worktree", "remove", "--force", "--", path);
    await rmdir(dirname(path)).catch(() => undefined);
  }
  await rm(dir, { recursive: true, force: true });
});
async function advance() {
  await writeFile(join(source, "code.txt"), "latest\n");
  await git(source, "commit", "-am", "remote advance"); await git(source, "push", "origin", "main");
  return git(source, "rev-parse", "HEAD");
}

describe("startup source freshness", () => {
  it("fetches and fast-forwards clean trunk without creating a worktree", async () => {
    const worktrees = await git(local, "worktree", "list", "--porcelain");
    const latest = await advance();
    const result = await prepareRepository(local);
    expect(result.sha).toBe(latest);
    expect(result.advanced).toBe(true);
    expect(result.behind).toBe(0);
    expect(await git(local, "rev-parse", "HEAD")).toBe(latest);
    expect(await git(local, "worktree", "list", "--porcelain")).toContain("branch refs/heads/main");
    expect((await git(local, "worktree", "list", "--porcelain")).split("worktree ").length).toBe(worktrees.split("worktree ").length);
    expect(await readFile(join(local, "code.txt"), "utf8")).toBe("latest\n");
  });
  it("with the rescue disabled, preserves a dirty checkout and reports exactly how far behind it is", async () => {
    const before = await git(local, "rev-parse", "HEAD");
    await writeFile(join(local, "code.txt"), "my changes\n");
    await advance();
    expect((await prepareRepository(local, false, false)).behind).toBe(1);
    expect(await git(local, "rev-parse", "HEAD")).toBe(before);
    expect(await readFile(join(local, "code.txt"), "utf8")).toBe("my changes\n");
    await expect(assertCurrentSource(local)).rejects.toThrow("does not contain current");
  });
  it("does not rewrite an existing task or diverged trunk", async () => {
    await git(local, "checkout", "-b", `${id.toLowerCase()}-task`);
    const before = await git(local, "rev-parse", "HEAD"); await advance();
    const result = await prepareRepository(local);
    expect(result.task).toBe(id); expect(result.behind).toBe(1); expect(result.advanced).toBe(false);
    expect(await git(local, "rev-parse", "HEAD")).toBe(before);
    await git(local, "checkout", "main");
    await writeFile(join(local, "local.txt"), "local"); await git(local, "add", "local.txt"); await git(local, "commit", "-m", "local");
    const divergent = await git(local, "rev-parse", "HEAD");
    expect((await prepareRepository(local)).advanced).toBe(false);
    expect(await git(local, "rev-parse", "HEAD")).toBe(divergent);
  });
  it("uses a declared upstream branch rather than the stale fork", async () => {
    await git(source, "checkout", "-b", "release/current");
    await writeFile(join(source, "code.txt"), "upstream\n"); await git(source, "commit", "-am", "upstream"); await git(source, "push", "origin", "release/current");
    await git(local, "remote", "add", "upstream", remote);
    await writeFile(join(local, "morpheus.json"), JSON.stringify({ context: { trunk: "upstream/release/current" } }));
    const result = await prepareRepository(local);
    expect(result.trunk).toBe("upstream/release/current"); expect(result.sha).toBe(await git(source, "rev-parse", "HEAD"));
  });
  it("fails visibly offline or with unreachable/missing trunk, without using cached code", async () => {
    const before = await git(local, "rev-parse", "HEAD");
    await expect(prepareRepository(local, true)).rejects.toThrow("Offline");
    await git(local, "remote", "set-url", "origin", join(dir, "missing.git"));
    await expect(prepareRepository(local)).rejects.toThrow();
    await git(local, "remote", "set-url", "origin", remote);
    await writeFile(join(local, "morpheus.json"), JSON.stringify({ context: { trunk: "origin/missing" } }));
    await expect(prepareRepository(local)).rejects.toThrow();
    expect(await git(local, "rev-parse", "HEAD")).toBe(before);
  });
  it("never re-anchors a fresh receipt onto an older branch with identical records", async () => {
    const old = await git(local, "rev-parse", "HEAD");
    await advance(); await prepareRepository(local);
    expect((await refresh(local)).lease?.status).toBe("fresh");
    await git(local, "checkout", "-b", "older-task", old);
    const result = await check(local);
    expect(result.lease?.status).toBe("refresh_required");
    expect(result.lease?.reason).toContain("does not contain");
    expect(result.lease?.receipt.branch).toBe("main");
    expect(result.lease?.changedInputs).toEqual([]);
    expect((await check(local)).lease?.status).toBe("refresh_required");
  });
  it("keeps rejecting source drift when the refusal cannot be persisted", async () => {
    const old = await git(local, "rev-parse", "HEAD");
    await advance(); await prepareRepository(local); await refresh(local);
    await git(local, "reset", "--hard", old);
    vi.spyOn(leaseStore, "writeLease").mockResolvedValue({ path: "unwritable", written: false, issue: "denied" });
    for (let attempt = 0; attempt < 2; attempt++) {
      const result = await check(local);
      expect(result.lease?.status).toBe("refresh_required");
      expect(result.written).toBe(false);
      expect(result.issue).toBe("denied");
    }
  });
  it("rejects code-only source regression on the same branch inside the lease term", async () => {
    const old = await git(local, "rev-parse", "HEAD");
    await advance(); await prepareRepository(local);
    const now = new Date();
    expect((await refresh(local, now)).lease?.status).toBe("fresh");
    await git(local, "reset", "--hard", old);
    const result = await check(local, new Date(now.getTime() + 1_000));
    expect(result.lease?.status).toBe("refresh_required");
    expect(result.lease?.changedInputs).toEqual([]);
    expect(result.lease?.receipt.branch).toBe("main");
  });
  it("certifies an up-to-date checkout when a temporary fetch ref cannot be written", async () => {
    const head = await git(local, "rev-parse", "HEAD");
    // An existing parent ref prevents Git from creating any temporary ref below it.
    const ref = "refs/morpheus/session-start";
    await git(local, "update-ref", ref, head);

    const result = await refresh(local);

    expect(result.lease).toMatchObject({ status: "fresh", receipt: { remoteSha: head } });
    expect(await git(local, "show-ref", "--verify", ref)).toBe(`${head} ${ref}`);
  });
  it("invalidates the previous receipt if trunk moves during refresh", async () => {
    const original = await git(local, "rev-parse", "HEAD");
    expect((await refresh(local)).lease?.status).toBe("fresh");
    await advance();
    vi.spyOn(sessionTrunk, "trunkSha").mockResolvedValueOnce({ sha: original });

    const result = await refresh(local);

    expect(result.lease).toBeNull();
    expect(result.issue).toBe("Trunk moved during refresh. Re-read current source and retry.");
    expect((await check(local)).lease).toBeNull();
  });
  it("does not certify a similarly named branch when the configured trunk is missing", async () => {
    await git(source, "push", "origin", "HEAD:refs/heads/alternate/refs/heads/main");
    await git(remote, "update-ref", "-d", "refs/heads/main");

    const result = await refresh(local);

    expect(result.lease?.status).toBe("unknown");
    expect(result.trunkMissing).toEqual({ remote: "origin", branch: "main" });
  });
  it("refuses to certify stale source even after a previous receipt, then succeeds after startup updates it", async () => {
    expect((await refresh(local)).lease?.status).toBe("fresh");
    await advance();
    const stale = await refresh(local);
    expect(stale.lease).toBeNull(); expect(stale.issue).toContain("does not contain current");
    expect((await check(local)).lease).toBeNull();
    await prepareRepository(local);
    expect((await refresh(local)).lease?.status).toBe("fresh");
  });
});

describe("one worktree per implementation task", () => {
  it("defaults to durable user storage and rejects ambiguous overrides", () => {
    vi.stubEnv("MORPHEUS_WORKTREE_ROOT", undefined);
    expect(taskWorktreeRoot()).toBe(join(homedir(), ".morpheus", "worktrees"));
    for (const invalid of ["", "relative/worktrees", "~/worktrees"]) {
      vi.stubEnv("MORPHEUS_WORKTREE_ROOT", invalid);
      expect(() => taskWorktreeRoot()).toThrow("must be an absolute directory path");
    }
  });

  it("resumes an existing legacy temp checkout with uncommitted data after the root changes", async () => {
    const branch = `${id.toLowerCase()}-legacy`;
    const legacy = join(dir, "legacy-temp");
    await git(local, "worktree", "add", "-b", branch, legacy);
    await git(legacy, "push", "origin", branch);
    await writeFile(join(legacy, "uncommitted.txt"), "keep my work\n");
    vi.stubEnv("MORPHEUS_WORKTREE_ROOT", join(dir, "new-root"));
    expect(await resumeTask(local, id, "legacy-session")).toBe(await realpath(legacy));
    expect(await readFile(join(legacy, "uncommitted.txt"), "utf8")).toBe("keep my work\n");
    expect((await boundTask(local, "legacy-session"))?.root).toBe(await realpath(legacy));
  });

  it("prepares current trunk without transferring unrelated edits, and a second claim stays in that worktree", async () => {
    await writeFile(join(local, "code.txt"), "unrelated\n");
    const latest = await advance();
    const target = (await prepareTask(local, join(local, "hq/product"), id))!;
    expect(dirname(dirname(target))).toBe(join(await realpath(dir), "task-roots"));
    expect(await git(target, "rev-parse", "HEAD")).toBe(latest);
    expect(await git(target, "status", "--porcelain")).toBe("");
    expect(await prepareTask(target, join(target, "hq/product"), id)).toBeNull();
    expect(await readFile(join(local, "code.txt"), "utf8")).toBe("unrelated\n");
    // Actual claim: fresh records are explicitly certified before it can push.
    expect((await refresh(target)).lease?.status).toBe("fresh");
    expect(await claim(join(target, "hq/product"), id, target, "session-a")).toBe(0);
    const branch = await git(target, "branch", "--show-current");
    expect(branch).toBe(`${id.toLowerCase()}-task`);
    expect(await git(local, "branch", "--show-current")).toBe("main");
    expect((await boundTask(local, "session-a"))?.root).toBe(target);
    await writeFile(join(target, "code.txt"), "task edits\n");
    expect(await resumeTask(local, id, "session-b")).toBe(target);
    expect(await readFile(join(target, "code.txt"), "utf8")).toBe("task edits\n");
    expect((await boundTask(local, "session-b"))?.root).toBe(target);
  });
  it.each([false, true])("moves only a newly filed untracked roadmap item (crossVolume=%s)", async (crossVolume) => {
    const newId = "MO-26-09-13-17.08.16";
    const newRel = rel.replace(id, newId);
    await writeFile(join(local, newRel), body.replace(id, newId));
    await writeFile(join(local, "unrelated.txt"), "stay here");
    const rename = fs.rename;
    if (crossVolume) vi.spyOn(fs, "rename").mockImplementation(async (from, to) => {
      if (from === join(local, newRel)) throw Object.assign(new Error("cross device"), { code: "EXDEV" });
      return rename(from, to);
    });
    const target = (await prepareTask(local, join(local, "hq/product"), newId))!;
    expect(await readFile(join(target, newRel), "utf8")).toBe(body.replace(id, newId));
    expect(await git(target, "status", "--porcelain")).toBe(`?? ${newRel}`);
    await expect(readFile(join(local, newRel))).rejects.toThrow();
    expect(await readFile(join(local, "unrelated.txt"), "utf8")).toBe("stay here");
  });
  it.each(["EXDEV", "EACCES"])("retains original intake when transfer fails with %s", async (code) => {
    const newId = "MO-26-09-13-17.08.16";
    const newRel = rel.replace(id, newId);
    const intake = body.replace(id, newId);
    await writeFile(join(local, newRel), intake);
    vi.spyOn(fs, "rename").mockRejectedValue(Object.assign(new Error("rename refused"), { code }));
    const copy = vi.spyOn(fs, "cp").mockRejectedValue(Object.assign(new Error("copy failed"), { code: "ENOSPC" }));
    await expect(prepareTask(local, join(local, "hq/product"), newId)).rejects.toMatchObject({ code: code === "EXDEV" ? "ENOSPC" : "EACCES" });
    expect(await readFile(join(local, newRel), "utf8")).toBe(intake);
    expect(copy).toHaveBeenCalledTimes(code === "EXDEV" ? 1 : 0);
  });

  it("resumes a remote-only claim and preserves its existing branch code", async () => {
    const branch = `${id.toLowerCase()}-remote-task`;
    await git(source, "checkout", "-b", branch);
    await writeFile(join(source, "code.txt"), "task implementation\n");
    await git(source, "commit", "-am", "task work"); await git(source, "push", "origin", branch);
    const target = await resumeTask(local, id);
    expect(await git(target, "branch", "--show-current")).toBe(branch);
    expect(dirname(dirname(target))).toBe(join(await realpath(dir), "task-roots"));
    expect(await readFile(join(target, "code.txt"), "utf8")).toBe("task implementation\n");
    expect(await resumeTask(local, id)).toBe(target);
  });
  it("refuses ambiguous claims and stale associations", async () => {
    for (const suffix of ["one", "two"]) await git(source, "push", "origin", `HEAD:refs/heads/${id.toLowerCase()}-${suffix}`);
    await expect(resumeTask(local, id)).rejects.toThrow("found 2");
    await bindTask(local, id, "stale");
    await expect(boundTask(local, "stale")).rejects.toThrow("no longer matches");
  });
  it("recovers startup from a missing worktree without clearing another session's binding", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "log").mockImplementation(() => {});
    const target = (await prepareTask(local, join(local, "hq/product"), id))!;
    await bindTask(target, id, "recover", true);
    await bindTask(target, id, "other", true);
    expect(await unbind(id, local, "recover")).toBe(1);
    expect((await boundTask(local, "recover"))?.root).toBe(target);
    await git(local, "worktree", "remove", target);
    expect(await startSession(local, { sessionId: "recover" }, { morpheus })).toBe(1);
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining(`morpheus pm unbind ${id}`));
    expect(await unbind("MO-26-09-13-17.08.16", local, "recover")).toBe(1);
    expect(await unbind(id, local, "recover")).toBe(0);
    expect(await boundTask(local, "recover")).toBeNull();
    await expect(boundTask(local, "other")).rejects.toThrow("worktree is missing");
    expect(await startSession(local, { sessionId: "recover" }, { morpheus })).toBe(0);
  });
  it("preserves a live replacement binding installed during recovery", async () => {
    const target = (await prepareTask(local, join(local, "hq/product"), id))!;
    await bindTask(target, id, "recover-race", true);
    await git(local, "worktree", "remove", target);
    const replacementId = "MO-26-09-13-17.08.16";
    const replacement = join(dir, "replacement");
    await git(local, "worktree", "add", "-b", `${replacementId.toLowerCase()}-replacement`, replacement);
    const actual = await vi.importActual<typeof import("node:fs/promises")>("node:fs/promises");
    const spy = vi.mocked(writeFile).mockImplementation(async (...args) => {
      if (String(args[0]).endsWith(".unbound")) await bindTask(replacement, replacementId, "recover-race");
      await actual.writeFile(...args);
    });
    try {
      expect(await unbind(id, local, "recover-race")).toBe(0);
      expect(await boundTask(local, "recover-race")).toMatchObject({ task: replacementId, root: await realpath(replacement) });
    } finally { spy.mockReset(); }
  });
  it("runs iOS preparation only after the second pass has pushed and bound the claim", async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    const update = vi.spyOn(swiftPin, "runSwiftPin").mockImplementation(root => {
      const branch = execFileSync("git", ["branch", "--show-current"], { cwd: root, encoding: "utf8" }).trim();
      expect(branch).toMatch(new RegExp(`^${id.toLowerCase()}-`));
      const pushed = execFileSync("git", ["ls-remote", "--heads", "origin", branch], { cwd: root, encoding: "utf8" });
      expect(pushed).toContain(`refs/heads/${branch}`);
      return 0;
    });
    expect(await claim(join(local, "hq/product"), id, local, "pending", false, true)).toBe(0);
    const pending = await boundTask(local, "pending");
    expect(pending?.pending).toBe(true);
    expect(pending?.task).toBe(id);
    expect(await git(pending!.root, "branch", "--show-current")).toBe("");
    expect(update).not.toHaveBeenCalled();
    expect(await startSession(local, { sessionId: "pending" }, { morpheus })).toBe(0);
    expect((await boundTask(local, "pending"))?.root).toBe(pending!.root);

    const root = pending!.root;
    expect((await refresh(root)).lease?.status).toBe("fresh");
    expect(await claim(join(root, "hq/product"), id, root, "pending", false, true)).toBe(0);
    expect(update).toHaveBeenCalledExactlyOnceWith(root, "prepare");
    expect((await boundTask(local, "pending"))?.pending).not.toBe(true);
  });
  it("invalidates inherited receipts even when startup cannot fetch", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect((await refresh(local)).lease?.status).toBe("fresh");
    await git(local, "remote", "set-url", "origin", join(dir, "missing.git"));
    expect(await startSession(local, {})).toBe(1);
    expect((await check(local)).lease).toBeNull();
  });
  it("does not claim without a destination receipt or when offline is explicit", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const target = (await prepareTask(local, join(local, "hq/product"), id))!;
    expect(await claim(join(target, "hq/product"), id, target)).toBe(1);
    expect(await git(target, "branch", "--show-current")).toBe("");
    await refresh(target);
    expect(await claim(join(target, "hq/product"), id, target, undefined, true)).toBe(1);
    expect(await git(target, "branch", "--show-current")).toBe("");
  });
  it("prints the actual directory and required records without issuing a receipt", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    expect(await startSession(local, {}, { morpheus })).toBe(0);
    const output = log.mock.calls.flat().join("\n");
    expect(output).toContain(`WORK IN: ${await git(local, "rev-parse", "--show-toplevel")}`);
    expect(output).toContain("Investigation needs no new worktree");
    expect(output).toContain("discover the live MCP catalog");
    expect(output).toContain("search_project_context");
    expect(output).toContain("morpheus context install --check");
    expect(output).toContain("This session has no context receipt");
    expect((await check(local)).lease).toBeNull();
  });
});
it("parses hook identities as opaque values", () => {
  expect(parseSessionInput('{"session_id":"../session","source":"compact"}', "fallback")).toEqual({ sessionId: "../session", source: "compact" });
  expect(parseSessionInput("", "thread")).toEqual({ sessionId: "thread", source: undefined });
  expect(() => parseSessionInput("[]")).toThrow("JSON object");
});
