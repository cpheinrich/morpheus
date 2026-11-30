import { execFileSync } from "node:child_process";
import { mkdtemp, mkdir, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { runContextSearch, runTaskRead } from "../src/cli/context-search.js";
import { CONTEXT_SEARCH_HEADER } from "../src/context-search/output.js";
import { subagentContext, taskPrompt } from "../src/context-search/task-start.js";
import { refresh } from "../src/session/context.js";
import { gate } from "../src/session/gate.js";
import { bindTask } from "../src/session/tasks.js";
import { projectRoot, recordRead } from "../src/session/read-hook.js";

const dirs: string[] = [];
const decision = "The release authority is the signed deployment record.";
const core = "Review project rules before making a change.";

async function fixture(prefix = "morpheus-task-context-") {
  const root = await realpath(await mkdtemp(join(tmpdir(), prefix)));
  dirs.push(root);
  await mkdir(join(root, ".agent"));
  await writeFile(join(root, ".gitignore"), "local/\n");
  await writeFile(join(root, "CLAUDE.md"), "Do project work in an isolated checkout.\n");
  await writeFile(join(root, ".agent/context-core.md"), core + "\n");
  await writeFile(join(root, ".agent/decisions.md"), decision + "\n");
  await writeFile(join(root, "morpheus.json"), JSON.stringify({
    context: { search: { transport: "cli", rollout: { id: "task-start-test", coreInputs: [".agent/context-core.md"] } } },
  }));
  const git = (...args: string[]) => execFileSync("git", args, { cwd: root });
  git("init", "-q", "-b", "main");
  git("add", ".");
  git("-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", "-c", "commit.gpgsign=false", "commit", "-qm", "Project");
  git("remote", "add", "origin", root);
  git("update-ref", "refs/remotes/origin/main", "HEAD");
  return { root, bounded: "task-provider", full: "full-provider" };
}

async function boundCheckout(root: string, session: string): Promise<string> {
  const sibling = await realpath(await mkdtemp(join(tmpdir(), "morpheus-context-sibling-")));
  dirs.push(sibling);
  const task = "MO-26-11-08-01.23.45";
  execFileSync("git", ["worktree", "add", "-q", "-b", task.toLowerCase() + "-fixture", sibling], { cwd: root });
  await bindTask(sibling, task, session);
  return sibling;
}

function prompt(root: string, session: string, text = "Change the release authority.") {
  return taskPrompt(JSON.stringify({ hook_event_name: "UserPromptSubmit", session_id: session, cwd: root, prompt: text }), projectRoot);
}

function shown(root: string, session: string, output: string, workdir?: string) {
  return recordRead(JSON.stringify({
    hook_event_name: "PostToolUse", turn_id: "turn", session_id: session, cwd: root,
    tool_name: "Bash", tool_input: { workdir }, tool_response: { output },
  }));
}

afterEach(async () => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  await Promise.all(dirs.splice(0).map(root => rm(root, { recursive: true, force: true })));
});

