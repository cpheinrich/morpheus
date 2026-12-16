import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync, mkdirSync, readdirSync, rmSync, realpathSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { expect, it } from "vitest";
import { stationOutbox, publishTask } from "../src/pm/work-station.js";

it("installs without overwriting and drains only the bound checkout with a receipt", async () => {
  const cwd = realpathSync(mkdtempSync(join(tmpdir(), "station-client-")));
  const config = join(cwd, ".config/morpheus/work-station");
  const remote = "https://example.invalid/sample.git";
  const env = { HOME: cwd, PATH: process.env.PATH, STATION_PROFILE: "demo" };
  const run = (...args: string[]) => execFileSync(process.execPath, args, {
    cwd, env, encoding: "utf8", stdio: "pipe",
  });
  const client = (...args: string[]) => run("ops/agents.mjs", ...args);
  try {
    mkdirSync(join(cwd, "web/app"), { recursive: true });
    mkdirSync(join(cwd, "roadmap"));
    const install = () => run(resolve("work-station/install.mjs"), "web");
    expect(install()).toContain("Added web/app/hq/team/agents/page.tsx");
    const adapter = join(cwd, "web/lib/agent-inbox/project.ts");
    writeFileSync(adapter, "local adapter");
    expect(install()).toContain("Skipped web/lib/agent-inbox/project.ts");
    expect(readFileSync(adapter, "utf8")).toBe("local adapter");
    mkdirSync(config, { recursive: true });
    const profile = JSON.stringify({
      origin: "https://example.invalid", owner: "alpha", repositories: { [remote]: "AB" },
    });
    writeFileSync(join(config, "demo.json"), profile);
    writeFileSync(join(config, "other.json"), profile);
    execFileSync("git", ["init", "-q"], { cwd });
    execFileSync("git", ["remote", "add", "origin", remote], { cwd });
    expect(client("init")).toMatch(/\n[a-f0-9]{64}\n$/);
    client("enroll", cwd);
    env.STATION_PROFILE = "other";
    expect(() => client("enroll", cwd)).toThrow(/already enrolled/);
    env.STATION_PROFILE = "demo";
    await publishTask(cwd, cwd, "blocked", "AB-26-01-01-01.01.01", "Title", false, cwd);
    const outbox = stationOutbox(join(cwd, ".git"), cwd);
    const files = readdirSync(outbox);
    expect(files).toHaveLength(1);
    const flush = (receipt: boolean) => run("--import", "data:text/javascript," +
      encodeURIComponent(`globalThis.fetch = async (url, options) => {
        const { id, params: { message } } = JSON.parse(options.body);
        if (url !== "https://example.invalid/api/a2a" || options.redirect !== "error" ||
            message.metadata.category !== "blocker") throw Error("Wrong request");
        return Response.json({ id, result: { task: { history: [${receipt ? "message" : ""}] } } });
      }`), "ops/agents.mjs", "flush");
    expect(() => flush(false)).toThrow(/Missing station receipt/);
    expect(readdirSync(outbox)).toEqual(files);
    flush(true);
    expect(readdirSync(outbox)).toEqual([]);
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});
