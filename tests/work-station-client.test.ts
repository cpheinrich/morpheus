import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync, mkdirSync, readdirSync, rmSync, realpathSync } from "node:fs";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { expect, it } from "vitest";
import { stationOutbox, publishTask } from "../src/pm/work-station.js";
import { ROADMAP_ID } from "../src/pm/id.js";
import { taskPattern, work } from "../work-station/web/lib/agent-inbox/work.js";

const tasks = [
  "AB-045", "AB-1000", "AB-2026-07-29-045", "AB-26-07-29-045",
  "AB-2026-08-01-15.26.34", "AB-26-01-01-01.01.01",
];

it("accepts the same roadmap IDs as the CLI in the standalone composer and API", () => {
  expect(taskPattern).toEqual(ROADMAP_ID);
  for (const task of [...tasks, "AB-01", "AB-202-07-29-045", "AB-26-01-01-1234"]) {
    const input = { task, category: "blocker", to: "Either" };
    expect(work.safeParse(input).success).toBe(tasks.includes(task));
  }
});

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
    expect(() => client("work", "approval", "alpha", "-", "Approve?")).toThrow(/--source/);
    const capture = run("--import", "data:text/javascript," +
      encodeURIComponent(`globalThis.fetch = async (_, options) => {
        const { id, params: { message } } = JSON.parse(options.body);
        console.log(JSON.stringify(message));
        return Response.json({ id, result: { task: { metadata: {} } } });
      }`), "ops/agents.mjs", "work", "question", "alpha", "-",
      "--source", "QA", "--reason", "Clipping", "--recommendation", "Wrap",
      "--next", "Patch", "--fallback", "Wait", "Which layout?");
    expect(JSON.parse(capture.split("\n")[0]!)).toMatchObject({
      metadata: { category: "question", to: "alpha", brief: {
        source: "QA", reason: "Clipping", recommendation: "Wrap", next: "Patch", fallback: "Wait",
      } }, parts: [{ text: "Which layout?" }],
    });
    client("enroll", cwd);
    env.STATION_PROFILE = "other";
    expect(() => client("enroll", cwd)).toThrow(/already enrolled/);
    env.STATION_PROFILE = "demo";
    const outbox = stationOutbox(join(cwd, ".git"), cwd);
    for (const task of tasks) {
      await publishTask(cwd, cwd, "blocked", task, "Title", false, cwd);
    }
    const files = readdirSync(outbox).sort();
    expect(files).toHaveLength(tasks.length);
    // PM events can have identical millisecond timestamps. Give them a known order.
    const events = files.map(name => JSON.parse(readFileSync(join(outbox, name), "utf8")));
    files.forEach((name, index) => {
      const event = events.find(row => row.task === tasks[index]);
      writeFileSync(join(outbox, name), JSON.stringify(event));
    });
    const flush = (receipt: boolean) => run("--import", "data:text/javascript," +
      encodeURIComponent(`globalThis.fetch = async (url, options) => {
        const { id, params: { message } } = JSON.parse(options.body);
        if (url !== "https://example.invalid/api/a2a" || options.redirect !== "error" ||
            message.metadata.category !== "blocker") throw Error("Wrong request");
        console.log(JSON.stringify(message.metadata));
        return Response.json({ id, result: { task: { history: [${receipt ? "message" : ""}] } } });
      }`), "ops/agents.mjs", "flush");
    expect(() => flush(false)).toThrow(/Missing station receipt/);
    expect(readdirSync(outbox)).toEqual(files);
    const delivered = flush(true).trim().split("\n").map(line => work.parse(JSON.parse(line)));
    expect(delivered.map(row => row.task)).toEqual(tasks);
    expect(readdirSync(outbox)).toEqual([]);
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});

it("retries a failed queue in order across pages and resumes from the durable cursor", () => {
  const cwd = realpathSync(mkdtempSync(join(tmpdir(), "station-watch-")));
  const config = join(cwd, ".config/morpheus/work-station");
  const thread = "12345678-1234-1234-1234-123456789abc";
  const client = resolve("work-station/ops/agents.mjs");
  const run = (...args: string[]) => execFileSync(process.execPath, args, {
    cwd, env: { HOME: cwd, PATH: cwd, STATION_PROFILE: "demo" },
    encoding: "utf8", stdio: "pipe", timeout: 8000,
  });
  try {
    mkdirSync(config, { recursive: true });
    writeFileSync(join(config, "demo.json"), JSON.stringify({
      origin: "https://example.invalid", owner: "alpha", repositories: {},
    }));
    run(client, "init");
    const clients = join(config, "clients");
    const cursor = join(clients, readdirSync(clients)[0]!, thread + "-alpha.cursor");
    writeFileSync(join(cwd, "codex"), `#!${process.execPath}
      const fs = require("node:fs");
      const [, , command, flag, thread, option, message] = process.argv;
      if (command !== "queue" || flag !== "--thread" || thread !== "${thread}" ||
          option !== "--message" || !message.includes("Read stationPolicy")) process.exit(2);
      const id = message.match(/agents.mjs get ([a-f0-9]{64}) /)[1];
      fs.appendFileSync("attempts", id + "\\n");
      if (id === "3".repeat(64) && !fs.existsSync("failed")) {
        fs.writeFileSync("failed", "once");
        process.exit(1);
      }
    `, { mode: 0o700 });
    // Observe the checkpoint during backoff and stop at the first successful long poll.
    writeFileSync(join(cwd, "rpc.mjs"), `
      import { readFileSync } from "node:fs";
      import timers from "node:timers/promises";
      import { syncBuiltinESMExports } from "node:module";
      timers.setTimeout = async () => {
        console.log("retry", readFileSync(${JSON.stringify(cursor)}, "utf8"));
      };
      syncBuiltinESMExports();
      globalThis.fetch = async (url, options) => {
        if (url.endsWith("/events?after=4")) process.exit(0);
        const { id, method, params } = JSON.parse(options.body);
        if (method !== "ListTasks" || params.historyLength !== 0) process.exit(2);
        console.log("page", params.pageToken ?? "first");
        const older = params.pageToken === "3";
        const tasks = (older ? [2, 1] : [4, 3]).map(sequence => ({
          id: String(sequence).repeat(64),
          metadata: { sequence, sender: sequence === 1 || sequence === 4 ? "beta" : "alpha",
                      kind: sequence === 3 ? "human" : "agent" },
        }));
        return Response.json({ id, result: { tasks, nextPageToken: older ? "" : "3" } });
      };
    `);
    const watch = () => run("--import", "./rpc.mjs", client, "watch", thread);
    expect(watch().trim().split("\n")).toEqual([
      "page first", "page 3", "retry 2", "page first", "page 3",
    ]);
    expect(readFileSync(cursor, "utf8")).toBe("4");
    expect(watch().trim()).toBe("page first");
    expect(readFileSync(join(cwd, "attempts"), "utf8").trim().split("\n"))
      .toEqual(["1", "3", "3", "4"].map(id => id.repeat(64)));
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});
