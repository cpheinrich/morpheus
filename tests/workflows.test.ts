import { execFile, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { chmod, mkdir, mkdtemp, readdir, readFile, realpath, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { load } from "js-yaml";
import { describe, expect, it } from "vitest";
import { ci as ciTemplate, iosNightly, PR_CHECK_CALLER_IF, reviewMetadata } from "../src/init/templates.js";

/**
 * The workflows are shipped to every project, so a mistake here breaks repos
 * that never changed. They are also the one part of the kit with no type
 * checker behind them.
 *
 * Every failure this guards against has already happened once: a caller passing
 * an input the reusable workflow does not declare, and a checkout too shallow
 * for the command it feeds.
 */

const MORPHEUS_SOURCE = "${{ github.repository_id == '1315563549' && github.repository || 'cpheinrich/morpheus' }}";
const DIR = join(import.meta.dirname, "../.github/workflows");
const CHECKOUT_V7 = "actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1";
const CACHE_V6 = "actions/cache@55cc8345863c7cc4c66a329aec7e433d2d1c52a9";
const SETUP_JAVA_V4 = "actions/setup-java@cf277c60eb25467037889841efdb72551f06f6c3";
const SETUP_JAVA_V6 = "actions/setup-java@dd06d9cba3e5552c54d9f8ea23572deb30010f7c";
const UPLOAD_ARTIFACT_V7 = "actions/upload-artifact@043fb46d1a93c77aae656e7c1c64a875d1fc6a0a";
const execFileAsync = promisify(execFile);

interface Workflow {
  on?: Record<string, unknown>;
  jobs?: Record<string, { uses?: string; with?: Record<string, unknown>; steps?: unknown[] }>;
}

async function read(name: string): Promise<Workflow> {
  return load(await readFile(join(DIR, name), "utf8")) as Workflow;
}

describe("every workflow", () => {
  it.each([
    ["pm-check.yml", 1],
    ["heartbeat.yml", 1],
    ["agent-review.yml", 2],
    ["ios-ci.yml", 2],
    ["ios-nightly-build.yml", 1],
    ["pr-check.yml", 1],
  ] as const)("keeps %s tooling bound to Morpheus across owner changes", async (file, count) => {
    const { jobs } = await read(file);
    const steps = Object.values(jobs ?? {}).flatMap(job => job.steps ?? []) as { with?: { path?: string; repository?: string } }[];
    const tooling = steps.filter(step => step.with?.path?.startsWith(".morpheus"));
    expect(tooling.map(step => step.with?.repository)).toEqual(Array(count).fill(MORPHEUS_SOURCE));
  });


  it("parses as YAML", async () => {
    const files = (await readdir(DIR)).filter((f) => f.endsWith(".yml"));
    expect(files.length).toBeGreaterThan(0);
    for (const f of files) {
      await expect(read(f), `${f} should parse`).resolves.toBeTruthy();
    }
  });

  it("pins third-party actions to immutable commits", async () => {
    const files = (await readdir(DIR)).filter((file) => file.endsWith(".yml"));
    for (const file of files) {
      const raw = await readFile(join(DIR, file), "utf8");
      for (const match of raw.matchAll(/^\s*-?\s*uses:\s+([^\s#]+)/gm)) {
        const action = match[1]!;
        if (action.startsWith("./") || action.startsWith("cpheinrich/morpheus/")) continue;
        expect(action, `${file} contains a mutable third-party action ref`).toMatch(/@[0-9a-f]{40}$/);
      }
    }
  });
});

describe("dependabot-maintainer.yml", () => {
  type Step = {
    name?: string;
    id?: string;
    uses?: string;
    with?: Record<string, unknown>;
    env?: Record<string, string>;
    run?: string;
  };
  type Maintainer = {
    on?: { workflow_call?: { inputs?: Record<string, { default?: unknown }>; secrets?: Record<string, unknown> } };
    jobs?: Record<string, { permissions?: Record<string, string>; needs?: string | string[]; steps?: Step[] }>;
  };

  it("is reusable, cheap by default, and keeps the key optional", async () => {
    const wf = (await read("dependabot-maintainer.yml")) as Maintainer;
    expect(wf.on).toHaveProperty("workflow_call");
    expect(wf.on?.workflow_call?.inputs?.model?.default).toBe("gpt-5.6-luna");
    expect(wf.on?.workflow_call?.secrets?.openai_api_key).toBeDefined();
  });

  it("gives Codex no GitHub write permission and makes it the final step", async () => {
    const wf = (await read("dependabot-maintainer.yml")) as Maintainer;
    const agent = wf.jobs?.agent;
    const steps = agent?.steps ?? [];
    const codex = steps.at(-1);

    expect(agent?.permissions).toEqual({ contents: "read" });
    expect(codex?.uses).toMatch(/^openai\/codex-action@[0-9a-f]{40}$/);
    expect(codex?.with?.["permission-profile"]).toBe(":read-only");
    expect(codex?.with?.["safety-strategy"]).toBe("drop-sudo");
  });

  it("can read both check-run and commit-status protection results", async () => {
    const wf = (await read("dependabot-maintainer.yml")) as Maintainer;

    expect(wf.jobs?.inspect?.permissions).toMatchObject({
      checks: "read",
      statuses: "read",
    });
  });

  it("delivers in a separate job that revalidates the inspection", async () => {
    const wf = (await read("dependabot-maintainer.yml")) as Maintainer;
    const delivery = wf.jobs?.delivery;
    const deliver = delivery?.steps?.find((step) => step.name === "Revalidate and deliver decisions");

    expect([delivery?.needs ?? []].flat()).toEqual(["inspect", "agent"]);
    expect(delivery?.permissions).toEqual({
      contents: "write",
      "pull-requests": "write",
      issues: "write",
      checks: "read",
      statuses: "read",
    });
    expect(deliver?.run).toContain("dependabot-maintainer.mjs deliver");
    expect(deliver?.env?.AGENT_RESULT).toBe("${{ needs.agent.outputs.result }}");
  });

  it("uploads the dot-prefixed inspection receipt explicitly", async () => {
    const wf = (await read("dependabot-maintainer.yml")) as Maintainer;
    const upload = wf.jobs?.inspect?.steps?.find((step) =>
      step.uses?.startsWith("actions/upload-artifact@"),
    );

    expect(upload?.with?.path).toBe(".dependabot-maintainer");
    expect(upload?.with?.["include-hidden-files"]).toBe(true);
  });
});

describe("apple-clients.yml", () => {
  it("tests both platforms on the private pool and exposes only the preflight SHA", async () => {
    const workflow = await read("apple-clients.yml");
    expect(workflow).toMatchObject({
      on: { workflow_call: { outputs: { sha: { value: "${{ jobs.preflight.outputs.sha }}" } } } },
      jobs: {
        preflight: { uses: "./.github/workflows/release-preflight.yml", with: { "self-hosted-apple": true } },
        build: {
          needs: "preflight", "runs-on": "xcode-27.2",
          if: expect.stringContaining("needs.preflight.outputs.sha == github.sha"),
          strategy: { matrix: { platform: ["iOS", "tvOS"] } },
          steps: expect.arrayContaining([
            expect.objectContaining({ with: { ref: "${{ needs.preflight.outputs.sha || github.sha }}", "persist-credentials": false } }),
            expect.objectContaining({ name: "Deliver reviewed archive", if: "github.event_name != 'pull_request'" }),
          ]),
        },
      },
    });
  });
});

describe("release-preflight.yml", () => {
  type ReleasePreflight = {
    on?: {
      workflow_call?: {
        inputs?: Record<string, unknown>;
        outputs?: Record<string, { value?: string }>;
        secrets?: Record<string, unknown>;
      };
    };
    permissions?: Record<string, string>;
    jobs?: Record<
      string,
      {
        outputs?: Record<string, string>;
        steps?: Array<{
          name?: string;
          id?: string;
          uses?: string;
          with?: Record<string, unknown>;
          env?: Record<string, string>;
          run?: string;
        }>;
      }
    >;
  };

  it("is a secret-free read-only gate that returns the reviewed SHA", async () => {
    const wf = (await read("release-preflight.yml")) as ReleasePreflight;
    const call = wf.on?.workflow_call;

    expect(call).toBeDefined();
    expect(wf.on).toHaveProperty("workflow_dispatch");
    // No caller-selected source: the source is always github.sha.
    expect(call?.inputs).toEqual({
      "self-hosted-apple": expect.objectContaining({ type: "boolean", default: false }),
      "allow-pinned-source": expect.objectContaining({ type: "boolean", default: false }),
    });
    expect((wf.on as { workflow_dispatch?: unknown }).workflow_dispatch ?? null).toBeNull();
    expect(call?.secrets).toBeUndefined();
    expect(call?.outputs?.sha?.value).toBe("${{ jobs.verify.outputs.sha }}");
    expect(call?.outputs?.["current-main-attempt"]?.value).toBe("${{ jobs.verify.outputs.current-main-attempt }}");
    expect(wf.jobs?.verify?.outputs?.["current-main-attempt"]).toBe("${{ steps.source.outputs.current-main-attempt }}");
    expect(wf.permissions).toEqual({ contents: "read", "pull-requests": "read" });
  });

  it("checks out only the requested SHA without persisting credentials", async () => {
    const steps = ((await read("release-preflight.yml")) as ReleasePreflight).jobs?.verify
      ?.steps ?? [];
    const checkout = steps.find((step) => step.uses === CHECKOUT_V7);

    expect(checkout?.with).toEqual({
      ref: "${{ github.sha }}",
      "fetch-depth": 1,
      "persist-credentials": false,
    });
  });

  it("pins a clean source contained in main to an exact merged pull request", async () => {
    const steps = ((await read("release-preflight.yml")) as ReleasePreflight).jobs?.verify
      ?.steps ?? [];
    const verify = steps.find((step) => step.name === "Verify reviewed release source");
    const script = String(verify?.run);

    expect(verify?.env?.GH_TOKEN).toBe("${{ github.token }}");
    expect(verify?.env?.ALLOW_PINNED_SOURCE).toBe("${{ inputs.allow-pinned-source }}");
    expect(script).toContain('GITHUB_REF" != "refs/heads/main');
    expect(script).toContain("git rev-parse HEAD");
    expect(script).toContain("git status --porcelain --untracked-files=all");
    expect(script).toContain("/git/ref/heads/main");
    expect(script).toContain("/compare/${EXPECTED_SHA}...${main_sha}?per_page=1");
    expect(script).toContain('"$ancestry" != "ahead"');
    expect(script).toContain('"${ALLOW_PINNED_SOURCE:-}" != "true"');
    expect(script).toContain("/commits/${EXPECTED_SHA}/pulls");
    expect(script).toContain("[.number, .base.ref, .merge_commit_sha] | @tsv");
    expect(script).toContain('candidate_base" = "main');
    expect(script).toContain('candidate_sha" = "$EXPECTED_SHA');
    expect(script).toContain('echo "sha=$EXPECTED_SHA"');
  });

  describe("executes the verification script against a fake GitHub API", () => {
    type Fixture = {
      main?: string;
      compare?: string;
      prSha?: string | null;
      dirty?: boolean;
      ref?: string;
      /** The requested source when it is not the checked-out commit. */
      expected?: string;
      /** ALLOW_PINNED_SOURCE as GitHub renders the input; undefined is a dispatch (no inputs). */
      allow?: string;
    };

    async function runPreflight(fixture: (shas: { source: string; later: string }) => Fixture) {
      const root = await mkdtemp(join(tmpdir(), "morpheus-release-preflight-"));
      const repo = join(root, "repo");
      const bin = join(root, "bin");
      const output = join(root, "output");
      const calls = join(root, "gh-calls");
      const git = (...args: string[]) => execFileAsync("git", args, { cwd: repo });
      try {
        await mkdir(repo, { recursive: true });
        await mkdir(bin, { recursive: true });
        await git("init", "--quiet", "--initial-branch=main");
        await git("config", "user.name", "Morpheus Test");
        await git("config", "user.email", "test@example.com");
        await writeFile(join(repo, "source.txt"), "reviewed\n", "utf8");
        await git("add", "source.txt");
        await git("commit", "--quiet", "-m", "reviewed");
        const source = (await git("rev-parse", "HEAD")).stdout.trim();
        // A later main commit exists only as an identity the fake API reports; the checkout
        // stays at the pinned source, as the workflow's own checkout does.
        const later = "f".repeat(40);
        const f = fixture({ source, later });
        if (f.dirty) await writeFile(join(repo, "dirty.txt"), "unreviewed\n", "utf8");

        const fakeGh = join(bin, "gh");
        // Answers only the exact routes the workflow should ask for. The compare route answers
        // `ahead` only in the base=source, head=main order; the reversed order reads `behind`,
        // so swapping the operands refuses rather than passing.
        await writeFile(
          fakeGh,
          `#!/usr/bin/env bash
printf '%s\\n' "$*" >> "$PREFLIGHT_CALLS"
case "$*" in
  *"/git/ref/heads/main "*) printf '%s\\n' "$PREFLIGHT_MAIN" ;;
  *"/compare/$EXPECTED_SHA...$PREFLIGHT_MAIN?per_page=1 "*)
    [ "$PREFLIGHT_COMPARE" = "fail" ] && exit 1
    printf '%s\\n' "$PREFLIGHT_COMPARE" ;;
  *"/compare/$PREFLIGHT_MAIN...$EXPECTED_SHA"*) printf 'behind\\n' ;;
  *"/commits/$EXPECTED_SHA/pulls "*)
    if [ -n "$PREFLIGHT_PR_SHA" ]; then printf '42\\tmain\\t%s\\n' "$PREFLIGHT_PR_SHA"; fi ;;
  *) exit 2 ;;
esac
`,
          "utf8",
        );
        await chmod(fakeGh, 0o755);

        const steps = ((await read("release-preflight.yml")) as ReleasePreflight).jobs?.verify
          ?.steps ?? [];
        const script = steps.find((step) => step.name === "Verify reviewed release source")?.run;
        expect(script).toBeTruthy();

        const result = await execFileAsync("bash", ["-c", script!], {
          cwd: repo,
          env: {
            ...process.env,
            PATH: `${bin}:${process.env.PATH}`,
            GITHUB_REF: f.ref ?? "refs/heads/main",
            GITHUB_REPOSITORY: "cpheinrich/example",
            GITHUB_RUN_ATTEMPT: "2",
            GITHUB_OUTPUT: output,
            EXPECTED_SHA: f.expected ?? source,
            ...(f.allow === undefined ? {} : { ALLOW_PINNED_SOURCE: f.allow }),
            GH_TOKEN: "fixture",
            PREFLIGHT_CALLS: calls,
            PREFLIGHT_MAIN: f.main ?? source,
            PREFLIGHT_COMPARE: f.compare ?? "",
            PREFLIGHT_PR_SHA: f.prSha === null ? "" : (f.prSha ?? source),
          },
        }).then(
          () => ({ ok: true as const, stderr: "" }),
          (error: { stderr?: string }) => ({ ok: false as const, stderr: String(error.stderr) }),
        );
        const outputText = await readFile(output, "utf8").catch(() => "");
        const ghCalls = (await readFile(calls, "utf8").catch(() => "")).trim().split("\n").filter(Boolean);
        return { ...result, source, later, output: outputText, ghCalls };
      } finally {
        await rm(root, { recursive: true, force: true });
      }
    }

    it("releases the current head of main without asking for ancestry, opted in or not", async () => {
      for (const allow of [undefined, "false", "true"]) {
        const run = await runPreflight(() => ({ allow }));
        expect(run, String(allow)).toMatchObject({ ok: true });
        expect(run.output).toBe(`sha=${run.source}\npr=42\ncurrent-main-attempt=2\n`);
        expect(run.ghCalls.some((call) => call.includes("/compare/"))).toBe(false);
      }
    });

    it("by default refuses a source main has moved past, without asking for ancestry", async () => {
      // A dispatch (no inputs), the default false, and anything but the exact string "true".
      for (const allow of [undefined, "", "false", "TRUE", "1"]) {
        const run = await runPreflight(({ later }) => ({ main: later, compare: "ahead", allow }));
        expect(run.ok, String(allow)).toBe(false);
        expect(run.stderr).toContain(`Release source ${run.source} is not current origin/main (${run.later})`);
        expect(run.ghCalls.some((call) => call.includes("/compare/") || call.includes("/pulls"))).toBe(false);
        expect(run.output).toBe("");
      }
    });

    it("releases a pinned reviewed source after main has moved past it only when opted in", async () => {
      const run = await runPreflight(({ later }) => ({ main: later, compare: "ahead", allow: "true" }));
      expect(run).toMatchObject({ ok: true });
      // The pinned source, never the newer head, is what the release job checks out.
      expect(run.output).toBe(`sha=${run.source}\npr=42\n`);
      expect(run.ghCalls).toContainEqual(expect.stringContaining(`/compare/${run.source}...${run.later}?per_page=1`));
    });

    it.each(["behind", "diverged", "identical", ""])(
      "refuses an opted-in source main does not contain (compare status %j)",
      async (status) => {
        const run = await runPreflight(({ later }) => ({ main: later, compare: status, allow: "true" }));
        expect(run.ok).toBe(false);
        expect(run.stderr).toContain("is not contained in current main");
        expect(run.output).toBe("");
      },
    );

    it("refuses an opted-in source when the ancestry comparison itself fails", async () => {
      const run = await runPreflight(({ later }) => ({ main: later, compare: "fail", allow: "true" }));
      expect(run.ok).toBe(false);
      expect(run.output).toBe("");
      expect(run.ghCalls.some((call) => call.includes("/pulls"))).toBe(false);
    });

    it.each(["", "not-a-sha", "F".repeat(40)])("refuses an unreadable main head %j, opted in or not", async (main) => {
      for (const allow of [undefined, "true"]) {
        const run = await runPreflight(() => ({ main, allow }));
        expect(run.ok, String(allow)).toBe(false);
        expect(run.stderr).toContain("Could not read current main");
        expect(run.output).toBe("");
      }
    });

    it("still requires the pinned source itself to be a merged pull request", async () => {
      // An ancestor commit from a merged branch (not its merge commit) is reachable from main,
      // and main's head has its own merged PR; neither makes the ancestor a reviewed release.
      const unassociated = await runPreflight(({ later }) => ({ main: later, compare: "ahead", prSha: null, allow: "true" }));
      expect(unassociated.ok).toBe(false);
      expect(unassociated.stderr).toContain("not associated with a merged pull request");

      const headsPr = await runPreflight(({ later }) => ({ main: later, compare: "ahead", prSha: later, allow: "true" }));
      expect(headsPr.ok).toBe(false);
      expect(headsPr.stderr).toContain("not associated with a merged pull request");
      expect(headsPr.output).toBe("");

      const headWithoutPr = await runPreflight(() => ({ prSha: null }));
      expect(headWithoutPr.ok).toBe(false);
      expect(headWithoutPr.stderr).toContain("not associated with a merged pull request");
    });

    it("keeps every in-repository caller on the default, so a cached build decision cannot re-ship an older source", async () => {
      // Re-running failed jobs reuses a successful `changes` job's build=true. The preflight that then
      // runs gets the caller's inputs, and ios-nightly-build passes none: the rendered input is the
      // default, and main having moved past the run's SHA refuses (night A re-run after B uploaded).
      const nightly = (await read("ios-nightly-build.yml")) as { jobs?: Record<string, { uses?: string; with?: Record<string, unknown> }> };
      const call = Object.values(nightly.jobs ?? {}).find((job) => job.uses === "./.github/workflows/release-preflight.yml");
      expect(call).toBeDefined();
      const preflight = (await read("release-preflight.yml")) as ReleasePreflight;
      const declared = preflight.on?.workflow_call?.inputs?.["allow-pinned-source"] as { default?: boolean };
      const rendered = String(call?.with?.["allow-pinned-source"] ?? declared.default);
      expect(rendered).toBe("false");
      const rerun = await runPreflight(({ later }) => ({ main: later, compare: "ahead", allow: rendered }));
      expect(rerun.ok).toBe(false);
      expect(rerun.stderr).toContain("is not current origin/main");
      expect(rerun.output).toBe("");
      // No other workflow here opts in either; the Evo controller is the first, in its own PR.
      for (const file of (await readdir(DIR)).filter((f) => f.endsWith(".yml") && f !== "release-preflight.yml")) {
        expect(await readFile(join(DIR, file), "utf8"), file).not.toMatch(/allow-pinned-source:\s*true/);
      }
    });

    it("rejects a non-main ref and a mismatched checkout before asking GitHub anything", async () => {
      const branch = await runPreflight(() => ({ ref: "refs/heads/feature" }));
      expect(branch.ok).toBe(false);
      expect(branch.stderr).toContain("Release source must be refs/heads/main; got refs/heads/feature");
      expect(branch.ghCalls).toEqual([]);
      expect(branch.output).toBe("");

      const mismatched = await runPreflight(({ later }) => ({ expected: later }));
      expect(mismatched.ok).toBe(false);
      expect(mismatched.stderr).toContain(`does not equal requested source ${mismatched.later}`);
      expect(mismatched.ghCalls).toEqual([]);
      expect(mismatched.output).toBe("");
    });

    it("rejects a dirty checkout before asking GitHub anything", async () => {
      const run = await runPreflight(() => ({ dirty: true }));
      expect(run.ok).toBe(false);
      expect(run.stderr).toContain("not clean");
      expect(run.ghCalls).toEqual([]);
    });
  });
});

describe("callers match what they call", () => {
  /**
   * A local `uses: ./…` call passing an undeclared input fails at run time with
   * a message about the *caller*, which sends you to the wrong file.
   */
  it("passes only inputs the called workflow declares", async () => {
    const files = (await readdir(DIR)).filter((f) => f.endsWith(".yml"));
    const workflows: Array<{ file: string; wf: Workflow }> = [];
    for (const file of files) workflows.push({ file, wf: await read(file) });
    workflows.push({
      file: "generated company ci.yml",
      wf: load(
        ciTemplate({ node: true, rulesPath: "infra/firebase/firestore.rules" }),
      ) as Workflow,
    });
    workflows.push({
      file: "generated ios-nightly-build.yml",
      wf: load(iosNightly({ app: "Example" })) as Workflow,
    });

    for (const { file, wf } of workflows) {
      for (const [name, job] of Object.entries(wf.jobs ?? {})) {
        const local =
          job.uses?.match(/^\.\/\.github\/workflows\/(.+)$/)?.[1] ??
          job.uses?.match(/^cpheinrich\/morpheus\/\.github\/workflows\/(.+)@.+$/)?.[1];
        if (!local || !job.with) continue;

        const called = (await read(local)) as {
          on?: { workflow_call?: { inputs?: Record<string, unknown> } };
        };
        const declared = Object.keys(called.on?.workflow_call?.inputs ?? {});

        for (const key of Object.keys(job.with)) {
          expect(declared, `${file}:${name} passes "${key}" to ${local}`).toContain(key);
        }
      }
    }
  });
});

describe("heartbeat.yml", () => {
  it("is reusable, so a project can call it", async () => {
    const wf = await read("heartbeat.yml");
    expect(wf.on).toHaveProperty("workflow_call");
  });

  /**
   * Live claims are read from origin with `ls-remote` and `for-each-ref`. A
   * shallow, single-branch checkout reports no claims — which the beat would
   * read as free lanes and dispatch straight through a full ceiling.
   */
  it("checks out full history, or the claim list reads as empty", async () => {
    const raw = await readFile(join(DIR, "heartbeat.yml"), "utf8");
    expect(raw).toContain("fetch-depth: 0");
  });

  it("leaves dispatch off by default", async () => {
    const wf = (await read("heartbeat.yml")) as {
      on?: { workflow_call?: { inputs?: { dispatch?: { default?: unknown } } } };
    };
    expect(wf.on?.workflow_call?.inputs?.dispatch?.default).toBe(false);
  });

  it("gives the beat read-only PR evidence for pre-reconciliation merges", async () => {
    const wf = (await read("heartbeat.yml")) as {
      permissions?: Record<string, string>;
      jobs?: Record<string, { steps?: Array<{ name?: string; env?: Record<string, string> }> }>;
    };
    const beat = wf.jobs?.["beat"]?.steps?.find((step) => step.name === "Beat");

    expect(wf.permissions).toEqual({ contents: "read", "pull-requests": "read" });
    expect(beat?.env?.GH_TOKEN).toBe("${{ github.token }}");
  });
});

describe("pm-check.yml", () => {
  it("offers the HQ rules check without breaking projects that have no rules", async () => {
    const wf = (await read("pm-check.yml")) as {
      on?: {
        workflow_call?: {
          inputs?: Record<string, { type?: string; default?: unknown }>;
        };
      };
      jobs?: Record<
        string,
        {
          steps?: Array<{
            name?: string;
            if?: string;
            env?: Record<string, string>;
            run?: string;
          }>;
        }
      >;
    };
    const input = wf.on?.workflow_call?.inputs?.["hq-rules-path"];
    expect(input).toEqual(expect.objectContaining({ type: "string", default: "" }));

    const step = wf.jobs?.["pm"]?.steps?.find(
      (candidate) => candidate.name === "Verify generated HQ role helpers",
    );
    expect(step?.if).toContain("inputs.hq-rules-path != ''");
    expect(step?.env?.MORPHEUS_RULES_PATH).toBe("${{ inputs.hq-rules-path }}");
    expect(step?.run).toBe(
      'node .morpheus/dist/cli/index.js hq rules --check --rules-path "$MORPHEUS_RULES_PATH"',
    );
  });
});

describe("schedule.yml", () => {
  it("runs only by hand: the hourly cron was deliberately removed", async () => {
    const wf = await read("schedule.yml");
    expect(Object.keys(wf.on as object)).toEqual(["workflow_dispatch"]);
  });

  it("calls the heartbeat", async () => {
    const wf = await read("schedule.yml");
    expect(wf.jobs?.["heartbeat"]?.uses).toContain("heartbeat.yml");
  });
});

describe("central security remediation opt-in", () => {
  it("keeps policy locally without a credential-bearing repository workflow", async () => {
    await expect(readFile(join(DIR, "security.yml"), "utf8")).rejects.toMatchObject({ code: "ENOENT" });
    const config = JSON.parse(await readFile(join(import.meta.dirname, "../.github/morpheus-security.json"), "utf8"));
    expect(config.requiredChecks).toEqual([
      "node / check",
      "pm / pm",
      "pr / conventions",
    ]);
    // The review delivery job is intentionally skipped for this exact bot lane.
    // Branch protection still requires its reported skipped check; the bot's
    // own successful-check list must contain only checks that can pass.
    expect(config.requiredChecks).not.toContain("agent-review / delivery");
    expect(config).not.toHaveProperty("incidentRepository");
  });
});

describe("Morpheus-only Security import review", () => {
  it("keeps reviewer and publisher in separate jobs without a contents-write token", async () => {
    const workflow = await readFile(join(DIR, "security-import-review.yml"), "utf8");
    expect(workflow).toContain("permission-contents: read");
    expect(workflow).not.toContain("permission-contents: write");
    expect(workflow).not.toMatch(/gh pr merge|permission-workflows: write/);
    expect(workflow).toContain("needs: [discover, review]");
    expect(workflow).toContain("security-import-review.mjs apply");
    expect(workflow).toContain("--restricted --safe-mode --strict-mcp-config --tools Read,Glob,Grep");
    expect(workflow).not.toContain("--dangerously-skip-permissions");
  });

  it("uses the existing metadata check for a labeled Security PR without changing global CI events", async () => {
    const workflow = await readFile(join(DIR, "review-metadata.yml"), "utf8");
    expect(workflow).toContain("github.event.label.name == 'security-import-reviewed'");
    expect(workflow).toContain("security-import-proof:\n    if: github.repository_id == '1315563549' && github.event.action == 'labeled'");
    expect(workflow).toContain("github.event.pull_request.user.login == 'morpheus-security[bot]'");
    expect(workflow).toContain("ref: ${{ github.event.pull_request.base.sha }}");
    expect(workflow).toContain("security-import-verified: ${{ needs.security-import-proof.outputs.verified == 'true' }}");
    expect(workflow).toContain("always() &&");
    const ci = await read("ci.yml") as { on?: { pull_request?: { types?: string[] } } };
    expect(ci.on?.pull_request?.types).not.toContain("labeled");
  });
});

describe("vercel-deploy.yml", () => {
  type Step = { name?: string; id?: string; if?: string; run?: string; env?: Record<string, string>; "working-directory"?: string };
  type VercelWorkflow = {
    on: { workflow_call: {
      inputs: Record<string, { type: string; default: unknown }>;
      outputs: Record<string, { value: string }>;
    } };
    concurrency: { group: string; "cancel-in-progress": boolean };
    jobs: { deploy: {
      "runs-on": string;
      env: Record<string, string>;
      environment: { url: string };
      outputs: Record<string, string>;
      steps: Step[];
    } };
  };
  const readVercel = async () => (await read("vercel-deploy.yml")) as unknown as VercelWorkflow;

  function runVercelStep(step: Step | undefined, env: Record<string, string>) {
    // Exercise the workflow's actual shell with a CLI stub and no deployment credentials.
    const stub = `vercel() {
      printf '%s\\n' "$@" >&2
      printf '%s' "$VERCEL_STDOUT"
      return "$VERCEL_EXIT"
    }`;
    const root = mkdtempSync(join(tmpdir(), "morpheus-vercel-step-"));
    try {
      const outputFile = join(root, "output");
      writeFileSync(outputFile, "");
      const result = spawnSync("/bin/bash", ["--noprofile", "--norc", "-eo", "pipefail", "-c", `${stub}\n${step?.run}`], {
        encoding: "utf8",
        env: {
          PATH: "/usr/bin:/bin",
          LC_ALL: "C",
          VERCEL_TOKEN: "synthetic token",
          VERCEL_STDOUT: "",
          VERCEL_EXIT: "0",
          ...env,
          GITHUB_OUTPUT: outputFile,
        },
      });
      return { ...result, outputFileContents: readFileSync(outputFile, "utf8") };
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  }

  it("is an atomic reusable deploy workflow with explicit credentials", async () => {
    const wf = (await read("vercel-deploy.yml")) as {
      on?: {
        workflow_call?: {
          secrets?: Record<string, { required?: boolean }>;
        };
      };
      jobs?: Record<string, { permissions?: Record<string, string>; if?: string }>;
    };

    expect(Object.keys(wf.on ?? {})).toEqual(["workflow_call"]);
    for (const secret of ["VERCEL_TOKEN", "VERCEL_ORG_ID", "VERCEL_PROJECT_ID"]) {
      expect(wf.on?.workflow_call?.secrets?.[secret]?.required, secret).toBe(true);
    }
    expect(wf.jobs?.deploy?.permissions).toEqual({
      contents: "read",
      "pull-requests": "write",
    });
  });

  it("does not expose caller secrets to fork pull requests", async () => {
    const wf = (await read("vercel-deploy.yml")) as {
      jobs?: Record<string, { if?: string }>;
    };
    expect(wf.jobs?.deploy?.if).toContain(
      "github.event.pull_request.head.repo.full_name == github.repository",
    );
  });

  it("publishes the exact Vercel URL and updates one PR comment", async () => {
    const wf = await readVercel();
    const job = wf.jobs.deploy;
    expect(wf.on.workflow_call.outputs["deployment-url"]?.value).toBe("${{ jobs.deploy.outputs.deployment-url }}");
    expect(job.outputs["deployment-url"]).toBe("${{ steps.deploy.outputs.url }}");
    expect(job.environment.url).toBe("${{ steps.deploy.outputs.url }}");
    const comment = job.steps.find((step) => step.name === "Add or update preview link");
    expect(comment?.if).toBe("github.event_name == 'pull_request'");
    expect(comment?.env?.DEPLOYMENT_URL).toBe("${{ steps.deploy.outputs.url }}");
    expect(await readFile(join(DIR, "vercel-deploy.yml"), "utf8")).toContain("<!-- morpheus-vercel-preview -->");
  });

  it("opts in on pushes only and requires Linux x64 before staged production builds", async () => {
    const wf = await readVercel();
    const job = wf.jobs.deploy;
    expect(wf.on.workflow_call.inputs["stage-production"]).toMatchObject({ type: "boolean", default: false });
    expect(wf.on.workflow_call.inputs["vercel-cli-version"]?.default).toBe("59.3.0");
    expect(wf.concurrency).toEqual({ group: "vercel-${{ github.workflow }}-${{ github.ref }}", "cancel-in-progress": true });
    expect(job.env).not.toHaveProperty("SKIP_DOMAIN_FLAG");
    expect(job["runs-on"]).toBe("ubuntu-latest");
    const guard = job.steps.find((step) => step.name === "Verify staged production build runner");
    expect(job.steps[0]).toBe(guard);
    expect(guard?.if).toBe("github.event_name == 'push' && inputs.stage-production");
    expect(guard?.["working-directory"]).toBe(".");
    for (const [RUNNER_OS, RUNNER_ARCH, status] of [
      ["Linux", "X64", 0], ["Linux", "ARM64", 1], ["macOS", "X64", 1],
    ] as const) {
      expect(runVercelStep(guard, { RUNNER_OS, RUNNER_ARCH }).status, `${RUNNER_OS}/${RUNNER_ARCH}`).toBe(status);
    }
    const pull = job.steps.find((step) => step.name === "Pull Vercel project settings");
    expect(pull?.env?.VERCEL_ENVIRONMENT).toBe("${{ github.event_name == 'push' && 'production' || 'preview' }}");
    const deploy = job.steps.find((step) => step.id === "deploy");
    expect(deploy?.env?.SKIP_DOMAIN_FLAG).toBe("${{ github.event_name == 'push' && inputs.stage-production && '--skip-domain' || '' }}");
    for (const step of [job.steps.find((step) => step.name === "Build deployment"), deploy]) {
      expect(step?.env?.PRODUCTION_FLAG).toBe("${{ github.event_name == 'push' && '--prod' || '' }}");
    }
  });

  it.each([
    { mode: "default push", buildFlags: ["--prod"], deployFlags: ["--prod"] },
    { mode: "staged push", buildFlags: ["--prod"], deployFlags: ["--prod", "--skip-domain"] },
    { mode: "pull request", buildFlags: [], deployFlags: [] },
  ])("passes the exact CLI arguments and exports the artifact URL for a $mode", async ({ buildFlags, deployFlags }) => {
    const { steps } = (await readVercel()).jobs.deploy;
    const env = { PRODUCTION_FLAG: buildFlags[0] ?? "" };
    const build = runVercelStep(steps.find((step) => step.name === "Build deployment"), env);
    expect(build.status).toBe(0);
    expect(build.stderr.split("\n")).toEqual(["build", ...buildFlags, "--token=synthetic token", ""]);

    const url = "https://sample-artifact-123.deployments.example.com";
    const deploy = runVercelStep(steps.find((step) => step.id === "deploy"), {
      ...env,
      SKIP_DOMAIN_FLAG: deployFlags[1] ?? "",
      VERCEL_STDOUT: `${url}\n`,
    });
    expect(deploy.status).toBe(0);
    expect(deploy.stderr.split("\n")).toEqual(["deploy", "--prebuilt", ...deployFlags, "--token=synthetic token", ""]);
    expect(deploy.outputFileContents).toBe(`url=${url}\n`);
  });

  it("does not export a URL from failed deploys or invalid CLI stdout", async () => {
    const step = (await readVercel()).jobs.deploy.steps.find((step) => step.id === "deploy");
    const url = "https://sample-artifact-123.vercel.app";
    const env = { PRODUCTION_FLAG: "--prod", SKIP_DOMAIN_FLAG: "--skip-domain" };
    const failed = runVercelStep(step, { ...env, VERCEL_STDOUT: url, VERCEL_EXIT: "7" });
    expect(failed.status).toBe(7);
    expect(failed.outputFileContents).toBe("");
    for (const stdout of ["", "https://", "http://sample.vercel.app", `${url}\nother=value`, `${url}\r`,
      `${url}/path`, "https://user@sample.vercel.app", "https://127.0.0.1", "https://-sample.vercel.app"]) {
      const deploy = runVercelStep(step, { ...env, VERCEL_STDOUT: stdout });
      expect(deploy.status, JSON.stringify(stdout)).toBe(1);
      expect(deploy.stderr).toContain("Vercel did not return a valid deployment URL.");
      expect(deploy.outputFileContents).toBe("");
    }
  });

  it("lets monorepos and app-only repos identify the manifest that pins pnpm", async () => {
    const wf = (await read("vercel-deploy.yml")) as {
      on?: {
        workflow_call?: {
          inputs?: Record<string, { default?: unknown }>;
        };
      };
      jobs?: Record<string, { steps?: Array<{ name?: string; with?: Record<string, unknown> }> }>;
    };
    expect(wf.on?.workflow_call?.inputs?.["package-manager-file"]?.default).toBe("package.json");
    const setup = wf.jobs?.deploy?.steps?.find((step) => step.name === "Set up pnpm");
    expect(setup?.with?.package_json_file).toBe("${{ inputs.package-manager-file }}");
  });

  it("runs from repository root so Vercel applies its configured Root Directory once", async () => {
    const wf = (await read("vercel-deploy.yml")) as {
      on?: {
        workflow_call?: {
          inputs?: Record<string, { default?: unknown }>;
        };
      };
    };
    expect(wf.on?.workflow_call?.inputs?.["working-directory"]?.default).toBe(".");
  });

  it("uses a dedicated preview environment rather than inheriting a caller's old policy", async () => {
    const wf = (await read("vercel-deploy.yml")) as {
      on?: { workflow_call?: { inputs?: Record<string, { default?: unknown }> } };
      jobs?: Record<string, { environment?: { name?: string } }>;
    };
    expect(wf.on?.workflow_call?.inputs?.["preview-environment"]?.default).toBe(
      "Vercel Preview",
    );
    expect(wf.jobs?.deploy?.environment?.name).toContain("inputs.preview-environment");
  });
});

describe("agent-review.yml", () => {
  it("can be disabled inside the reusable workflow without removing its reported jobs", async () => {
    const called = (await read("agent-review.yml")) as {
      on?: {
        workflow_call?: {
          inputs?: Record<string, { type?: string; default?: unknown }>;
        };
      };
      jobs?: Record<string, { if?: string }>;
    };

    expect(called.on?.workflow_call?.inputs?.enabled).toEqual(
      expect.objectContaining({ type: "boolean", default: false }),
    );
    expect(called.jobs?.review?.if).toContain("inputs.enabled");
    expect(called.jobs?.delivery?.if).toContain("inputs.enabled");

    for (const file of ["ci.yml", "agent-review-request.yml"]) {
      const caller = (await read(file)) as {
        jobs?: Record<string, { uses?: string; with?: Record<string, unknown> }>;
      };
      const job = Object.values(caller.jobs ?? {}).find((candidate) =>
        candidate.uses?.includes("agent-review.yml"),
      );
      expect(job?.with?.enabled, file).toBe(false);
    }
  });

  it("is reusable and takes both credentials as optional secrets", async () => {
    const wf = (await read("agent-review.yml")) as {
      on?: { workflow_call?: { secrets?: Record<string, { required?: boolean }> } };
    };
    // Required would fail every repo that has not configured the rung.
    for (const name of ["anthropic_api_key", "claude_code_oauth_token"]) {
      const secret = wf.on?.workflow_call?.secrets?.[name];
      expect(secret, name).toBeDefined();
      expect(secret?.required, name).toBe(false);
    }
  });

  /**
   * The subscription token must win when both credentials exist, and winning
   * means the API key is *withheld*, not merely accompanied. The action
   * exports whatever it receives and Claude Code prefers an ANTHROPIC_API_KEY
   * in its environment — handed both, reviews would silently keep billing the
   * prepaid credits the token exists to stop billing, with a green check and
   * no diff to show for it. That is this repo's named failure shape: a check
   * that cannot tell the wrong success from the right one.
   */
  it("prefers the subscription token and withholds the API key beside it", async () => {
    const wf = (await read("agent-review.yml")) as {
      jobs?: Record<string, { steps?: Array<{ with?: Record<string, unknown> }> }>;
    };
    const step = wf.jobs?.["review"]?.steps?.find((s) =>
      Object.hasOwn(s.with ?? {}, "claude_code_oauth_token"),
    );
    expect(step, "no step passes claude_code_oauth_token").toBeDefined();
    expect(step?.with?.["claude_code_oauth_token"]).toBe(
      "${{ secrets.claude_code_oauth_token }}",
    );
    expect(step?.with?.["anthropic_api_key"]).toBe(
      "${{ secrets.claude_code_oauth_token == '' && secrets.anthropic_api_key || '' }}",
    );
  });

  it("counts either credential as configured", async () => {
    const raw = await readFile(join(DIR, "agent-review.yml"), "utf8");
    expect(raw).toContain(
      "HAS_KEY: ${{ secrets.anthropic_api_key != '' || secrets.claude_code_oauth_token != '' }}",
    );
  });

  /**
   * A secret a caller does not pass is silently empty in the called workflow —
   * no error, no warning. Dropping one of these lines would quietly fall back
   * to the other credential (or to unconfigured), which is exactly the silent
   * substitution the preference logic above exists to prevent.
   */
  it("both callers hand through both credentials", async () => {
    for (const file of ["ci.yml", "agent-review-request.yml"]) {
      const wf = (await read(file)) as {
        jobs?: Record<string, { uses?: string; secrets?: Record<string, string> }>;
      };
      const job = Object.values(wf.jobs ?? {}).find((j) =>
        j.uses?.includes("agent-review.yml"),
      );
      expect(job?.secrets?.["claude_code_oauth_token"], file).toBe(
        "${{ secrets.CLAUDE_CODE_OAUTH_TOKEN }}",
      );
      expect(job?.secrets?.["anthropic_api_key"], file).toBe(
        "${{ secrets.ANTHROPIC_API_KEY }}",
      );
    }
  });

  /**
   * The `secrets` context is not available in a step-level `if`. Testing
   * `secrets.*` there evaluates to false silently, so the rung would skip even
   * when configured — a verifier that never runs and never says so.
   */
  it("gates on an env var rather than the secrets context", async () => {
    const raw = await readFile(join(DIR, "agent-review.yml"), "utf8");
    expect(raw).toContain("HAS_KEY:");
    expect(raw).toMatch(/if:\s*env\.HAS_KEY/);
    expect(raw).not.toMatch(/if:.*secrets\./);
  });

  it("needs write access to comment, and no more", async () => {
    const wf = (await read("agent-review.yml")) as {
      jobs?: Record<string, { permissions?: Record<string, string> }>;
    };
    const perms = wf.jobs?.["review"]?.permissions;
    expect(perms).toEqual({ contents: "read", "pull-requests": "write" });
    expect(wf.jobs?.["delivery"]?.permissions).toEqual({
      contents: "read",
      "pull-requests": "read",
    });
  });

  it("keeps the cursor in the cost gate and gives the reviewer the full PR", async () => {
    const wf = (await read("agent-review.yml")) as {
      jobs?: Record<string, { steps?: Array<Record<string, unknown>> }>;
    };
    const steps = wf.jobs?.["review"]?.steps ?? [];
    const gate = steps.find((step) => step.name === "Is this worth a review?");
    const review = steps.find((step) => step.name === "Review");
    const cursorConsumers = steps.filter((step) =>
      JSON.stringify(step).includes("steps.since.outputs.base"),
    );

    expect(JSON.stringify(gate)).toContain("steps.since.outputs.base");
    expect(JSON.stringify(review)).not.toContain("steps.since.outputs.base");
    expect(cursorConsumers).toEqual([gate]);
  });

  it("checks delivery after the review even when the action fails", async () => {
    const wf = (await read("agent-review.yml")) as {
      jobs?: Record<
        string,
        {
          needs?: string;
          if?: string;
          outputs?: Record<string, string>;
          steps?: Array<Record<string, unknown>>;
        }
      >;
    };
    const reviewJob = wf.jobs?.["review"];
    const deliveryJob = wf.jobs?.["delivery"];
    const review = reviewJob?.steps?.find((step) => step.name === "Review");
    const delivery = deliveryJob?.steps?.find(
      (step) => step.name === "Verify the review was delivered",
    );

    expect(review?.id).toBe("review");
    expect(deliveryJob?.needs).toBe("review");
    expect(deliveryJob?.if).toContain("github.event_name == 'pull_request'");
    expect(deliveryJob?.if).toContain("always()");
    expect(deliveryJob?.if).toContain("configured != 'false'");
    expect(deliveryJob?.if).not.toContain("configured == 'true'");
    expect(deliveryJob?.if).toContain("review_requested != 'false'");
    expect(deliveryJob?.if).not.toContain("review_requested == 'true'");
    expect(reviewJob?.outputs?.comment_id_before).toContain(
      "steps.since.outputs.comment_id_before",
    );
    expect(JSON.stringify(delivery)).toContain("review delivery");
    expect(JSON.stringify(delivery)).toContain("needs.review.outputs.comment_id_before");
    expect(JSON.stringify(delivery)).toContain("needs.review.outputs.action_conclusion");
  });

  it("reads every comment page and selects this action's own tracking comment", async () => {
    const raw = await readFile(join(DIR, "agent-review.yml"), "utf8");
    expect(raw.match(/--paginate --slurp/g)).toHaveLength(2);
    expect(raw).toContain('contains("[View job")');
    expect(raw).toContain('run_marker="/actions/runs/$GITHUB_RUN_ID)"');
    expect(raw).toContain('startswith("**Claude finished @")');
    expect(raw).toContain('startswith("**Claude encountered an error")');
  });

  it("pins the action whose final comment contract the detector parses", async () => {
    const raw = await readFile(join(DIR, "agent-review.yml"), "utf8");
    expect(raw).toMatch(/anthropics\/claude-code-action@[0-9a-f]{40}/);
    expect(raw).not.toContain("anthropics/claude-code-action@v1");
    expect(raw).toContain("# v1.0.189");
  });

  it("passes the honest skip reason through to the job summary", async () => {
    const raw = await readFile(join(DIR, "agent-review.yml"), "utf8");
    expect(raw).toContain("--json");
    expect(raw).toContain("SKIP_WHY:");
    expect(raw).toContain("Rung 2 did not run: $SKIP_WHY.");
  });

  it("uses jq itself for the run cursor instead of passing jq flags to gh", async () => {
    const raw = await readFile(join(DIR, "agent-review.yml"), "utf8");
    expect(raw).not.toContain("--jq --arg");
    expect(raw).toContain('jq -r --arg sha "$HEAD_SHA"');
    expect(raw).toContain('-f branch="$HEAD_REF"');
  });

  it("takes a pull request number, for a caller with no pull request event", async () => {
    const wf = (await read("agent-review.yml")) as {
      on?: { workflow_call?: { inputs?: Record<string, { type?: string; default?: unknown }> } };
      jobs?: Record<string, { if?: string }>;
    };
    expect(wf.on?.workflow_call?.inputs?.["pr-number"]).toEqual(
      expect.objectContaining({ type: "number", default: 0 }),
    );
    // Both jobs still refuse to run when neither source names a pull request.
    expect(wf.jobs?.["review"]?.if).toContain("inputs.pr-number > 0");
    expect(wf.jobs?.["delivery"]?.if).toContain("inputs.pr-number > 0");
  });

  /**
   * The regression this exists for is silent and expensive: an `issue_comment`
   * run has no `github.event.pull_request`, so any *other* step reading it gets
   * an empty string. A checkout with an empty `ref` lands on trunk, the diff
   * comes out clean, and the rung reports a confident review of code the pull
   * request does not contain.
   *
   * So the payload is read in exactly one place, and everything downstream
   * takes the resolved outputs. Adding a step that reaches for the payload
   * again fails here rather than in production.
   */
  it("reads the pull request payload in one step and nowhere else", async () => {
    const wf = (await read("agent-review.yml")) as {
      jobs?: Record<string, { steps?: Array<Record<string, unknown>> }>;
    };
    const steps = Object.values(wf.jobs ?? {}).flatMap((job) => job.steps ?? []);
    const payloadReaders = steps.filter((step) =>
      /github\.event\.pull_request|github\.head_ref|github\.base_ref/.test(JSON.stringify(step)),
    );

    expect(payloadReaders.map((step) => step.name)).toEqual(["Resolve the pull request"]);
  });

  it("checks out the pull request's head, not whatever branch the event points at", async () => {
    const wf = (await read("agent-review.yml")) as {
      jobs?: Record<
        string,
        { steps?: Array<{ uses?: string; with?: Record<string, unknown> }> }
      >;
    };
    const checkout = wf.jobs?.["review"]?.steps?.find(
      (step) => step.uses?.startsWith("actions/checkout") && step.with?.["fetch-depth"] === 0,
    );

    expect(checkout?.with?.ref).toBe("${{ steps.pr.outputs.checkout_ref }}");
  });

  /**
   * A resolve that half-fails is worse than one that fails: an empty head ref
   * reviews the wrong thing and says nothing about it.
   */
  it("fails the run rather than resolving a pull request partially", async () => {
    const wf = (await read("agent-review.yml")) as {
      jobs?: Record<string, { steps?: Array<{ name?: string; run?: string }> }>;
    };
    const resolve = wf.jobs?.["review"]?.steps?.find(
      (step) => step.name === "Resolve the pull request",
    );

    expect(resolve?.run).toContain("set -euo pipefail");
    expect(resolve?.run).toContain('gh api "repos/$REPO/pulls/$INPUT_NUMBER"');
    // A fork's head commit is on no branch of this repository.
    expect(resolve?.run).toContain('checkout_ref=refs/pull/$INPUT_NUMBER/head');
  });

  /**
   * The cursor reads the caller's successful runs as a stand-in for "someone
   * reviewed this commit". Once the caller stops reviewing every push that
   * proxy is false in the unsafe direction — a green run that reviewed nothing
   * becomes the base, the diff is empty, and the rung declines in silence.
   */
  it("consults the run cursor only on a push to an already-reviewed branch", async () => {
    const wf = (await read("agent-review.yml")) as {
      jobs?: Record<
        string,
        { steps?: Array<{ name?: string; run?: string; env?: Record<string, string> }> }
      >;
    };
    const since = wf.jobs?.["review"]?.steps?.find(
      (step) => step.name === "What has changed since the last review?",
    );

    expect(since?.env?.EVENT_ACTION).toBe("${{ github.event.action }}");
    expect(since?.run).toContain('if [ "$EVENT_ACTION" = "synchronize" ]; then');
    // The lookup itself must sit inside that branch, not beside it.
    const guarded = since?.run?.slice(since.run.indexOf('"$EVENT_ACTION" = "synchronize"'));
    expect(guarded).toContain("actions/workflows/$caller/runs");
    // `refs/pull/<n>/head` is the only ref a comment-triggered checkout fetches.
    expect(since?.run).toContain('"+refs/heads/$BASE_REF:refs/remotes/origin/$BASE_REF"');
  });

  it("honours an explicit request over the cost gate, and skips a closed PR", async () => {
    const wf = (await read("agent-review.yml")) as {
      jobs?: Record<
        string,
        { steps?: Array<{ name?: string; run?: string; env?: Record<string, string> }> }
      >;
    };
    const gate = wf.jobs?.["review"]?.steps?.find(
      (step) => step.name === "Is this worth a review?",
    );

    expect(gate?.env?.REQUESTED).toBe("${{ steps.pr.outputs.requested }}");
    expect(gate?.env?.PR_OPEN).toBe("${{ steps.pr.outputs.open }}");
    // Both short-circuits must precede the CLI call, or they decide nothing.
    const cli = gate?.run?.indexOf("review needed") ?? -1;
    expect(cli).toBeGreaterThan(-1);
    expect(gate?.run?.indexOf('"$PR_OPEN" != "true"')).toBeLessThan(cli);
    expect(gate?.run?.indexOf('"$REQUESTED" = "true"')).toBeLessThan(cli);
  });

  /**
   * `review prompt` derives the roadmap id from the branch via
   * `GITHUB_HEAD_REF`, which only a `pull_request` event sets. Unset, the
   * reviewer gets the persona and no intent — a generic "look for bugs" pass,
   * which is rung 1 with a model attached.
   */
  it("tells the prompt which branch it is reviewing", async () => {
    const wf = (await read("agent-review.yml")) as {
      jobs?: Record<string, { steps?: Array<{ name?: string; env?: Record<string, string> }> }>;
    };
    const prompt = wf.jobs?.["review"]?.steps?.find(
      (step) => step.name === "Assemble the reviewer prompt",
    );

    expect(prompt?.env?.MORPHEUS_BRANCH).toBe("${{ steps.pr.outputs.head_ref }}");
  });

  /**
   * Delivery is meant to be a *required* status check: it is what stops a merge
   * outrunning the reviewer. That only works if the job actually fails on a
   * non-delivery — the previous shape warned and exited 0, which as a required
   * check is a gate that never closes. The waiver is the pressure valve that
   * makes requiring it survivable when the reviewer itself is broken.
   */
  it("fails on a non-delivery, and honours a spoken waiver", async () => {
    const wf = (await read("agent-review.yml")) as {
      jobs?: Record<string, { steps?: Array<{ name?: string; run?: string }> }>;
    };
    const delivery = wf.jobs?.["delivery"]?.steps?.find(
      (step) => step.name === "Verify the review was delivered",
    );
    const run = delivery?.run ?? "";

    // The not-confirmed path must end the job in failure, not a warning.
    expect(run).toContain("::error title=Agent review not delivered");
    expect(run.trimEnd().endsWith("exit 1")).toBe(true);

    // The waiver is read from the PR body at verification time, so editing the
    // body and re-running the job is the recovery path.
    expect(run).toContain('gh api "repos/$REPO/pulls/$PR_NUMBER" --jq \'.body // ""\'');
    expect(run).toContain("--pr-body-file /tmp/pr-body.md");
    // An unreadable body is no waiver — fail closed.
    expect(run).toContain(': > /tmp/pr-body.md');
    // Waived is reported as waived, never as confirmed.
    expect(run).toContain("waived:*)");
    expect(run).toContain("::warning title=Agent review waived");
  });

  it("hands the resolved pull request number to the delivery check", async () => {
    const wf = (await read("agent-review.yml")) as {
      jobs?: Record<
        string,
        {
          outputs?: Record<string, string>;
          steps?: Array<{ name?: string; env?: Record<string, string> }>;
        }
      >;
    };
    expect(wf.jobs?.["review"]?.outputs?.pr_number).toBe("${{ steps.pr.outputs.number }}");

    const delivery = wf.jobs?.["delivery"]?.steps?.find(
      (step) => step.name === "Verify the review was delivered",
    );
    expect(delivery?.env?.PR_NUMBER).toBe("${{ needs.review.outputs.pr_number }}");
  });
});

describe("agent-review-request.yml", () => {
  it("fires on a comment, and only on a pull request", async () => {
    const wf = (await read("agent-review-request.yml")) as {
      on?: { issue_comment?: { types?: string[] } };
      jobs?: Record<string, { if?: string; uses?: string; with?: Record<string, unknown> }>;
    };
    expect(wf.on?.issue_comment?.types).toEqual(["created"]);

    const job = wf.jobs?.["agent-review"];
    expect(job?.uses).toContain("agent-review.yml");
    expect(job?.if).toContain("github.event.issue.pull_request != null");
    expect(job?.if).toContain("@claude");
    expect(job?.with?.["pr-number"]).toBe("${{ github.event.issue.number }}");
  });

  /**
   * This repo is public and takes external contributions. Morpheus does nothing
   * by default for anyone without repo collaboration access, and here the
   * default would be spending the API budget — the workflow already holds the
   * key and write access to comment.
   */
  it("acts only on a comment from someone with repo access", async () => {
    const wf = (await read("agent-review-request.yml")) as {
      jobs?: Record<string, { if?: string }>;
    };
    const guard = wf.jobs?.["agent-review"]?.if ?? "";

    for (const association of ["OWNER", "MEMBER", "COLLABORATOR"]) {
      expect(guard).toContain(`github.event.comment.author_association == '${association}'`);
    }
    // Anything looser would let a first-time commenter trigger a paid run.
    expect(guard).not.toContain("CONTRIBUTOR");
    expect(guard).not.toContain("NONE");
  });

  /**
   * Untrusted text reaching a `run:` block is string substitution, not a
   * variable — and a comment body is the most attacker-controlled input on the
   * repository. This caller must only ever *match* on it.
   */
  it("never puts the comment body into a shell", async () => {
    const wf = (await read("agent-review-request.yml")) as {
      jobs?: Record<string, { steps?: Array<{ run?: string }> }>;
    };
    for (const job of Object.values(wf.jobs ?? {})) {
      for (const step of job.steps ?? []) {
        expect(step.run ?? "").not.toContain("github.event.comment");
      }
    }
  });
});

describe("ci.yml", () => {
  it("compiles Morpheus and rejects stale committed artifacts", async () => {
    const wf = await read("ci.yml");
    expect(wf.jobs?.node?.with).toEqual(
      expect.objectContaining({
        "build-script": "compile",
        "verify-build-clean": true,
        "build-output-directory": "dist",
      }),
    );
  });

  it("calls the agent review rung", async () => {
    const wf = await read("ci.yml");
    expect(wf.jobs?.["agent-review"]?.uses).toContain("agent-review.yml");
  });

  /**
   * Reviews still run once per pull request, but the skip must live *inside*
   * the reusable workflow, never in the caller's `if:`. A caller-level skip on
   * `synchronize` leaves the nested `agent-review / delivery` check
   * *unreported* — and an unreported required check blocks the merge forever,
   * where a job-level skip is reported as skipped and satisfies it. Caught by
   * rung 2 on the PR that nearly required the check in the broken shape.
   */
  it("reviews once per pull request, decided inside the workflow", async () => {
    const wf = (await read("ci.yml")) as {
      on?: { pull_request?: { types?: string[] } };
      jobs?: Record<string, { if?: string }>;
    };
    // `ready_for_review` is not in the default set, so the list has to be spelled out.
    expect(wf.on?.pull_request?.types).toContain("ready_for_review");
    expect(wf.on?.pull_request?.types).toContain("synchronize");

    // Required reusable callers must still report. Optional expensive jobs
    // may skip on a verified path decision; node skips only inside its callee.
    // One deliberate exception: `pr` skips an unlabelled *draft*, using exactly
    // that unreported state as "waiting". A draft cannot merge anyway, and
    // marking it ready (a trigger here) or labelling it runs the check.
    for (const [name, job] of Object.entries(wf.jobs ?? {})) {
      if (name === "pr") {
        expect(job.if).toBe(`\${{ ${PR_CHECK_CALLER_IF} }}`);
        continue;
      }
      if (name === "node") {
        expect(job.if).toBe("${{ !cancelled() }}");
        continue;
      }
      if (["factory", "qa-browser", "artifact-abi"].includes(name)) {
        expect(job.if).toContain("needs.changes.result != 'success'");
        expect(job.if).toContain("!cancelled()");
        continue;
      }
      expect(job.if, `${name} must run on every push`).toBeUndefined();
    }

    // The once-per-PR economics live in the called workflow's gate instead.
    const called = (await read("agent-review.yml")) as {
      on?: {
        workflow_call?: {
          inputs?: Record<string, { type?: string; default?: unknown }>;
        };
      };
      jobs?: Record<string, { steps?: Array<{ name?: string; run?: string; env?: Record<string, string> }> }>;
    };
    expect(called.on?.workflow_call?.inputs?.["synchronize-reviews"]).toEqual(
      expect.objectContaining({ type: "boolean", default: false }),
    );
    const gate = called.jobs?.["review"]?.steps?.find(
      (step) => step.name === "Is this worth a review?",
    );
    expect(gate?.env?.EVENT_ACTION).toBe("${{ github.event.action }}");
    expect(gate?.env?.SYNCHRONIZE_REVIEWS).toBe("${{ inputs.synchronize-reviews }}");
    // The skip must precede the CLI call, or it decides nothing.
    const cli = gate?.run?.indexOf("review needed") ?? -1;
    const skip = gate?.run?.indexOf('"$EVENT_ACTION" = "synchronize"') ?? -1;
    expect(skip).toBeGreaterThan(-1);
    expect(skip).toBeLessThan(cli);
  });

  /**
   * Rung 2 is advisory. Making it a dependency of anything, or letting it gate
   * a merge, is the change this asserts against — a model-graded gate that can
   * fail on its own noise trains everyone to bypass it.
   */
  it("does not let the review rung block anything else", async () => {
    const wf = (await read("ci.yml")) as {
      jobs?: Record<string, { needs?: string | string[] }>;
    };
    for (const [name, job] of Object.entries(wf.jobs ?? {})) {
      const needs = [job.needs ?? []].flat();
      expect(needs, `${name} must not depend on agent-review`).not.toContain("agent-review");
    }
  });
});

describe("committed build output", () => {
  it("cleans stale files and stages additions before comparing", async () => {
    const wf = (await read("node-ci.yml")) as {
      jobs?: Record<string, { steps?: Array<{ name?: string; run?: string }> }>;
    };
    const steps = wf.jobs?.check?.steps ?? [];
    const clean = steps.find((step) => step.name === "Clean committed build output");
    const verify = steps.find((step) => step.name === "Verify committed build output");

    expect(clean?.run).toContain("git ls-files --error-unmatch");
    expect(clean?.run).toContain('git rm -r -f -- "$BUILD_OUTPUT_DIRECTORY"');
    expect(clean?.run).not.toContain("--ignore-unmatch");
    expect(clean?.run).toContain('*"*"*|*"?"*|*"["*|*":"*');
    expect(verify?.run).toContain("verify-build-clean requires build-output-directory");
    expect(verify?.run).toContain('git add --all -- "$BUILD_OUTPUT_DIRECTORY"');
    expect(verify?.run).toContain("git diff --cached --exit-code");
  });

  it("consumer workflows use the selected ref's packaged CLI", async () => {
    for (const file of ["agent-review.yml", "heartbeat.yml", "pm-check.yml", "pr-check.yml"]) {
      const raw = await readFile(join(DIR, file), "utf8");
      expect(raw, file).toContain("pnpm install --frozen-lockfile");
      expect(raw, file).not.toContain("pnpm compile");
    }
  });
});

/**
 * A called workflow cannot request more than its caller was granted, and a
 * caller job with no `permissions` block gets the repository default.
 *
 * The failure is not a skipped job — the *entire* workflow file is rejected
 * and nothing runs. It took down all of CI on PR #55 with "The nested job
 * 'review' is requesting 'pull-requests: write', but is only allowed
 * 'pull-requests: none'."
 */
describe("caller permissions cover what they call", () => {
  it("declares at least the permissions the nested workflow asks for", async () => {
    const files = (await readdir(DIR)).filter((f) => f.endsWith(".yml"));

    for (const file of files) {
      const wf = (await read(file)) as {
        permissions?: Record<string, string>;
        jobs?: Record<string, { uses?: string; permissions?: Record<string, string> }>;
      };

      for (const [name, job] of Object.entries(wf.jobs ?? {})) {
        const local = job.uses?.match(/^\.\/\.github\/workflows\/(.+)$/)?.[1];
        if (!local) continue;

        const called = (await read(local)) as {
          permissions?: Record<string, string>;
          jobs?: Record<string, { permissions?: Record<string, string> }>;
        };

        // An explicit job block replaces the workflow block, rather than
        // inheriting its omitted scopes. Check each callee job independently
        // so a later read cannot hide an earlier write requirement.
        const granted = job.permissions ?? wf.permissions ?? {};
        const rank: Record<string, number> = { none: 0, read: 1, write: 2 };
        for (const inner of Object.values(called.jobs ?? {})) {
          for (const [scope, level] of Object.entries(inner.permissions ?? called.permissions ?? {})) {
            expect(rank[granted[scope] ?? "none"] ?? 0,
              `${file}:${name} calls ${local}, which needs ${scope}: ${level}`,
            ).toBeGreaterThanOrEqual(rank[level] ?? 0);
          }
        }
      }
    }
  });
});

/**
 * The reviewer has to be able to report.
 *
 * Supplying `prompt` puts claude-code-action into automation mode, which grants
 * the base GitHub tools but not the ones that write to a pull request — and
 * creates no tracking comment. The first live run spent 20 turns and $0.86
 * producing a review, hit nine permission denials trying to post it, and exited
 * green with `agent-review / review  pass`.
 *
 * That is the failure this rung was explicitly built not to have: a verifier
 * that cannot speak is indistinguishable from one that found nothing, and the
 * green check reads as evidence either way.
 */
describe("agent-review can actually post", () => {
  /**
   * Read from the *parsed* step, never the raw file.
   *
   * The first version of these guards used `toContain` over the whole file, so
   * commenting out the `claude_args:` block left all of them green while the
   * reviewer was mute again — the guard against the bug passing on the bug.
   * Caught by the reviewer, on the pull request that introduced it.
   */
  async function reviewStep(): Promise<Record<string, unknown>> {
    const wf = (await read("agent-review.yml")) as {
      jobs?: Record<string, { steps?: Array<{ with?: Record<string, unknown> }> }>;
    };
    const step = wf.jobs?.["review"]?.steps?.find((s) =>
      Object.hasOwn(s.with ?? {}, "anthropic_api_key"),
    );
    expect(step, "no step passes anthropic_api_key").toBeDefined();
    return step!.with!;
  }

  /**
   * The args the action will actually act on.
   *
   * `claude_args` is a YAML block scalar, and **YAML does not treat `#` as a
   * comment inside `|`** — the `#` survives into the string. The action strips
   * those lines itself (`stripShellComments`, `base-action/src/parse-sdk-options.ts`),
   * which makes commenting a line out the supported way to disable it.
   *
   * So asserting on the raw string passes on a commented-out `--allowedTools`
   * while the reviewer is mute. The first version of these guards read the raw
   * file and the second read the unstripped scalar; both were the same mistake
   * at different depths — fixing the *instance* rather than the *class*. This
   * mirrors what the action does, so the test sees what the action sees.
   */
  async function effectiveArgs(): Promise<string> {
    return String((await reviewStep())["claude_args"] ?? "")
      .split("\n")
      .filter((line) => !line.trim().startsWith("#"))
      .join("\n");
  }

  it("forces tag mode, or automation mode leaves it nowhere to write", async () => {
    expect((await reviewStep())["track_progress"]).toBe(true);
  });

  it("grants the tools a review is delivered through", async () => {
    const args = await effectiveArgs();
    // Inline findings and the top-level comment are separate paths; losing
    // either silently halves what a review can say.
    expect(args).toContain("mcp__github_inline_comment__create_inline_comment");
    expect(args).toContain("Bash(gh pr comment:*)");
  });

  it("keeps a runaway backstop well above observed usage", async () => {
    const turns = Number(/--max-turns (\d+)/.exec(await effectiveArgs())?.[1]);
    expect(turns).toBeGreaterThan(20);
  });
});

describe("agent-review cost controls", () => {
  it("diffs against the last reviewed commit, not the merge base", async () => {
    const raw = await readFile(join(DIR, "agent-review.yml"), "utf8");
    // The run history is the record of what was reviewed and when, so no cursor
    // is stored that could disagree with reality.
    // Derived, never hardcoded: agent-review.yml is reusable, and naming the
    // caller `ci.yml` would make this a silent permanent no-op in any consumer
    // whose caller is named anything else.
    expect(raw).not.toContain("actions/workflows/ci.yml/runs");
    expect(raw).toContain("GITHUB_WORKFLOW_REF");
    expect(raw).toContain("actions/workflows/$caller/runs");
    expect(raw).toContain('BASE: ${{ steps.since.outputs.base }}');
    expect(raw).toContain('--base "$BASE"');
  });

  it("hands the gate the last review, so an answering push is not skipped", async () => {
    const raw = await readFile(join(DIR, "agent-review.yml"), "utf8");
    expect(raw).toContain("--prior-review");
  });

  it("falls back to the base branch on a first review", async () => {
    const raw = await readFile(join(DIR, "agent-review.yml"), "utf8");
    expect(raw).toContain("base=origin/$BASE_REF");
  });

  it("pins a model rather than inheriting the action's default", async () => {
    const wf = (await read("agent-review.yml")) as {
      on?: { workflow_call?: { inputs?: { model?: { default?: string } } } };
    };
    // Unpinned it chose claude-opus-5[1m] and averaged $1.14 a review. An
    // unpinned default can also move under you, changing cost and quality with
    // no diff to show for it.
    expect(wf.on?.workflow_call?.inputs?.model?.default).toBeTruthy();
  });

  it("gates the model call on there being something to review", async () => {
    const raw = await readFile(join(DIR, "agent-review.yml"), "utf8");
    expect(raw).toMatch(/if:.*steps\.needed\.outputs\.review == 'true'/);
  });

  it("says so when it skips, rather than passing silently", async () => {
    const raw = await readFile(join(DIR, "agent-review.yml"), "utf8");
    expect(raw).toContain("Green here means skipped, not passed.");
  });
});

/**
 * `${{ }}` substitutes before bash parses, so any attacker-controlled value
 * interpolated into a `run:` block is executed. A branch name is
 * attacker-controlled on a fork pull request, and this repo is public and takes
 * external contributions — a live surface, not a theoretical one.
 */
describe("no untrusted interpolation into shell", () => {
  const UNTRUSTED = [
    "github.head_ref",
    "github.event.pull_request.title",
    "github.event.pull_request.body",
  ];

  it("never templates an attacker-controlled value into a run block", async () => {
    const files = (await readdir(DIR)).filter((f) => f.endsWith(".yml"));

    for (const file of files) {
      // Parsed, not split on text: the `env:` block sits directly above `run:`,
      // so any text-slicing heuristic sees the two as one chunk and flags the
      // safe form as unsafe. `step.run` is exactly the shell that executes.
      const wf = (await read(file)) as {
        jobs?: Record<string, { steps?: Array<{ run?: string }> }>;
      };

      for (const [job, def] of Object.entries(wf.jobs ?? {})) {
        for (const step of def.steps ?? []) {
          for (const ctx of UNTRUSTED) {
            expect(
              step.run?.includes(`\${{ ${ctx} }}`) ?? false,
              `${file}:${job} interpolates ${ctx} into a run block`,
            ).toBe(false);
          }
        }
      }
    }
  });
});

describe("the review gate fails open", () => {
  /**
   * `review=$(node …)` swallows a non-zero exit into an empty string, which
   * reads as false and skips — discarding the fail-open `needed()` goes out of
   * its way to provide. A crash must review, not go quiet.
   */
  it("reviews when the gate itself crashes", async () => {
    const raw = await readFile(join(DIR, "agent-review.yml"), "utf8");
    expect(raw).toMatch(/if ! out=\$\(node/);
    expect(raw).toContain('echo "review=true"');
  });

  it("drops checklist lines before the gate reads a prior review", async () => {
    const raw = await readFile(join(DIR, "agent-review.yml"), "utf8");
    // `- [x] Read src/x.ts` names a file without raising anything.
    expect(raw).toContain("\\[[ x]\\]");
  });
});

describe("firebase-tests.yml", () => {
  type FirebaseTests = {
    on?: {
      workflow_call?: {
        inputs?: Record<string, { type?: string; default?: unknown }>;
        secrets?: Record<string, unknown>;
      };
    };
    jobs?: Record<string, { steps?: Array<Record<string, unknown>> }>;
  };

  it("is reusable, so a project can call it", async () => {
    const wf = (await read("firebase-tests.yml")) as FirebaseTests;
    expect(wf.on).toHaveProperty("workflow_call");
  });

  it("declares no secrets, so it passes on a fork pull request", async () => {
    // The emulators authenticate nobody; the moment this workflow needs a
    // secret it silently stops running the suites external contributors need
    // most.
    const wf = (await read("firebase-tests.yml")) as FirebaseTests;
    expect(wf.on?.workflow_call?.secrets).toBeUndefined();
  });

  it("pins a JDK the emulators support, rather than trusting the runner image", async () => {
    // firebase-tools 15 refuses a JDK older than 21, and ubuntu-latest's
    // preinstalled JRE is older than that — a failure that only appears in CI,
    // because a developer machine with a current JDK passes locally.
    const wf = (await read("firebase-tests.yml")) as FirebaseTests;
    expect(wf.on?.workflow_call?.inputs?.["java-version"]?.default).toBe("21");
    const raw = await readFile(join(DIR, "firebase-tests.yml"), "utf8");
    expect(raw).toContain(SETUP_JAVA_V4);
  });

  it("pins firebase-tools to a major", async () => {
    const wf = (await read("firebase-tests.yml")) as FirebaseTests;
    expect(wf.on?.workflow_call?.inputs?.["firebase-tools-version"]?.default).toBe("15");
  });

  it("leaves pnpm-version empty so packageManager decides", async () => {
    // Setting both makes pnpm/action-setup fail with "Multiple versions of
    // pnpm specified" — found by the repo following the stricter practice.
    const wf = (await read("firebase-tests.yml")) as FirebaseTests;
    expect(wf.on?.workflow_call?.inputs?.["pnpm-version"]?.default).toBe("");
  });

  it("caches the emulator jars keyed on firebase.json, in both jobs", async () => {
    // The emulators are ~100 MB of Java fetched from Google on first use.
    // firebase.json is what names the emulators, so it is the key.
    const raw = await readFile(join(DIR, "firebase-tests.yml"), "utf8");
    const matches = raw.match(/hashFiles\('firebase\.json'\)/g) ?? [];
    expect(matches.length).toBe(2);
  });

  it("caches Playwright browsers keyed on the lockfile", async () => {
    // The lockfile pins the Playwright version the downloaded browser must
    // match; keying on anything else serves a stale browser to a new runner.
    const raw = await readFile(join(DIR, "firebase-tests.yml"), "utf8");
    expect(raw).toContain("~/.cache/ms-playwright");
    expect(raw).toContain("hashFiles('pnpm-lock.yaml')");
  });

  it("installs the browser only — never --with-deps", async () => {
    // --with-deps' sudo apt-get path hung indefinitely on ubuntu-latest,
    // three runs in a row, 40+ minutes each. The runner image already ships
    // headless Chromium's libraries; a future image dropping one fails at
    // launch with the library named, which is the legible failure. Asserted
    // on the parsed step, not the raw file — the comment explaining the rule
    // legitimately names the flag.
    const wf = (await read("firebase-tests.yml")) as {
      jobs?: Record<string, { steps?: Array<{ name?: string; run?: string }> }>;
    };
    const install = wf.jobs?.["e2e"]?.steps?.find((s) => s.name === "Install Chromium");
    expect(install?.run).toContain("playwright install chromium");
    expect(install?.run).not.toContain("--with-deps");
  });

  it("bounds the hang-prone steps with timeouts", async () => {
    // A hung step otherwise runs to GitHub's 6-hour default on paid minutes.
    const wf = (await read("firebase-tests.yml")) as {
      jobs?: Record<string, {
        "timeout-minutes"?: number;
        steps?: Array<Record<string, unknown>>;
      }>;
    };
    expect(wf.jobs?.["e2e"]?.["timeout-minutes"]).toBe(15);
    const install = wf.jobs?.["e2e"]?.steps?.find((s) => s["name"] === "Install Chromium");
    expect(install?.["timeout-minutes"]).toBe(5);
  });

  it("cancels a superseded run instead of racing it", async () => {
    // Two pushes minutes apart left two hung jobs burning in parallel. The
    // groups are per job and keyed on ref — workflow-level concurrency in a
    // *called* workflow does not govern the caller's run, and one shared group
    // would make a single run's two jobs cancel each other.
    const wf = (await read("firebase-tests.yml")) as {
      jobs?: Record<string, {
        concurrency?: { group?: string; "cancel-in-progress"?: boolean | string };
      }>;
    };
    const groups = new Set<string>();
    for (const name of ["emulators", "e2e"]) {
      const concurrency = wf.jobs?.[name]?.concurrency;
      // Cancellation stays on by default; only a caller naming its own key (a release) opts out.
      expect(concurrency?.["cancel-in-progress"], `${name} must cancel-in-progress`).toBe("${{ inputs.concurrency-key == '' }}");
      expect(concurrency?.group, `${name} group must key on ref`).toContain("${{ inputs.concurrency-key || github.ref }}");
      groups.add(concurrency!.group!);
    }
    expect(groups.size).toBe(2);
  });

  it("keeps traces from failures", async () => {
    const wf = (await read("firebase-tests.yml")) as FirebaseTests;
    const steps = wf.jobs?.["e2e"]?.steps ?? [];
    const upload = steps.find((s) => String(s["uses"] ?? "").startsWith("actions/upload-artifact"));
    expect(upload).toBeDefined();
    expect(upload?.["if"]).toBe("failure()");
  });

  it("asks for read access and no more", async () => {
    const wf = (await read("firebase-tests.yml")) as { permissions?: Record<string, string> };
    expect(wf.permissions).toEqual({ contents: "read" });
  });
});

describe("ios-nightly-build.yml", () => {
  const mockArchiveSettings = `#!/usr/bin/env node
const args = process.argv.slice(2);
if (process.env.ARGV) require("node:fs").appendFileSync(process.env.ARGV, JSON.stringify(args) + "\\n");
console.log(process.env.METADATA);
`;
  async function archiveFixture(workspace: string, directory: string) {
    const project = join(directory, "Example.xcodeproj");
    const actions = join(workspace, ".morpheus-ci/.github/actions");
    await mkdir(project, { recursive: true });
    await mkdir(actions, { recursive: true });
    await symlink(join(DIR, "../actions/ios-app-store-version"), join(actions, "ios-app-store-version"));
    await execFileAsync("git", ["init", "--quiet", workspace]);
    const writeProject = (settings: string, targetConfig = "", projectSettings = "", projectConfig = "") =>
      writeFile(join(project, "project.pbxproj"), `// !$*UTF8*$!
{
  rootObject = Project;
  objects = {
    Project = {isa = PBXProject; buildConfigurationList = ProjectConfigs; targets = (App);};
    App = {isa = PBXNativeTarget; name = ExampleApp; productType = com.apple.product-type.application; buildConfigurationList = AppConfigs;};
    AppConfigs = {isa = XCConfigurationList; buildConfigurations = (Debug, Release);};
    ProjectConfigs = {isa = XCConfigurationList; buildConfigurations = (ProjectRelease);};
    Debug = {isa = XCBuildConfiguration; name = Debug; baseConfigurationReference = DebugConfig; buildSettings = {};};
    ProjectRelease = {isa = XCBuildConfiguration; name = Release; ${projectConfig} buildSettings = {${projectSettings}};};
    Release = {isa = XCBuildConfiguration; name = Release; ${targetConfig} buildSettings = {
      PRODUCT_BUNDLE_IDENTIFIER = com.example.ios;
      CURRENT_PROJECT_VERSION = 12;
      "CODE_SIGN_IDENTITY[sdk=iphoneos*]" = "$(inherited)";
      ${settings}
    };};
    DebugConfig = {isa = PBXFileReference; path = Debug.xcconfig; sourceTree = "<group>";};
    ArchiveConfig = {isa = PBXFileReference; path = Archive.xcconfig; sourceTree = "<group>";};
  };
}
`);
    await writeProject("MARKETING_VERSION = 1.0; GENERATE_INFOPLIST_FILE = YES;");
    await execFileAsync("git", ["-C", directory, "add", "--", "Example.xcodeproj/project.pbxproj"]);
    return { project, writeProject };
  }
  type NightlyIosBuild = {
    on?: {
      workflow_call?: {
        inputs?: Record<string, { type?: string; default?: unknown; required?: boolean }>;
        outputs?: Record<string, { description?: string; value?: string }>;
        secrets?: Record<string, unknown>;
      };
    };
    permissions?: Record<string, string>;
    jobs?: Record<
      string,
      {
        "runs-on"?: string;
        uses?: string;
        needs?: string | string[];
        if?: string;
        environment?: string;
        outputs?: Record<string, string>;
        with?: Record<string, unknown>;
        env?: Record<string, string>;
        steps?: Array<{
          name?: string;
          id?: string;
          uses?: string;
          with?: Record<string, unknown>;
          env?: Record<string, string>;
          run?: string;
        }>;
      }
    >;
  };

  it("keeps the release cursor read-only and caller-owned", async () => {
    const wf = (await read("ios-nightly-build.yml")) as NightlyIosBuild;
    const call = wf.on?.workflow_call;

    expect(call).toBeDefined();
    expect(call?.secrets).toBeUndefined();
    expect(call?.inputs?.["workflow-file"]?.required).toBe(true);
    expect(call?.inputs?.["watch-paths"]?.required).toBe(true);
    expect(call?.inputs?.["force-build"]?.default).toBe(false);
    expect(call?.inputs?.project?.required).toBe(true);
    expect(call?.inputs?.scheme?.required).toBe(true);
    expect(call?.inputs?.["capture-every-night"]?.default).toBe(false);
    expect(wf.jobs?.test?.if).toContain("needs.changes.outputs.capture");
    // Without the version opt-in, release identity remains optional.
    for (const owned of [
      "upload-script",
      "apple-team-id",
      "ios-bundle-id",
      "app-store-connect-app-id",
      "testflight-beta-group-ids",
    ]) {
      expect(call?.inputs?.[owned]?.required, `${owned} is optional`).toBeUndefined();
      expect(call?.inputs?.[owned]?.default, `${owned} defaults to empty`).toBe("");
    }
    expect(call?.inputs?.environment?.default).toBe("testflight-internal");
    expect(call?.inputs?.runner?.default).toBe("macos-26-xlarge");
    expect(call?.inputs?.["parallel-testing"]?.default).toBe(true);
    expect(call?.inputs?.["maximum-parallel-testing-workers"]?.default).toBe(6);
    expect(call?.inputs?.["firebase-emulators"]?.default).toBe(false);
    expect(call?.inputs?.["firebase-cli-version"]?.default).toBe("15.28.1");
    expect(call?.inputs?.["firebase-config"]?.default).toBe("firebase.json");
    expect(call?.inputs?.["firebase-project"]?.default).toBe("demo-ios-ci");
    expect(call?.inputs?.["firebase-only"]?.default).toBe("auth,firestore");
    expect(call?.inputs?.["pre-test-script"]?.default).toBe("");
    // Optional and empty by default: a release runs everything its scheme selects unless the
    // caller narrows the selection or names identifiers to leave out (cpheinrich/morpheus#401).
    for (const selection of ["only-testing", "skip-testing"]) {
      expect(call?.inputs?.[selection]?.required, `${selection} is optional`).toBeUndefined();
      expect(call?.inputs?.[selection]?.default, `${selection} defaults to empty`).toBe("");
    }
    expect(call?.inputs?.["run-upload"]?.default).toBe(true);
    expect(wf.permissions).toEqual({
      actions: "read",
      contents: "read",
      "pull-requests": "read",
    });
  });

  it("uses a full checkout and the last successful caller run for its diff", async () => {
    const wf = (await read("ios-nightly-build.yml")) as NightlyIosBuild;
    const steps = wf.jobs?.changes?.steps ?? [];
    const checkout = steps.find((step) => step.uses === CHECKOUT_V7);
    const decision = steps.find((step) => step.name === "Compare with the last successful upload");
    const script = String(decision?.run);

    expect(checkout?.with).toEqual({ "fetch-depth": 0, "persist-credentials": false });
    expect(decision?.env?.GH_TOKEN).toBe("${{ github.token }}");
    expect(script).toContain("/actions/workflows/${WORKFLOW_FILE}/runs?branch=main&status=success&per_page=20&page=${page}");
    expect(script).toContain("/actions/runs/${id}/jobs?filter=all&per_page=100");
    expect(script).toContain('git diff --quiet "$baseline" "$CURRENT_SHA" -- "${paths[@]}"');
    expect(script).toContain("building conservatively");
  });

  it("checks only opted-in release candidates at their verified SHA, before simulator tests", async () => {
    const wf = (await read("ios-nightly-build.yml")) as NightlyIosBuild;
    const inputs = wf.on?.workflow_call?.inputs;
    const versionCheck = wf.jobs?.["version-check"];
    const test = wf.jobs?.test;
    expect(inputs?.["check-app-store-version"]).toMatchObject({ type: "boolean", default: false });
    expect(inputs?.["app-store-storefront"]).toMatchObject({ type: "string", default: "us" });
    expect(versionCheck?.needs).toEqual(["changes", "preflight"]);
    expect(inputs?.["archive-configuration"]).toMatchObject({ type: "string", default: "Release" });
    expect(versionCheck?.["runs-on"]).toBe("${{ inputs.runner }}");
    expect(versionCheck?.steps?.slice(1, 3)).toMatchObject([
      { uses: CHECKOUT_V7, with: { ref: "${{ needs.preflight.outputs.sha }}", "persist-credentials": false } },
      { uses: CHECKOUT_V7, with: {
        repository: MORPHEUS_SOURCE, ref: "${{ inputs.actions-ref }}", path: ".morpheus-ci", "persist-credentials": false,
        "sparse-checkout": ".github/actions/ios-app-store-version",
      } },
    ]);
    expect(versionCheck?.steps?.find(({ uses }) => uses === "./.morpheus-ci/.github/actions/ios-app-store-version")?.with).toEqual({
      version: "${{ steps.identity.outputs.version }}", "app-id": "${{ inputs.app-store-connect-app-id }}",
      "bundle-id": "${{ inputs.ios-bundle-id }}", storefront: "${{ inputs.app-store-storefront }}",
    });
    expect(versionCheck?.steps?.at(-1)).toMatchObject({ id: "checked", env: { CHECK_ATTEMPT: "${{ github.run_attempt }}" } });
    expect(versionCheck?.outputs?.attempt).toBe("${{ steps.checked.outputs.attempt }}");
    expect(JSON.stringify(versionCheck)).not.toContain("secrets.");
    expect(test?.needs).toEqual(["changes", "version-check"]);

    const evaluate = (condition: string | undefined) => new Function("inputs", "needs", "cancelled", `return (${
      condition?.trim().slice(3, -2).replace(/\.(check-app-store-version|version-check)\b/g, '["$1"]')
    })`);
    const shouldCheck = evaluate(versionCheck?.if);
    const shouldTest = evaluate(test?.if);
    for (const [optIn, build, capture, versionResult, checks, tests] of [
      [false, "true", "false", "skipped", false, true],
      [true, "false", "false", "skipped", false, false],
      [true, "false", "true", "skipped", false, true],
      [true, "true", "false", "success", true, true],
      [true, "true", "true", "failure", true, false],
      [true, "true", "false", "skipped", true, false],
    ]) {
      const configured = { "check-app-store-version": optIn };
      const needs = { changes: { result: "success", outputs: { build, capture } }, "version-check": { result: versionResult } };
      expect(shouldCheck(configured, needs, () => false)).toBe(checks);
      expect(shouldTest(configured, needs, () => false)).toBe(tests);
      expect(shouldTest(configured, needs, () => true)).toBe(false);
    }
  });

  it("refuses to start a fresh store check when source verification was retained by a selective retry", async () => {
    const wf = (await read("ios-nightly-build.yml")) as NightlyIosBuild;
    const guard = wf.jobs?.["version-check"]?.steps?.[0];
    expect(guard?.env).toEqual({
      SOURCE_ATTEMPT: "${{ needs.preflight.outputs.current-main-attempt }}",
      CHECK_ATTEMPT: "${{ github.run_attempt }}",
    });
    for (const sourceAttempt of ["1", "", "2"]) {
      const run = spawnSync("bash", ["-e", "-c", guard!.run!], {
        env: { ...process.env, SOURCE_ATTEMPT: sourceAttempt, CHECK_ATTEMPT: "2" }, encoding: "utf8",
      });
      expect(run, sourceAttempt).toMatchObject(sourceAttempt === "2"
        ? { status: 0, stderr: "" }
        : { status: 1, stderr: expect.stringContaining("Start a fresh workflow invocation from current main") });
    }
  });

  function nightlyExpression(expression: string | undefined) {
    return new Function("inputs", "needs", "jobs", "github", "cancelled", `return (${
      expression?.trim().slice(3, -2).replace(/\.([\w]+(?:-[\w]+)+)\b/g, '["$1"]')
    })`);
  }

  it.each([
    [true, false, "success", "success", "success", "2", "2", ["true", "verified", "2", "1.0.1"], false, true],
    [true, false, "failure", "success", "success", "2", "2", ["false", "", "", ""], false, false],
    [true, false, "success", "failure", "success", "", "2", ["false", "", "", ""], false, false],
    [true, false, "success", "success", "failure", "2", "2", ["false", "", "", ""], false, false],
    [true, true, "success", "success", "success", "1", "1", ["false", "", "1", "1.0.1"], false, false],
    [true, true, "success", "success", "success", "1", "2", ["false", "", "", ""], false, false],
    [true, true, "success", "success", "success", "", "2", ["false", "", "", ""], false, false],
    [true, true, "success", "success", "success", "2", "2", ["true", "verified", "2", "1.0.1"], true, true],
    [false, true, "success", "success", "skipped", "", "", ["true", "verified", "", ""], true, false],
    [false, false, "failure", "failure", "skipped", "", "", ["true", "", "", ""], false, false],
  ] as const)("qualifies opt-in %s, built-in %s, test %s, preflight %s, version %s, source attempt %s, version attempt %s", async (
    optIn, runUpload, test, preflight, version, sourceAttempt, checked, outputs, shouldUpload, shouldCallerUpload,
  ) => {
    const wf = (await read("ios-nightly-build.yml")) as NightlyIosBuild;
    const configured = { "check-app-store-version": optIn, "run-upload": runUpload };
    const github = { run_attempt: "2" };
    const needs = {
      changes: { result: "success", outputs: { build: "true" } },
      preflight: { result: preflight, outputs: { sha: preflight === "success" ? "verified" : "", "current-main-attempt": sourceAttempt } },
      "version-check": { result: version, outputs: { attempt: checked, version: "1.0.1" } },
      test: { result: test },
    };
    const ready = wf.jobs?.["release-ready"];
    expect(ready?.needs).toEqual(["changes", "preflight", "version-check", "test"]);
    const qualifies = nightlyExpression(ready?.if)(configured, needs, {}, github, () => false);
    const dependenciesPassed = [preflight, version, test].every((result) => result === "success");
    const releaseChecked = optIn && dependenciesPassed;
    expect(qualifies).toBe(releaseChecked && checked === github.run_attempt && sourceAttempt === github.run_attempt);
    const retained = releaseChecked && checked === "1" && sourceAttempt === "1";
    const releaseReady = { result: "skipped", outputs: { build: "", sha: "", "check-attempt": "", "archive-version": "" } };
    if (qualifies || retained) {
      const root = await mkdtemp(join(tmpdir(), "nightly-qualification-"));
      try {
        const output = join(root, "output");
        const run = spawnSync("bash", ["-e", "-c", ready!.steps![0]!.run!], {
          env: { ...process.env, GITHUB_OUTPUT: output, VERIFIED_SHA: "verified", CHECK_ATTEMPT: checked, ARCHIVE_VERSION: "1.0.1" }, encoding: "utf8",
        });
        expect(run.status, run.stderr).toBe(0);
        releaseReady.result = "success";
        releaseReady.outputs = Object.fromEntries((await readFile(output, "utf8")).trim().split("\n").map((line) => line.split("="))) as typeof releaseReady.outputs;
      } finally {
        await rm(root, { recursive: true, force: true });
      }
    }
    const jobs = { ...needs, "release-ready": releaseReady };
    const actual = ["build", "sha", "check-attempt", "archive-version"].map((key) =>
      nightlyExpression(wf.on?.workflow_call?.outputs?.[key]?.value)(configured, jobs, jobs, github, () => false));
    expect(actual).toEqual(outputs);
    expect(nightlyExpression(wf.jobs?.upload?.if)(configured, jobs, jobs, github, () => false)).toBe(shouldUpload);
    const docs = await readFile(join(DIR, "../../architecture.md"), "utf8");
    const callerGuard = docs.match(/\$\{\{ needs\.nightly\.result == 'success'[\s\S]+?\}\}/)?.[0];
    const [build, sha, checkAttempt, archiveVersion] = actual;
    const caller = { result: dependenciesPassed ? "success" : "failure",
      outputs: { build, sha, "check-attempt": checkAttempt, "archive-version": archiveVersion } };
    expect(nightlyExpression(callerGuard)({}, { nightly: caller }, {}, github, () => false)).toBe(shouldCallerUpload);
    if (retained) {
      expect(nightlyExpression(callerGuard)({}, { nightly: { ...caller, outputs: { ...releaseReady.outputs } } }, {}, github, () => false)).toBe(false);
    }
  });

  it("plans from the Xcode archive target's resolved Release settings, not a Debug or skipped target", async () => {
    const wf = (await read("ios-nightly-build.yml")) as NightlyIosBuild;
    const resolve = wf.jobs?.["version-check"]?.steps?.find(({ id }) => id === "identity");
    const root = await mkdtemp(join(tmpdir(), "nightly-archive-settings-"));
    const { project, writeProject } = await archiveFixture(root, join(root, "apps/ios"));
    const app = { target: "ExampleApp", action: "archive", buildSettings: {
      PRODUCT_TYPE: "com.apple.product-type.application", PLATFORM_NAME: "iphoneos", SKIP_INSTALL: "NO",
      CONFIGURATION: "Release", PRODUCT_BUNDLE_IDENTIFIER: "com.example.ios", MARKETING_VERSION: "1.0",
      GENERATE_INFOPLIST_FILE: "YES", CURRENT_PROJECT_VERSION: "12", PROJECT_FILE_PATH: project,
    } };
    const row = (settings: Record<string, string>) => ({ ...app, buildSettings: { ...app.buildSettings, ...settings } });
    try {
      await writeFile(join(root, "xcodebuild"), mockArchiveSettings, { mode: 0o755 });
      const output = join(root, "output");
      const run = (metadata: unknown, overrides: Record<string, string> = {}) => spawnSync("bash", ["-e", "-c", resolve!.run!], {
        env: { ...process.env, PATH: `${root}:${process.env.PATH}`, GITHUB_WORKSPACE: root, RUNNER_TEMP: root, GITHUB_OUTPUT: output,
          ARGV: join(root, "argv"), METADATA: JSON.stringify(metadata), WORKING_DIRECTORY: "apps/ios", PROJECT: "Example.xcodeproj",
          SCHEME: "Example Release", CONFIGURATION: "Release", BUNDLE_ID: "com.example.ios", XCODE_XCCONFIG_FILE: "", ...overrides }, encoding: "utf8",
      });
      const ignored = row({ SKIP_INSTALL: "YES", MARKETING_VERSION: "1.0.1", CONFIGURATION: "Debug" });
      expect(run([ignored, app])).toMatchObject({ status: 0, stderr: "" });
      expect(await readFile(output, "utf8")).toBe("version=1.0\n");
      const calls: string[][] = (await readFile(join(root, "argv"), "utf8")).trimEnd().split("\n").map((line) => JSON.parse(line));
      const scratch = calls[0]?.[11];
      expect(scratch).toMatch(/\/ios-version-check\.[^/]+$/);
      const args = [
        "-showBuildSettings", "-json", "-project", await realpath(project), "-scheme", "Example Release", "-configuration",
        "Release", "-destination", "generic/platform=iOS", "-derivedDataPath", scratch,
        "-disableAutomaticPackageResolution", "-onlyUsePackageVersionsFromResolvedFile",
      ];
      expect(calls).toEqual([[...args, "archive"]]);
      expect(run([app], { BUNDLE_ID: "com.other.ios" })).toMatchObject({ status: 1, stdout: "", stderr: expect.stringContaining("app bundle ID") });
      expect(run([row({ CONFIGURATION: "Debug", MARKETING_VERSION: "1.0.1" })])).toMatchObject({ status: 1, stdout: "" });
      expect(run([{ ...app, action: "build" }])).toMatchObject({ status: 1, stdout: "" });
      expect(run([app, row({ PRODUCT_BUNDLE_IDENTIFIER: "com.other.ios" })])).toMatchObject({ status: 1, stdout: "" });
      expect(await readFile(output, "utf8")).toBe("version=1.0\n");
      await rm(output);
      expect(run([row({ MARKETING_VERSION: "1.0.1" })])).toMatchObject({
        status: 1, stderr: expect.stringContaining("Expected a direct literal MARKETING_VERSION matching the resolved archive app"),
      });
      expect(run([{ ...app, target: "SomeOtherApp" }])).toMatchObject({
        status: 1, stderr: expect.stringContaining("Resolved archive project, target, configuration or app bundle ID"),
      });
      expect(run([app], { XCODE_XCCONFIG_FILE: "override.xcconfig" })).toMatchObject({
        status: 1, stderr: expect.stringContaining("without an external XCODE_XCCONFIG_FILE override"),
      });
      expect(await readFile(output, "utf8").catch(() => "")).toBe("");
      await writeProject("GENERATE_INFOPLIST_FILE = YES;", "", "MARKETING_VERSION = 1.0;");
      expect(run([app])).toMatchObject({ status: 0, stderr: "" });
      expect(await readFile(output, "utf8")).toBe("version=1.0\n");
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("requires a stable Release plist source with the planned marketing version and bundle ID", async () => {
    const wf = (await read("ios-nightly-build.yml")) as NightlyIosBuild;
    const resolve = wf.jobs?.["version-check"]?.steps?.find(({ id }) => id === "identity");
    const root = await mkdtemp(join(tmpdir(), "nightly-archive-plist-"));
    const workspace = join(root, "repo");
    const project = join(workspace, "apps/Example iOS");
    const output = join(root, "output");
    const versionKey = "CFBundleShortVersionString";
    const plistName = "Example Info.plist";
    const bundleKey = "CFBundleIdentifier";
    const plist = (version: string, extra = "", bundle = "$(PRODUCT_BUNDLE_IDENTIFIER)") => `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>CFBundleExecutable</key><string>$(EXECUTABLE_NAME)</string>
  <key>${bundleKey}</key><string>${bundle}</string>
  <key>${versionKey}</key><string>${version}</string>
  <key>CFBundleVersion</key><string>$(CURRENT_PROJECT_VERSION)</string>
  ${extra}
</dict></plist>
`;
    const settings = {
      PRODUCT_TYPE: "com.apple.product-type.application", PLATFORM_NAME: "iphoneos", SKIP_INSTALL: "NO",
      CONFIGURATION: "Release", PRODUCT_BUNDLE_IDENTIFIER: "com.example.ios", MARKETING_VERSION: "1.0.1",
      SRCROOT: project, INFOPLIST_FILE: plistName, INFOPLIST_PREPROCESS: "NO", INFOPLIST_EXPAND_BUILD_SETTINGS: "YES",
      GENERATE_INFOPLIST_FILE: "NO", CURRENT_PROJECT_VERSION: "12",
    };
    try {
      const fixture = await archiveFixture(workspace, project);
      const configure = (overrides: Record<string, string> = {}, targetConfig = "", projectSettings = "", projectConfig = "") => {
        const direct = { MARKETING_VERSION: "1.0.1", INFOPLIST_FILE: plistName, ...overrides };
        return fixture.writeProject(Object.entries(direct).filter(([, value]) => value !== "")
          .map(([key, value]) => `${JSON.stringify(key)} = ${JSON.stringify(value)};`).join("\n"), targetConfig, projectSettings, projectConfig);
      };
      await configure();
      await writeFile(join(root, "xcodebuild"), mockArchiveSettings, { mode: 0o755 });
      if (process.platform !== "darwin") {
        await writeFile(join(root, "plutil"), `#!/usr/bin/env python3
import json, plistlib, sys
assert sys.argv[1:-1] == ["-convert", "json", "-o", "-", "--"]
with open(sys.argv[-1], "rb") as source:
    print(json.dumps(plistlib.load(source)))
`, { mode: 0o755 });
      }
      await writeFile(join(project, plistName), plist("1.0"));
      await execFileAsync("git", ["-C", project, "add", "--", plistName]);
      await writeFile(join(root, "Outside.plist"), plist("1.0.1"));
      await symlink(join(root, "Outside.plist"), join(project, "Link.plist"));
      await writeFile(join(project, "Untracked.plist"), plist("1.0.1"));
      const metadata = (overrides: Record<string, string>) => JSON.stringify([
        { action: "archive", buildSettings: { ...settings, SKIP_INSTALL: "YES", INFOPLIST_FILE: "Ignored.plist" } },
        { action: "archive", target: "ExampleApp", buildSettings: { ...settings, PROJECT_FILE_PATH: fixture.project, ...overrides } },
      ]);
      const argv = join(root, "argv");
      const run = (overrides: Record<string, string> = {}) => spawnSync("bash", ["-e", "-c", resolve!.run!], {
        env: { ...process.env, PATH: `${root}:${process.env.PATH}`, GITHUB_WORKSPACE: workspace, RUNNER_TEMP: root,
          GITHUB_OUTPUT: output, XCODE_XCCONFIG_FILE: "", WORKING_DIRECTORY: "apps/Example iOS", PROJECT: "Example.xcodeproj",
          SCHEME: "Example", CONFIGURATION: "Release", BUNDLE_ID: settings.PRODUCT_BUNDLE_IDENTIFIER,
          ARGV: argv, METADATA: metadata(overrides) }, encoding: "utf8",
      });
      const rejected = async (overrides: Record<string, string>, diagnostic: string) => {
        expect(run(overrides), JSON.stringify(overrides)).toMatchObject({
          status: 1, stderr: expect.stringContaining(diagnostic),
        });
        expect(await readFile(output, "utf8").catch(() => "")).toBe("");
      };
      const versionDiagnostic = `Info.plist must set ${versionKey} to the resolved MARKETING_VERSION (1.0.1)`;
      await rejected({}, versionDiagnostic);
      for (const file of ["Missing.plist", "Link.plist", "Untracked.plist"]) {
        await configure({ INFOPLIST_FILE: file });
        await rejected({ INFOPLIST_FILE: file }, "Cannot read the archive app Info.plist");
      }
      await configure({ INFOPLIST_FILE: "" });
      await rejected({ INFOPLIST_FILE: "" }, "must generate its Info.plist");
      await configure({ INFOPLIST_FILE: "", GENERATE_INFOPLIST_FILE: "YES" });
      await rejected({ INFOPLIST_FILE: "", GENERATE_INFOPLIST_FILE: "YES", DONT_GENERATE_INFOPLIST_FILE: "YES" }, "must generate its Info.plist");
      await configure();
      await writeFile(join(project, plistName), "not a plist");
      await rejected({}, "Cannot read the archive app Info.plist");
      await writeFile(join(project, plistName), plist("1.0.1", `<key>${versionKey}-iphoneos</key><string>1.0</string>`));
      await rejected({}, "without overriding keys");
      await writeFile(join(project, plistName), plist("$(MARKETING_VERSION)"));
      await rejected({ INFOPLIST_EXPAND_BUILD_SETTINGS: "NO" }, versionDiagnostic);
      await rejected({ INFOPLIST_PREPROCESS: "YES" }, "Info.plist preprocessing");
      await rejected({ INFOPLIST_KEY_CFBundleShortVersionString: "1.0" }, "identity build setting override");
      await rejected({ INFOPLIST_FILE: "", GENERATE_INFOPLIST_FILE: "YES", INFOPLIST_KEY_CFBundleShortVersionString: "1.0" },
        "identity build setting override");
      await writeFile(join(project, plistName), plist("1.0.1", "", "com.example.other"));
      const bundleDiagnostic = `Info.plist must set ${bundleKey} to the resolved PRODUCT_BUNDLE_IDENTIFIER (com.example.ios)`;
      await rejected({}, bundleDiagnostic);
      await writeFile(join(project, plistName), plist("1.0.1", `<key>${bundleKey}-iphoneos</key><string>com.example.other</string>`));
      await rejected({}, "without overriding keys");
      await writeFile(join(project, plistName), plist("1.0.1"));
      await rejected({ INFOPLIST_EXPAND_BUILD_SETTINGS: "NO" }, bundleDiagnostic);
      await rejected({ INFOPLIST_KEY_CFBundleIdentifier: "com.example.other" }, "identity build setting override");
      await rejected({ INFOPLIST_FILE: "", GENERATE_INFOPLIST_FILE: "YES", INFOPLIST_KEY_CFBundleIdentifier: "com.example.other" },
        "identity build setting override");

      const selection = "$(PLIST_FOR_$(CURRENT_PROJECT_VERSION):default=Ahead.plist)";
      await writeFile(join(project, "Archive.xcconfig"), `INFOPLIST_FILE = ${selection}\nPLIST_FOR_14 = Equal.plist\n`);
      await writeFile(join(project, "Ahead.plist"), plist("1.0.1"));
      await writeFile(join(project, "Equal.plist"), plist("1.0"));
      await execFileAsync("git", ["-C", project, "add", "--", "Archive.xcconfig", "Ahead.plist", "Equal.plist"]);
      await rm(argv);
      for (const scope of ["project", "target"]) {
        const reference = "baseConfigurationReference = ArchiveConfig;";
        await configure({ INFOPLIST_FILE: "" }, scope === "target" ? reference : "", "", scope === "project" ? reference : "");
        await rejected({ INFOPLIST_FILE: "Ahead.plist" }, "Cannot prove stable archive identity with an xcconfig");
      }
      await configure({ INFOPLIST_FILE: selection }, "", "PLIST_FOR_14 = Equal.plist;");
      await rejected({ INFOPLIST_FILE: "Ahead.plist" }, "Cannot prove stable archive identity with INFOPLIST_FILE");
      await configure({}, "", '"INFOPLIST_FILE[sdk=iphoneos*]" = "$(PLIST_FOR_$(CURRENT_PROJECT_VERSION))";');
      await rejected({}, "Cannot prove stable archive identity with INFOPLIST_FILE[sdk=iphoneos*]");
      await configure({ "INFOPLIST_KEY_CFBundleIdentifier[sdk=iphoneos*]": "$(OTHER_IDENTIFIER)" });
      await rejected({}, "identity build setting override: INFOPLIST_KEY_CFBundleIdentifier[sdk=iphoneos*]");
      await expect(readFile(argv, "utf8")).rejects.toMatchObject({ code: "ENOENT" });

      await configure();
      await rejected({ INFOPLIST_FILE: "Ahead.plist" }, "Cannot read the archive app Info.plist");
      for (const [version, bundle] of [["1.0.1", "com.example.ios"], ["$(MARKETING_VERSION)", "$(PRODUCT_BUNDLE_IDENTIFIER)"],
        ["${MARKETING_VERSION}", "${PRODUCT_BUNDLE_IDENTIFIER}"]] as const) {
        await writeFile(join(project, plistName), plist(version, "", bundle));
        expect(run({ INFOPLIST_FILE: join(project, plistName) }), `${version} / ${bundle}`).toMatchObject({ status: 0, stderr: "" });
        expect(await readFile(output, "utf8")).toBe("version=1.0.1\n");
        await rm(output);
      }
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  }, 15_000);

  it("refuses the effective upload bundle override before starting the script", async () => {
    const wf = (await read("ios-nightly-build.yml")) as NightlyIosBuild;
    const upload = wf.jobs?.upload;
    expect(upload?.env?.IOS_BUNDLE_ID).toBe("${{ vars.IOS_BUNDLE_ID || inputs.ios-bundle-id }}");
    const release = upload?.steps?.find(({ name }) => name === "Archive, sign, and upload to TestFlight");
    const root = await mkdtemp(join(tmpdir(), "nightly-effect-identity-"));
    try {
      await writeFile(join(root, "upload"), '#!/bin/bash\nprintf "%s %s %s\\n" "$IOS_BUNDLE_ID" "$BUILD_CONFIGURATION" "$MARKETING_VERSION"\n', { mode: 0o755 });
      const run = (bundle: string, optIn: string) => spawnSync("bash", ["-e", "-c", release!.run!], {
        env: { ...process.env, GITHUB_WORKSPACE: root, UPLOAD_SCRIPT: "upload", CHECK_APP_STORE_VERSION: optIn,
          IOS_BUNDLE_ID: bundle, CHECKED_BUNDLE_ID: "com.example.ios", CHECKED_VERSION: "1.0.1", CHECKED_CONFIGURATION: "Production",
          BUILD_CONFIGURATION: "Legacy", MARKETING_VERSION: "0.9", XCODE_XCCONFIG_FILE: "" }, encoding: "utf8",
      });
      expect(run("com.other.ios", "true")).toMatchObject({ status: 1, stdout: "", stderr: expect.stringContaining("Effective IOS_BUNDLE_ID") });
      expect(run("com.example.ios", "true")).toMatchObject({ status: 0, stdout: "com.example.ios Production 1.0.1\n" });
      expect(run("com.other.ios", "false")).toMatchObject({ status: 0, stdout: "com.other.ios Legacy 0.9\n" });
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  /**
   * Runs the real decision step against a git repository and a fake `gh` that answers from
   * fixture files with the real `jq`, so the step's own queries and filters are what decide.
   */
  async function nightlyDecision() {
    const root = await mkdtemp(join(tmpdir(), "morpheus-nightly-ios-"));
    const repo = join(root, "repo");
    const bin = join(root, "bin");
    const fixtures = join(root, "fixtures");
    const output = join(root, "output");
    const summary = join(root, "summary");
    await mkdir(join(repo, "apps/ios"), { recursive: true });
    await mkdir(join(repo, "docs"), { recursive: true });
    await mkdir(bin, { recursive: true });
    await mkdir(fixtures, { recursive: true });
    const git = (...args: string[]) => execFileAsync("git", args, { cwd: repo }).then((r) => r.stdout.trim());
    await git("init", "--quiet", "--initial-branch=main");
    await git("config", "user.name", "Morpheus Test");
    await git("config", "user.email", "test@example.com");
    const commit = async (file: string, text: string) => {
      await writeFile(join(repo, file), text, "utf8");
      await git("add", ".");
      await git("commit", "--quiet", "-m", file);
      return git("rev-parse", "HEAD");
    };
    // Every `gh api` call: find the route and its --jq, answer from a fixture, fail when absent.
    await writeFile(join(bin, "gh"), `#!/usr/bin/env bash
set -euo pipefail
route=""; expr="."
while [ $# -gt 0 ]; do
  case "$1" in
    --jq) expr="$2"; shift 2 ;;
    -H) shift 2 ;;
    /repos/*) route="$1"; shift ;;
    *) shift ;;
  esac
done
case "$route" in
  */actions/runs/*/jobs*) id="\${route#*/actions/runs/}"; file="jobs-\${id%%/*}.json" ;;
  */workflows/*/runs*) file="runs-\${route##*page=}.json" ;;
  *) echo "unexpected route $route" >&2; exit 1 ;;
esac
[ -f "$FIXTURES/$file" ] || { echo "HTTP 502" >&2; exit 1; }
jq -r "$expr" "$FIXTURES/$file"
`, "utf8");
    await chmod(join(bin, "gh"), 0o755);
    const wf = (await read("ios-nightly-build.yml")) as NightlyIosBuild;
    const script = wf.jobs?.changes?.steps?.find((step) => step.name === "Compare with the last successful upload")?.run;
    expect(script).toBeTruthy();
    type Fixture = { id: number; sha: string; jobs: Array<{ name: string; conclusion: string | null; run_attempt?: number }> | null };
    /** Newest first, as GitHub lists them. `jobs: null` makes that run's jobs unreadable. */
    const history = async (runs: Fixture[]) => {
      await rm(fixtures, { recursive: true, force: true });
      await mkdir(fixtures, { recursive: true });
      await writeFile(join(fixtures, "runs-1.json"), JSON.stringify({ workflow_runs: runs.map((r) => ({ id: r.id, head_sha: r.sha })) }));
      await writeFile(join(fixtures, "runs-2.json"), JSON.stringify({ workflow_runs: [] }));
      for (const run of runs) {
        if (run.jobs) await writeFile(join(fixtures, `jobs-${run.id}.json`), JSON.stringify({ total_count: run.jobs.length, jobs: run.jobs }));
      }
    };
    const decide = async () => {
      await writeFile(output, "", "utf8");
      await writeFile(summary, "", "utf8");
      await execFileAsync("bash", ["-euo", "pipefail", "-c", script!], {
        cwd: repo,
        env: {
          ...process.env,
          PATH: `${bin}:${process.env.PATH}`,
          FIXTURES: fixtures,
          CURRENT_SHA: await git("rev-parse", "HEAD"),
          FORCE_BUILD: "false",
          GH_TOKEN: "fixture",
          GITHUB_OUTPUT: output,
          GITHUB_REPOSITORY: "example-org/example-app",
          GITHUB_STEP_SUMMARY: summary,
          WATCH_PATHS: "apps/ios\npackages/shared",
          WORKFLOW_FILE: "testflight.yml",
        },
      });
      return Object.fromEntries((await readFile(output, "utf8")).trim().split("\n").map((line) => line.split(/=(.*)/s).slice(0, 2)));
    };
    const cleanup = () => rm(root, { recursive: true, force: true });
    return { commit, history, decide, cleanup };
  }

  const admissionOnly = [
    { name: "Scheduler admission", conclusion: "success" },
    { name: "release / Check iOS changes", conclusion: "skipped" },
    { name: "Upload TestFlight build", conclusion: "skipped" },
  ];

  it("skips an unchanged app and builds after a watched-path change", async () => {
    const t = await nightlyDecision();
    try {
      await t.commit("apps/ios/app.txt", "one\n");
      const a = await t.commit("docs/readme.md", "one\n");
      await t.history([{ id: 1, sha: a, jobs: [{ name: "release / Upload TestFlight build", conclusion: "success" }] }]);
      await t.commit("docs/readme.md", "two\n");
      expect(await t.decide()).toMatchObject({ build: "false", baseline: a });
      await t.commit("apps/ios/app.txt", "two\n");
      expect(await t.decide()).toMatchObject({ build: "true", baseline: a });
    } finally {
      await t.cleanup();
    }
  });

  it("baselines on the last actual upload, never a newer admission-only or no-op success", async () => {
    const t = await nightlyDecision();
    try {
      const a = await t.commit("apps/ios/app.txt", "one\n");
      const b = await t.commit("apps/ios/app.txt", "two\n");
      // A uploaded through a caller-owned job; B's newer runs succeeded without uploading:
      // a duplicate turned away by admission, and an unchanged-night no-op whose upload was skipped.
      await t.history([
        { id: 3, sha: b, jobs: admissionOnly },
        { id: 2, sha: b, jobs: [{ name: "release / Check iOS changes", conclusion: "success" }, { name: "Upload TestFlight build", conclusion: "skipped" }] },
        { id: 1, sha: a, jobs: [{ name: "Scheduler admission", conclusion: "success" }, { name: "Upload TestFlight build", conclusion: "success" }] },
      ]);
      expect(await t.decide()).toMatchObject({ build: "true", baseline: a });
    } finally {
      await t.cleanup();
    }
  });

  it("recognizes each upload job shape and earlier attempts, and stays conservative when unreadable", async () => {
    const t = await nightlyDecision();
    try {
      const a = await t.commit("apps/ios/app.txt", "one\n");
      await t.commit("docs/readme.md", "unwatched\n");
      for (const name of ["upload", "Upload TestFlight build", "release / Upload TestFlight build"]) {
        await t.history([{ id: 1, sha: a, jobs: [{ name, conclusion: "success", run_attempt: 1 }, { name, conclusion: "failure", run_attempt: 2 }] }]);
        expect(await t.decide(), name).toMatchObject({ build: "false", baseline: a });
      }
      await t.history([{ id: 1, sha: a, jobs: [{ name: "Test before release / test", conclusion: "success" }] }]);
      expect(await t.decide()).toEqual({ build: "true", baseline: "", reason: "no successful upload found among the latest 100 successful runs" });
      await t.history([{ id: 2, sha: a, jobs: null }, { id: 1, sha: a, jobs: [{ name: "upload", conclusion: "success" }] }]);
      expect(await t.decide()).toEqual({ build: "true", baseline: "", reason: "the upload baseline could not be read; building conservatively" });
    } finally {
      await t.cleanup();
    }
  });

  it("diagnoses unavailable signing secrets before upload setup without exposing values", async () => {
    const wf = (await read("ios-nightly-build.yml")) as NightlyIosBuild;
    const guard = wf.jobs?.upload?.steps?.[0];
    expect(guard?.name).toBe("Check upload credential availability");
    const required = [
      "APP_STORE_CONNECT_KEY_ID", "APP_STORE_CONNECT_ISSUER_ID",
      "APP_STORE_CONNECT_API_KEY_P8_BASE64", "IOS_DISTRIBUTION_P12_BASE64",
      "IOS_DISTRIBUTION_PROFILE_BASE64",
    ];
    expect(guard?.env).toEqual(Object.fromEntries(required.map((key) => [
      `HAS_${key}`, `\${{ secrets.${key} != '' }}`,
    ])));
    const present = Object.fromEntries(required.map((key) => [`HAS_${key}`, "true"]));
    const run = (flags: Record<string, string>) => execFileAsync(
      "bash", ["-euo", "pipefail", "-c", String(guard?.run)],
      { env: { ...process.env, ...present, ...flags } },
    );
    // Optional Firebase/Sentry credentials and a blank P12 password are valid.
    expect((await run({})).stdout).toBe("");
    for (const missing of required) {
      await expect(run({ [`HAS_${missing}`]: "false" })).rejects.toMatchObject({
        stderr: expect.stringContaining(`Missing required upload secrets: ${missing}`),
      });
    }
    await expect(run(Object.fromEntries(required.map((key) => [`HAS_${key}`, "false"])))).rejects.toMatchObject({
      stderr: expect.stringContaining("run-upload: false"),
    });
    expect(guard?.run).toContain("caller-owned");
    expect(guard?.run).toContain("environment");
  });

  it("gates signed upload on exact-main preflight and independent tests", async () => {
    const wf = (await read("ios-nightly-build.yml")) as NightlyIosBuild;
    const preflight = wf.jobs?.preflight;
    const test = wf.jobs?.test;
    const upload = wf.jobs?.upload;
    const steps = upload?.steps ?? [];
    const checkout = steps.find((step) => step.name === "Check out verified main commit");
    const validate = steps.find(
      (step) => step.name === "Validate release inputs and select Xcode",
    );
    const release = steps.find((step) => step.name === "Archive, sign, and upload to TestFlight");

    // Local references resolve inside this repository at this workflow's own commit even when
    // the caller is another repository (probed 2026-10-14, #393); a branch reference would float
    // under a consumer's pin.
    expect(preflight?.uses).toBe("./.github/workflows/release-preflight.yml");
    expect(test?.uses).toBe("./.github/workflows/ios-ci.yml");
    expect(test?.with?.["actions-ref"]).toBe("${{ inputs.actions-ref }}");
    expect(test?.with?.["run-tests"]).toBe(true);
    expect(test?.with?.["parallel-testing"]).toBe("${{ inputs.parallel-testing }}");
    expect(test?.with?.["maximum-parallel-testing-workers"]).toBe(
      "${{ inputs.parallel-testing && inputs.maximum-parallel-testing-workers || 0 }}",
    );
    expect(test?.with?.["firebase-emulators"]).toBe("${{ inputs.firebase-emulators }}");
    expect(test?.with?.["firebase-cli-version"]).toBe("${{ inputs.firebase-cli-version }}");
    expect(test?.with?.["firebase-config"]).toBe("${{ inputs.firebase-config }}");
    expect(test?.with?.["firebase-project"]).toBe("${{ inputs.firebase-project }}");
    expect(test?.with?.["firebase-only"]).toBe("${{ inputs.firebase-only }}");
    expect(test?.with?.["pre-test-script"]).toBe("${{ inputs.pre-test-script }}");
    expect(test?.with?.["test-iterations"]).toBe("${{ inputs.test-iterations }}");
    expect(test?.with?.["only-testing"]).toBe("${{ inputs.only-testing }}");
    expect(test?.with?.["skip-testing"]).toBe("${{ inputs.skip-testing }}");
    expect(upload?.needs).toEqual(["changes", "preflight", "test", "release-ready"]);
    expect(upload?.if).toContain("inputs.run-upload");
    expect(upload?.environment).toBe("${{ inputs.environment }}");
    expect(checkout?.with?.ref).toBe("${{ needs.preflight.outputs.sha }}");
    expect(upload?.env?.BUILD_NUMBER).toBeUndefined();
    expect(upload?.env?.ASC_APP_ID).toBe("${{ inputs.app-store-connect-app-id }}");
    expect(upload?.env?.TESTFLIGHT_BETA_GROUP_IDS).toBe(
      "${{ inputs.testflight-beta-group-ids }}",
    );
    expect(upload?.env?.SOURCE_PACKAGES_PATH).toBeUndefined();
    expect(validate?.run).toContain(
      'echo "SOURCE_PACKAGES_PATH=$RUNNER_TEMP/$SOURCE_PACKAGES_DIRECTORY" >> "$GITHUB_ENV"',
    );
    // A runner-provided build cache is used only when it exists, and then the
    // SwiftPM cache action has nothing to keep.
    expect(validate?.id).toBe("release_paths");
    expect(validate?.run).toContain('if [ -n "${MORPHEUS_IOS_CI_CACHE:-}" ] && [ -d "$MORPHEUS_IOS_CI_CACHE" ]; then');
    expect(validate?.run).toContain('echo "SOURCE_PACKAGES_PATH=$MORPHEUS_IOS_CI_CACHE/$SOURCE_PACKAGES_DIRECTORY" >> "$GITHUB_ENV"');
    const spmCache = upload?.steps?.find((step) => step.name === "Cache resolved Swift packages") as
      { if?: string } | undefined;
    expect(String(spmCache?.if)).toContain("steps.release_paths.outputs.cached != 'true'");
    expect(release?.env?.ASC_API_KEY_ID).toBe("${{ secrets.APP_STORE_CONNECT_KEY_ID }}");
    expect(release?.env?.IOS_GOOGLE_SERVICE_INFO_PLIST_BASE64).toBe(
      "${{ secrets.IOS_GOOGLE_SERVICE_INFO_PLIST_BASE64 }}",
    );
    expect(steps.indexOf(release!)).toBeGreaterThan(
      steps.findIndex((step) => step.name === "Install release tooling"),
    );
    const tooling = steps.find((step) => step.name === "Install release tooling");
    expect(tooling?.env?.ASCCLI_VERSION).toBe("0.18.2");
    expect(tooling?.run).toContain("asc_v${ASCCLI_VERSION}_macOS_${asccli_arch}");
    expect(tooling?.run).toContain("shasum -a 256 --check");
    expect(tooling?.run).not.toContain("--build-from-source");

    for (const step of steps) {
      expect(step.run ?? "").not.toContain("${{ inputs.upload-script }}");
    }
  });
});

/**
 * `ios-testflight-upload` is a composite action rather than a reusable
 * workflow, and the distinction is the whole design. GitHub gives a
 * cross-repository reusable workflow none of the caller's environment secrets:
 * a job there reads every one as an empty string, with no error. An action runs
 * inside the caller's own job, where `secrets.*` resolve, so the credentials
 * can be handed in as inputs.
 *
 * Everything asserted here has already cost a release. The archive must stay
 * unsigned — `-allowProvisioningUpdates` minted a permanent Apple Development
 * certificate on every run until the shared team hit its account limit and
 * archiving stopped for two projects at once. The distribution checks must run
 * on the exported IPA, because the archive deliberately has no signature to
 * check. And the artifact that is verified must be the artifact that is
 * uploaded.
 */
describe("ios-testflight-upload action", () => {
  const ACTION_DIR = join(import.meta.dirname, "../.github/actions/ios-testflight-upload");

  type CompositeAction = {
    name?: string;
    description?: string;
    inputs?: Record<string, { description?: string; required?: boolean; default?: unknown }>;
    runs?: {
      using?: string;
      steps?: Array<{
        name?: string;
        uses?: string;
        shell?: string;
        with?: Record<string, unknown>;
        env?: Record<string, string>;
        run?: string;
      }>;
    };
  };

  const action = async (): Promise<CompositeAction> =>
    load(await readFile(join(ACTION_DIR, "action.yml"), "utf8")) as CompositeAction;
  const script = async (): Promise<string> =>
    Promise.all(["upload-testflight.sh", "upload-effects.sh"].map(file => readFile(join(ACTION_DIR, file), "utf8"))).then(parts => parts.join("\n"));

  it("is a composite action taking every credential as an input", async () => {
    const wf = await action();

    expect(wf.runs?.using).toBe("composite");
    for (const required of [
      "project",
      "scheme",
      "apple-team-id",
      "ios-bundle-id",
      "app-store-connect-app-id",
      "testflight-beta-group-ids",
      "asc-api-key-id",
      "asc-api-key-issuer-id",
      "asc-api-key-p8-base64",
      "ios-distribution-p12-base64",
      "ios-distribution-p12-password",
      "ios-distribution-profile-base64",
    ]) {
      expect(wf.inputs?.[required]?.required, `${required} is required`).toBe(true);
    }
    // Optional by default, so a project with no Firebase plist, no Sentry and
    // no extra assertions passes none of them.
    for (const optional of [
      "archive-build-settings",
      "google-service-info-plist-path",
      "google-service-info-plist-base64",
      "validate-app-script",
      "sentry-auth-token",
    ]) {
      expect(wf.inputs?.[optional]?.default, `${optional} defaults to empty`).toBe("");
    }
    expect(wf.inputs?.["beta-group-policy"]?.default).toBe("any");
    expect(wf.inputs?.["xcode-version"]?.default).toBe("26.6");
    expect(wf.inputs?.["source-packages-directory"]?.default).toBe("TestFlightSourcePackages");
  });

  it("hands the caller's inputs to the script through the environment", async () => {
    const steps = (await action()).runs?.steps ?? [];
    const release = steps.find(
      (step) => step.name === "Archive, sign, verify, and upload to TestFlight",
    );

    expect(release?.run).toBe('python3 "$GITHUB_ACTION_PATH/signing-lock.py" "$GITHUB_ACTION_PATH/upload-testflight.sh"');
    expect(release?.env?.SIGNING_LOCK_TIMEOUT_SECONDS).toBe("${{ inputs.signing-lock-timeout-seconds }}");
    expect((await action()).inputs?.["signing-lock-timeout-seconds"]?.default).toBe("600");
    expect(release?.env?.ASC_API_KEY_ID).toBe("${{ inputs.asc-api-key-id }}");
    expect(release?.env?.IOS_DISTRIBUTION_P12_PASSWORD).toBe(
      "${{ inputs.ios-distribution-p12-password }}",
    );
    expect(release?.env?.ARCHIVE_BUILD_SETTINGS).toBe("${{ inputs.archive-build-settings }}");
    expect(release?.env?.VALIDATE_APP_SCRIPT).toBe("${{ inputs.validate-app-script }}");
    // The credentials are the last thing to enter a process, after the
    // toolchain and the project layout have been proven good.
    expect(steps.indexOf(release!)).toBeGreaterThan(steps.findIndex((step) => step.name === "Install release tooling"));
    expect(steps.findIndex((step) => step.name === "Install release tooling")).toBeLessThan(
      steps.length - 1,
    );

    // No caller value is ever spliced into a shell; every step reads env.
    for (const step of steps) {
      expect(step.run ?? "").not.toContain("${{ inputs.");
    }
  });

  it("selects an exact Xcode and caches SwiftPM, so the caller does neither", async () => {
    const steps = (await action()).runs?.steps ?? [];
    const validate = steps.find((step) => step.name === "Validate release inputs and select Xcode");
    const cache = steps.find((step) => step.uses?.startsWith("actions/cache@"));
    const tooling = steps.find((step) => step.name === "Install release tooling");

    // Executable name validation and argv coverage live in upload-configuration.test.ts.
    expect(validate?.run).toContain('versioned_xcode_app="/Applications/Xcode_${XCODE_VERSION}.app"');
    expect(validate?.run).toContain("elif [ -d /Applications/Xcode.app ]");
    expect(validate?.run).toContain('installed_version=$("$xcode_app/Contents/Developer/usr/bin/xcodebuild"');
    expect(validate?.run).toContain('echo "DEVELOPER_DIR=$xcode_app/Contents/Developer"');
    expect(validate?.run).toContain("-downloadComponent MetalToolchain");
    expect(cache?.with?.path).toBe("${{ runner.temp }}/${{ inputs.source-packages-directory }}");
    expect(tooling?.run).toContain("brew list --versions openssl@3");
    expect(tooling?.run).toContain("brew install openssl@3");
    expect(tooling?.run).toContain("! command -v sentry-cli");
    expect(tooling?.env?.ASCCLI_VERSION).toBe("0.18.2");
    expect(tooling?.run).toContain("asc_v${ASCCLI_VERSION}_macOS_${asccli_arch}");
    expect(tooling?.run).toContain(
      "7555b910823d8935d9dd5df5fe0382c0ab2741437ed26a3c5b683d13dd19530c",
    );
    expect(tooling?.run).toContain(
      "c72907829723e4ff3a7b60d4c1d9be8755995d4aab9cf960aaf866b83169456c",
    );
    expect(tooling?.run).toContain("shasum -a 256 --check");
    expect(tooling?.run).not.toContain("brew install asccli");
    expect(tooling?.run).not.toContain("--build-from-source");
    expect(tooling?.run).not.toContain("brew install getsentry/tools/sentry-cli");
  });

  it("archives unsigned, and can never mint an Apple certificate", async () => {
    const raw = await script();
    // The comments name the flags they explain, so an assertion about what the
    // script no longer *does* has to read past them.
    const executable = raw.replace(/^[ \t]*#.*$/gm, "");
    const archive = raw.slice(
      raw.indexOf("archive_arguments=("),
      raw.indexOf("ARCHIVED_APPLICATIONS_PATH="),
    );

    expect(archive).toContain('CODE_SIGN_IDENTITY=""');
    expect(archive).toContain("CODE_SIGNING_REQUIRED=NO");
    expect(archive).toContain("CODE_SIGNING_ALLOWED=NO");
    expect(archive).not.toContain("CODE_SIGN_STYLE=");
    expect(archive).not.toContain("-authenticationKey");
    expect(executable).not.toContain("-allowProvisioningUpdates");
    expect(executable).not.toContain("PROVISIONING_PROFILE_SPECIFIER=");
  });

  it("verifies the exported IPA and uploads that same file", async () => {
    const raw = await script();
    const exportOptions = raw.slice(
      raw.indexOf("plutil -create xml1"),
      raw.indexOf("archive_arguments=("),
    );

    expect(exportOptions).toContain("plutil -insert destination -string export");
    expect(exportOptions).toContain("plutil -insert signingStyle -string manual");
    expect(exportOptions).toContain("testFlightInternalTestingOnly -bool false");
    expect(exportOptions).toContain("manageAppVersionAndBuildNumber -bool false");

    // Verification happens on the exported app; the upload sends the exported
    // IPA it came out of. A release that validated one artifact and shipped
    // another is the failure this ordering exists to prevent.
    expect(raw.indexOf("codesign --verify --strict")).toBeGreaterThan(
      raw.indexOf('IPA_PATH="${exported_ipas[0]}"'),
    );
    expect(raw.indexOf("run_asccli builds upload")).toBeGreaterThan(
      raw.indexOf("codesign --verify --strict"),
    );
    expect(raw).toContain('--file "$IPA_PATH"');
    expect(raw).toContain("builds next-number");
    const distribution = await readFile(join(ACTION_DIR, "distribute-testflight.sh"), "utf8");
    expect(distribution).toContain("distribute-groups.py");
    expect(distribution).toContain("processingState");
    expect(distribution).toContain('ASC_DISTRIBUTION_DEADLINE="$processing_deadline"');
    expect(distribution).toContain('PROCESSING_POLL_SECONDS="$PROCESSING_POLL_SECONDS"');
  });

  it("seeds declared entitlements before export and rejects their loss before upload", async () => {
    const raw = await script();
    expect(raw).toContain('xcodebuild -showBuildSettings -json "${archive_arguments[@]}"');
    expect(raw).toContain('xcodebuild archive "${archive_arguments[@]}"');
    const seed = raw.indexOf('codesign --force --sign -');
    const exportArchive = raw.indexOf('/usr/bin/xcodebuild -exportArchive');
    const verify = raw.indexOf('python3 "$ENTITLEMENTS_TOOL" verify');
    expect(seed).toBeGreaterThan(raw.indexOf('run_without_release_secrets "$VALIDATE_APP_SCRIPT_PATH"'));
    expect(seed).toBeLessThan(exportArchive);
    expect(raw).toContain('--entitlements "$EXPECTED_ENTITLEMENTS_PATH" "$ARCHIVED_APPLICATION_PATH"');
    expect(verify).toBeGreaterThan(exportArchive);
    expect(verify).toBeLessThan(raw.indexOf('run_asccli builds upload'));
  });

  it("surfaces terminal upload-processing errors before the build-list deadline", async () => {
    const raw = await readFile(join(ACTION_DIR, "distribute-testflight.sh"), "utf8");

    expect(await script()).toContain('upload_json="$(');
    expect(raw).toContain('upload_id="${UPLOAD_ID:?Missing confirmed upload id}"');
    expect(raw).toContain("run_asccli builds uploads get");
    expect(raw).toContain('[[ "$upload_state" == "FAILED" ]]');
    expect(raw).toContain("data.0.errors.0.code");
    expect(raw).toContain("data.0.errors.0.description");
    expect(raw.indexOf("run_asccli builds uploads get")).toBeLessThan(
      raw.indexOf("run_asccli builds list"),
    );
  });

  it("keeps get-task-allow strict and reads dotted entitlement keys as one key", async () => {
    const raw = await script();

    // plutil treats `.` as a key-path separator, so the unescaped form asks for
    // four nested keys that do not exist and quietly returns nothing.
    expect(raw).toContain("plutil -extract 'com\\.apple\\.developer\\.team-identifier' raw");
    expect(raw).toContain('[[ "$exported_get_task_allow" == true ]]');
    expect(raw).toContain("get-task-allow:         '$exported_get_task_allow'");
  });

  it("keeps the runner's keychain, secrets, and temporary files contained", async () => {
    const raw = await script();

    expect(raw).toContain("umask 077");
    expect(raw).toContain("trap cleanup EXIT INT TERM");
    expect(raw).toContain("security default-keychain -d user -s \"$ORIGINAL_DEFAULT_KEYCHAIN\"");
    expect(raw).toContain('security list-keychains -d user -s "${original_keychains[@]}"');
    expect(raw).toContain("security delete-keychain");
    expect(raw).toContain('SIGNING_KEYCHAIN_DIRECTORY="$HOME/Library/Keychains"');
    expect(raw).not.toContain(
      'SIGNING_KEYCHAIN_PATH="$RELEASE_TEMP_DIRECTORY/release-signing.keychain-db"',
    );
    expect(raw.indexOf("security create-keychain")).toBeLessThan(
      raw.indexOf('security cms -D -k "$SIGNING_KEYCHAIN_PATH"'),
    );
    expect(raw).toContain("AppleWWDRCA-2030.cer");
    expect(raw.indexOf('security import "$APPLE_WWDR_G3_CERTIFICATE_PATH"')).toBeLessThan(
      raw.indexOf('security import "$SIGNING_COMPATIBLE_CERTIFICATE_PATH"'),
    );
    expect(raw.indexOf('security import "$APPLE_WWDR_G3_CERTIFICATE_PATH"')).toBeLessThan(
      raw.indexOf("security verify-cert"),
    );
    expect(raw).toContain(
      "The selected Xcode does not contain the Apple WWDR G3 intermediate certificate.",
    );
    expect(raw).toContain("unset ASC_API_KEY_P8_BASE64 IOS_DISTRIBUTION_P12_BASE64");
    expect(raw).toContain("unset IOS_DISTRIBUTION_P12_PASSWORD");
    expect(raw).toContain("unset SIGNING_KEYCHAIN_PASSWORD");
    expect(raw).toContain('chmod 600 "$AUTHENTICATION_KEY_PATH"');
    expect(raw).toContain("Refusing to upload a TestFlight build outside main or a verified CD control tag.");
    expect(raw).toContain('security find-certificate -a -Z "$SIGNING_KEYCHAIN_PATH"');
    expect(raw).toContain('security find-key -t private -s "$SIGNING_KEYCHAIN_PATH"');
    expect(raw).toContain('SIGNING_IDENTITY_SHA1="$PROFILE_CERTIFICATE_SHA1"');
    expect(raw).not.toContain("security find-identity -v -p codesigning");
    // The caller's own assertions see the app, and none of the credentials.
    expect(raw).toContain('run_without_release_secrets "$VALIDATE_APP_SCRIPT_PATH"');
  });

  it("rejects the caller-configuration mistakes before it spends a runner", async () => {
    const raw = await script();
    const root = await mkdtemp(join(tmpdir(), "morpheus-testflight-action-"));

    try {
      const workspace = join(root, "workspace");
      await mkdir(workspace, { recursive: true });
      const runner = join(root, "runner-temp");
      await mkdir(runner, { recursive: true });

      const base = {
        GITHUB_ACTION_PATH: ACTION_DIR,
        GITHUB_REF: "refs/heads/main",
        GITHUB_WORKSPACE: workspace,
        RUNNER_TEMP: runner,
        PROJECT_PATH: join(workspace, "App.xcodeproj"),
        SCHEME_NAME: "App",
        APPLE_TEAM_ID: "D495224G8R",
        IOS_BUNDLE_ID: "com.example.app",
        ASC_APP_ID: "6804832724",
        TESTFLIGHT_BETA_GROUP_IDS: "12de872e-297c-4a19-befc-03fa6d6eb87f",
        ASC_API_KEY_ID: "key",
        ASC_API_KEY_ISSUER_ID: "issuer",
        ASC_API_KEY_P8_BASE64: "cGxhY2Vob2xkZXI=",
        IOS_DISTRIBUTION_P12_BASE64: "cGxhY2Vob2xkZXI=",
        IOS_DISTRIBUTION_P12_PASSWORD: "placeholder",
        IOS_DISTRIBUTION_PROFILE_BASE64: "cGxhY2Vob2xkZXI=",
        OPENSSL_BINARY: "/bin/echo",
      };

      const run = async (overrides: Record<string, string>) => {
        try {
          await execFileAsync("bash", ["-c", raw], {
            cwd: workspace,
            env: { PATH: process.env.PATH ?? "", ...base, ...overrides },
          });
          return "";
        } catch (error) {
          return String((error as { stderr?: string }).stderr ?? error);
        }
      };

      expect(await run({ APPLE_PLATFORM: "watchOS" })).toContain("platform must be iOS or tvOS");
      expect(await run({ BETA_GROUP_POLICY: "internal-only", SUBMIT_FOR_BETA_REVIEW: "true" }))
        .toContain("cannot request external review");
      expect(await run({ GITHUB_REF: "refs/heads/feature" })).toContain(
        "Refusing to upload a TestFlight build outside main",
      );
      expect(await run({ IOS_BUNDLE_ID: "" })).toContain(
        "Missing required release variable: IOS_BUNDLE_ID",
      );
      expect(await run({ TESTFLIGHT_BETA_GROUP_IDS: "not-a-uuid" })).toContain(
        "Invalid TestFlight beta-group id",
      );
      expect(
        await run({
          BETA_GROUP_POLICY: "one-internal-one-external",
          TESTFLIGHT_BETA_GROUP_IDS: "12de872e-297c-4a19-befc-03fa6d6eb87f",
        }),
      ).toContain("requires two distinct TestFlight beta-group ids");
      expect(await run({ BETA_GROUP_POLICY: "whatever" })).toContain(
        "beta-group-policy must be",
      );
      expect(await run({ ARCHIVE_BUILD_SETTINGS: "not a setting" })).toContain(
        "archive-build-settings entries must be KEY=VALUE",
      );
      expect(await run({ VALIDATE_APP_SCRIPT: "../escape.sh" })).toContain(
        "must be a repository-relative path without '..'",
      );
      expect(await run({ VALIDATE_APP_SCRIPT: "qa/missing.sh" })).toContain(
        "validate-app-script is missing or not executable",
      );
      expect(await run({ GOOGLE_SERVICE_PLIST_PATH: "apps/ios/App/GoogleService-Info.plist" })).toContain(
        "its base64 configuration is empty",
      );

      // An empty build-setting value is legitimate, and a fully valid
      // configuration gets all the way to looking for the Xcode project.
      expect(await run({ ARCHIVE_BUILD_SETTINGS: "APP_ENVIRONMENT=staging\nAPI_BASE_URL=" })).toContain(
        "Xcode project not found",
      );
      expect(await run({})).toContain("Xcode project not found");
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});

/**
 * Morpheus's own caller for its shared Swift packages. It is public-repository
 * code whose own native lane becomes available after the repo is private.
 * Public-period admission happens in the private calling repository.
 */
describe("swift-packages.yml", () => {
  type Caller = {
    on?: { push?: { branches?: string[]; paths?: string[] }; pull_request?: unknown; [event: string]: unknown };
    permissions?: Record<string, string>;
    jobs?: Record<string, { if?: string; uses?: string; with?: Record<string, unknown>; secrets?: unknown }>;
  };
  const caller = async () => (await read("swift-packages.yml")) as unknown as Caller;

  it("tests the package through ios-ci with Xcode 27.2 on an iOS 26.5 simulator from the xcode-27.2 pool", async () => {
    const wf = await caller();
    expect(Object.keys(wf.jobs ?? {})).toEqual(["swift-packages"]);
    const job = wf.jobs!["swift-packages"]!;
    expect(job.uses).toBe("./.github/workflows/ios-ci.yml");
    expect(job.with).toMatchObject({
      "swift-package": true,
      "working-directory": ".",
      scheme: "Morpheus-Package",
      runner: "xcode-27.2",
      "xcode-version": "27.2",
      destination: "OS=26.5,name=iPhone 17 Pro Max",
      "actions-ref": "${{ github.sha }}",
      "artifact-stage-ref": "${{ github.sha }}",
    });
    // Only the aggregate scheme runs both products' tests.
    const manifest = await readFile(join(import.meta.dirname, "../Package.swift"), "utf8");
    expect(manifest).toMatch(/let package = Package\(\n {4}name: "Morpheus",/);
    expect(job.with).not.toHaveProperty("runner-labels-json");
    expect(job.secrets).toBeUndefined();
    expect(wf.permissions).toEqual({ contents: "read" });
  });

  it("calls the Mac lane only for a private repository and a trusted event", async () => {
    const wf = await caller();
    expect(Object.keys(wf.on ?? {}).sort()).toEqual(["pull_request", "push"]);
    expect(wf.on?.push?.branches).toEqual(["main"]);
    expect(wf.jobs!["swift-packages"]!.if).toBe(
      "${{ github.event.repository.private && (github.event_name == 'push' || github.event.pull_request.head.repo.full_name == github.repository) }}",
    );
  });

  it("watches the same package and CI paths on pull requests and pushes, and each exists", async () => {
    const wf = await caller();
    const push = wf.on?.push?.paths ?? [];
    const watched = String(wf.jobs!["swift-packages"]!.with?.["watch-paths"]).trimEnd().split("\n");
    // A push filter globs a directory's contents; a Git pathspec names the directory itself.
    expect(push.map((path) => path.replace(/\/\*\*$/, "/"))).toEqual(watched);
    expect(watched).toEqual(expect.arrayContaining([
      "Package.swift", "Package.resolved", "packages/swift/", ".github/workflows/ios-ci.yml", "scripts/ios-test-retry.py",
    ]));
    // The lock appears only once a package declares a dependency; the source arrives with its import.
    for (const path of watched.filter((entry) => entry !== "Package.resolved" && entry !== "packages/swift/")) {
      await expect(readFile(join(import.meta.dirname, "..", path)).then(() => true, (e: NodeJS.ErrnoException) => e.code === "EISDIR"), path)
        .resolves.toBe(true);
    }
  });
});

/**
 * `ios-ci.yml` is the native Apple equivalent of node-ci and python-ci. The
 * lock and simulator defaults are part of its public caller contract: if
 * package resolution mutates the lock, or the destination names a runtime the
 * runner does not carry, every delegated repository fails despite changing
 * nothing itself.
 */
describe("ios-ci.yml", () => {
  type IosCi = {
    on?: {
      workflow_call?: {
        inputs?: Record<string, { type?: string; default?: unknown }>;
        secrets?: Record<string, unknown>;
      };
    };
    permissions?: Record<string, string>;
    jobs?: Record<string, {
      "runs-on"?: string;
      "timeout-minutes"?: number | string;
      concurrency?: { group?: string; "cancel-in-progress"?: boolean | string };
      env?: Record<string, string>;
      steps?: Array<Record<string, unknown>>;
    }>;
  };

  it("is a secret-free reusable workflow with read-only source access", async () => {
    const wf = (await read("ios-ci.yml")) as IosCi;
    expect(wf.on).toHaveProperty("workflow_call");
    expect(wf.on?.workflow_call?.secrets).toBeUndefined();
    expect(wf.permissions).toEqual({ contents: "read" });
  });

  it("requires an exact source when a private caller checks out another repository", async () => {
    const wf = (await read("ios-ci.yml")) as IosCi;
    const steps = wf.jobs?.test?.steps ?? [];
    const validation = steps.find((step) => step.name === "Validate execution identity");
    const checkout = steps.find((step) => step.uses === CHECKOUT_V7);
    expect(wf.on?.workflow_call?.inputs?.["source-repository"]).toMatchObject({
      type: "string",
      default: "",
    });
    expect(checkout?.with).toMatchObject({
      repository: "${{ inputs.source-repository || github.repository }}",
      ref: "${{ inputs.source-sha || github.sha }}",
      "persist-credentials": false,
    });
    const sha = "a".repeat(40);
    const run = (repository: string, source: string) =>
      spawnSync("bash", ["-c", String(validation?.run)], {
        encoding: "utf8",
        env: { ...process.env, SOURCE_REPOSITORY: repository, SOURCE_SHA: source, EXECUTION_ID: "" },
      });
    expect(run("", "").status).toBe(0);
    expect(run("cpheinrich/morpheus", sha).status).toBe(0);
    expect(run("cpheinrich/morpheus", "").stderr).toContain("requires owner/repository and an exact source-sha");
    expect(run("cpheinrich/morpheus", "main").stderr).toContain("must be an exact lowercase");
    expect(run("../morpheus", sha).stderr).toContain("requires owner/repository and an exact source-sha");
  });

  it("pins the current iOS 26 runner, Xcode, and simulator contract", async () => {
    const wf = (await read("ios-ci.yml")) as IosCi;
    const inputs = wf.on?.workflow_call?.inputs ?? {};
    expect(inputs.runner?.default).toBe("macos-26");
    expect(inputs["timeout-minutes"]?.default).toBe(30);
    expect(inputs["xcode-version"]?.default).toBe("26.6");
    expect(inputs.platform?.default).toBe("iOS Simulator");
    expect(inputs.destination?.default).toBe("OS=26.5,name=iPhone 17 Pro Max");
    expect(inputs["working-directory"]?.default).toBe("apps/ios");
    expect(inputs.project?.default).toBe("Evo.xcodeproj");
    expect(inputs.scheme?.default).toBe("Evo");
    expect(inputs["parallel-testing"]?.default).toBe(false);
    expect(inputs["maximum-parallel-testing-workers"]?.default).toBe(0);
    expect(inputs["firebase-emulators"]?.default).toBe(false);
    expect(inputs["pre-test-script"]?.default).toBe("");
    expect(inputs["swift-format-lint"]?.default).toBe(false);
    expect(inputs["swift-format-configuration"]?.default).toBe(".swift-format");
  });

  it("supports hosted and canonical Xcode app layouts while verifying the exact version", async () => {
    const wf = (await read("ios-ci.yml")) as IosCi;
    const select = wf.jobs?.test?.steps?.find((step) => step.name === "Select Xcode");
    const script = String(select?.run);

    expect(script).toContain('versioned_xcode_app="/Applications/Xcode_${XCODE_VERSION}.app"');
    expect(script).toContain("elif [ -d /Applications/Xcode.app ]");
    expect(script).toContain('installed_version=$("$xcode_app/Contents/Developer/usr/bin/xcodebuild"');
    expect(script).toContain('if [ "$installed_version" != "$XCODE_VERSION" ]');
  });

  it("can enforce the selected Xcode toolchain's formatter on changed Swift sources", async () => {
    const wf = (await read("ios-ci.yml")) as IosCi;
    const steps = wf.jobs?.test?.steps ?? [];
    const checkout = steps.find((step) => step.uses === CHECKOUT_V7);
    const lint = steps.find((step) => step.name === "Lint changed Swift sources");
    const script = String(lint?.run);

    expect((checkout?.with as Record<string, unknown>)?.["fetch-depth"]).toBe(
      "${{ github.event_name == 'pull_request' && inputs.watch-paths != '' && '0' || '2' }}",
    );
    expect(lint?.if).toBe("${{ steps.scope.outputs.run == 'true' && inputs.swift-format-lint }}");
    expect(lint?.env).toMatchObject({
      SWIFT_FORMAT_CONFIGURATION: "${{ inputs.swift-format-configuration }}",
      WORKING_DIRECTORY: "${{ inputs.working-directory }}",
    });
    expect(script).toContain("xcrun swift-format --version");
    expect(script).toContain("swift-format dump-configuration");
    expect(script).toContain("--effective");
    expect(script).toContain("swift-format lint");
    expect(script).toContain("--parallel");
    expect(script).toContain("--strict");
    expect(script).not.toContain("brew install");

    // The selection is shared rather than inlined: consumers call the same
    // script, and a step that quietly went back to its own pathspec would make
    // that false again.
    const select = steps.find((step) => step.name === "Select changed Swift sources") as
      | { uses?: string; if?: string; with?: Record<string, string> }
      | undefined;
    expect(select?.uses).toBe("./.morpheus-ci/.github/actions/swift-changed-files");
    // Gated on the change scope like every other native step, so an unrelated
    // change skips the selection rather than paying for a checkout of it.
    expect(select?.if).toBe("${{ steps.scope.outputs.run == 'true' && inputs.swift-format-lint }}");
    expect(select?.with?.["working-directory"]).toBe("${{ inputs.working-directory }}");
    expect((lint?.env as Record<string, string> | undefined)?.SWIFT_CHANGED_FILES)
      .toBe("${{ steps.swift-changed-files.outputs.file }}");
    expect(script).not.toContain(":(glob)");
  });

  it("strictly lints added and modified Swift files without sweeping legacy source", async () => {
    const root = await mkdtemp(join(tmpdir(), "morpheus-swift-format-"));
    const repo = join(root, "repo");
    const bin = join(root, "bin");
    const log = join(root, "xcrun.log");

    try {
      await mkdir(join(repo, "apps/ios"), { recursive: true });
      await mkdir(bin, { recursive: true });
      await execFileAsync("git", ["init", "--quiet", "--initial-branch=main"], { cwd: repo });
      await execFileAsync("git", ["config", "user.name", "Morpheus Test"], { cwd: repo });
      await execFileAsync("git", ["config", "user.email", "test@example.com"], { cwd: repo });
      await writeFile(join(repo, "apps/ios/.swift-format"), '{"version":1}\n', "utf8");
      await writeFile(join(repo, "apps/ios/Changed.swift"), "let changed = 1\n", "utf8");
      await writeFile(join(repo, "apps/ios/Legacy.swift"), "let legacy = 1\n", "utf8");
      await writeFile(join(repo, "apps/ios/Removed.swift"), "let removed = 1\n", "utf8");
      await execFileAsync("git", ["add", "."], { cwd: repo });
      await execFileAsync("git", ["commit", "--quiet", "-m", "baseline"], { cwd: repo });

      await writeFile(join(repo, "apps/ios/Changed.swift"), "let changed = 2\n", "utf8");
      await writeFile(join(repo, "apps/ios/Added.swift"), "let added = 1\n", "utf8");
      await rm(join(repo, "apps/ios/Removed.swift"));
      await execFileAsync("git", ["add", "."], { cwd: repo });
      await execFileAsync("git", ["commit", "--quiet", "-m", "change Swift"], { cwd: repo });

      const fakeXcrun = join(bin, "xcrun");
      await writeFile(fakeXcrun, '#!/bin/bash\nprintf "%s\\n" "$*" >> "$XCRUN_LOG"\n', "utf8");
      await chmod(fakeXcrun, 0o755);

      const steps = ((await read("ios-ci.yml")) as IosCi).jobs?.test?.steps ?? [];
      const script = steps.find((step) => step.name === "Lint changed Swift sources")?.run;
      expect(script).toBeTruthy();

      // The step no longer selects the files itself; the shared script does,
      // through the composite action. Standing in for the action here keeps
      // this test about the lint while tests/swift-changed-files.test.ts covers
      // the selection — and keeps the two from being proved by the same code.
      const selection = join(root, "selection");
      const selected = await execFileAsync("bash", [
        join(process.cwd(), "scripts/swift-changed-files.sh"),
        "--working-directory",
        "apps/ios",
      ], { cwd: repo, encoding: "buffer" });
      await writeFile(selection, selected.stdout);

      await execFileAsync("bash", ["-c", String(script)], {
        cwd: join(repo, "apps/ios"),
        env: {
          ...process.env,
          PATH: `${bin}:${process.env.PATH}`,
          GITHUB_WORKSPACE: repo,
          SWIFT_FORMAT_CONFIGURATION: ".swift-format",
          WORKING_DIRECTORY: "apps/ios",
          SWIFT_CHANGED_FILES: selection,
          XCRUN_LOG: log,
        },
      });

      const invocations = await readFile(log, "utf8");
      const lint = invocations.split("\n").find((line) => line.startsWith("swift-format lint"));
      expect(lint).toContain("apps/ios/Added.swift");
      expect(lint).toContain("apps/ios/Changed.swift");
      expect(lint).not.toContain("apps/ios/Legacy.swift");
      expect(lint).not.toContain("apps/ios/Removed.swift");
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("bounds and cancels superseded simulator runs", async () => {
    const job = ((await read("ios-ci.yml")) as IosCi).jobs?.test;
    expect(job?.["timeout-minutes"]).toBe("${{ inputs.timeout-minutes }}");
    expect(job?.concurrency?.["cancel-in-progress"]).toBe("${{ inputs.execution-id == '' }}");
    expect(job?.concurrency?.group).toContain("${{ github.repository }}");
    // A release workflow calls this same job on refs/heads/main, where a
    // push-to-main CI run is already using it. Without the caller in the
    // group the two cancel each other.
    expect(job?.concurrency?.group).toContain("${{ github.workflow }}");
    expect(job?.concurrency?.group).toContain("${{ inputs.execution-id || github.ref }}");
    expect(job?.concurrency?.group).toContain("${{ inputs.scheme }}");
  });

  it("skips compiler work no runner ever reads and restores a partial package cache", async () => {
    const steps = ((await read("ios-ci.yml")) as IosCi).jobs?.test?.steps ?? [];
    const buildForTesting = steps.find((step) => step.name === "Build for testing");
    const build = steps.find((step) => step.name === "Build");
    const test = steps.find((step) => step.name === "Run unit and UI tests");
    const cache = steps.find((step) => step.name === "Cache resolved Swift packages");

    // Index-while-building serves Xcode's editor; a runner has none and
    // discards the store with the machine.
    expect(String(buildForTesting?.run)).toContain("COMPILER_INDEX_STORE_ENABLE=NO");
    expect(String(build?.run)).toContain("COMPILER_INDEX_STORE_ENABLE=NO");
    // test-without-building compiles nothing, and its arguments are re-quoted
    // into the emulator exec string, so a build-setting override is noise there.
    expect(String(test?.run)).not.toContain("COMPILER_INDEX_STORE_ENABLE");

    // Without a prefix restore, bumping one dependency re-clones every package.
    expect(String((cache?.with as Record<string, unknown>)?.["restore-keys"])).toContain(
      "swiftpm-${{ runner.os }}-xcode-${{ inputs.xcode-version }}-",
    );
  });

  it("optimizes the test build only when the caller opts in, and never for local Xcode debugging", async () => {
    const wf = (await read("ios-ci.yml")) as IosCi;
    const inputs = wf.on?.workflow_call?.inputs ?? {};
    // Off by default: an existing caller's build is unchanged until it asks.
    expect(inputs["optimize-test-build"]?.default).toBe(false);

    const steps = wf.jobs?.test?.steps ?? [];
    const buildForTesting = steps.find((step) => step.name === "Build for testing");
    const build = steps.find((step) => step.name === "Build");
    const test = steps.find((step) => step.name === "Run unit and UI tests");

    // A command-line xcodebuild override reaches only this CI invocation — a
    // developer's own Debug build in Xcode never passes these, so -Onone
    // stays intact for local breakpoint debugging regardless of this input.
    for (const step of [buildForTesting, build]) {
      expect(String(step?.run)).toContain("SWIFT_OPTIMIZATION_LEVEL=-O");
      expect(String(step?.run)).toContain("SWIFT_COMPILATION_MODE=wholemodule");
      expect(String(step?.run)).toContain("GCC_OPTIMIZATION_LEVEL=s");
      expect(String((step?.env as Record<string, unknown> | undefined)?.OPTIMIZE_TEST_BUILD)).toBe(
        "${{ inputs.optimize-test-build }}",
      );
    }
    // test-without-building compiles nothing, so an optimization override is noise there.
    expect(String(test?.run)).not.toContain("SWIFT_OPTIMIZATION_LEVEL");
  });

  it("can exclude specific tests from a run without affecting the build", async () => {
    const wf = (await read("ios-ci.yml")) as IosCi;
    const inputs = wf.on?.workflow_call?.inputs ?? {};
    // Empty by default: an existing caller's test selection is unchanged.
    expect(inputs["skip-testing"]?.default).toBe("");

    const steps = wf.jobs?.test?.steps ?? [];
    const buildForTesting = steps.find((step) => step.name === "Build for testing");
    const test = steps.find((step) => step.name === "Run unit and UI tests");
    const exportEvidence = steps.find((step) => step.name === "Export complete test evidence");

    // build-for-testing compiles the whole scheme regardless of which subset
    // will execute — only the run step needs to know what to exclude.
    expect(String(buildForTesting?.run)).not.toContain("SKIP_TESTING");
    expect(String(test?.env && (test.env as Record<string, unknown>).SKIP_TESTING)).toBe(
      "${{ inputs.skip-testing }}",
    );
    // The test step's retry script turns each line into one literal argument.
    const retry = await readFile(join(import.meta.dirname, "../scripts/ios-test-retry.py"), "utf8");
    expect(retry).toContain("[f'-skip-testing:{test}' for test in lines('SKIP_TESTING')]");
    expect((exportEvidence?.env as Record<string, unknown>)?.ONLY_TESTING).toBe(
      "${{ inputs.only-testing }}",
    );
    expect((exportEvidence?.env as Record<string, unknown>)?.SKIP_TESTING).toBe(
      "${{ inputs.skip-testing }}",
    );
    expect(String(exportEvidence?.run)).toContain(
      'printf \'%s\\n\' "$ONLY_TESTING" > "$RESULTS/only-testing.txt"',
    );
    expect(String(exportEvidence?.run)).toContain(
      'printf \'%s\\n\' "$SKIP_TESTING" > "$RESULTS/skip-testing.txt"',
    );
  });

  it("does not expose the checkout credential to caller-controlled test code", async () => {
    const steps = ((await read("ios-ci.yml")) as IosCi).jobs?.test?.steps ?? [];
    const checkout = steps.find((step) => step.uses === CHECKOUT_V7);

    expect((checkout?.with as Record<string, unknown>)?.["persist-credentials"]).toBe(false);
  });

  it("requires a committed SwiftPM lock and forbids package updates", async () => {
    const wf = (await read("ios-ci.yml")) as IosCi;
    const steps = wf.jobs?.test?.steps ?? [];
    const validate = steps.find((step) => step.name === "Validate locked project inputs");
    const resolve = steps.find((step) => step.name === "Resolve locked Swift packages");

    expect(String(validate?.run)).toContain("Package.resolved is required");
    expect(String(validate?.run)).toContain("git ls-files --error-unmatch");
    expect(String(resolve?.run)).toContain("-onlyUsePackageVersionsFromResolvedFile");
    expect(String(resolve?.run)).toContain("-resolvePackageDependencies");
  });

  describe("Swift package mode", () => {
    const PACKAGE_PROJECT = "${{ !inputs.swift-package && inputs.project || '' }}";
    const XCODEBUILD_STEPS = ["Resolve locked Swift packages", "Build for testing", "Build", "Run unit and UI tests"];
    type Step = { name?: string; run?: string; env?: Record<string, string> };
    const step = async (name: string) =>
      ((((await read("ios-ci.yml")) as IosCi).jobs?.test?.steps ?? []) as Step[]).find((s) => s.name === name)!;

    it("is an explicit opt-in that leaves project callers' inputs unchanged", async () => {
      const inputs = ((await read("ios-ci.yml")) as IosCi).on?.workflow_call?.inputs ?? {};
      expect(inputs["swift-package"]).toMatchObject({ type: "boolean", default: false });
      expect(inputs.project?.default).toBe("Evo.xcodeproj");
      for (const name of XCODEBUILD_STEPS) {
        // GitHub renders `false && x || ''` as '' and `true && x || ''` as x.
        expect((await step(name)).env?.PROJECT, name).toBe(PACKAGE_PROJECT);
      }
      const validate = await step("Validate locked project inputs");
      expect(validate.env).toMatchObject({ PROJECT: "${{ inputs.project }}", SWIFT_PACKAGE: "${{ inputs.swift-package }}" });
    });

    /** Runs the validation step in a git checkout with a fake xcrun standing in for SwiftPM. */
    async function validate(files: Record<string, string>, opts: { track?: string[]; env?: Record<string, string> } = {}) {
      const root = await mkdtemp(join(tmpdir(), "ios-ci-swift-package-"));
      const bin = join(root, "bin");
      const repo = join(root, "repo");
      const calls = join(root, "xcrun.log");
      try {
        await mkdir(bin, { recursive: true });
        await mkdir(repo, { recursive: true });
        await execFileAsync("git", ["init", "--quiet"], { cwd: repo });
        for (const [path, content] of Object.entries(files)) {
          if (path.endsWith("/")) await mkdir(join(repo, path), { recursive: true });
          else await writeFile(join(repo, path), content);
        }
        if (opts.track?.length) await execFileAsync("git", ["add", "--", ...opts.track], { cwd: repo });
        await writeFile(join(bin, "xcrun"), [
          "#!/bin/bash",
          'printf "%s\\n" "$*" >> "$XCRUN_LOG"',
          '[ "$*" = "swift package dump-package" ] || exit 2',
          '[ -z "${DUMP_FAILS:-}" ] || { echo "manifest failed to parse" >&2; exit 1; }',
          'printf \'{"name":"MorpheusScreenQA","dependencies":%s,"targets":[]}\\n\' "$DEPENDENCIES"',
        ].join("\n"));
        await chmod(join(bin, "xcrun"), 0o755);
        const script = String((await step("Validate locked project inputs")).run);
        const env = {
          PATH: `${bin}:${process.env.PATH}`, HOME: process.env.HOME ?? root, XCRUN_LOG: calls, GITHUB_WORKSPACE: repo,
          PROJECT: "Evo.xcodeproj", SWIFT_PACKAGE: "true", SCHEME: "MorpheusScreenQA", PARALLEL_TESTING: "NO",
          MAXIMUM_PARALLEL_TESTING_WORKERS: "0", SIMULATOR_LANES_FROM_HOST: "false", TEST_ITERATIONS: "3",
          FIREBASE_EMULATORS: "false", PRE_TEST_SCRIPT: "", TEST_EVIDENCE_SCRIPT: "", SWIFT_FORMAT_LINT: "false",
          DEPENDENCIES: "[]", ...opts.env,
        };
        // GitHub's default bash shell: errexit and pipefail.
        const result = spawnSync("bash", ["--noprofile", "--norc", "-eo", "pipefail", "-c", script], { cwd: repo, env, encoding: "utf8" });
        const xcrun = await readFile(calls, "utf8").catch(() => "");
        return { status: result.status, stderr: result.stderr, xcrun: xcrun.trim().split("\n").filter(Boolean) };
      } finally {
        await rm(root, { recursive: true, force: true });
      }
    }

    const MANIFEST = { "Package.swift": "// swift-tools-version: 6.2\n" };

    it("accepts a dependency-free package without a lock, after asking SwiftPM what it declares", async () => {
      expect(await validate(MANIFEST)).toEqual({ status: 0, stderr: "", xcrun: ["swift package dump-package"] });
    });

    it("requires a committed lock as soon as the package declares a dependency", async () => {
      const declared = await validate(MANIFEST, { env: { DEPENDENCIES: '[{"sourceControl":[{}]}]' } });
      expect(declared.status).toBe(1);
      expect(declared.stderr).toContain(
        "A checked-in Package.resolved is required for reproducible SwiftPM resolution: Package.swift declares 1 dependencies",
      );

      const untracked = await validate({ ...MANIFEST, "Package.resolved": "{}\n" }, { track: ["Package.swift"] });
      expect(untracked.status).toBe(1);
      expect(untracked.stderr).toContain("Package.resolved must be committed: Package.resolved");

      // A committed lock is the reproducible state whatever the manifest declares.
      const locked = await validate({ ...MANIFEST, "Package.resolved": "{}\n" }, {
        track: ["Package.swift", "Package.resolved"], env: { DEPENDENCIES: '[{"sourceControl":[{}]}]' },
      });
      expect(locked).toEqual({ status: 0, stderr: "", xcrun: [] });
    });

    it("fails rather than skipping the lock check when SwiftPM cannot read the manifest", async () => {
      const result = await validate(MANIFEST, { env: { DUMP_FAILS: "1" } });
      expect(result.status).not.toBe(0);
      expect(result.stderr).toContain("manifest failed to parse");
    });

    it("refuses a missing manifest, and a project or workspace xcodebuild would open instead", async () => {
      const missing = await validate({});
      expect(missing.status).toBe(1);
      expect(missing.stderr).toContain("swift-package requires a Package.swift");
      for (const container of ["App.xcodeproj/", "App.xcworkspace/"]) {
        const shadowed = await validate({ ...MANIFEST, [container]: "" });
        expect(shadowed.status, container).toBe(1);
        expect(shadowed.stderr).toContain("swift-package found an Xcode project or workspace beside Package.swift");
      }
    });

    it("keeps project callers on the project and their nested-lock requirement", async () => {
      const project = await validate(MANIFEST, { env: { SWIFT_PACKAGE: "false" } });
      expect(project.status).toBe(1);
      expect(project.stderr).toContain("Xcode project 'Evo.xcodeproj' was not found");
      const unlocked = await validate({ "Evo.xcodeproj/": "" }, { env: { SWIFT_PACKAGE: "false" } });
      expect(unlocked.status).toBe(1);
      expect(unlocked.stderr).toContain("A checked-in Package.resolved is required for reproducible SwiftPM resolution\n");
      expect(unlocked.xcrun).toEqual([]);
    });

    it("passes -project to every xcodebuild step only when the caller has a project", async () => {
      const root = await mkdtemp(join(tmpdir(), "ios-ci-xcodebuild-"));
      try {
        const bin = join(root, "bin");
        await mkdir(bin, { recursive: true });
        await writeFile(join(bin, "xcodebuild"), '#!/bin/bash\nprintf "%s\\n" "$@" > "$ARGV_LOG"\n');
        await chmod(join(bin, "xcodebuild"), 0o755);
        for (const name of ["Resolve locked Swift packages", "Build for testing", "Build"]) {
          const script = String((await step(name)).run);
          for (const [project, expected] of [["", []], ["App.xcodeproj", ["-project", "App.xcodeproj"]]] as const) {
            const argvLog = join(root, "argv");
            const result = spawnSync("bash", ["--noprofile", "--norc", "-eo", "pipefail", "-c", script], {
              cwd: root, encoding: "utf8",
              env: {
                PATH: `${bin}:${process.env.PATH}`, ARGV_LOG: argvLog, LOGS: root, RESULTS: root, PROJECT: project,
                SCHEME: "MorpheusScreenQA", CONFIGURATION: "Debug", SDK: "iphonesimulator", PLATFORM: "iOS Simulator",
                DESTINATION: "OS=26.5,name=iPhone 17 Pro Max", SOURCE_PACKAGES: join(root, "sp"), DERIVED_DATA: join(root, "dd"),
                TEST_PLAN: "", PARALLEL_TESTING: "NO", MAXIMUM_PARALLEL_TESTING_WORKERS: "0", OPTIMIZE_TEST_BUILD: "false",
              },
            });
            expect(result.status, `${name} ${project || "package"}: ${result.stderr}`).toBe(0);
            const argv = (await readFile(argvLog, "utf8")).trimEnd().split("\n");
            const at = argv.indexOf("-project");
            expect(at < 0 ? [] : argv.slice(at, at + 2), `${name} ${project || "package"}`).toEqual(expected);
            expect(argv.slice(argv.indexOf("-scheme"), argv.indexOf("-scheme") + 2)).toEqual(["-scheme", "MorpheusScreenQA"]);
            // A project caller's invocation keeps its original order: action, then -project, then -scheme.
            if (project) expect(argv.slice(1, 4), name).toEqual(["-project", project, "-scheme"]);
            // Package mode keeps the locked-resolution flags project callers have.
            expect(argv).toContain("-onlyUsePackageVersionsFromResolvedFile");
          }
        }
      } finally {
        await rm(root, { recursive: true, force: true });
      }
    });
  });

  it("keeps packages, build products, results, and logs in isolated paths", async () => {
    const job = ((await read("ios-ci.yml")) as IosCi).jobs?.test;
    const prepare = job?.steps?.find((step) => step.name === "Prepare isolated build directories");
    expect(String(prepare?.run)).toContain('$RUNNER_TEMP/ios-ci');
    expect(String(prepare?.run)).toContain('SOURCE_PACKAGES=$cache_root/SourcePackages');
    expect(String(prepare?.run)).toContain('DERIVED_DATA=$cache_root/DerivedData');
    expect(String(prepare?.run)).toContain('RESULTS=$output_root/Results');
    expect(String(prepare?.run)).toContain('LOGS=$output_root/Logs');
    expect(String(prepare?.run)).toContain('SCREENSHOTS=$output_root/Screenshots');

    const raw = await readFile(join(DIR, "ios-ci.yml"), "utf8");
    expect(raw).toContain("${{ runner.temp }}/ios-ci/SourcePackages");
    expect(raw).toContain("hashFiles(format('{0}/**/Package.resolved'");
    expect(raw).toContain('"$RESULTS/Build.xcresult"');
    expect(raw).toContain('"$RESULTS/Tests.xcresult"');
  });

  it("isolates late cancelled-run writes, retries and same-attempt jobs while preserving caches", async () => {
    const root = await mkdtemp(join(tmpdir(), "morpheus ios outputs "));
    const iosRoot = join(root, "ios-ci");
    const envFile = join(root, "github-env");
    const outputFile = join(root, "github-output");
    const steps = ((await read("ios-ci.yml")) as IosCi).jobs?.test?.steps ?? [];
    const script = steps.find((step) => step.name === "Prepare isolated build directories")?.run;
    expect(typeof script).toBe("string");

    try {
      for (const cache of ["SourcePackages", "DerivedData"]) {
        await mkdir(join(iosRoot, cache), { recursive: true });
        await writeFile(join(iosRoot, cache, "cached"), cache);
      }
      await writeFile(join(root, "other-job"), "untouched");
      let previous: Record<string, string> = {
        RESULTS: join(iosRoot, "Results"), LOGS: join(iosRoot, "Logs"),
        SCREENSHOTS: join(iosRoot, "Screenshots"),
      };
      const seen = new Set<string>();
      for (const [run, attempt] of [[100, 1], [101, 1], [101, 2], [101, 2]]) {
        await writeFile(envFile, "");
        await writeFile(outputFile, "");
        await execFileAsync("bash", ["-euo", "pipefail", "-c", String(script)], {
          env: { ...process.env, MORPHEUS_IOS_CI_CACHE: "", RUNNER_TEMP: root, GITHUB_ENV: envFile,
            GITHUB_OUTPUT: outputFile, GITHUB_RUN_ID: String(run), GITHUB_RUN_ATTEMPT: String(attempt) },
        });
        const paths = Object.fromEntries((await readFile(envFile, "utf8")).trim().split("\n")
          .map((line) => [line.slice(0, line.indexOf("=")), line.slice(line.indexOf("=") + 1)]));
        // The superseded process writes AFTER the replacement's preparation.
        for (const bundle of ["Build.xcresult", "Tests.xcresult"]) {
          await mkdir(join(previous.RESULTS!, bundle), { recursive: true });
          await writeFile(join(previous.RESULTS!, bundle, "partial"), "cancelled");
        }
        for (const key of ["LOGS", "SCREENSHOTS"]) {
          await mkdir(previous[key]!, { recursive: true });
          await writeFile(join(previous[key]!, "previous"), "old evidence");
        }
        for (const key of ["RESULTS", "LOGS", "SCREENSHOTS"]) {
          expect(await readdir(paths[key]!), key).toEqual([]);
          expect(paths[key]).not.toBe(previous[key]);
        }
        expect(seen.has(paths.RESULTS!)).toBe(false);
        seen.add(paths.RESULTS!);
        for (const [key, cache] of [["SOURCE_PACKAGES", "SourcePackages"], ["DERIVED_DATA", "DerivedData"]]) {
          expect(paths[key!]).toBe(join(iosRoot, cache!));
          expect(await readFile(join(iosRoot, cache!, "cached"), "utf8")).toBe(cache);
        }
        expect(await readFile(join(root, "other-job"), "utf8")).toBe("untouched");
        expect(await readFile(outputFile, "utf8")).toBe([
          "cached=false",
          `results=${paths.RESULTS}`, `logs=${paths.LOGS}`, `screenshots=${paths.SCREENSHOTS}`,
          `evidence-name=ios-test-evidence-${paths.RESULTS!.split("/").at(-2)}`, "",
        ].join("\n"));
        previous = paths;
      }
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("roots the build caches in a runner-provided directory and keeps evidence per job", async () => {
    const root = await mkdtemp(join(tmpdir(), "morpheus ios cache "));
    const cache = join(root, "CICache", "ios-ci");
    const envFile = join(root, "github-env");
    const outputFile = join(root, "github-output");
    const steps = ((await read("ios-ci.yml")) as IosCi).jobs?.test?.steps ?? [];
    const script = steps.find((step) => step.name === "Prepare isolated build directories")?.run;
    const prepare = async (cacheDirectory: string) => {
      await writeFile(envFile, "");
      await writeFile(outputFile, "");
      await execFileAsync("bash", ["-euo", "pipefail", "-c", String(script)], {
        env: { ...process.env, RUNNER_TEMP: root, GITHUB_ENV: envFile, GITHUB_OUTPUT: outputFile,
          GITHUB_RUN_ID: "7", GITHUB_RUN_ATTEMPT: "1", MORPHEUS_IOS_CI_CACHE: cacheDirectory },
      });
      const paths = Object.fromEntries((await readFile(envFile, "utf8")).trim().split("\n")
        .map((line) => [line.slice(0, line.indexOf("=")), line.slice(line.indexOf("=") + 1)]));
      return { paths, output: await readFile(outputFile, "utf8") };
    };
    try {
      await mkdir(cache, { recursive: true });
      const cached = await prepare(cache);
      expect(cached.paths.SOURCE_PACKAGES).toBe(join(cache, "SourcePackages"));
      expect(cached.paths.DERIVED_DATA).toBe(join(cache, "DerivedData"));
      // Results are job-owned and never shared through the cache.
      expect(cached.paths.RESULTS!.startsWith(join(root, "ios-ci") + "/")).toBe(true);
      expect(cached.output.startsWith("cached=true\n")).toBe(true);
      // A cache directory that does not exist is ignored rather than created
      // somewhere the runner did not provide.
      const missing = await prepare(join(root, "absent"));
      expect(missing.paths.SOURCE_PACKAGES).toBe(join(root, "ios-ci", "SourcePackages"));
      expect(missing.output.startsWith("cached=false\n")).toBe(true);
      // The SwiftPM cache action is skipped when the runner keeps the checkouts.
      const action = steps.find((step) => step.name === "Cache resolved Swift packages");
      expect(String(action?.if)).toContain("steps.ios_paths.outputs.cached != 'true'");
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it("cannot export or upload previous evidence when preparation did not succeed", async () => {
    const steps = ((await read("ios-ci.yml")) as IosCi).jobs?.test?.steps ?? [];
    expect(steps.find((step) => step.name === "Prepare isolated build directories")?.id).toBe("ios_paths");
    for (const name of ["Export rendered test attachments", "Upload rendered test attachments",
      "Collect Firebase emulator diagnostics", "Upload Xcode failure evidence"]) {
      expect(steps.find((step) => step.name === name)?.if, name)
        .toContain("steps.ios_paths.outcome == 'success'");
    }
  });

  it("builds once, then runs the scheme's unit and UI tests without rebuilding", async () => {
    const steps = ((await read("ios-ci.yml")) as IosCi).jobs?.test?.steps ?? [];
    const build = steps.find((step) => step.name === "Build for testing");
    const test = steps.find((step) => step.name === "Run unit and UI tests");
    // The test step runs every attempt through the retry script.
    const retry = await readFile(join(import.meta.dirname, "../scripts/ios-test-retry.py"), "utf8");
    expect(String(build?.run)).toContain("xcodebuild build-for-testing");
    expect(String(test?.run)).toContain('python3 -I -S -B "$retry"');
    expect(retry).toContain("['xcodebuild', 'test-without-building'");
    expect(String(build?.run)).toContain("-disableAutomaticPackageResolution");
    expect(retry).toContain("'-disableAutomaticPackageResolution'");
    expect(retry).toContain("['-parallel-testing-enabled', env.get('PARALLEL_TESTING', 'NO')]");
    expect(retry).toContain("['-maximum-parallel-testing-workers', env['MAXIMUM_PARALLEL_TESTING_WORKERS']]");
    expect(build?.if).toBe("${{ steps.scope.outputs.run == 'true' && inputs.run-tests }}");
    expect(test?.if).toBe("${{ steps.scope.outputs.run == 'true' && inputs.run-tests }}");
  });

  it("can run app tests inside locked Firebase emulators with an in-context fixture", async () => {
    const wf = (await read("ios-ci.yml")) as IosCi;
    const inputs = wf.on?.workflow_call?.inputs ?? {};
    const steps = wf.jobs?.test?.steps ?? [];
    const java = steps.find((step) => step.name === "Use Java 21 for Firebase emulators");
    const install = steps.find((step) => step.name === "Install the locked Firebase emulator CLI");
    const test = steps.find((step) => step.name === "Run unit and UI tests");

    expect(inputs["firebase-cli-version"]?.default).toBe("15.28.1");
    expect(inputs["firebase-config"]?.default).toBe("firebase.json");
    expect(inputs["firebase-only"]?.default).toBe("auth,firestore");
    expect(String(java?.if)).toContain("inputs.firebase-emulators");
    expect(String(install?.run)).toContain('firebase-tools@$FIREBASE_CLI_VERSION');
    expect(String(test?.run)).toContain("firebase emulators:exec");
    // The retry script runs the fixture before every attempt, so each one is inside the emulators.
    expect(String(test?.run)).toContain(`printf -v test_command 'python3 -I -S -B %q' "$retry"`);
    expect(String(test?.run)).toContain('--config "$GITHUB_WORKSPACE/$FIREBASE_CONFIG"');

    const diagnostics = steps.find(
      (step) => step.name === "Collect Firebase emulator diagnostics",
    );
    expect(String(diagnostics?.if)).toContain("inputs.firebase-emulators");
    expect(String(diagnostics?.run)).toContain("firebase-debug.log");
  });

  it("preserves rendered test attachments independently of test success", async () => {
    const steps = ((await read("ios-ci.yml")) as IosCi).jobs?.test?.steps ?? [];
    const exportStep = steps.find((step) => step.name === "Export rendered test attachments");
    const upload = steps.find((step) => step.name === "Upload rendered test attachments");

    expect(String(exportStep?.if)).toContain("always()");
    expect(String(exportStep?.run)).toContain("xcresulttool export attachments");
    expect(String(upload?.if)).toContain("always()");
    expect(upload?.uses).toBe(UPLOAD_ARTIFACT_V7);
    expect(String((upload?.with as Record<string, unknown>)?.path)).toContain(
      "${{ steps.artifact_screenshots.outputs.payload-root }}",
    );
  });

  it("uploads both xcresults and raw logs only when the run fails", async () => {
    const steps = ((await read("ios-ci.yml")) as IosCi).jobs?.test?.steps ?? [];
    const upload = steps.find((step) => step.name === "Upload Xcode failure evidence");
    expect(upload?.if).toBe("${{ steps.scope.outputs.run == 'true' && always() && steps.native_failure.outputs.failed == 'true' && steps.ios_paths.outcome == 'success' && steps.artifact_failure.outcome == 'success' && steps.artifact_failure.outputs.admitted == 'true' && steps.artifact_failure.outputs.has-files == 'true' && steps.artifact_barrier.outcome == 'success' }}");
    expect(upload?.uses).toBe(UPLOAD_ARTIFACT_V7);
    const withBlock = upload?.with as Record<string, unknown> | undefined;
    expect(withBlock?.path).toBe("${{ steps.artifact_failure.outputs.payload-root }}");
  });

  it("passes caller-controlled values through env rather than script substitution", async () => {
    const steps = ((await read("ios-ci.yml")) as IosCi).jobs?.test?.steps ?? [];
    for (const step of steps) {
      if (typeof step.run !== "string") continue;
      expect(step.run, String(step.name)).not.toContain("${{ inputs.");
    }
  });

  it("selects the hosted Xcode directly instead of adding a third-party action", async () => {
    const raw = await readFile(join(DIR, "ios-ci.yml"), "utf8");
    expect(raw).toContain('/Applications/Xcode_${XCODE_VERSION}.app');
    expect(raw).not.toContain("setup-xcode@");
  });

  it("uses the current official Node 24 action majors", async () => {
    const steps = ((await read("ios-ci.yml")) as IosCi).jobs?.test?.steps ?? [];
    const actionUses = steps.flatMap((step) =>
      typeof step.uses === "string" ? [step.uses] : [],
    );

    expect(actionUses).toContain(CHECKOUT_V7);
    expect(actionUses).toContain(CACHE_V6);
    expect(actionUses).toContain(SETUP_JAVA_V6);
    expect(actionUses).toContain(UPLOAD_ARTIFACT_V7);
  });
});

/**
 * `python-ci.yml` is the Python half of the pair `node-ci.yml` opens. It ships
 * to every project that has a uv surface, so the same rule applies: a mistake
 * here breaks repositories that changed nothing.
 *
 * Coverage is the part worth pinning. A coverage flag that silently measures
 * the wrong thing is worse than no coverage at all — it reports a number
 * somebody will put in a README, and `--cov` with no source measures whatever
 * happens to be imported, dependency tree included.
 */
describe("python-ci", () => {
  interface PythonCi {
    on?: { workflow_call?: { inputs?: Record<string, { default?: unknown; type?: string }> } };
    jobs?: Record<string, {
      strategy?: { "fail-fast"?: boolean; matrix?: Record<string, unknown> };
      steps?: Array<Record<string, unknown>>;
    }>;
  }

  it("lets Python CI callers fetch history while defaulting to a shallow checkout", async () => {
    const wf = (await read("python-ci.yml")) as PythonCi;
    expect(wf.on?.workflow_call?.inputs?.["checkout-fetch-depth"]).toMatchObject({
      type: "number",
      default: 1,
    });
    const checkout = wf.jobs?.check?.steps?.find((s) =>
      String(s["uses"] ?? "").startsWith("actions/checkout"));
    expect(checkout?.["with"]).toMatchObject({
      "fetch-depth": "${{ inputs.checkout-fetch-depth }}",
    });
  });

  it("refuses to measure coverage without being told what to measure", async () => {
    const wf = (await read("python-ci.yml")) as PythonCi;
    const step = wf.jobs?.check?.steps?.find((s) => s["name"] === "Test with coverage");
    expect(step, "python-ci must have a coverage step").toBeDefined();
    expect(String(step?.["run"])).toContain("coverage-source is required when coverage is enabled");
    // Not `--cov` bare: that measures every imported module, which is a number
    // about the dependency tree rather than about the project.
    expect(String(step?.["run"])).toContain('--cov="$COVERAGE_SOURCE"');
  });

  it("defaults coverage off, and its threshold to reporting rather than gating", async () => {
    const inputs = (await read("python-ci.yml") as PythonCi).on?.workflow_call?.inputs ?? {};
    expect(inputs["coverage"]?.default).toBe(false);
    // A project that has never measured cannot know its floor. Shipping a
    // non-zero default would fail repositories on their first delegation and
    // teach them to lower it, which is how a threshold stops meaning anything.
    expect(inputs["coverage-fail-under"]?.default).toBe(0);
  });

  it("installs from the lockfile rather than resolving afresh", async () => {
    const wf = (await read("python-ci.yml")) as PythonCi;
    const step = wf.jobs?.check?.steps?.find((s) => s["name"] === "Install dependencies");
    expect(String(step?.["run"])).toContain("--locked");
  });

  it("runs the whole interpreter matrix even after one fails", async () => {
    const wf = (await read("python-ci.yml")) as PythonCi;
    // One version failing is a fact worth having about the others; cancelling
    // the siblings turns a two-line answer into a second CI run.
    expect(wf.jobs?.check?.strategy?.["fail-fast"]).toBe(false);
    expect(String(wf.jobs?.check?.strategy?.matrix?.["python-version"]))
      .toContain("fromJSON(inputs.python-versions)");
  });

  it("uploads one coverage report rather than one per interpreter", async () => {
    const wf = (await read("python-ci.yml")) as PythonCi;
    const upload = wf.jobs?.check?.steps?.find((s) =>
      String(s["uses"] ?? "").startsWith("actions/upload-artifact"));
    expect(upload).toBeDefined();
    // Every matrix leg measures the same lines, and identical artifact names
    // across a matrix collide rather than merge.
    expect(String(upload?.["if"])).toContain("fromJSON(inputs.python-versions)[0]");
  });
});

/**
 * The caller, not the shared workflow, chooses where CI runs: a private
 * repository may put it on an isolated self-hosted runner (`linux-vm`) and keep
 * GitHub-hosted `ubuntu-latest` as its fallback. A hardcoded `runs-on` would
 * make that a fork of the workflow rather than one `with:` line, and a
 * different default would move every existing caller off the hosted image.
 */
describe("node-ci, python-ci and web-ci runner input", () => {
  interface Runnable {
    on?: { workflow_call?: { inputs?: Record<string, { default?: unknown; type?: string }> } };
    jobs?: Record<string, { "runs-on"?: unknown }>;
  }

  it.each([
    ["node-ci.yml", "check"],
    ["python-ci.yml", "check"],
    ["web-ci.yml", "web"],
  ])("%s takes the job's runner label from a string input defaulting to ubuntu-latest", async (file, job) => {
    const wf = (await read(file)) as Runnable;
    const input = wf.on?.workflow_call?.inputs?.["runner"];
    expect(input?.type).toBe("string");
    expect(input?.default).toBe("ubuntu-latest");
    expect(wf.jobs?.[job]?.["runs-on"]).toBe("${{ inputs.runner }}");
  });
});

/**
 * A job with no `timeout-minutes` runs a hung step to GitHub's six-hour default
 * on billed minutes. That has already happened here once, to a Playwright
 * install that hung for forty. Every reusable job must bound itself, and every
 * other reusable gates cancel superseded runs. PR conventions is the exception:
 * GitHub can block a merge on any cancelled required run for the current head.
 */
describe("every reusable job", () => {
  type Bounded = {
    jobs?: Record<
      string,
      {
        uses?: string;
        "timeout-minutes"?: number | string;
        concurrency?: { group?: string; "cancel-in-progress"?: boolean | string };
      }
    >;
  };

  const GATES = ["web-ci.yml", "pm-check.yml", "pr-check.yml", "firebase-tests.yml", "ios-ci.yml"];

  it("bounds its own runtime", async () => {
    for (const file of GATES) {
      const jobs = ((await read(file)) as Bounded).jobs ?? {};
      for (const [name, job] of Object.entries(jobs)) {
        // A job that only delegates inherits the callee's ceiling.
        if (job.uses) continue;
        expect(job["timeout-minutes"], `${file} job ${name} needs a ceiling`).toBeDefined();
      }
    }
  });

  it("cancels superseded runs on gates other than required PR conventions", async () => {
    for (const file of GATES) {
      if (file === "pr-check.yml") continue; // Checked for absence of concurrency below.
      const jobs = ((await read(file)) as Bounded).jobs ?? {};
      for (const [name, job] of Object.entries(jobs)) {
        if (job.uses) continue;
        // firebase-tests.yml keys on the caller's ref unless the caller names its own key, so a
        // release's backend tests are not cancelled by an unrelated merge (#393).
        const cancel = job.concurrency?.["cancel-in-progress"];
        expect(cancel === true || cancel === "${{ inputs.concurrency-key == '' }}" || cancel === "${{ inputs.execution-id == '' }}", `${file} job ${name}: ${String(cancel)}`).toBe(true);
        expect(job.concurrency?.group, `${file} job ${name}`).toMatch(/\$\{\{ (inputs\.(concurrency-key|execution-id) \|\| )?github\.ref \}\}/);
      }
    }
  });
});

describe("beta app review submission", () => {
  const actionDir = join(import.meta.dirname, "../.github/actions/ios-testflight-upload");

  it("is opt-in, so a caller that only tests internally is unaffected", async () => {
    const action = load(await readFile(join(actionDir, "action.yml"), "utf8")) as {
      inputs?: Record<string, { default?: unknown }>;
    };
    expect(action.inputs?.["submit-for-beta-review"]?.default).toBe("false");
  });

  /**
   * Apple refuses a second submission while one is pending, and a nightly
   * cadence hits that most nights. Failing the release there would make the
   * whole pipeline red for a condition that is entirely normal — so the script
   * asks Apple for the build's actual review state rather than reading meaning
   * into an error code, and only fails when no submission exists at all.
   */
  it("treats a pending review as success and a genuine error as failure", async () => {
    const script = await readFile(join(actionDir, "distribute-groups.py"), "utf8");
    expect(script).toMatch(/pending:sibling-build-in-review/);
    expect(script).toMatch(/pending:this-build-/);
    expect(script).toMatch(/betaAppReviewSubmission"/);
    expect(script).toMatch(/sys\.exit\(1\)/);
  });
});

describe("local review metadata", () => {
  it("lets every required conventions check finish, including metadata bursts", async () => {
    const wf = await read("pr-check.yml") as {
      concurrency?: unknown;
      jobs: { conventions: { concurrency?: unknown } };
    };
    const ci = await read("ci.yml") as { concurrency?: unknown; jobs: { pr: { concurrency?: unknown } } };
    const metadata = await read("review-metadata.yml") as { concurrency?: unknown; jobs: { pr: { concurrency?: unknown } } };
    expect(wf.concurrency).toBeUndefined();
    expect(wf.jobs.conventions.concurrency).toBeUndefined();
    expect(ci.concurrency).toBeUndefined();
    expect(ci.jobs.pr.concurrency).toBeUndefined();
    expect(metadata.concurrency).toBeUndefined();
    expect(metadata.jobs.pr.concurrency).toBeUndefined();
  });
  it("reruns only conventions without replacing build/test statuses", async () => {
    const wf = await read("review-metadata.yml") as { on: { pull_request: { types: string[] } }; jobs: Record<string, { uses: string }> };
    expect(wf.on.pull_request.types).toEqual(["edited", "labeled", "unlabeled"]);
    expect(Object.keys(wf.jobs)).toEqual(["security-import-proof", "pr"]);
    expect(wf.jobs.pr?.uses).toContain("pr-check.yml");
  });
  it("puts the draft skip on every pr-check caller job, never inside the reusable workflow", async () => {
    const want = `\${{ ${PR_CHECK_CALLER_IF} }}`;
    type Caller = { jobs: Record<string, { if?: string; uses?: string }> };
    const callers: Array<[string, Caller]> = [
      ["ci.yml", await read("ci.yml") as Caller],
      ["review-metadata.yml", await read("review-metadata.yml") as Caller],
      ["scaffold ci", load(ciTemplate({ node: true })) as Caller],
      ["scaffold review-metadata", load(reviewMetadata()) as Caller],
    ];
    for (const [name, wf] of callers) {
      expect(wf.jobs.pr?.uses, name).toContain("pr-check.yml");
      expect(wf.jobs.pr?.if, name).toBe(name === "review-metadata.yml"
        ? `\${{ always() && (${PR_CHECK_CALLER_IF}) }}` : want);
    }
    // Inside, a skip would report `pr / conventions` as skipped, which satisfies protection.
    const inner = await read("pr-check.yml") as { jobs: { conventions: { if?: string } } };
    expect(inner.jobs.conventions.if).toBe("${{ always() && github.event_name == 'pull_request' }}");
  });
  it("skips only an unlabelled draft", () => {
    // Evaluate the expression itself, translated mechanically, against the payloads that matter.
    const js = PR_CHECK_CALLER_IF
      .replace(/contains\(github\.event\.pull_request\.labels\.\*\.name, ('[^']+')\)/g, "labels.includes($1)")
      .replace(/github\.event\.pull_request\.draft/g, "draft")
      .replace(/github\.event_name/g, "eventName")
      .replace(/!=/g, "!==");
    expect(js).not.toMatch(/github\./);
    const runs = new Function("eventName", "draft", "labels", `return ${js};`) as (e: string, d: boolean, l: string[]) => boolean;
    expect(runs("pull_request", true, [])).toBe(false);
    expect(runs("pull_request", true, ["bug"])).toBe(false);
    expect(runs("pull_request", true, ["agent-reviewed"])).toBe(true);
    expect(runs("pull_request", true, ["manager-reviewed"])).toBe(true);
    expect(runs("pull_request", false, [])).toBe(true);
    expect(runs("push", false, [])).toBe(true);
  });
  it("re-runs conventions when a draft becomes ready, in this repository and in the scaffold", async () => {
    // A draft without agent-reviewed passes as pending because GitHub will not merge a draft.
    // That is safe only while every caller re-runs the check on ready_for_review, the way it
    // re-runs on unlabeled; without the trigger the draft's green result would stand.
    const own = await read("ci.yml") as { on: { pull_request: { types: string[] } }; jobs: Record<string, { uses?: string }> };
    expect(own.jobs.pr?.uses).toContain("pr-check.yml");
    expect(own.on.pull_request.types).toContain("ready_for_review");
    const scaffold = load(ciTemplate({ node: false })) as { on: { pull_request: { types: string[] } }; jobs: Record<string, { uses?: string }> };
    expect(scaffold.jobs.pr?.uses).toContain("pr-check.yml");
    expect(scaffold.on.pull_request.types).toContain("ready_for_review");
  });
  const prHeadBlock = async () => {
    const wf = await read("pr-check.yml") as { jobs: { conventions: { steps: Array<{ name?: string; run?: string }> } } };
    const run = wf.jobs.conventions.steps.find(s => s.name === "Check PR conventions")?.run ?? "";
    const block = /^# >>> pr-head$.*?^# <<< pr-head$/ms.exec(run)?.[0];
    expect(block).toBeDefined();
    expect(run.indexOf(block!)).toBeLessThan(run.indexOf("check pr"));
    return block!;
  };
  /** An origin whose PR head is reachable only from refs/pull/7/head, as for a fork. */
  async function forkOrigin(tmp: string) {
    const git = (cwd: string, ...args: string[]) => execFileAsync("git", args, { cwd }).then(r => r.stdout.trim());
    const origin = join(tmp, "origin");
    await mkdir(origin);
    await git(origin, "init", "-q", "-b", "main");
    await git(origin, "config", "user.email", "t@example.com");
    await git(origin, "config", "user.name", "T");
    await writeFile(join(origin, "morpheus.json"), "{}");
    await git(origin, "add", ".");
    await git(origin, "commit", "-qm", "base");
    await git(origin, "checkout", "-q", "-b", "fork-only");
    await writeFile(join(origin, "morpheus.json"), '{"review":{"required":true}}');
    await git(origin, "commit", "-qam", "head");
    const head = await git(origin, "rev-parse", "HEAD");
    await git(origin, "update-ref", "refs/pull/7/head", head);
    await git(origin, "checkout", "-q", "main");
    await git(origin, "branch", "-q", "-D", "fork-only");
    return { git, origin, head };
  }
  it("fetches and checks out a PR head the checkout does not hold, before reading morpheus.json", async () => {
    // Reproduces `Command failed: git show <sha>:morpheus.json` ("exists on disk, but not in
    // <sha>", Git's wording for a missing commit): the run checked out the base branch, and the
    // head was on refs/pull/N/head only. The workflow's own block is run, not a copy of it.
    const block = await prHeadBlock();
    const tmp = await mkdtemp(join(tmpdir(), "pr-head-"));
    try {
      const { git, origin, head } = await forkOrigin(tmp);
      const clone = join(tmp, "clone");
      // --no-local: a transport clone copies only reachable objects, as a fetch from GitHub does.
      await execFileAsync("git", ["clone", "-q", "--no-local", origin, clone]);
      await expect(git(clone, "show", `${head}:morpheus.json`)).rejects.toThrow("exists on disk, but not in");
      await execFileAsync("bash", ["-c", `set -euo pipefail\n${block}`], { cwd: clone, env: { ...process.env, EXPECTED_HEAD: head, PR_NUMBER: "7" } });
      expect(await git(clone, "show", `${head}:morpheus.json`)).toBe('{"review":{"required":true}}');
      expect(await git(clone, "rev-parse", "HEAD")).toBe(head);
    } finally {
      await rm(tmp, { recursive: true, force: true });
    }
  });
  it("refuses the required check when the head cannot be fetched", async () => {
    const block = await prHeadBlock();
    const tmp = await mkdtemp(join(tmpdir(), "pr-head-"));
    try {
      const { git, origin } = await forkOrigin(tmp);
      const clone = join(tmp, "clone");
      await execFileAsync("git", ["clone", "-q", "--no-local", origin, clone]);
      const before = await git(clone, "rev-parse", "HEAD");
      const missing = "f".repeat(40);
      await expect(execFileAsync("bash", ["-c", `set -euo pipefail\n${block}`], {
        cwd: clone, env: { ...process.env, EXPECTED_HEAD: missing, PR_NUMBER: "99" },
      })).rejects.toMatchObject({ code: 1, stdout: expect.stringContaining(`::error::Cannot read pull request head ${missing}.`) });
      expect(await git(clone, "rev-parse", "HEAD")).toBe(before);
    } finally {
      await rm(tmp, { recursive: true, force: true });
    }
  });
  it("leaves a merge-commit checkout of the right head alone", async () => {
    const block = await prHeadBlock();
    const tmp = await mkdtemp(join(tmpdir(), "pr-head-"));
    try {
      const { git, origin, head } = await forkOrigin(tmp);
      const clone = join(tmp, "clone");
      await execFileAsync("git", ["clone", "-q", "--no-local", origin, clone]);
      await git(clone, "config", "user.email", "t@example.com");
      await git(clone, "config", "user.name", "T");
      await git(clone, "fetch", "-q", "origin", `+refs/pull/7/head:refs/remotes/pull/7/head`);
      await git(clone, "merge", "-q", "--no-ff", "-m", "merge", head);
      const merge = await git(clone, "rev-parse", "HEAD");
      expect(await git(clone, "rev-parse", "HEAD^2")).toBe(head);
      await execFileAsync("bash", ["-c", `set -euo pipefail\n${block}`], { cwd: clone, env: { ...process.env, EXPECTED_HEAD: head, PR_NUMBER: "7" } });
      expect(await git(clone, "rev-parse", "HEAD")).toBe(merge);
    } finally {
      await rm(tmp, { recursive: true, force: true });
    }
  });
  type PrCheckStep = { name?: string; id?: string; if?: string; uses?: string; run?: string; env?: Record<string, string>; with?: Record<string, unknown>; "working-directory"?: string };
  type PrCheckJob = {
    name?: string; needs?: string; if?: string; concurrency?: unknown; "timeout-minutes"?: number;
    outputs?: Record<string, string>; steps: PrCheckStep[];
  };
  const prCheckJobs = async () => (await read("pr-check.yml") as unknown as { jobs: { head: PrCheckJob; conventions: PrCheckJob } }).jobs;
  const stepNamed = (job: PrCheckJob, name: string) => {
    const step = job.steps.find(s => s.name === name);
    expect(step?.run, name).toBeDefined();
    return step!;
  };
  const NOT_SUPERSEDED = "needs.head.outputs.superseded-by == ''";

  it("names the required job from the head decision, so a superseded pass is never `pr / conventions`", async () => {
    const { head, conventions } = await prCheckJobs();
    expect(conventions.needs).toBe("head");
    expect(head.outputs?.["superseded-by"]).toBe("${{ steps.compare.outputs.superseded-by }}");
    expect(head.steps.find(s => s.id === "compare")?.name).toBe("Compare the event's head with the live pull request");
    // Evaluate the name expression itself, translated mechanically, for both decisions.
    const expr = /^\$\{\{ (.*) \}\}$/.exec(conventions.name ?? "")?.[1] ?? "";
    const js = expr.replace(/needs\.head\.outputs\.superseded-by/g, "supersededBy").replace(/!=/g, "!==");
    expect(js).not.toMatch(/needs\./);
    const name = new Function("supersededBy", `return ${js};`) as (s: string) => string;
    expect(name("")).toBe("conventions");
    expect(name("b".repeat(40))).toBe("superseded");
    // A skip would report the required name as skipped, which satisfies protection, so the job
    // runs whatever `head` did and refuses unless `head` succeeded.
    expect(conventions.if).toBe("${{ always() && github.event_name == 'pull_request' }}");
    expect(head.if).toBe("github.event_name == 'pull_request'");
    const [require, report, ...rest] = conventions.steps;
    expect(require?.name).toBe("Require the head check");
    expect(require?.if).toBe("needs.head.result != 'success'");
    expect(report?.name).toBe("Report the run as superseded");
    expect(report?.if).toBe("needs.head.outputs.superseded-by != ''");
    // Everything else, the checks above all, runs only for a run that is not superseded.
    expect(rest.length).toBeGreaterThan(0);
    for (const step of rest) expect(step.if, step.name ?? step.uses).toBe(NOT_SUPERSEDED);
    expect(rest.at(-2)?.name).toBe("Check PR conventions");
    // Complexity follows, so it can never hide a conventions failure.
    expect(rest.at(-1)?.name).toBe("Check function complexity");
    // Cancelling `head` would turn the required job red, exactly as 790ae1ff found for cancelled runs.
    expect(head.concurrency).toBeUndefined();
    expect(head["timeout-minutes"]).toBeGreaterThan(0);
  });

  it("keeps the required checker on trusted revisions, independent of its callers' input", async () => {
    const { conventions } = await prCheckJobs();
    const checkout = conventions.steps.find(step => step.with?.repository === MORPHEUS_SOURCE);
    expect(checkout?.with?.path).toBe(".morpheus");
    expect(conventions.steps.find(step => step.with?.["fetch-depth"] === 0)?.with?.path).toBe("pr-source");
    expect(stepNamed(conventions, "Check PR conventions")["working-directory"]).toBe("pr-source");
    expect(checkout?.with?.ref).toBe("${{ github.repository_id == '1315563549' && github.event.pull_request.base.sha || 'refs/heads/main' }}");
  });

  it("runs both Morpheus callers through the protected standalone checker without a ref override", async () => {
    for (const name of ["ci.yml", "review-metadata.yml"]) {
      const { jobs } = await read(name) as { jobs: Record<string, { uses?: string; with?: Record<string, unknown> }> };
      expect(jobs.pr?.uses).toBe("morpheus-enterprises/morpheus-workflows/.github/workflows/pr-check.yml@c2059b357b50065730acad22d5180f7ca301e005");
      expect(jobs.pr?.with?.["morpheus-ref"]).toBeUndefined();
    }
    const metadata = await read("review-metadata.yml") as { jobs: Record<string, { steps?: PrCheckStep[] }> };
    expect(metadata.jobs["security-import-proof"]?.steps?.[0]?.with?.ref).toBe("${{ github.event.pull_request.base.sha }}");
  });

  it("reads live PR metadata against the event's own head and update time", async () => {
    const { head, conventions } = await prCheckJobs();
    const compare = stepNamed(head, "Compare the event's head with the live pull request");
    // The guard is only as good as these mappings: the SHA the run reports on, and when its event saw the PR.
    expect(compare.env?.EXPECTED_HEAD).toBe("${{ github.event.pull_request.head.sha }}");
    expect(compare.env?.EVENT_UPDATED_AT).toBe("${{ github.event.pull_request.updated_at }}");
    const live = stepNamed(conventions, "Read the live pull request");
    expect(live.env?.EXPECTED_HEAD).toBe("${{ github.event.pull_request.head.sha }}");
    expect(live.run).toContain('gh api "repos/$REPOSITORY/pulls/$PR_NUMBER" > "$RUNNER_TEMP/live-pr.json"');
    // Read before checkout and install, so the head can move unseen only in the gap between the jobs.
    expect(conventions.steps.indexOf(live)).toBeLessThan(conventions.steps.findIndex(s => s.uses?.startsWith("actions/checkout@")));
    const check = stepNamed(conventions, "Check PR conventions");
    expect(check.run).not.toContain("gh api \"repos/$REPOSITORY/pulls/$PR_NUMBER\"");
    expect(check.run).toContain('GITHUB_EVENT_PATH="$RUNNER_TEMP/review-event.json"');
    expect(check.run).toContain('--base "$TRUSTED_BASE"');
  });

  /**
   * Runs workflow steps' own scripts in order, in one job's RUNNER_TEMP, not
   * copies of them. `gh` answers the live pull request read with `live` (and
   * empty events and comments), and `node` records its arguments, so "the
   * checks ran" means `check pr` was invoked. The synthetic PR head is already available,
   * so the pr-head block has nothing to fetch.
   */
  async function runSteps(
    steps: PrCheckStep[],
    live: { head?: string | null; updatedAt?: string | null; base?: string },
    event: { head?: string; updatedAt?: string; headResult?: string; supersededBy?: string; missingBase?: boolean } = {},
  ) {
    const tmp = await mkdtemp(join(tmpdir(), "pr-superseded-"));
    try {
      const repo = join(tmp, "repo");
      const bin = join(tmp, "bin");
      const runnerTemp = join(tmp, "runner");
      await Promise.all([mkdir(repo), mkdir(bin), mkdir(runnerTemp)]);
      const git = (...args: string[]) => execFileAsync("git", args, { cwd: repo }).then(r => r.stdout.trim());
      await git("init", "-q", "-b", "main");
      await git("config", "user.email", "t@example.com");
      await git("config", "user.name", "T");
      await writeFile(join(repo, "morpheus.json"), "{}");
      await git("add", ".");
      await git("commit", "-qm", "head");
      const base = await git("rev-parse", "HEAD");
      if (!event.missingBase) await git("update-ref", "refs/remotes/origin/main", base);
      await writeFile(join(repo, "morpheus.json"), '{"review":{"required":false}}');
      await git("commit", "-qam", "propose an opt-out");
      await git("tag", "origin/main");
      if (event.missingBase) await git("tag", "refs/remotes/origin/main");
      await mkdir(join(tmp, ".morpheus"));
      await execFileAsync("git", ["clone", "-q", repo, join(tmp, ".morpheus")]);
      const head = event.head ?? await git("rev-parse", "HEAD");
      const pr: Record<string, unknown> = { number: 7, head: { sha: live.head === undefined ? head : live.head }, labels: [], body: "", base: { ref: live.base ?? "main" } };
      if (live.updatedAt !== undefined) pr.updated_at = live.updatedAt;
      await writeFile(join(tmp, "live-pr.json"), JSON.stringify(pr));
      await writeFile(join(bin, "gh"), [
        "#!/usr/bin/env bash",
        'case "$*" in',
        '  *"/pulls/"*) cat "$FAKE_LIVE_PR" ;;',
        '  *"/comments"*) echo "[]" ;;',
        "esac",
        "",
      ].join("\n"));
      await writeFile(join(bin, "node"), '#!/usr/bin/env bash\nprintf "%s\\n" "$*" >> "$FAKE_NODE_LOG"\n');
      await chmod(join(bin, "gh"), 0o755);
      await chmod(join(bin, "node"), 0o755);
      const summary = join(tmp, "summary.md");
      const output = join(tmp, "output.txt");
      const nodeLog = join(tmp, "node.log");
      const env = {
        ...process.env,
        PATH: `${bin}:${process.env.PATH}`,
        FAKE_LIVE_PR: join(tmp, "live-pr.json"),
        FAKE_NODE_LOG: nodeLog,
        RUNNER_TEMP: runnerTemp,
        GITHUB_STEP_SUMMARY: summary,
        GITHUB_OUTPUT: output,
        GH_TOKEN: "unused",
        PR_NUMBER: "7",
        REPOSITORY: "example/repo",
        EXPECTED_HEAD: head,
        EVENT_UPDATED_AT: event.updatedAt ?? "",
        HEAD_RESULT: event.headResult ?? "",
        SUPERSEDED_BY: event.supersededBy ?? "",
        PRODUCT_DIR: "hq/product",
        BASE_REF: "main",
        MORPHEUS_SECURITY_IMPORT_VERIFIED: "false",
      };
      let result = { code: 0, stdout: "", stderr: "" };
      for (const step of steps) {
        // GitHub runs an unconfigured `run:` as `bash -e {0}`, and a failed step skips the rest.
        result = await execFileAsync("bash", ["-e", "-c", step.run!], { cwd: repo, env }).then(
          r => ({ code: 0, stdout: result.stdout + r.stdout, stderr: result.stderr + r.stderr }),
          (e: { code?: number; stdout?: string; stderr?: string }) =>
            ({ code: e.code ?? -1, stdout: result.stdout + (e.stdout ?? ""), stderr: result.stderr + (e.stderr ?? "") }),
        );
        if (result.code !== 0) break;
      }
      const readOrEmpty = (path: string) => readFile(path, "utf8").catch(() => "");
      return { ...result, head, base, checkPr: await readOrEmpty(nodeLog), summary: await readOrEmpty(summary), output: await readOrEmpty(output) };
    } finally {
      await rm(tmp, { recursive: true, force: true });
    }
  }
  const NEWER = "b".repeat(40);
  const decide = async (live: { head?: string | null; updatedAt?: string | null }, event: { head?: string; updatedAt?: string }) => {
    const { head } = await prCheckJobs();
    return runSteps([stepNamed(head, "Compare the event's head with the live pull request")], live, event);
  };

  it("decides a run is superseded only on proof the pull request moved after its event", async () => {
    // Across midnight, so the comparison has to be of whole timestamps and not of the clock alone.
    const out = await decide({ head: NEWER, updatedAt: "2026-10-26T00:00:00Z" }, { updatedAt: "2026-10-25T23:59:59Z" });
    expect(out.code).toBe(0);
    expect(out.output).toBe(`superseded-by=${NEWER}\n`);
  });

  it("decides nothing while the event's head is still the pull request's head", async () => {
    const out = await decide({ updatedAt: "2026-10-25T12:00:00Z" }, { updatedAt: "2026-10-25T12:00:00Z" });
    expect(out.code).toBe(0);
    expect(out.output).toBe("");
    expect(out.stdout).toContain("is the head of #7");
  });

  it("fails closed when the live copy is no newer than the event, so a lagging read cannot pass the head", async () => {
    // Equal is the boundary: the head may have moved within the same second, or the read may lag.
    for (const updatedAt of ["2026-10-25T12:00:00Z", "2026-10-25T11:59:59Z"]) {
      const out = await decide({ head: NEWER, updatedAt }, { updatedAt: "2026-10-25T12:00:00Z" });
      expect(out.code, updatedAt).toBe(1);
      expect(out.stdout, updatedAt).toContain(`::error::Pull request #7 reads head '${NEWER}' (updated '${updatedAt}')`);
      expect(out.stdout, updatedAt).toContain("refusing to pass it unchecked");
      expect(out.output, updatedAt).toBe("");
    }
  });

  it("fails closed, and never decides superseded, when a head or timestamp is missing or malformed", async () => {
    // An absent value must not compare as older than anything.
    const cases: Array<[string, { head?: string | null; updatedAt?: string | null }, { head?: string; updatedAt?: string }]> = [
      ["no event time", { head: NEWER, updatedAt: "2026-10-25T12:00:01Z" }, { updatedAt: "" }],
      ["no live time", { head: NEWER, updatedAt: null }, { updatedAt: "2026-10-25T12:00:00Z" }],
      ["live time not in GitHub's format", { head: NEWER, updatedAt: "2026-10-25 12:00:01" }, { updatedAt: "2026-10-25T12:00:00Z" }],
      ["no live head", { head: null, updatedAt: "2026-10-25T12:00:01Z" }, { updatedAt: "2026-10-25T12:00:00Z" }],
      ["live head not a SHA", { head: "main", updatedAt: "2026-10-25T12:00:01Z" }, { updatedAt: "2026-10-25T12:00:00Z" }],
      ["event head not a SHA", { head: NEWER, updatedAt: "2026-10-25T12:00:01Z" }, { head: "feature", updatedAt: "2026-10-25T12:00:00Z" }],
    ];
    for (const [name, live, event] of cases) {
      const out = await decide(live, event);
      expect(out.code, name).toBe(1);
      expect(out.stdout, name).toContain("::error::");
      expect(out.output, name).toBe("");
    }
  });

  it("reports a superseded run with the notice, and runs none of the checks", async () => {
    const { conventions } = await prCheckJobs();
    const out = await runSteps([stepNamed(conventions, "Report the run as superseded")], {}, { supersededBy: NEWER });
    expect(out.code).toBe(0);
    expect(out.stdout).toBe(`::notice::superseded by ${NEWER}; this run's result is moot\n`);
    expect(out.summary).toContain(`moved from ${out.head} to ${NEWER}`);
    expect(out.checkPr).toBe("");
  });

  it("fails the required job when the head check did not succeed", async () => {
    const { conventions } = await prCheckJobs();
    for (const headResult of ["failure", "cancelled"]) {
      const out = await runSteps([stepNamed(conventions, "Require the head check")], {}, { headResult });
      expect(out.code, headResult).toBe(1);
      expect(out.stdout, headResult).toContain(`::error::The head check ended '${headResult}'`);
    }
  });

  it("runs the checks while the head holds, and fails rather than passes once it has moved", async () => {
    const { conventions } = await prCheckJobs();
    const steps = [stepNamed(conventions, "Read the live pull request"), stepNamed(conventions, "Check PR conventions")];
    const current = await runSteps(steps, {});
    expect(current.code).toBe(0);
    expect(current.head).not.toBe(current.base);
    expect(current.stdout).toContain(`Trusted review policy: ${current.base}`);
    expect(current.checkPr).toBe(`../.morpheus/dist/cli/index.js check pr --dir hq/product --base ${current.base}\n`);
    const noBase = await runSteps(steps, {}, { missingBase: true });
    expect(noBase.code).toBe(1);
    expect(noBase.stdout).toContain("Cannot resolve the target branch origin/main in the PR checkout.");
    expect(noBase.checkPr).toBe("");
    const unavailable = await runSteps(steps, {}, { head: NEWER });
    expect(unavailable.code).toBe(1);
    expect(unavailable.stdout).toContain(`Cannot read pull request head ${NEWER}.`);
    expect(unavailable.checkPr).toBe("");
    const retargeted = await runSteps(steps, { base: "release" });
    expect(retargeted.code).toBe(1);
    expect(retargeted.stdout).toContain("The PR target is 'release'; this run expected 'main'.");
    expect(retargeted.checkPr).toBe("");
    // This job already carries the required name, so a move after `head` decided cannot pass it.
    const moved = await runSteps(steps, { head: NEWER, updatedAt: "2026-10-26T00:00:00Z" });
    expect(moved.code).toBe(1);
    expect(moved.stdout).toContain(`::error::Pull request #7 moved to '${NEWER}' after this run's head check`);
    expect(moved.stdout).not.toContain("superseded by");
    expect(moved.checkPr).toBe("");
  });
});

describe("the scaffolded iOS nightly caller", () => {
  const actionInputs = async () => {
    const action = load(
      await readFile(join(import.meta.dirname, "../.github/actions/ios-testflight-upload/action.yml"), "utf8"),
    ) as { inputs: Record<string, { required?: boolean }> };
    return action.inputs;
  };
  const uploadStep = () => {
    const wf = load(iosNightly({ app: "Example" })) as Workflow;
    const upload = wf.jobs?.upload as {
      environment?: string;
      steps?: Array<{ uses?: string; with?: Record<string, unknown> }>;
    };
    return { wf, upload, step: upload?.steps?.at(-1) };
  };

  /**
   * The schedule is the one value in this template that is not app-specific,
   * so it is the one worth pinning. 06:00 America/Los_Angeles is the standard
   * slot. GitHub evaluates cron in UTC and has no timezone key, so the file
   * writes the UTC equivalent and says which Pacific time it means.
   */
  it("offers 06:00 Pacific as the nightly slot, written as UTC cron", () => {
    const rendered = iosNightly({ app: "Example" });
    expect(rendered).toContain('#   - cron: "0 13 * * *"');
    expect(rendered).toContain("06:00 America/Los_Angeles");
    expect(rendered).toContain('"0 13" is 06:00 PDT and\n  # 05:00 PST');
    expect(rendered).not.toMatch(/^\s*#?\s*timezone:/m);
    // Screenshot dedup in the reusable workflow needs the caller's zone.
    const wf = load(rendered) as Workflow;
    expect((wf.jobs?.release as { with?: Record<string, unknown> })?.with?.["schedule-timezone"]).toBe(
      "America/Los_Angeles",
    );
  });

  /**
   * A scaffolded project has no signing credentials yet, so a live cron would
   * fail every night until someone configured them. A scaffold that is red
   * before anyone has touched it teaches people to ignore red CI — the same
   * reason `ci` does not wire node-ci into a non-pnpm repository.
   */
  it("releases only on demand until the schedule is uncommented", () => {
    const wf = load(iosNightly({ app: "Example" })) as Workflow;
    const triggers = Object.keys(wf.on ?? {});
    expect(triggers).toContain("workflow_dispatch");
    expect(triggers).not.toContain("schedule");
  });

  /**
   * The upload job must stay in the caller. GitHub does not pass a caller
   * repository's environment secrets into a cross-repository reusable
   * workflow, so an upload job inside ios-nightly-build.yml reads every secret
   * as an empty string. Evo and Kairos each lost a day to that separately.
   * Inside the caller's job the composite action does the work, and every
   * credential it needs arrives from `secrets.*` as an input.
   */
  it("keeps the signed upload in the caller as one action step fed from secrets", async () => {
    const { wf, upload, step } = uploadStep();
    const release = wf.jobs?.release as { with?: Record<string, unknown> };
    expect(release?.with?.["run-upload"]).toBe(false);
    expect(upload?.environment).toBe("testflight-internal");
    expect(step?.uses).toBe("cpheinrich/morpheus/.github/actions/ios-testflight-upload@main");

    const inputs = await actionInputs();
    const passed = step?.with ?? {};
    for (const key of Object.keys(passed)) {
      expect(Object.keys(inputs), `${key} is not an input of ios-testflight-upload`).toContain(key);
    }
    for (const [key, spec] of Object.entries(inputs)) {
      if (spec.required) expect(passed, `required input ${key} is not passed`).toHaveProperty(key);
    }
    const credentials = Object.entries(passed).filter(([key]) => /asc-api|distribution/.test(key));
    expect(credentials.length).toBe(6);
    for (const [, value] of credentials) expect(value).toMatch(/^\$\{\{ secrets\.[A-Z0-9_]+ \}\}$/);
  });

  /**
   * With `run-upload: false`, the reusable workflow's own upload inputs are
   * never read, and stating identifiers there as well as in the upload job is
   * exactly the drift the workflow's input descriptions warn about.
   */
  it("passes the reusable workflow no upload-only inputs", () => {
    const wf = load(iosNightly({ app: "Example" })) as Workflow;
    const release = wf.jobs?.release as { with?: Record<string, unknown> };
    for (const key of [
      "environment",
      "upload-script",
      "source-packages-directory",
      "apple-team-id",
      "ios-bundle-id",
      "app-store-connect-app-id",
      "testflight-beta-group-ids",
    ]) {
      expect(release?.with, `${key} belongs to the upload job`).not.toHaveProperty(key);
    }
  });

  /**
   * The app-specific values cannot be guessed from the filesystem, so they are
   * markers rather than plausible-looking defaults, stated once, on the action.
   * A wrong-but-plausible team id fails much later and much less clearly than
   * TODO does.
   */
  it("marks every value it cannot know, once", () => {
    const { step } = uploadStep();
    const rendered = iosNightly({ app: "Example" });
    for (const key of [
      "apple-team-id",
      "ios-bundle-id",
      "app-store-connect-app-id",
      "testflight-beta-group-ids",
    ]) {
      expect(String(step?.with?.[key])).toContain("TODO");
      expect(rendered.match(new RegExp("^\\s*" + key + ":", "gm"))?.length).toBe(1);
    }
  });

  it("names the project's own scheme and Xcode project in both jobs", () => {
    const { wf, step } = uploadStep();
    const release = wf.jobs?.release as { with?: Record<string, unknown> };
    expect(release?.with?.project).toBe("Example.xcodeproj");
    expect(release?.with?.scheme).toBe("Example");
    expect(step?.with?.project).toBe("Example.xcodeproj");
    expect(step?.with?.scheme).toBe("Example");
  });
});

describe("retired nightly screenshot gallery PR", () => {
  // Every app carried a standing draft `nightly-ios-visual-qa` PR that never
  // merged. It was retired on 2026-09-28; screenshots are reviewed from the
  // nightly run's .xcresult artifacts instead.
  it("ships no reusable workflow that publishes screenshots into a PR", async () => {
    const files = await readdir(join(import.meta.dirname, "..", ".github", "workflows"));
    expect(files).not.toContain("ios-visual-qa.yml");
    for (const file of files.filter((f) => f.endsWith(".yml"))) {
      const text = await readFile(join(import.meta.dirname, "..", ".github", "workflows", file), "utf8");
      expect(text, file).not.toMatch(/nightly-ios-visual-qa/);
    }
  });
});

describe("gh-manager.yml", () => {
  type Step = { name?: string; id?: string; uses?: string; with?: Record<string, unknown>; env?: Record<string, string>; run?: string };
  type Manager = {
    on?: { workflow_call?: { inputs?: Record<string, { required?: boolean; default?: unknown }>; secrets?: Record<string, { required?: boolean }> } };
    permissions?: Record<string, string>;
    jobs?: Record<string, { needs?: string | string[]; if?: string; steps?: Step[]; strategy?: { "max-parallel"?: number; "fail-fast"?: boolean } }>;
  };
  const tokenStep = (wf: Manager, job: string) => wf.jobs?.[job]?.steps?.find(step => step.uses?.startsWith("actions/create-github-app-token@"));
  const grants = (step: Step | undefined) => Object.fromEntries(Object.entries(step?.with ?? {}).filter(([key]) => key.startsWith("permission-")));

  it("is reusable, pins its tooling to an exact commit, and takes every credential as a secret", async () => {
    const wf = (await read("gh-manager.yml")) as Manager;
    expect(wf.on?.workflow_call?.inputs?.["morpheus-sha"]?.required).toBe(true);
    expect(Object.keys(wf.on?.workflow_call?.secrets ?? {}).sort()).toEqual([
      "app_id", "app_private_key", "claude_code_oauth_token", "fleet_controller_json", "fleet_repair_actions_read_token",
      "fleet_repair_approval_json", "fleet_repair_controller_json",
    ]);
    expect(wf.permissions).toEqual({ contents: "read" });
    for (const job of ["sweep", "session", "fleet", "fleet-repair", "fleet-repair-apply", "apply"]) {
      const checkout = wf.jobs?.[job]?.steps?.find(step => step.with?.repository === "cpheinrich/morpheus");
      expect(checkout?.with?.ref, `${job} tooling ref`).toBe("${{ inputs.morpheus-sha }}");
      expect(checkout?.with?.["persist-credentials"], `${job} tooling credentials`).toBe(false);
    }
  });

  it("sweeps with a token that can write nothing", async () => {
    const wf = (await read("gh-manager.yml")) as Manager;
    expect(Object.values(grants(tokenStep(wf, "sweep")))).toEqual(["read", "read", "read", "read", "read"]);
  });

  it("gives the session contents write and nothing else to write with, and no workflows permission", async () => {
    // Contents write is repository-wide: this token could push another unprotected branch or a
    // tag. What it cannot do is label, comment, close, or change a workflow file — the last
    // because the permission is deliberately absent, so GitHub refuses such a push.
    const wf = (await read("gh-manager.yml")) as Manager;
    expect(grants(tokenStep(wf, "session"))).toEqual({
      "permission-contents": "write",
      "permission-pull-requests": "read",
      "permission-issues": "read",
      "permission-checks": "read",
      "permission-statuses": "read",
      "permission-actions": "read",
    });
  });

  it("keeps the model credential in the session job and the write token out of it", async () => {
    const raw = await readFile(join(DIR, "gh-manager.yml"), "utf8");
    const wf = load(raw) as Manager;
    const uses = (job: string) => JSON.stringify(wf.jobs?.[job]);
    expect(uses("session")).toContain("secrets.claude_code_oauth_token");
    expect(uses("sweep")).not.toContain("claude_code_oauth_token");
    expect(uses("apply")).not.toContain("claude_code_oauth_token");
    // Only the session's own step sees the subscription token; no other step in that job does.
    const withToken = (wf.jobs?.session?.steps ?? []).filter(step => JSON.stringify(step).includes("claude_code_oauth_token"));
    expect(withToken.map(step => step.id)).toEqual(["session"]);
    expect(grants(tokenStep(wf, "apply"))).toMatchObject({ "permission-pull-requests": "write", "permission-issues": "write" });
  });

  it("gives apply a full checkout of the target, so it reads the session's commits itself", async () => {
    const wf = (await read("gh-manager.yml")) as Manager;
    const steps = wf.jobs?.apply?.steps ?? [];
    const checkout = steps.find(step => step.with?.path === "target");
    expect(checkout?.with).toMatchObject({ repository: "${{ inputs.target-repository }}", "fetch-depth": 0, "persist-credentials": false });
    const apply = steps.find(step => step.id === "decisions");
    expect(apply?.env?.GH_MANAGER_CHECKOUT).toBe("${{ github.workspace }}/target");
    expect(steps.indexOf(checkout!)).toBeLessThan(steps.indexOf(apply!));
  });

  it("installs a pinned Playwright for screenshots before any credential, and carries the evidence to apply", async () => {
    const raw = await readFile(join(DIR, "gh-manager.yml"), "utf8");
    const wf = load(raw) as Manager;
    expect(wf.on?.workflow_call?.inputs?.["playwright-version"]?.default).toBe("1.63.0");
    const steps = wf.jobs?.session?.steps ?? [];
    const install = steps.find(step => step.name === "Install tooling and move it out of the workspace");
    expect(install?.run).toContain('"playwright@$PLAYWRIGHT_VERSION"');
    expect(install?.run).toContain("playwright install --with-deps chromium");
    // A stalled apt mirror once held this step for the whole job: the browser install is bounded
    // and optional, and the step itself has a ceiling well inside the job's.
    expect(install?.run).toContain("if ! timeout 480 playwright install --with-deps chromium; then");
    expect((install as { "timeout-minutes"?: number } | undefined)?.["timeout-minutes"]).toBe(15);
    expect(JSON.stringify(install?.env ?? {})).not.toContain("secrets.");
    expect(steps.indexOf(install!)).toBeLessThan(steps.findIndex(step => step.id === "session"));
    const upload = steps.find(step => step.name === "Hand the decision to the apply job");
    expect(String(upload?.with?.path)).toContain("${{ runner.temp }}/manager/evidence-${{ matrix.pr }}/");
  });

  it("submits to Fleet only from a scheduled opt-in with bounded inputs and an isolated controller secret", async () => {
    const wf = (await read("gh-manager.yml")) as Manager;
    const call = wf.on?.workflow_call;
    expect(call?.inputs?.["fleet-pilot"]?.default).toBe(false);
    expect(call?.inputs?.["fleet-project"]?.default).toBe("");
    expect(call?.secrets?.fleet_controller_json?.required).toBe(false);
    expect(wf.jobs?.fleet?.if).toBe("github.event_name == 'schedule' && !inputs.dry-run && needs.sweep.outputs.fleet-request != ''");
    expect(tokenStep(wf, "fleet")).toBeUndefined();
    const fleet = wf.jobs?.fleet?.steps ?? [];
    const triage = fleet.find(step => step.id === "triage");
    const binding = {
      TARGET: "${{ inputs.target-repository }}",
      GH_MANAGER_FLEET_PILOT: "${{ inputs.fleet-pilot }}",
      GH_MANAGER_FLEET_PROJECT: "${{ inputs.fleet-project }}",
      GH_MANAGER_FLEET_OWNER_ID: "${{ inputs.fleet-owner-id }}",
      GH_MANAGER_FLEET_PR: "${{ inputs.fleet-pilot-pr }}",
    };
    expect(triage?.env).toEqual({
      ...binding,
      GH_MANAGER_FLEET_REQUEST: "${{ needs.sweep.outputs.fleet-request }}",
      FLEET_CONTROLLER_JSON: "${{ secrets.fleet_controller_json }}",
    });
    expect(triage?.run).toContain('mktemp "$RUNNER_TEMP/manager-fleet-controller.XXXXXXXX"');
    expect(triage?.run).toContain("unset FLEET_CONTROLLER_JSON");
    expect(triage?.run).toContain("timeout --kill-after=5s 840s node tooling/.github/actions/gh-manager/fleet-controller.mjs");
    for (const job of ["sweep", "session", "apply"]) expect(JSON.stringify(wf.jobs?.[job])).not.toContain("fleet_controller_json");
    const apply = wf.jobs?.apply?.steps?.find(step => step.id === "decisions");
    expect(wf.jobs?.sweep?.steps?.find(step => step.id === "sweep")?.env).toMatchObject(binding);
    expect(apply?.env).toMatchObject(binding);
    expect(apply?.env?.SESSIONS).toBe("${{ needs.sweep.outputs.apply-sessions }}");
    expect(apply?.env?.GH_MANAGER_FLEET_RESULT).toBe("${{ github.workspace }}/manager/fleet/manager-fleet-result.json");
    expect(fleet.find(step => step.id === "upload")?.with?.name).toBe("fleet-triage-${{ needs.sweep.outputs.artifact-target }}");
    expect(wf.jobs?.apply?.steps?.find(step => step.name === "Read the verified Fleet result")?.with?.name)
      .toBe("fleet-triage-${{ needs.sweep.outputs.artifact-target }}");
  });

  it("applies on a separate runner, after the sessions, even when one failed", async () => {
    const wf = (await read("gh-manager.yml")) as Manager;
    expect(wf.jobs?.apply?.needs).toEqual(["sweep", "session", "fleet"]);
    expect(wf.jobs?.apply?.if).toContain("always()");
    expect(wf.jobs?.session?.strategy).toMatchObject({ "fail-fast": false, "max-parallel": 2 });
    const session = wf.jobs?.session?.steps?.find(step => step.id === "session");
    expect(session?.run).toContain("--print");
    expect(session?.run).not.toContain("gh-manager apply");
  });

  it("reserves repair through sweep and hands apply the trusted controller's exact proof", async () => {
    const wf = (await read("gh-manager.yml")) as Manager;
    expect(wf.on?.workflow_call?.inputs?.["fleet-repair"]?.default).toBe(false);
    const controller = wf.jobs?.["fleet-repair"];
    const writer = wf.jobs?.["fleet-repair-apply"];
    expect(controller?.needs).toBe("sweep");
    expect(controller?.if).toBe("github.event_name == 'schedule' && inputs.fleet-repair && !inputs.dry-run && needs.sweep.outputs.fleet-repair-reserved == 'true'");
    expect(writer?.needs).toEqual(["sweep", "fleet-repair"]);
    expect(writer?.if).toBe("github.event_name == 'schedule' && inputs.fleet-repair && !inputs.dry-run && github.run_attempt == '1' && needs.fleet-repair.result == 'success' && needs.fleet-repair.outputs.proof-id != '' && needs.fleet-repair.outputs.proof-digest != ''");
    expect(Object.values(grants(tokenStep(wf, "fleet-repair")))).toEqual(["read", "read", "read", "read", "read"]);
    expect(JSON.stringify(controller)).not.toContain("REPAIR_WRITE_TOKEN");
    expect(grants(writer?.steps?.find(step => step.id === "write-token"))).toEqual({
      "permission-contents": "write", "permission-pull-requests": "read", "permission-issues": "read",
      "permission-checks": "read", "permission-statuses": "read",
    });
    expect(controller?.steps?.find(step => step.id === "request")?.env).toMatchObject({
      REPAIR_ARTIFACT_ID: "${{ needs.sweep.outputs.sweep-id }}",
      REPAIR_ARTIFACT_DIGEST: "${{ needs.sweep.outputs.sweep-digest }}",
    });
    const proofName = "${{ format('fleet-repair-{0}-{1}-{2}', github.run_id, github.run_attempt, needs.sweep.outputs.artifact-target) }}";
    expect(controller?.steps?.find(step => step.id === "upload")?.with).toMatchObject({
      name: proofName, path: "${{ runner.temp }}/proof.json", "retention-days": 3,
    });
    expect(writer?.steps?.find(step => step.id === "apply")?.env).toMatchObject({
      REPAIR_ARTIFACT_ID: "${{ needs.fleet-repair.outputs.proof-id }}",
      REPAIR_ARTIFACT_DIGEST: "${{ needs.fleet-repair.outputs.proof-digest }}",
      REPAIR_ARTIFACT_NAME: proofName,
      REPAIR_WRITE_TOKEN: "${{ steps.write-token.outputs.token }}",
    });
    for (const job of ["sweep", "session", "fleet", "apply"]) {
      expect(JSON.stringify(wf.jobs?.[job])).not.toMatch(/fleet_repair_(actions_read_token|controller_json)/);
    }
  });

  it("never interpolates an expression into a shell script", async () => {
    const wf = (await read("gh-manager.yml")) as Manager;
    for (const [name, job] of Object.entries(wf.jobs ?? {})) {
      for (const step of job.steps ?? []) expect(step.run ?? "", `${name}: ${step.name}`).not.toContain("${{");
    }
  });
});

describe("pr-check.yml and the GitHub Manager label", () => {
  it("reads who applied manager-reviewed from the issue events, and tolerates a failed read", async () => {
    const raw = await readFile(join(DIR, "pr-check.yml"), "utf8");
    expect(raw).toContain('select(.event == "labeled" and .label.name == "manager-reviewed") | .actor.login');
    expect(raw).toContain("manager_label_actor: (if $actor == \"\" then null else $actor end)");
    expect(raw).toMatch(/\| tail -n 1 \|\| true\)"/);
  });

  it("takes the cleared head only from a comment the App wrote", async () => {
    const raw = await readFile(join(DIR, "pr-check.yml"), "utf8");
    expect(raw).toContain('select(.user.login == "morpheus-gh-manager[bot]") | .body // ""');
    expect(raw).toContain("manager_clearance: (if ($clearance | length) == 0 then null else $clearance end)");
    // A failed read of the comments leaves no clearance, which the check refuses.
    expect(raw).toContain("|| echo '[]' > \"$RUNNER_TEMP/comments.json\"");
  });
});

/**
 * cpheinrich/morpheus#393: a consumer pins these reusable workflows to a reviewed commit, so
 * nothing inside them may reach back to a branch. Nested workflows use local paths (which
 * resolve at the called commit); composite actions come from a checkout at the revision the
 * consumer names, because github.job_workflow_sha is empty inside a called workflow's steps.
 */
describe("shared workflows do not float under a consumer's pin", () => {
  it("never references this repository by branch from inside a reusable workflow", async () => {
    const files = (await readdir(DIR)).filter((f) => f.endsWith(".yml"));
    for (const file of files) {
      const text = await readFile(join(DIR, file), "utf8");
      const wf = load(text) as { on?: { workflow_call?: unknown } };
      if (!wf.on || !Object.hasOwn(wf.on, "workflow_call")) continue;
      const code = text.split("\n").filter((line) => !/^\s*#/.test(line)).join("\n");
      expect(code, file).not.toMatch(/cpheinrich\/morpheus\/\.github\/[^\s]+@main/);
    }
  });

  it("checks out its own actions at the caller-named revision before using them by local path", async () => {
    const wf = (await read("ios-ci.yml")) as {
      on?: { workflow_call?: { inputs?: Record<string, { default?: unknown; type?: string }> } };
      jobs?: { test?: { steps?: Array<{ name?: string; uses?: string; if?: string; with?: Record<string, unknown> }> } };
    };
    expect(wf.on?.workflow_call?.inputs?.["actions-ref"]).toMatchObject({ type: "string", default: "main" });
    const steps = wf.jobs?.test?.steps ?? [];
    const checkout = steps.findIndex((s) => s.name === "Check out this workflow's actions");
    expect(checkout).toBeGreaterThanOrEqual(0);
    expect(steps[checkout]).toMatchObject({
      uses: "actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1",
      with: { repository: MORPHEUS_SOURCE, ref: "${{ inputs.actions-ref }}", path: ".morpheus-ci", "persist-credentials": false },
    });
    expect(String(steps[checkout]?.with?.["sparse-checkout"])).toContain(".github/actions");
    expect(String(steps[checkout]?.with?.["sparse-checkout"])).toContain("scripts");
    for (const [name, action] of [["Create isolated test simulator", "ios-simulator"], ["Select changed Swift sources", "swift-changed-files"]]) {
      const index = steps.findIndex((s) => s.name === name);
      expect(index, name).toBeGreaterThan(checkout);
      expect(steps[index]?.uses).toBe(`./.morpheus-ci/.github/actions/${action}`);
    }
  });

  it("lets a release opt its Firebase tests out of per-ref cancellation", async () => {
    const wf = (await read("firebase-tests.yml")) as {
      on?: { workflow_call?: { inputs?: Record<string, { default?: unknown; type?: string }> } };
      jobs?: Record<string, { concurrency?: { group?: string; "cancel-in-progress"?: unknown } }>;
    };
    expect(wf.on?.workflow_call?.inputs?.["concurrency-key"]).toMatchObject({ type: "string", default: "" });
    for (const job of ["emulators", "e2e"]) {
      const concurrency = wf.jobs?.[job]?.concurrency;
      expect(concurrency?.group, job).toBe(`firebase-tests-${job}-\${{ inputs.concurrency-key || github.ref }}`);
      expect(concurrency?.["cancel-in-progress"], job).toBe("${{ inputs.concurrency-key == '' }}");
    }
  });
});

describe("pr-check complexity step", () => {
  type Step = { name?: string; if?: string; run?: string; env?: Record<string, string> };
  const steps = async () =>
    (await read("pr-check.yml") as unknown as { jobs: { conventions: { steps: Step[] } } }).jobs.conventions.steps;
  const complexityStep = async () => {
    const step = (await steps()).find((s) => s.name === "Check function complexity");
    expect(step?.run).toBeDefined();
    return step!;
  };

  it("runs inside the required conventions job, after the conventions check, only when not superseded", async () => {
    const names = (await steps()).map((s) => s.name);
    expect(names.indexOf("Check function complexity")).toBe(names.indexOf("Check PR conventions") + 1);
    const step = await complexityStep();
    expect(step.if).toBe("needs.head.outputs.superseded-by == ''");
    expect(step.run).not.toContain("${{");
    expect(step.env).toMatchObject({ EXPECTED_HEAD: "${{ github.event.pull_request.head.sha }}", BASE_REF: "${{ github.base_ref }}" });
  });

  it("reuses the conventions step's pr-head block verbatim", async () => {
    const block = (run: string) => /^# >>> pr-head$.*?^# <<< pr-head$/ms.exec(run)?.[0];
    const conventions = (await steps()).find((s) => s.name === "Check PR conventions")!.run!;
    expect(block((await complexityStep()).run!)).toBe(block(conventions));
    expect(block(conventions)).toBeDefined();
  });

  /** Runs the step's own script against a stub CLI that exits as told and logs its arguments. */
  async function runStep(complexity: unknown, codes: { install?: number; check?: number }, manifestText?: string) {
    const tmp = await mkdtemp(join(tmpdir(), "pr-complexity-"));
    try {
      const source = join(tmp, "pr-source");
      await mkdir(source);
      const git = (...args: string[]) => execFileAsync("git", args, { cwd: source }).then((r) => r.stdout.trim());
      await git("init", "-q", "-b", "main");
      await git("config", "user.email", "t@example.com");
      await git("config", "user.name", "T");
      await writeFile(join(source, "morpheus.json"), manifestText ?? JSON.stringify(complexity === undefined ? {} : { complexity }));
      await git("add", ".");
      await git("commit", "-qm", "head");
      const head = await git("rev-parse", "HEAD");
      await mkdir(join(tmp, ".morpheus/dist/cli"), { recursive: true });
      await writeFile(join(tmp, ".morpheus/dist/cli/index.js"), [
        "const fs = require('node:fs');",
        "fs.appendFileSync(process.env.STUB_LOG, process.argv.slice(2).join(' ') + '\\n');",
        "process.exit(Number(process.argv[3] === 'install' ? process.env.STUB_INSTALL : process.env.STUB_CHECK));",
      ].join("\n"));
      await writeFile(join(tmp, ".morpheus/package.json"), '{"type":"commonjs"}');
      const log = join(tmp, "calls.log");
      const summary = join(tmp, "summary.md");
      await writeFile(log, "");
      await writeFile(summary, "");
      const run = (await complexityStep()).run!;
      const result = await execFileAsync("bash", ["-c", run], {
        cwd: source,
        env: { ...process.env, EXPECTED_HEAD: head, PR_NUMBER: "7", BASE_REF: "main", STUB_LOG: log, GITHUB_STEP_SUMMARY: summary,
          STUB_INSTALL: String(codes.install ?? 0), STUB_CHECK: String(codes.check ?? 0) },
      }).then((r) => ({ code: 0, stdout: r.stdout }), (e: { code: number; stdout: string }) => ({ code: e.code, stdout: e.stdout }));
      return { ...result, calls: (await readFile(log, "utf8")).trim().split("\n").filter(Boolean), summary: await readFile(summary, "utf8") };
    } finally {
      await rm(tmp, { recursive: true, force: true });
    }
  }

  it("skips a project with no complexity block without installing anything", async () => {
    const out = await runStep(undefined, {});
    expect(out.code).toBe(0);
    expect(out.calls).toEqual([]);
    expect(out.stdout).toContain("not enrolled");
  });

  it("installs, then checks in CI mode against the PR base", async () => {
    const out = await runStep({ mode: "enforce" }, {});
    expect(out.code).toBe(0);
    expect(out.calls).toEqual(["complexity install", "complexity check --ci --base refs/remotes/origin/main"]);
  });

  it("never fails advisory: a blocking finding, a check that could not run, or a failed install all warn", async () => {
    for (const codes of [{ check: 1 }, { check: 2 }, { install: 1 }]) {
      const out = await runStep({ mode: "advisory" }, codes);
      expect(out.code, JSON.stringify(codes)).toBe(0);
      expect(out.stdout).toMatch(/::warning::Function complexity exited [12]; advisory mode/);
      expect(out.summary).toContain("Complexity (advisory): exited");
    }
    // A block without a mode is advisory, the schema default.
    expect((await runStep({}, { check: 1 })).code).toBe(0);
  });

  it("fails enforce on a blocking finding, a check that could not run, and a failed install", async () => {
    for (const codes of [{ check: 1 }, { check: 2 }, { install: 1 }]) {
      const out = await runStep({ mode: "enforce" }, codes);
      expect(out.code, JSON.stringify(codes)).toBe(1);
      expect(out.stdout).toContain("::error::Function complexity failed");
    }
    expect((await runStep({ mode: "enforce" }, { install: 1 })).calls).toEqual(["complexity install"]);
  });

  it("fails closed on a mode that is not exactly advisory, and on a block that is not an object", async () => {
    const invalid = [{ mode: "Enforce" }, { mode: "enforced" }, { mode: 5 }, { mode: "" }, { mode: null }, { mode: false },
      { mode: 0 }, { mode: [] }, { mode: {} }, true, null, "advisory", []];
    for (const block of invalid) {
      const out = await runStep(block, { check: 2 });
      expect(out.code, JSON.stringify(block)).toBe(1);
      expect(out.stdout).toContain("not advisory");
    }
    // A manifest jq cannot read is reported as such and fails; it is never "not enrolled".
    const unreadable = await runStep(undefined, { check: 2 }, "{ not json");
    expect(unreadable.code).toBe(1);
    expect(unreadable.stdout).not.toContain("not enrolled");
    expect(unreadable.stdout).toContain("mode is 'unreadable'");
    // An explicit advisory with some other invalid field still only warns.
    expect((await runStep({ mode: "advisory", ccn: "x" }, { check: 2 })).code).toBe(0);
  });
});
