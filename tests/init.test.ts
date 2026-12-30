import { lstat, mkdtemp, readFile, readdir, rm, symlink, writeFile, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { load } from "js-yaml";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { scaffold } from "../src/init/index.js";
import {
  IOS_NIGHTLY_SECRETS,
  analyticsSchema,
  brandReviewSkill,
  motionDesignExplorationSkill, commentQaSkill,
} from "../src/init/templates.js";
import { EMPTY_ANALYTICS_EVENT_MAP } from "../src/analytics/contract.js";
import ts from "typescript";
import { rules } from "../src/cli/hq.js";
import { BEGIN, renderFirestoreRules } from "../src/hq/rules.js";
import { parseInboxFile } from "../src/inbox/parse.js";
import { parseArtifact } from "../src/pm/parse.js";
import type { Seed } from "../src/init/templates.js";

const SEED: Seed = { name: "Acme Health", prefix: "ACH", kind: "company", owner: "cpheinrich" };

describe("morpheus init", () => {
  let dir: string;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "init-"));
  });
  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  const read = (rel: string) => readFile(join(dir, rel), "utf8");

  it("produces a project that passes the checks Morpheus itself enforces", async () => {
    await scaffold(dir, SEED);

    // The inbox it writes must satisfy the inbox validator, or the first thing
    // a new project does is fail its own CI.
    const inbox = await parseInboxFile(join(dir, "hq/team/cpheinrich.md"));
    expect(inbox.issues).toEqual([]);

    // The product directories must parse, empty though they are.
    for (const kind of ["roadmap", "goals", "requests"] as const) {
      const { issues } = await parseArtifact(join(dir, "hq/product"), kind);
      expect(issues).toEqual([]);
    }
  });

  describe("the iOS nightly caller", () => {
    const workflow = ".github/workflows/ios-nightly-build.yml";

    it("is not written for a repository with no Xcode project", async () => {
      const { written, notes } = await scaffold(dir, SEED);
      expect(written).not.toContain(workflow);
      expect(notes.join("\n")).not.toContain("ios-nightly-build");
    });

    it("is written from the detected project, naming the secrets to add", async () => {
      await mkdir(join(dir, "apps/ios/Acme.xcodeproj"), { recursive: true });
      const { written, notes } = await scaffold(dir, SEED);
      expect(written).toContain(workflow);
      const wf = load(await read(workflow)) as { jobs: Record<string, { with?: Record<string, unknown> }> };
      expect(wf.jobs.release?.with?.project).toBe("Acme.xcodeproj");
      expect(wf.jobs.release?.with?.scheme).toBe("Acme");
      const note = notes.find((n) => n.includes(workflow)) ?? "";
      for (const secret of IOS_NIGHTLY_SECRETS) expect(note).toContain(secret);
    });

    it("picks the same project on every machine when there are two", async () => {
      await mkdir(join(dir, "apps/ios/Zeta.xcodeproj"), { recursive: true });
      await mkdir(join(dir, "apps/ios/Alpha.xcodeproj"), { recursive: true });
      await scaffold(dir, SEED);
      const wf = load(await read(workflow)) as { jobs: Record<string, { with?: Record<string, unknown> }> };
      expect(wf.jobs.release?.with?.project).toBe("Alpha.xcodeproj");
    });

    it("never replaces an authored caller", async () => {
      await mkdir(join(dir, "apps/ios/Acme.xcodeproj"), { recursive: true });
      await mkdir(join(dir, ".github/workflows"), { recursive: true });
      await writeFile(join(dir, workflow), "name: authored\n");
      const { skipped } = await scaffold(dir, SEED);
      expect(skipped).toContain(workflow);
      expect(await read(workflow)).toBe("name: authored\n");
    });
  });

  it("scaffolds default-on local review and a conventions-only metadata workflow", async () => {
    await scaffold(dir, SEED);
    expect(JSON.parse(await read("morpheus.json")).review.required).toBe(true);
    const workflow = load(await read(".github/workflows/review-metadata.yml")) as { on: { pull_request: { types: string[] } }; jobs: Record<string, unknown> };
    expect(workflow.on.pull_request.types).toEqual(["edited", "labeled", "unlabeled"]);
    expect(Object.keys(workflow.jobs)).toEqual(["pr"]);
    // The check reads the live pull request through the job token. A repository
    // whose default token is contents/packages read only answers that with 403
    // unless the caller grants pull-requests: read, and a called workflow can
    // only narrow what its caller grants — so every scaffolded caller must.
    const grant = { contents: "read", "pull-requests": "read" };
    expect((workflow.jobs.pr as { permissions: unknown }).permissions).toEqual(grant);
    const ci = load(await read(".github/workflows/ci.yml")) as { jobs: Record<string, { permissions?: unknown }> };
    expect(ci.jobs.pr?.permissions).toEqual(grant);
    expect(await read(".agent/context-core.md")).toContain("Follow links to corrections");
    const instructions = await read("AGENTS.md");
    expect(instructions).toContain("The authoring agent owns the entire review loop");
    expect(instructions).toContain("must spawn one fresh reviewer subagent/session");
    expect(instructions).toContain("(it only prints a packet)");
    expect(instructions).toContain("name the governing\nrecords in its Suggested context");
    expect(instructions).toContain("without inheriting the author's conversation history");
    expect(instructions).toContain("CI and PR monitors never start this review");
    expect(instructions).toContain("Measure each turn from runner metadata or actual clock readings, never estimates");
    expect(instructions).toContain("timing source, milliseconds and evidence");
    const template = await read(".github/pull_request_template.md");
    expect(template).toContain("review prepare only prints the packet");
    expect(template).toContain("review-record:");
    expect(template).toContain("no explicit hold applies, run gh pr ready <n>");
    expect(template).toContain("prefix the title with [WIP] until the hold clears");
  });

  it("symlinks CLAUDE.md rather than copying AGENTS.md", async () => {
    await scaffold(dir, SEED);
    const stat = await lstat(join(dir, "CLAUDE.md"));

    // A copy would drift, and the drift would be invisible until an agent
    // acted on the stale one.
    expect(stat.isSymbolicLink()).toBe(true);
  });

  it("wires the session-start hook for both providers, and declares the inbox", async () => {
    await scaffold(dir, SEED);

    for (const rel of [".claude/settings.json", ".codex/hooks.json"]) {
      const doc = JSON.parse(await read(rel)) as { hooks: { SessionStart: unknown[] } };
      expect(doc.hooks.SessionStart).toEqual([
        { hooks: [{ type: "command", command: "sh .morpheus/session-start.sh" }] },
      ]);
    }

    expect(await read(".morpheus/bootstrap.sh")).toContain("morpheus:bootstrap:v1");
    expect(await read(".morpheus/bootstrap.sh")).toContain("node dist/cli/index.js self install");
    expect(await read(".morpheus/session-start.sh")).toContain("predates version-independent");
    expect(await read(".morpheus/README.md")).toContain("explicit yes");

    const manifest = JSON.parse(await read("morpheus.json")) as { context: { handle: string } };
    expect(manifest.context.handle).toBe(SEED.owner);

  });

  it("scaffolds the default-on visual-evidence policy and PR guidance", async () => {
    await scaffold(dir, SEED);

    const manifest = JSON.parse(await read("morpheus.json")) as {
      review: { visualEvidence: { enabled: boolean; include: string[] } };
    };
    expect(manifest.review.visualEvidence.enabled).toBe(true);
    expect(manifest.review.visualEvidence.include).toContain("apps/ios/**/*.swift");

    const template = await read(".github/pull_request_template.md");
    expect(template).toContain("## Visual evidence");
    expect(template).toContain("Recording:");
    expect(await read("AGENTS.md")).toContain("Front-end changes must carry visual evidence");
  });

  it("adds the default policy to an established manifest without replacing authored review data", async () => {
    await writeFile(
      join(dir, "morpheus.json"),
      `${JSON.stringify({
        name: "Existing",
        prefix: "EX",
        kind: "company",
        review: { approval: "two-person" },
      }, null, 2)}\n`,
    );

    const result = await scaffold(dir, SEED);
    const manifest = JSON.parse(await read("morpheus.json")) as {
      review: { approval: string; visualEvidence: { enabled: boolean } };
    };

    expect(manifest.review.approval).toBe("two-person");
    expect(manifest.review.visualEvidence.enabled).toBe(true);
    expect(result.written).toContain("morpheus.json (visual evidence policy added)");
  });

  it("enrols a new project in advisory complexity, and never enrols an established manifest", async () => {
    await scaffold(dir, SEED);
    expect((JSON.parse(await read("morpheus.json")) as { complexity: unknown }).complexity).toEqual({ mode: "advisory" });
    const agents = await read("AGENTS.md");
    expect(agents).toContain("and `morpheus complexity install --check`; install whichever is not operational.");
    expect(agents).toContain("**Run `morpheus complexity check` after each changed function family**, inspect it by hand and\nrefactor findings with `morpheus complexity prompt`; report it for review.");
    expect(await read("README.md")).toContain("morpheus complexity install --check");

    const established = await mkdtemp(join(tmpdir(), "init-established-"));
    await writeFile(join(established, "morpheus.json"), `${JSON.stringify({ name: "Existing", prefix: "EX", kind: "company" })}\n`);
    await scaffold(established, SEED);
    expect(JSON.parse(await readFile(join(established, "morpheus.json"), "utf8"))).not.toHaveProperty("complexity");
  });

  it("preserves a repository's explicit visual-evidence opt-out", async () => {
    const reason = "This repository has no rendered user interface.";
    await writeFile(
      join(dir, "morpheus.json"),
      `${JSON.stringify({
        name: "Existing",
        prefix: "EX",
        kind: "internal",
        review: { visualEvidence: { enabled: false, reason } },
      }, null, 2)}\n`,
    );

    const result = await scaffold(dir, SEED);
    const manifest = JSON.parse(await read("morpheus.json")) as {
      review: { visualEvidence: { enabled: boolean; reason: string } };
    };

    expect(manifest.review.visualEvidence).toEqual({ enabled: false, reason });
    expect(result.written).not.toContain("morpheus.json (visual evidence policy added)");
  });

  it("adds the hook to a settings file it did not write", async () => {
    // `put` skips anything already present, which is right for a scaffold and
    // wrong for this file: a repo with settings for permissions would never
    // receive the hook, and would report as fully scaffolded.
    await mkdir(join(dir, ".claude"), { recursive: true });
    await writeFile(
      join(dir, ".claude/settings.json"),
      JSON.stringify({ permissions: { defaultMode: "auto" } }),
    );

    await scaffold(dir, SEED);
    const doc = JSON.parse(await read(".claude/settings.json")) as {
      permissions: unknown;
      hooks: { SessionStart: unknown[] };
    };
    expect(doc.permissions).toEqual({ defaultMode: "auto" });
    expect(doc.hooks.SessionStart).toHaveLength(1);
  });

  describe("pointing back at Morpheus", () => {
    // MO-054. The readers who most need this are the ones nobody can brief: a
    // code review agent starts with no memory by design, and an agent working
    // for a collaborator has never seen Morpheus at all.
    it("writes a README a human can read", async () => {
      await scaffold(dir, SEED);
      const readme = await read("README.md");

      expect(readme).toContain("# Acme Health");
      expect(readme).toContain("Built and managed with Morpheus");
    });

    it("puts the trusted-device graph check in both entry points", async () => {
      await scaffold(dir, SEED);

      for (const file of ["README.md", "AGENTS.md"]) {
        const text = await read(file);
        expect(text, file).toContain("morpheus codebase-memory install --check");
      }
      const agents = await read("AGENTS.md");
      expect(agents).toContain("morpheus self check");
      expect(agents).not.toContain("morpheus self update");
      expect(agents).toContain("Morpheus is stale. Enable automatic");
      expect(agents).toContain("updates after pulls on this device?");
      expect(agents).toContain("morpheus self auto-update enable");
      expect(agents).toContain("Do not infer consent");
      expect(agents).toContain("disposable directory");
      expect(agents).toContain("A worktree needs its own exact-checkout index");
      expect(agents).toContain("never an npm lifecycle script");
    });

    it("links to the public repo from both README.md and AGENTS.md", async () => {
      await scaffold(dir, SEED);

      // Bare repo link, plus the two documents an arriving agent is sent to.
      for (const file of ["README.md", "AGENTS.md"]) {
        const text = await read(file);
        expect(text).toContain("https://github.com/cpheinrich/morpheus");
        expect(text).toContain("/blob/main/architecture.md");
        expect(text).toContain("/blob/main/AGENTS.md");
      }
    });

    it("tells an agent to send Morpheus gaps upstream rather than patch locally", async () => {
      await scaffold(dir, SEED);

      // The whole point: a local workaround fixes one project and hides the
      // defect from every other one.
      for (const file of ["README.md", "AGENTS.md"]) {
        expect(await read(file)).toContain("https://github.com/cpheinrich/morpheus/issues");
      }
    });

    it("puts the callout before the project's own conventions in AGENTS.md", async () => {
      await scaffold(dir, SEED);
      const agents = await read("AGENTS.md");

      // Read-Morpheus-first is only true if it comes first. Below the layout
      // and the claim instructions, an agent has already acted.
      expect(agents.indexOf("managed by Morpheus")).toBeLessThan(agents.indexOf("## Layout"));
    });

    it("carries the test-quality convention into every project", async () => {
      await scaffold(dir, SEED);
      const agents = await read("AGENTS.md");

      // The failure happened in a consumer repository, so fixing only
      // Morpheus's own instructions would leave the active rule unchanged.
      expect(agents).toContain("pin expected behaviour");
      expect(agents).toContain("exercise guards at their boundaries");
      expect(agents).toContain("coverage alone is not evidence of quality");
      expect(agents).toContain("/blob/main/AGENTS.md#what-makes-a-test-count");
    });

    it("requires an independent recovery path before a shared Mac reboot", async () => {
      await scaffold(dir, SEED);
      const agents = (await read("AGENTS.md")).replace(/\s+/g, " ");
      expect(agents).toContain("drain active work and verify a recovery path independent of the Mac");
      expect(agents).toContain("Without a recovery plan, defer the reboot");
      expect(agents).toContain("verify a new boot, remote access and fresh service activity");
    });

    it("tells a contributor to create the roadmap item themselves", async () => {
      await scaffold(dir, SEED);

      // `created` and `baseSha` only mean anything recorded at the moment the
      // problem was hit. A maintainer writing the item afterwards records the
      // wrong repository state and a date days late.
      const agents = await read("AGENTS.md");
      expect(agents).toContain("Create the roadmap item in your pull request");
      expect(agents).toContain("morpheus pm new roadmap");

      // And the two pieces of GitHub behaviour a contributor would hit blind.
      expect(agents).toContain("needs a fork");
      expect(agents).toContain("without secrets");
    });

    it("carries the build-vs-borrow convention into every project", async () => {
      await scaffold(dir, SEED);

      // The convention only changes behaviour if it ships with the project the
      // agent is standing in — a preference stated nowhere fires never. The
      // load-bearing halves: the check happens before building, and the agent
      // proposes rather than silently deciding in either direction.
      const agents = await read("AGENTS.md");
      expect(agents).toContain("Build vs. borrow");
      expect(agents).toContain("make one quick search");
      expect(agents).toContain("Propose, don't decide silently");
      expect(agents).toContain("Prefer lightweight");
    });

    it("routes conversational requests and external actions through the governed lifecycle", async () => {
      await scaffold(dir, SEED);
      const agents = await read("AGENTS.md");

      expect(agents).toContain("conversation is intake, not a release path");
      expect(agents).toContain("create or link the roadmap item");
      expect(agents).toContain("one-shot CLI command");
      expect(agents).toContain("verification probe and expected result");
      expect(agents).toContain("proves delivery, not acceptance");
      expect(agents).toContain("morpheus-enterprises/morpheus-workflows/.github/workflows/release-preflight.yml@main");
      expect(agents).toContain("check out its `sha` output");
      expect(agents).toContain("until a second project needs the same one");
    });

    it("keeps a README the project already wrote", async () => {
      const mine = "# The real readme\n";
      await writeFile(join(dir, "README.md"), mine);

      const { written, skipped } = await scaffold(dir, SEED);

      expect(skipped).toContain("README.md");
      expect(written).not.toContain("README.md");
      expect(await read("README.md")).toBe(mine);
    });
  });

  describe("folder documentation", () => {
    // A folder gets a README when an agent could plausibly do the wrong thing
    // without it. The previous scaffold wrote "Nothing here yet." into every
    // directory, which looks documented and says less than the folder name.
    it("writes a README that says something, for folders that earn one", async () => {
      await scaffold(dir, SEED);

      for (const [d, must] of [
        ["hq/team", "GitHub handle"],
        ["hq/marketing", "hq/brand"],
        ["hq/marketing/seo", "Google Search Console"],
        ["hq/marketing/instagram", "Recommendation eligibility"],
        ["hq/marketing/linkedin", "professional insight"],
        ["hq/marketing/x", "real-time conversation"],
        ["hq/marketing/reddit", "community-participation"],
        ["qa", "verifier rung 3"],
        ["qa/acceptance", "before"],
        ["infra", "morpheus hq rules"],
      ] as const) {
        const text = await read(`${d}/README.md`);
        expect(text, d).toContain(must);
        expect(text, d).not.toContain("Nothing here yet");
      }
    });

    it("points at the specification instead of restating it", async () => {
      await scaffold(dir, SEED);

      // Depth lives in one place; the README buys locality, not a second copy.
      for (const d of ["qa", "infra", "hq/team", "hq/marketing/seo"]) {
        expect(await read(`${d}/README.md`), d).toContain("architecture.md");
      }
    });

    it("makes Search Console setup browser-first and names the fallback", async () => {
      await scaffold(dir, SEED);
      const seo = await read("hq/marketing/seo/README.md");

      expect(seo).toContain("try to complete Search Console setup yourself");
      expect(seo).toContain("prompt the user immediately for the smallest missing prerequisite");
      expect(seo).toContain("do not ask for passwords or verification codes in chat");
      expect(seo).toContain("not evidence that Google indexed it");
    });

    it("scaffolds project-owned marketing initialization briefs", async () => {
      await scaffold(dir, SEED);

      const analytics = await read("hq/marketing/analytics.md");
      expect(analytics).toContain("morpheus:template marketing-analytics");
      expect(analytics).toContain("Event contract first");
      expect(analytics).toContain("PostHog initialization");
      expect(analytics).toContain("not evidence that analytics is installed");

      const strategy = await read("hq/marketing/seo/strategy.md");
      expect(strategy).toContain("morpheus:template marketing-seo");
      expect(strategy).toContain("OpenSEO");
      expect(strategy).toContain("AppTweak");
      expect(strategy).toContain("never substitute website-search data for ASO");

      const launch = await read("hq/marketing/launch-plan.md");
      expect(launch).toContain("Website launch plan");
      expect(launch).toContain("App launch plan — placeholder");
      expect(launch).toContain("does not authorize publishing");
      expect(launch).toContain("AppTweak");
    });

    it("scaffolds a virtual CMO and project-owned social channel records", async () => {
      await scaffold(dir, SEED);

      const marketing = await read("hq/marketing/README.md");
      expect(marketing).toContain("virtual AI CMO");
      expect(marketing).toContain("GEO/AI visibility");
      expect(marketing).toContain("default to research, drafting, validation, or dry-run mode");

      const instagram = await read("hq/marketing/instagram/README.md");
      expect(instagram).toContain("| Username | — |");
      expect(instagram).toContain("non-follower reach");

      const linkedin = await read("hq/marketing/linkedin/README.md");
      expect(linkedin).toContain("| Page username | — |");
      expect(linkedin).toContain("Page analytics");

      const x = await read("hq/marketing/x/README.md");
      expect(x).toContain("| @handle | — |");
      expect(x).toContain("conversational");

      const reddit = await read("hq/marketing/reddit/README.md");
      expect(reddit).toContain("| u/username | — |");
      expect(reddit).toContain("community's rules");
      expect(reddit).toContain("must never auto-post");
    });

    it("preserves established marketing records while adding missing briefs", async () => {
      await mkdir(join(dir, "hq/marketing/seo"), { recursive: true });
      await writeFile(join(dir, "hq/marketing/seo/strategy.md"), "# Real strategy\n");
      await mkdir(join(dir, "hq/marketing/reddit"), { recursive: true });
      await writeFile(join(dir, "hq/marketing/reddit/README.md"), "# Real community plan\n");

      const result = await scaffold(dir, SEED);

      expect(await read("hq/marketing/seo/strategy.md")).toBe("# Real strategy\n");
      expect(await read("hq/marketing/reddit/README.md")).toBe("# Real community plan\n");
      expect(result.skipped).toContain("hq/marketing/seo/strategy.md");
      expect(result.skipped).not.toContain("hq/marketing/reddit/README.md");
      expect(await read("hq/marketing/instagram/README.md")).toContain("# Instagram");
      expect(await read("hq/marketing/analytics.md")).toContain("Analytics initialization");
      expect(await read("hq/marketing/launch-plan.md")).toContain("Website launch plan");
    });

    it("scaffolds qa/ and infra/, which the spec described and no project had", async () => {
      await scaffold(dir, SEED);

      expect(await read("qa/acceptance/README.md")).toContain("acceptance");
      expect(await read("infra/README.md")).toContain("firestore.rules");
    });

    it("starts company projects with the deployed rules file already current", async () => {
      await scaffold(dir, SEED);

      const path = "infra/firebase/firestore.rules";
      expect(await read(path)).toContain("morpheus:begin roles");
      expect(await rules(dir, true, path)).toBe(0);
      expect(JSON.parse(await read("firebase.json"))).toEqual({ firestore: { rules: path } });
      const notes = (await scaffold(dir, SEED)).notes.join("\n");
      expect(notes).not.toContain("Created the deployed rules file");

      const ci = load(await read(".github/workflows/ci.yml")) as {
        jobs?: Record<string, { with?: Record<string, unknown> }>;
      };
      expect(ci.jobs?.pm?.with?.["hq-rules-path"]).toBe(path);
    });

    it("warns that a fresh canonical gate and deploy config become active together", async () => {
      const result = await scaffold(dir, SEED);

      const notes = result.notes.join("\n");
      expect(notes).toContain("deny-by-default starter policy");
      expect(notes).toContain("also created firebase.json");
      expect(notes).toContain("next Firebase deploy will use this file");
    });

    it("does not add a second rules file to an established root-layout project", async () => {
      await writeFile(join(dir, "firestore.rules"), "the deployed legacy gate\n", "utf8");

      const result = await scaffold(dir, SEED);

      await expect(read("infra/firebase/firestore.rules")).rejects.toMatchObject({ code: "ENOENT" });
      expect(result.skipped).toContain(
        "infra/firebase/firestore.rules (root firestore.rules already exists)",
      );
      expect(result.notes.join("\n")).toContain("did not create a second rules file");
      const infraReadme = await read("infra/README.md");
      expect(infraReadme).toContain("the rules file firebase.json deploys");
      expect(infraReadme).not.toContain("--rules-path infra/firebase/firestore.rules");
      const ci = load(await read(".github/workflows/ci.yml")) as {
        jobs?: Record<string, { with?: Record<string, unknown> }>;
      };
      expect(ci.jobs?.pm?.with?.["hq-rules-path"]).toBeUndefined();
    });

    it("explains how to wire a newly added gate when existing CI is preserved", async () => {
      const existingCi = "name: Mine\n";
      await mkdir(join(dir, ".github/workflows"), { recursive: true });
      await writeFile(join(dir, ".github/workflows/ci.yml"), existingCi, "utf8");

      const result = await scaffold(dir, SEED);

      expect(await read(".github/workflows/ci.yml")).toBe(existingCi);
      expect(await read("infra/firebase/firestore.rules")).toContain("morpheus:begin roles");
      const note = result.notes.join("\n");
      expect(note).toContain("existing .github/workflows/ci.yml does not check that path");
      expect(note).toContain("hq-rules-path: infra/firebase/firestore.rules");

      const second = await scaffold(dir, SEED);
      expect(second.notes.join("\n")).toContain(
        "existing .github/workflows/ci.yml does not check that path",
      );
    });

    it("uses the deployed path when firebase.json already owns it", async () => {
      await writeFile(
        join(dir, "firebase.json"),
        JSON.stringify({ firestore: { rules: "firebase/firestore.rules" } }),
        "utf8",
      );

      const result = await scaffold(dir, SEED);

      await expect(read("infra/firebase/firestore.rules")).rejects.toMatchObject({ code: "ENOENT" });
      expect(await read("firebase/firestore.rules")).toContain("morpheus:begin roles");
      const ci = load(await read(".github/workflows/ci.yml")) as {
        jobs?: Record<string, { with?: Record<string, unknown> }>;
      };
      expect(ci.jobs?.pm?.with?.["hq-rules-path"]).toBe("firebase/firestore.rules");
      expect(result.notes.join("\n")).toContain("deny-by-default starter policy");
    });

    it("leaves CI off for an existing configured rules file without markers", async () => {
      await writeFile(
        join(dir, "firebase.json"),
        JSON.stringify({ firestore: { rules: "firestore.rules" } }),
        "utf8",
      );
      await writeFile(join(dir, "firestore.rules"), "rules_version = '2';\n", "utf8");

      const result = await scaffold(dir, SEED);

      const ci = load(await read(".github/workflows/ci.yml")) as {
        jobs?: Record<string, { with?: Record<string, unknown> }>;
      };
      expect(ci.jobs?.pm?.with?.["hq-rules-path"]).toBeUndefined();
      expect(await read("firestore.rules")).toBe("rules_version = '2';\n");
      expect(result.notes.join("\n")).toContain("morpheus hq rules --print");
    });

    it("treats a begin-only marker as incomplete and leaves CI off", async () => {
      await writeFile(
        join(dir, "firebase.json"),
        JSON.stringify({ firestore: { rules: "firestore.rules" } }),
        "utf8",
      );
      await writeFile(join(dir, "firestore.rules"), `${BEGIN}\ntruncated\n`, "utf8");

      const result = await scaffold(dir, SEED);
      const ci = load(await read(".github/workflows/ci.yml")) as {
        jobs?: Record<string, { with?: Record<string, unknown> }>;
      };

      expect(ci.jobs?.pm?.with?.["hq-rules-path"]).toBeUndefined();
      expect(result.notes.join("\n")).toContain("no complete generated role marker block");
    });

    it("wires a complete stale block and reports the refresh before the first PR", async () => {
      await writeFile(
        join(dir, "firebase.json"),
        JSON.stringify({ firestore: { rules: "firestore.rules" } }),
        "utf8",
      );
      const stale = renderFirestoreRules().replace("role() == 'admin';", "role() == 'owner';");
      await writeFile(join(dir, "firestore.rules"), stale, "utf8");

      const result = await scaffold(dir, SEED);
      const ci = load(await read(".github/workflows/ci.yml")) as {
        jobs?: Record<string, { with?: Record<string, unknown> }>;
      };

      expect(ci.jobs?.pm?.with?.["hq-rules-path"]).toBe("firestore.rules");
      expect(result.notes.join("\n")).toContain(
        "morpheus hq rules --rules-path firestore.rules",
      );
      expect(await read("firestore.rules")).toBe(stale);
    });

    it("leaves a pre-existing unmarked canonical gate unwired", async () => {
      await mkdir(join(dir, "infra/firebase"), { recursive: true });
      await writeFile(
        join(dir, "infra/firebase/firestore.rules"),
        "rules_version = '2';\n",
        "utf8",
      );

      const result = await scaffold(dir, SEED);
      const ci = load(await read(".github/workflows/ci.yml")) as {
        jobs?: Record<string, { with?: Record<string, unknown> }>;
      };

      expect(ci.jobs?.pm?.with?.["hq-rules-path"]).toBeUndefined();
      expect(result.notes.join("\n")).toContain("morpheus hq rules --print");
    });

    it("wires a pre-existing stale canonical gate and reports its refresh", async () => {
      await mkdir(join(dir, "infra/firebase"), { recursive: true });
      const stale = renderFirestoreRules().replace("role() == 'admin';", "role() == 'owner';");
      await writeFile(join(dir, "infra/firebase/firestore.rules"), stale, "utf8");

      const result = await scaffold(dir, SEED);
      const ci = load(await read(".github/workflows/ci.yml")) as {
        jobs?: Record<string, { with?: Record<string, unknown> }>;
      };

      expect(ci.jobs?.pm?.with?.["hq-rules-path"]).toBe("infra/firebase/firestore.rules");
      expect(result.notes.join("\n")).toContain(
        "morpheus hq rules --rules-path infra/firebase/firestore.rules",
      );
      expect(await read("infra/firebase/firestore.rules")).toBe(stale);
    });

    it("distinguishes malformed Firebase config from an ambiguous rules shape", async () => {
      for (const [name, config, message] of [
        ["malformed", "{\"firestore\":", "could not be parsed"],
        ["ambiguous", JSON.stringify({ firestore: [{ rules: "a.rules" }] }), "does not name one"],
      ] as const) {
        const root = join(dir, name);
        await mkdir(root, { recursive: true });
        await writeFile(join(root, "firebase.json"), config, "utf8");

        const result = await scaffold(root, SEED);
        expect(result.notes.join("\n")).toContain(message);
        await expect(readFile(join(root, "infra/firebase/firestore.rules"), "utf8")).rejects.toMatchObject({
          code: "ENOENT",
        });
      }
    });

    it("does not treat an unreadable Firebase config as absent", async () => {
      await mkdir(join(dir, "firebase.json"));

      const result = await scaffold(dir, SEED);

      const notes = result.notes.join("\n");
      expect(notes).toContain("firebase.json could not be read");
      expect(notes).toContain("Left the Firestore gate alone");
      expect(notes).toContain("fix or confirm the configuration");
      await expect(read("infra/firebase/firestore.rules")).rejects.toMatchObject({ code: "ENOENT" });
      const ci = load(await read(".github/workflows/ci.yml")) as {
        jobs?: Record<string, { with?: Record<string, unknown> }>;
      };
      expect(ci.jobs?.pm?.with?.["hq-rules-path"]).toBeUndefined();
    });

    it("reports an unreadable preserved CI file instead of dropping wiring guidance", async () => {
      await mkdir(join(dir, ".github/workflows/ci.yml"), { recursive: true });

      const result = await scaffold(dir, SEED);

      const notes = result.notes.join("\n");
      expect(notes).toContain("Could not read the existing .github/workflows/ci.yml");
      expect(notes).toContain("wire hq-rules-path to infra/firebase/firestore.rules");
    });

    /**
     * The directory exists from the start rather than on first use, because
     * the gate lives in it: `redacted: true` is a claim, `team validate`
     * refuses a note without it, and a gate you only meet after hand-creating
     * the folder is one you meet *after* the first transcript is committed.
     *
     * Migrated repos had this and scaffolded ones did not, which was the wrong
     * way round — a fresh project got less than a retrofitted one.
     */
    it("scaffolds meeting-notes with its redaction and delivery gates stated up front", async () => {
      await scaffold(dir, SEED);
      const text = await read("hq/team/meeting-notes/README.md");

      expect(text).toContain("never a transcript");
      expect(text).toContain("redacted: true");
      expect(text).toContain("isolated pull request");
      expect(text).toContain("follow-up interpretation belong in separate pull requests");
      expect(text).toContain("backfills their ids into the note's `roadmap:` field as bookkeeping");
      expect(text).toContain("note_format: priority-first-v1");
      expect(text).toContain("## Executive summary");
      expect(text).toContain("## Key decisions");
      expect(text).toContain("## Key action items");
      // A pointer, not a copy — one document about what may be published, so
      // there is nothing to drift.
      expect(text).toContain("blob/main/hq/team/meeting-notes/README.md");
    });

    it("starts user-facing projects with a usable visual brand workflow", async () => {
      const { written } = await scaffold(dir, SEED);

      expect(await read("hq/brand/README.md")).toContain("The workflow");
      expect(await read("hq/brand/brand-vibes.md")).toContain("What are some adjectives you would use to describe the brand?");
      expect(await read("hq/brand/moodboard/README.md")).toContain("intentionally ignored by Git");
      expect(await read("hq/brand/research/README.md")).toContain("Brand concept review");
      expect(await read("hq/brand/research/assets/README.md")).toContain("Local concept media");
      expect(written).toContain("hq/brand/moodboard/README.md");
      expect(written).toContain("hq/brand/research/assets/README.md");
      await expect(read("hq/brand/.gitkeep")).rejects.toMatchObject({ code: "ENOENT" });
    });
  });

  it("makes visual-first brand review discoverable in every public project", async () => {
    await scaffold(dir, SEED);

    expect(await read(".claude/skills/brand-review/SKILL.md")).toBe(brandReviewSkill());
  });

  it("scaffolds the repository's motion-design skill without content drift", async () => {
    await scaffold(dir, SEED);
    const repositorySkill = await readFile(
      join(
        import.meta.dirname,
        "..",
        ".agents/skills/motion-design-exploration/SKILL.md",
      ),
      "utf8",
    );

    expect(motionDesignExplorationSkill()).toBe(repositorySkill);
    expect(await read(".agents/skills/motion-design-exploration/SKILL.md")).toBe(
      repositorySkill,
    );
  });

  it("scaffolds the comment-QA skill for Codex, Grok and Claude from one template", async () => {
    await scaffold(dir, SEED);
    expect(await read(".agents/skills/comment-qa/SKILL.md")).toBe(commentQaSkill());
    expect(await read(".claude/skills/comment-qa/SKILL.md")).toBe(commentQaSkill());
  });

  it("gives every directory a tracked file, since git drops empty ones", async () => {
    await scaffold(dir, SEED);

    for (const d of ["hq/product/roadmap", "hq/product/goals", ".agent/worklog", ".agent/inbox-archive"]) {
      expect((await readdir(join(dir, d))).length).toBeGreaterThan(0);
    }
  });

  it("writes a static roadmap README and current low-churn indexes", async () => {
    await scaffold(dir, SEED);
    const roadmap = await read("hq/product/roadmap/README.md");
    const requests = await read("hq/product/requests/README.md");

    expect(roadmap).toContain("deliberately static");
    expect(roadmap).toContain("`/hq` roadmap view");
    expect(roadmap).not.toContain("<!-- morpheus:begin -->");
    expect(roadmap).not.toContain("<!-- morpheus:end -->");

    // The generator writes a placeholder between the markers even for an
    // empty request set, so bare markers would already be stale.
    expect(requests).toContain("<!-- morpheus:begin -->");
    expect(requests).toContain("_Nothing here yet._");
  });

  it("passes pm index --check immediately after scaffolding", async () => {
    await scaffold(dir, SEED);
    const productDir = join(dir, "hq/product");
    const { index } = await import("../src/cli/pm.js");

    expect(await index(productDir, true)).toBe(0);
  });

  it("carries the project's own prefix into the instructions", async () => {
    await scaffold(dir, SEED);

    expect(await read("AGENTS.md")).toContain("morpheus pm claim ACH-001");
    expect(await read(".agent/decisions.md")).toContain("ACH-");
  });

  it("writes no TODO placeholders", async () => {
    await scaffold(dir, SEED);
    const walk = async (d: string): Promise<string[]> => {
      const out: string[] = [];
      for (const e of await readdir(d, { withFileTypes: true })) {
        const p = join(d, e.name);
        if (e.isDirectory()) out.push(...(await walk(p)));
        else if (e.isFile() && e.name.endsWith(".md")) out.push(await readFile(p, "utf8"));
      }
      return out;
    };

    // A file full of placeholders looks answered and is not.
    for (const text of await walk(dir)) expect(text).not.toMatch(/\bTODO\b/);
  });

  describe("run against a repository that already exists", () => {
    it("never overwrites, and reports what it left alone", async () => {
      const mine = "# My own instructions\n";
      await writeFile(join(dir, "AGENTS.md"), mine);

      const { written, skipped } = await scaffold(dir, SEED);

      expect(skipped).toContain("AGENTS.md");
      expect(written).not.toContain("AGENTS.md");
      expect(await read("AGENTS.md")).toBe(mine);
    });

    it("keeps an authored brand scratchpad while filling in the missing starter files", async () => {
      const brief = "We need a lucid, diagram-led system with a warm paper ground.\n";
      await mkdir(join(dir, "hq/brand"), { recursive: true });
      await writeFile(join(dir, "hq/brand/brand-vibes.md"), brief);

      const { skipped } = await scaffold(dir, SEED);

      expect(await read("hq/brand/brand-vibes.md")).toBe(brief);
      expect(skipped).toContain("hq/brand/brand-vibes.md");
      expect(await read("hq/brand/moodboard/README.md")).toContain("visual-inspiration");
      expect(await read("hq/brand/README.md")).toContain("morpheus init");
    });

    it("never overwrites an existing analytics contract", async () => {
      const mine = "export type AnalyticsEvents = { mine: true };\n";
      await mkdir(join(dir, "packages/shared/schema"), { recursive: true });
      await writeFile(join(dir, "packages/shared/schema/analytics.ts"), mine);

      const { written, skipped } = await scaffold(dir, SEED);

      expect(skipped).toContain("packages/shared/schema/analytics.ts");
      expect(written).not.toContain("packages/shared/schema/analytics.ts");
      expect(await read("packages/shared/schema/analytics.ts")).toBe(mine);
    });

    it("does not create a competing contract beside a differently named analytics schema", async () => {
      const mine = "export type ProjectAnalyticsEvents = { mine: true };\n";
      await mkdir(join(dir, "packages/shared/schema"), { recursive: true });
      await writeFile(join(dir, "packages/shared/schema/analytics.schema.ts"), mine);

      const { written, skipped, notes } = await scaffold(dir, SEED);

      expect(skipped).toContain("packages/shared/schema/analytics.schema.ts");
      expect(written).not.toContain("packages/shared/schema/analytics.ts");
      await expect(read("packages/shared/schema/analytics.ts")).rejects.toMatchObject({
        code: "ENOENT",
      });
      expect(await read("packages/shared/schema/analytics.schema.ts")).toBe(mine);
      expect(notes.join(" ")).toContain("Kept the existing analytics contract");
    });

    it("does not mistake an analytics test file for the canonical contract", async () => {
      await mkdir(join(dir, "packages/shared/schema"), { recursive: true });
      await writeFile(
        join(dir, "packages/shared/schema/analytics.test.ts"),
        "export type ProjectAnalyticsEvents = { fixture: true };\n",
      );

      const { written } = await scaffold(dir, SEED);

      expect(written).toContain("packages/shared/schema/analytics.ts");
      expect(await read("packages/shared/schema/analytics.ts")).toContain(
        "DefineAnalyticsEvents",
      );
    });

    it("does not write a competing contract when a schema candidate is unreadable", async () => {
      await mkdir(join(dir, "packages/shared/schema"), { recursive: true });
      await symlink("missing.ts", join(dir, "packages/shared/schema/analytics.schema.ts"));

      const { written, notes } = await scaffold(dir, SEED);

      expect(written).not.toContain("packages/shared/schema/analytics.ts");
      expect(notes.join(" ")).toContain("no analytics contract was written");
    });

    it("recognizes a barrel re-export of the canonical event map", async () => {
      await mkdir(join(dir, "packages/shared/schema"), { recursive: true });
      await writeFile(
        join(dir, "packages/shared/schema/analytics.ts"),
        'export { type ProjectAnalyticsEvents } from "./events.js";\n',
      );

      const { written, notes } = await scaffold(dir, SEED);

      expect(written).not.toContain("packages/shared/schema/analytics.ts");
      expect(notes.join(" ")).toContain("Kept the existing analytics contract");
    });

    it("is idempotent — a second run writes nothing", async () => {
      await scaffold(dir, SEED);
      const { written } = await scaffold(dir, SEED);

      expect(written).toEqual([]);
    });

    it("appends to an existing .gitignore instead of replacing it", async () => {
      await writeFile(join(dir, ".gitignore"), "node_modules\ndist\n");
      await scaffold(dir, SEED);
      const ignore = await read(".gitignore");

      expect(ignore).toContain("node_modules");
      expect(ignore).toContain("# Morpheus");
      expect(ignore).toContain(".obsidian/");
    });

    it("upgrades an older Morpheus ignore block with local brand-exploration boundaries", async () => {
      await writeFile(join(dir, ".gitignore"), "# Morpheus\nlocal/\n");

      const { written } = await scaffold(dir, SEED);
      const ignore = await read(".gitignore");

      expect(written).toContain(".gitignore (brand exploration input appended)");
      expect(ignore).toContain("hq/brand/moodboard/*");
      expect(ignore).toContain("!hq/brand/moodboard/README.md");
      expect(ignore).toContain("hq/brand/research/assets/*");
      expect(ignore).toContain("!hq/brand/research/assets/README.md");
    });

    it("keeps raw inputs and heavyweight concept media local without ignoring selected design assets", async () => {
      await scaffold(dir, SEED);
      const ignore = await read(".gitignore");

      // A blanket *.png would hide selected assets such as logos and social
      // cards, while raw moodboard reference media should not inflate Git.
      expect(ignore).not.toMatch(/^\*\.png$/m);
      expect(ignore).toContain("/*.png");
      expect(ignore).toContain("hq/brand/moodboard/*");
      expect(ignore).toContain("!hq/brand/moodboard/README.md");
      expect(ignore).toContain("hq/brand/research/assets/*");
      expect(ignore).toContain("!hq/brand/research/assets/README.md");
    });

    it("does not append to .gitignore twice", async () => {
      await scaffold(dir, SEED);
      await scaffold(dir, SEED);
      const ignore = await read(".gitignore");

      expect(ignore.match(/# Morpheus/g)).toHaveLength(1);
    });

    it("keeps a hand-written inbox for someone else", async () => {
      await mkdir(join(dir, "hq/team"), { recursive: true });
      await writeFile(join(dir, "hq/team/someone-else.md"), "theirs\n");
      await scaffold(dir, SEED);

      expect(await read("hq/team/someone-else.md")).toBe("theirs\n");
      expect(await read("hq/team/cpheinrich.md")).toContain("owner: cpheinrich");
    });
  });

  describe("CI is matched to what the project is", () => {
    it("omits the Node job when there is no pnpm lockfile", async () => {
      await scaffold(dir, SEED);
      const ci = await read(".github/workflows/ci.yml");

      // node-ci runs `pnpm install --frozen-lockfile`. Wiring it into a static
      // site or a Python repo puts CI in the red on the first push.
      expect(ci).not.toContain("node-ci.yml");
      const workflows = "morpheus-enterprises/morpheus-workflows/.github/workflows";
      const jobs = (load(ci) as { jobs: Record<"pm" | "pr", { uses: string }> }).jobs;
      expect(jobs.pm.uses).toBe(`${workflows}/pm-check.yml@main`);
      expect(jobs.pr.uses).toBe(`${workflows}/pr-check.yml@main`);
      const metadata = load(await read(".github/workflows/review-metadata.yml")) as { jobs: Pick<typeof jobs, "pr"> };
      expect(metadata.jobs.pr.uses).toBe(jobs.pr.uses);
    });

    it.each([
      ["pnpm-lock.yaml", "lockfileVersion: '9.0'\n"],
      ["pnpm-workspace.yaml", "packages: []\n"],
    ])("uses the standalone Node job when %s is present", async (file, content) => {
      await writeFile(join(dir, file), content);
      await scaffold(dir, SEED);

      const ci = load(await read(".github/workflows/ci.yml")) as { jobs: { node: unknown } };
      expect(ci.jobs.node).toEqual({
        permissions: { contents: "read" },
        uses: "morpheus-enterprises/morpheus-workflows/.github/workflows/node-ci.yml@main",
      });
    });

    it("says why the Node job is absent rather than leaving it a mystery", async () => {
      const { notes } = await scaffold(dir, SEED);

      expect(notes.join(" ")).toMatch(/No pnpm lockfile/);
    });
  });

  describe("kind", () => {
    it("does not give an internal tool a brand or a finance directory", async () => {
      await scaffold(dir, { ...SEED, kind: "internal" });
      const hq = await readdir(join(dir, "hq"));

      expect(hq).not.toContain("brand");
      expect(hq).not.toContain("finance");
      expect(hq).toContain("product");
      expect(await read(".agents/skills/motion-design-exploration/SKILL.md")).toBe(
        motionDesignExplorationSkill(),
      );
    });

    it("gives a company the full set", async () => {
      await scaffold(dir, SEED);
      const hq = await readdir(join(dir, "hq"));

      for (const d of ["product", "team", "brand", "marketing", "finance", "ops"]) {
        expect(hq).toContain(d);
      }
    });

    it("scaffolds one provider-neutral analytics contract for user-facing projects", async () => {
      const { notes } = await scaffold(dir, SEED);
      const schema = await read("packages/shared/schema/analytics.ts");

      expect(schema).toContain("ANALYTICS_SCHEMA_VERSION");
      expect(schema).toContain("DefineAnalyticsEvents");
      expect(schema).toContain("AnalyticsEventProperties<Events[Name]>");
      expect(schema).toContain("AnalyticsScalar | undefined");
      expect(schema).toContain("ProjectAnalyticsEvents");
      expect(schema).toContain("lower_snake_case");
      expect(schema).toContain("Do not add personal or sensitive data");
      expect(schema).not.toMatch(/(?:import|from).*posthog/i);
      expect(notes.join(" ")).toContain("provider-neutral product event contract");
      expect(await read("packages/shared/README.md")).toContain("provider-neutral contracts");
      expect(await read("packages/shared/schema/README.md")).toContain("analytics event vocabularies");
    });

    it("emits a contract that TypeScript accepts and whose constraints reject invalid events", async () => {
      const compile = async (source: string) => {
        const path = join(dir, "analytics-fixture.ts");
        await writeFile(path, source);
        const program = ts.createProgram([path], {
          strict: true,
          noEmit: true,
          skipLibCheck: true,
          target: ts.ScriptTarget.ES2023,
          module: ts.ModuleKind.NodeNext,
          moduleResolution: ts.ModuleResolutionKind.NodeNext,
        });
        return ts.getPreEmitDiagnostics(program);
      };
      const replaceEvents = (events: string, prefix = "") => {
        const source = analyticsSchema();
        const replaced = source.replace(
          /export type ProjectAnalyticsEvents = DefineAnalyticsEvents<[\s\S]*?>;/,
          `export type ProjectAnalyticsEvents = DefineAnalyticsEvents<${events}>;`,
        );
        expect(replaced).not.toBe(source);
        expect(source).toContain(EMPTY_ANALYTICS_EVENT_MAP);
        return prefix + replaced;
      };
      const diagnosticText = (diagnostics: readonly ts.Diagnostic[]) =>
        diagnostics
          .map((diagnostic) => ts.flattenDiagnosticMessageText(diagnostic.messageText, "\n"))
          .join("\n");

      expect(await compile(analyticsSchema())).toEqual([]);
      expect(
        await compile(
          replaceEvents(`{ account_created: { event_version: 1; method: "email" } }`),
        ),
      ).toEqual([]);
      expect(
        diagnosticText(
          await compile(replaceEvents(`{ account_created: { method: "email" } }`)),
        ),
      ).toContain("event_version");
      expect(
        diagnosticText(
          await compile(
            replaceEvents(
              `{ account_created: { event_version: 1; payload: { nested: true } } }`,
            ),
          ),
        ),
      ).toContain("payload");
      expect(
        await compile(
          replaceEvents(
            `{ account_created: AccountCreated }`,
            `interface AccountCreated { event_version: 1; method: "email" }\n`,
          ),
        ),
      ).toEqual([]);
    });

    it("scaffolds the analytics contract for personal projects too", async () => {
      await scaffold(dir, { ...SEED, kind: "personal" });

      expect(await read("packages/shared/schema/analytics.ts")).toContain(
        "ProjectAnalyticsEvents",
      );
      expect(await read("hq/marketing/seo/README.md")).toContain("Google Search Console");
    });

    it("does not impose a product analytics contract on internal tooling", async () => {
      await scaffold(dir, { ...SEED, kind: "internal" });

      await expect(read("packages/shared/schema/analytics.ts")).rejects.toMatchObject({
        code: "ENOENT",
      });
      await expect(read("hq/marketing/analytics.md")).rejects.toMatchObject({ code: "ENOENT" });
      await expect(read("hq/marketing/launch-plan.md")).rejects.toMatchObject({ code: "ENOENT" });
      await expect(read("hq/marketing/seo/strategy.md")).rejects.toMatchObject({ code: "ENOENT" });
      await expect(read("hq/marketing/instagram/README.md")).rejects.toMatchObject({ code: "ENOENT" });
      await expect(read("hq/marketing/linkedin/README.md")).rejects.toMatchObject({ code: "ENOENT" });
      await expect(read("hq/marketing/x/README.md")).rejects.toMatchObject({ code: "ENOENT" });
      await expect(read("hq/marketing/reddit/README.md")).rejects.toMatchObject({ code: "ENOENT" });
    });
  });
});