describe("task context on bounded startup", () => {
  async function pending(root: string, session: string) {
    await prompt(root, session);
    await shown(root, session, "Do project work in an isolated checkout.\n" + core + "\n");
    expect((await refresh(root)).lease?.status).toBe("fresh");
    expect((await gate(root, "pm new", "local")).message).toContain("Load context for the task");
  }

  function claudeBash(root: string, session: string, command: string, output: string) {
    return recordRead(JSON.stringify({
      hook_event_name: "PostToolUse", session_id: session, cwd: root,
      tool_name: "Bash", tool_input: { command }, tool_response: { stdout: output },
    }));
  }

  it.each(["bare", "single", "double"])("credits a cross-repository %s cd lookup only to its target", async quoting => {
    const { root, bounded } = await fixture();
    const target = (await fixture(quoting === "bare" ? "target-" : "target with spaces-")).root;
    vi.stubEnv("MORPHEUS_CONTEXT_SESSION_ID", bounded);
    await pending(root, bounded);
    await pending(target, bounded);
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    await runContextSearch(target, "signed deployment record", { json: false, sessionId: bounded });
    const output = String(log.mock.calls[0]?.[0]);
    const path = quoting === "bare" ? target : quoting === "single" ? `'${target}'` : `"${target}"`;
    await claudeBash(root, bounded, `cd -- ${path} && pnpm morpheus context search 'signed deployment record'`, output);
    expect(await gate(target, "pm new", "local")).toEqual({ ok: true, message: "" });
    // Identical record text in the launching repository does not earn it credit.
    expect((await gate(root, "pm new", "local")).message).toContain("Load context for the task");
  });

  it("refuses ambiguous commands, stale excerpts, non-project paths and pinned escapes", async () => {
    const { root, bounded } = await fixture();
    const target = (await fixture()).root;
    vi.stubEnv("MORPHEUS_CONTEXT_SESSION_ID", bounded);
    await pending(root, bounded);
    await pending(target, bounded);
    const output = `${CONTEXT_SEARCH_HEADER}\n.agent/decisions.md:1-1\n${decision}\n`;
    const commands = [
      `cd ${target}; morpheus context search release`,
      `cd ${target} || morpheus context search release`,
      `cd ${target} && cd ${root} && morpheus context search release`,
      `cd ${target} && morpheus context search release | cat`,
      `cd ${target} && morpheus context search release > output`,
      `cd ${target} && morpheus context search release; echo done`,
      `cd ${target}\nmorpheus context search release`,
      'cd "$TARGET" && morpheus context search release',
      'cd $(pwd) && morpheus context search release',
      'cd relative && morpheus context search release',
      'cd /missing-checkout && morpheus context search release',
      `cd ${tmpdir()} && morpheus context search release`,
    ];
    for (const command of commands) {
      await claudeBash(root, bounded, command, output);
      expect((await gate(target, "pm new", "local")).ok, command).toBe(false);
      expect((await gate(root, "pm new", "local")).ok, command).toBe(false);
    }
    const command = `cd ${target} && morpheus context task-read .agent/decisions.md`;
    await claudeBash(root, bounded, command, output.replace("signed deployment", "unsigned deployment"));
    expect((await gate(target, "pm new", "local")).ok).toBe(false);
    vi.stubEnv("MORPHEUS_CONTEXT_WORKTREE_PIN", "1");
    await claudeBash(root, bounded, command, output);
    await shown(root, bounded, output, target);
    expect((await gate(target, "pm new", "local")).ok).toBe(false);
    vi.stubEnv("MORPHEUS_CONTEXT_WORKTREE_PIN", "0");
    await claudeBash(root, bounded, command, output);
    expect(await gate(target, "pm new", "local")).toEqual({ ok: true, message: "" });
  });

  it("cues once and refuses a governed action until a real search result was shown", async () => {
    const { root, bounded } = await fixture();
    vi.stubEnv("MORPHEUS_CONTEXT_SESSION_ID", bounded);
    expect(await prompt(root, bounded, " ")).toBeUndefined();
    expect(await prompt(root, bounded)).toContain('morpheus context search "<task terms>"');
    expect(await prompt(root, bounded)).toBeUndefined();
    const check = () => gate(root, "pm new", "local");
    expect((await check()).message).toBe(
      "No context receipt for this worktree.\n\n" +
        "  Read the required files from your startup brief (`morpheus context brief`), then run:\n" +
        "    morpheus context refresh",
    );

    await shown(root, bounded, "Do project work in an isolated checkout.\n" + core + "\n");
    expect((await refresh(root)).lease?.status).toBe("fresh");
    await shown(root, bounded, "No matching excerpts within the return budget.");
    expect((await check()).message).toContain("Load context for the task before continuing");
    await shown(root, bounded, `${CONTEXT_SEARCH_HEADER}\n.agent/context-core.md:1-1\n${core}\n`);
    await shown(root, bounded, `${CONTEXT_SEARCH_HEADER}\n.agent/decisions.md:1-1\nThe release authority\n`);
    expect((await check()).message).toContain("Load context for the task before continuing");

    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    expect(await runContextSearch(root, "signed deployment record", { json: false, sessionId: bounded })).toBe(0);
    const output = String(log.mock.calls[0]?.[0]);
    expect(output).toContain(decision);
    expect((await check()).message).toContain("Load context for the task before continuing");
    await shown(root, "another-session", output);
    expect((await check()).message).toContain("Load context for the task before continuing");

    await shown(root, bounded, output);
    expect(await check()).toEqual({ ok: true, message: "" });
  });

  it("carries a pending first lookup from primary to the bound worktree", async () => {
    const { root, bounded } = await fixture();
    vi.stubEnv("MORPHEUS_CONTEXT_SESSION_ID", bounded);
    expect(await prompt(root, bounded)).toContain("first project task");
    await shown(root, bounded, "Do project work in an isolated checkout.\n" + core + "\n");

    const sibling = await boundCheckout(root, bounded);
    expect(await prompt(root, bounded)).toBeUndefined();
    expect((await refresh(sibling)).lease?.status).toBe("fresh");
    expect((await gate(sibling, "pm new", "local")).message).toContain(sibling);

    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    await runTaskRead(sibling, [".agent/decisions.md"], bounded);
    await shown(root, bounded, String(log.mock.calls[0]?.[0]), sibling);
    expect(await gate(sibling, "pm new", "local")).toEqual({ ok: true, message: "" });
  });

  it("points to a qualifying checkout when the bound worktree predates the rollout", async () => {
    const { root, bounded } = await fixture();
    vi.stubEnv("MORPHEUS_CONTEXT_SESSION_ID", bounded);
    const sibling = await boundCheckout(root, bounded);
    await writeFile(join(sibling, "morpheus.json"), "{}");
    const cue = await prompt(root, bounded);
    expect(cue).toContain(`load task context in ${root} with`);
    await shown(root, bounded, "Do project work in an isolated checkout.\n" + core + "\n");
    expect((await refresh(root)).lease?.status).toBe("fresh");
    expect((await gate(root, "pm new", "local")).message).toContain(`In ${root}, run`);

    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    await runTaskRead(root, [".agent/decisions.md"], bounded);
    await shown(root, bounded, String(log.mock.calls[0]?.[0]));
    expect(await gate(root, "pm new", "local")).toEqual({ ok: true, message: "" });
  });

  it("preserves the core gate when all additional task records are excluded", async () => {
    const { root, bounded } = await fixture();
    const manifest = join(root, "morpheus.json");
      const config = JSON.parse(await readFile(manifest, "utf8"));
    config.context.search.exclude = [".agent/decisions.md"];
    await writeFile(manifest, JSON.stringify(config));
    vi.stubEnv("MORPHEUS_CONTEXT_SESSION_ID", bounded);
    expect(await prompt(root, bounded)).toContain("no readable project records beyond the startup core");
    await shown(root, bounded, "Do project work in an isolated checkout.\n" + core + "\n");
    expect((await refresh(root)).lease?.status).toBe("fresh");
    expect(await gate(root, "pm new", "local")).toEqual({ ok: true, message: "" });
  });

  it("keeps full startup on the old gate and accepts an exact-path read in a bounded session", async () => {
    const { root, bounded, full } = await fixture();
    const sibling = await boundCheckout(root, full);
    await writeFile(join(sibling, "morpheus.json"), "{}");
    vi.stubEnv("MORPHEUS_CONTEXT_SESSION_ID", full);
    expect(await prompt(sibling, full)).toBeUndefined();
    await shown(root, full, "tool hook is active");
    expect((await gate(sibling, "pm new", "local")).message).toContain("No context receipt");

    vi.stubEnv("MORPHEUS_CONTEXT_SESSION_ID", bounded);
    await prompt(root, bounded);
    await shown(root, bounded, "tool hook is active");
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    await expect(runTaskRead(root, [".agent/context-core.md"], bounded)).rejects.toThrow("outside the required startup core");
    expect(await runTaskRead(root, [".agent/decisions.md"], bounded)).toBe(0);
    const output = String(log.mock.calls[0]?.[0]);
    expect(output).toBe(`${CONTEXT_SEARCH_HEADER}\n.agent/decisions.md:1-1\n${decision}`);
    await shown(root, bounded, output);
    expect((await gate(root, "pm new", "local")).message).toContain("No context receipt");
  });
});

it("cues a child for project records without requiring a parent session or arming a gate", async () => {
  const { root } = await fixture();
  expect(await subagentContext({ cwd: root }, projectRoot)).toContain("use the live Morpheus Context MCP search_project_context before shell search");
  expect(await subagentContext({ cwd: join(root, "not-a-checkout") }, async () => null)).toBeUndefined();
});
