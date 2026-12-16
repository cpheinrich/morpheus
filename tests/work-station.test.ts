import { execFileSync } from "node:child_process";
import { mkdtemp, mkdir, readdir, readFile, realpath, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it, vi } from "vitest";
import { publishTask, stationOutbox } from "../src/pm/work-station.js";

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
    const dir = stationOutbox(join(cwd, ".git"), home);
    await publishTask(cwd, "created", task, "private", false, home);
    await expect(stat(dir)).rejects.toMatchObject({ code: "ENOENT" });
    await mkdir(dir, { recursive: true });
    await publishTask(cwd, "created", task, "x".repeat(513), false, home);
    await publishTask(linked, "claimed", task, "example", false, home);
    await publishTask(linked, "blocked", task, "flag", true, home);
    vi.stubEnv("MORPHEUS_OFFLINE", "1");
    await publishTask(linked, "blocked", task, "offline", false, home);
    const files = await readdir(dir);
    expect(files).toHaveLength(2);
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
