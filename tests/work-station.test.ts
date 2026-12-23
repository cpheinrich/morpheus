import { execFileSync } from "node:child_process";
import { writeFile, symlink, mkdtemp, mkdir, readdir, readFile, realpath, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it, vi } from "vitest";
import { create } from "../src/cli/pm.js";
import { publishTask, stationOutbox, stationStatus } from "../src/pm/work-station.js";

it("hands off only enrolled tasks across linked worktrees without executing their titles", async () => {
  const home = await realpath(await mkdtemp(join(tmpdir(), "station-")));
  const cwd = join(home, "project");
  const linked = join(home, "linked");
  const task = "AB-26-01-02-00.00.00";
  const git = (...args: string[]) => execFileSync("git", args, { cwd, stdio: "ignore" });
  try {
    vi.stubEnv("MORPHEUS_OFFLINE", "0");
    await mkdir(cwd);
    git("init");
    git("-c", "user.name=Fixture", "-c", "user.email=fixture@example.org", "commit", "--allow-empty", "-m", "init");
    git("worktree", "add", "--detach", linked);
    await mkdir(join(cwd, "roadmap"));
    await mkdir(join(linked, "roadmap"));
    const dir = stationOutbox(join(cwd, ".git"), home);
    await publishTask(cwd, cwd, "created", task, "private", false, home);
    await expect(stat(dir)).rejects.toMatchObject({ code: "ENOENT" });
    expect(await stationStatus(linked, home)).toContain("checkout not enrolled");
    await mkdir(dir, { recursive: true });
    await writeFile(join(dir, "unpublished.tmp"), "private");
    expect(await stationStatus(cwd, home)).toContain("Queued events: 0");
    await rm(join(dir, "unpublished.tmp"));
    await publishTask(cwd, cwd, "created", task, "x".repeat(513), false, home);
    await publishTask(linked, linked, "claimed", task, "example", false, home);
    await publishTask(linked, linked, "blocked", task, "flag", true, home);
    vi.stubEnv("MORPHEUS_OFFLINE", "1");
    await publishTask(linked, linked, "blocked", task, "offline", false, home);
    const files = await readdir(dir);
    expect(files).toHaveLength(2);
    const status = await stationStatus(linked, home);
    expect(status).toContain("Queued events: 2");
    expect(status).not.toContain(task);
    expect(status).toContain("unverified");
    const events = await Promise.all(files.map(async name => {
      expect(name.endsWith(".json")).toBe(true);
      const path = join(dir, name);
      expect((await stat(path)).mode & 0o777).toBe(0o600);
      return JSON.parse(await readFile(path, "utf8"));
    }));
    const common = { version: 1, task, messageId: expect.any(String), createdAt: expect.any(String) };
    expect(events).toEqual(expect.arrayContaining([
      { ...common, phase: "created", title: "x".repeat(512) },
      { ...common, phase: "claimed", title: "example" },
    ]));
    expect(events[0].messageId).not.toBe(events[1].messageId);
  } finally {
    vi.unstubAllEnvs();
    await rm(home, { recursive: true, force: true });
  }
});

it("routes CLI creation only to the matching checkout, including through symlinks", async () => {
  const home = await realpath(await mkdtemp(join(tmpdir(), "station-cli-")));
  const local = join(home, "AA");
  const foreign = join(home, "BB");
  try {
    vi.stubEnv("HOME", home);
    vi.stubEnv("MORPHEUS_OFFLINE", "0");
    for (const prefix of ["AA", "BB"]) {
      const repo = join(home, prefix);
      await mkdir(join(repo, "hq/product/roadmap"), { recursive: true });
      await writeFile(join(repo, "morpheus.json"), JSON.stringify({ prefix }));
      execFileSync("git", ["init"], { cwd: repo, stdio: "ignore" });
    }
    const dir = stationOutbox(join(local, ".git"), home);
    await mkdir(dir, { recursive: true });
    const run = (repo: string) => create(join(repo, "hq/product"), "roadmap", "Example", {}, local);
    expect(await run(foreign)).toBe(0);
    expect(await readdir(dir)).toEqual([]);
    const alias = join(home, "alias");
    await symlink(foreign, alias);
    expect(await run(alias)).toBe(0);
    expect(await readdir(dir)).toEqual([]);
    expect(await run(local)).toBe(0);
    const files = await readdir(dir);
    expect(files).toHaveLength(1);
    const event = JSON.parse(await readFile(join(dir, files[0]!), "utf8"));
    expect(event).toMatchObject({ phase: "created", title: "Example", task: expect.stringMatching(/^AA-/) });
  } finally {
    vi.unstubAllEnvs();
    await rm(home, { recursive: true, force: true });
  }
});
