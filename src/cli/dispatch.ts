import { stationStatus } from "../pm/work-station.js";
import { sessionHookInput, startSession } from "./session-start.js";
import { resolve } from "node:path";
import {
  block,
  claim,
  resume,
  unbind,
  cleanup,
  worktrees,
  claims,
  tagged,
  create,
  index,
  linkIssue,
  linkBatch,
  batchLookup,
  migrateIds,
  ship,
  unblock,
  validate,
} from "./pm.js";
import { INBOX_DIR } from "../paths.js";
import { pr } from "./check.js";
import { validate as validateInbox } from "./inbox.js";
import {
  build as brandBuild,
  check as brandCheck,
  explore as brandExplore,
  finalize as brandFinalize,
  init as brandInit,
  migrate as brandMigrate,
  resolveBrandIdentity,
} from "./brand.js";
import { status as brandStatus } from "./brand-status.js";
import { sync as accessSync } from "./access.js";
import { checkGoogleAuthConfiguration, configureGoogleAuth } from "./firebase.js";
import { printRules, rules as hqRules } from "./hq.js";
import * as registry from "./registry.js";
import { run as doctorRun } from "./doctor.js";
import { run as changedSwiftRun } from "../ios/changed-swift.js";
import { run as nightlyCoreRun } from "../ios/nightly-vendor.js";
import { runSwiftPin } from "../ios/swift-pin.js";
import { mark as initMark, status as initStatus } from "./onboarding.js";
import { init as initScaffold } from "./init.js";
import { webAddConsumerAuth, webInit, webStatus } from "./web.js";
import { build as tokensBuild } from "./tokens.js";
import { heartbeat } from "./heartbeat.js";
import { ghManagerApply, ghManagerCheckRecord, ghManagerDigest, ghManagerPreviewUrl, ghManagerPrompt, ghManagerRoutes, ghManagerSweep } from "./gh-manager.js";
import { prompt as reviewPrompt, reviewDelivery, reviewNeeded, prepareReview, validateReview } from "./review.js";
import { brief as voiceBrief, knowledge as voiceKnowledge } from "./voice.js";
import { validate as teamValidate } from "./team.js";
import {
  check as contextCheck,
  guard,
  install as contextInstall,
  refresh as contextRefresh,
  status as contextStatus,
} from "./context.js";
import { GATED, offlineDeclared } from "../session/gate.js";
import { noteWrite } from "../session/context.js";
import { install as codebaseMemoryInstall } from "./codebase-memory.js";
import { check as complexityCheck, install as complexityInstall, prompt as complexityPrompt } from "./complexity.js";
import { initResearchLibrary, runResearchLibrary } from "./research-library.js";
import { asoProductResearch, validateProductResearch } from "./product-research.js";
import {
  autoUpdate as selfAutoUpdate,
  check as selfCheck,
  ensure as selfEnsure,
  install as selfInstall,
  update as selfUpdate,
} from "./self.js";

import { dispatchQaComments, dispatchQaGuide, dispatchQaPreview } from "./qa.js";
import { profileExtract, profileReport } from "./profile.js";
import { pollGuardCommand, waitCiCommand } from "./wait-ci.js";
import { ctoGuide } from "../cto/guide.js";
import { productGuide } from "../product/guide.js";
import { listProjectSkills, showProjectSkillGuide, syncProjectSkillEntrypoints } from "./skills.js";
import { HELP } from "./help.js";
import type { Flags } from "./args.js";

interface Invocation { flags: Flags; command: string | undefined; rest: string[]; dir: string; }

async function dispatchSelf({ flags, command, rest }: Invocation): Promise<number> {
    if (command === "check" || command === undefined) return selfCheck(flags.offline);
    if (command === "update") return selfUpdate();
    if (command === "install") return selfInstall(process.cwd());
    if (command === "ensure") return selfEnsure();
    if (command === "auto-update") return selfAutoUpdate(rest[0], process.cwd());
    console.error(`Unknown self command "${command}".\n\n${HELP}`);
    return 1;
  
}

async function dispatchDoctor({ flags }: Invocation): Promise<number> {
return doctorRun(process.cwd(), flags.all, flags.offline);
}

async function dispatchIos({ flags, command, rest }: Invocation): Promise<number> {
    if (command === "changed-swift") {
      // Positional, not `--dir`: that flag means the product directory
      // everywhere else and defaults to `hq/product`, so reading it here would
      // answer confidently about the roadmap folder — an empty list and a
      // clean exit for a directory nobody named.
      const workingDirectory = rest[0];
      if (!workingDirectory) {
        console.error("Usage: morpheus ios changed-swift <directory> [--base <ref>] [--worktree] [--nul]");
        return 1;
      }
      return changedSwiftRun({
        workingDirectory,
        // Only when typed. `--base` carries `origin/main` by default for the
        // roadmap commands, and passing that on would make the commit-oriented
        // mode — the one CI uses — unreachable, and would fail outright in a
        // repository whose trunk is not called that or which has no remote.
        base: flags.baseGiven ? flags.base : undefined,
        worktree: flags.worktree,
        nul: flags.nul,
      });
    }
    if (command === "nightly-core") return nightlyCoreRun(rest[0], rest[1]);
    if (command === "swift-pin") return runSwiftPin(process.cwd(), rest[0]);
    console.error(`Unknown ios command "${command ?? ""}".\n\n${HELP}`);
    return 1;
  
}

async function dispatchCodebaseMemory({ flags, command }: Invocation): Promise<number> {
    if (command === "install" || command === undefined) {
      return codebaseMemoryInstall(process.cwd(), flags.check);
    }
    console.error(`Unknown codebase-memory command "${command}".\n\n${HELP}`);
    return 1;
  
}

async function dispatchComplexity({ flags, command }: Invocation): Promise<number> {
  if (command === "install") return complexityInstall(flags.check);
  if (command === "prompt") return complexityPrompt();
  if (command === "check") {
    return complexityCheck(process.cwd(), {
      ...(flags.baseGiven ? { base: flags.base } : {}),
      all: flags.all,
      json: flags.json,
      ci: flags.ci,
    });
  }
  console.error(`Unknown complexity command "${command ?? ""}".\n\n${HELP}`);
  return 1;
}

async function dispatchHeartbeat({ flags, dir }: Invocation): Promise<number> {
    return heartbeat({
      productDir: dir,
      cwd: process.cwd(),
      ...(flags.ceiling !== undefined ? { ceiling: flags.ceiling } : {}),
      json: flags.json,
      // Only override the manifest when the flag was actually passed, so
      // `dispatch: true` in morpheus.json is not silently turned off.
      ...(flags.dispatch ? { dispatch: true } : {}),
    });
  
}

async function dispatchGhManager({ flags, command, rest }: Invocation): Promise<number> {
    try {
      if (command === "sweep") return ghManagerSweep(rest[0], flags.out);
      if (command === "routes") return ghManagerRoutes(rest[0], rest[1], flags.out, flags.dryRun);
      if (command === "prompt") return ghManagerPrompt(rest[0], rest[1], rest[2], flags.out);
      if (command === "check-record") return ghManagerCheckRecord(rest[0], flags.bodyFile);
      if (command === "preview-url") return ghManagerPreviewUrl(rest[0], rest[1], rest[2]);
      if (command === "apply") return ghManagerApply(rest[0], rest[1], rest[2], rest[3], flags.out, flags.dryRun);
      if (command === "digest") return ghManagerDigest(rest[0], rest[1], rest[2], flags.dryRun);
    } catch (error) {
      console.error(`✗ ${error instanceof Error ? error.message : String(error)}`);
      return 1;
    }
    console.error(`Unknown gh-manager command "${command ?? ""}".\n\n${HELP}`);
    return 1;
}

async function dispatchVoice({ flags, command, rest, dir }: Invocation): Promise<number> {
    if (command === "knowledge") return voiceKnowledge(process.cwd(), flags.out);
    if (command === "brief") {
      // The topic is the rest of the positionals, so it can be typed without
      // quoting — `morpheus voice brief how should the heartbeat dispatch`.
      const topic = rest.join(" ").trim();
      return voiceBrief({
        root: process.cwd(),
        productDir: dir,
        ...(topic ? { topic } : {}),
        ...(flags.slug ? { slug: flags.slug } : {}),
        ...(flags.notes ? { notes: flags.notes } : {}),
        ...(flags.full ? { full: true } : {}),
      });
    }
    console.error(`Unknown voice command "${command ?? ""}".\n\n${HELP}`);
    return 1;
  
}

async function dispatchTokens({ flags, command }: Invocation): Promise<number> {
    if (command === "build" || command === undefined) {
      return tokensBuild({
        root: process.cwd(),
        source: flags.source,
        css: flags.css,
        ts: flags.ts,
        swift: flags.swift,
        prefix: flags.prefix,
        check: flags.check,
      });
    }
    console.error(`Unknown tokens command "${command}".\n\n${HELP}`);
    return 1;
  
}

async function dispatchResearchLibrary({ flags, command, rest }: Invocation): Promise<number> {
    if (command === "init") {
      return initResearchLibrary({
        root: process.cwd(),
        project: flags.project,
        bucket: flags.bucket,
        objectPrefix: flags.objectPrefix,
        catalogDir: flags.catalogDir,
        localRoot: flags.localRoot,
      });
    }
    const commands = new Set([
      "bundle", "upload", "fetch", "publish", "push", "pull", "verify", "verify-bundle",
    ]);
    if (command && commands.has(command)) {
      const publishArgs = command === "publish" ? [
        ...rest,
        ...(flags.slug ? ["--slug", flags.slug] : []),
        ...(flags.title ? ["--title", flags.title] : []),
        ...flags.authors.flatMap((author) => ["--author", author]),
        ...(flags.edition ? ["--edition", flags.edition] : []),
        ...(flags.publisher ? ["--publisher", flags.publisher] : []),
        ...(flags.year ? ["--year", flags.year] : []),
        ...flags.isbns.flatMap((isbn) => ["--isbn", isbn]),
        ...(flags.language ? ["--language", flags.language] : []),
      ] : rest;
      return runResearchLibrary(command, publishArgs, {
        root: process.cwd(),
        gcloud: flags.gcloud,
      });
    }
    console.error(`Unknown research-library command "${command ?? ""}".\n\n${HELP}`);
    return 1;
  
}

async function dispatchProductResearch({ flags, command, rest }: Invocation): Promise<number> {
  if (command === "validate") return validateProductResearch(rest[0]);
  if (command === "aso") return asoProductResearch(rest, flags.out);
  console.error(`Unknown product-research command "${command ?? ""}".\n\n${HELP}`);
  return 1;
}

async function dispatchInit({ flags, command, rest }: Invocation): Promise<number> {
    if (command === "status") {
      return initStatus(process.cwd(), flags.name, flags.offline);
    }
    if (command === undefined) {
      return initScaffold({
        root: process.cwd(),
        name: flags.name,
        prefix: flags.prefix,
        kind: flags.kind,
        owner: flags.owner,
      });
    }
    const states = { done: "done", doing: "in-progress", todo: "todo" } as const;
    const state = states[command as keyof typeof states];
    if (state) {
      if (!rest[0]) {
        console.error(`Which task? \`morpheus init status\` lists them.`);
        return 1;
      }
      return initMark(process.cwd(), rest[0], state, flags.name);
    }
    console.error(`Unknown init command "${command}".\n\n${HELP}`);
    return 1;
  
}

async function dispatchWeb({ flags, command }: Invocation): Promise<number> {
    if (command === "status") return webStatus(process.cwd());
    if (command === "init" || command === undefined) {
      // Only the provisioning half is gated. Scaffolding is repository-local
      // and safe on a stale trunk; creating a GCP project on one is not.
      if (flags.provision) {
        const { refused } = await guard(process.cwd(), "web init", GATED["web init"]!, flags.offline);
        if (refused !== null) return refused;
      }
      return webInit({
        root: process.cwd(),
        project: flags.project,
        domain: flags.domain,
        account: flags.account,
        organization: flags.organization,
        vercelTeam: flags.vercelTeam,
        provision: flags.provision,
        waitlist: flags.waitlist,
        hq: flags.hq,
        openBrowser: flags.openBrowser,
      });
    }
    if (command === "add-consumer-auth") {
      // Same split as `web init`: only the provisioning half — creating the
      // staging GCP project — is gated on a fresh context receipt. `--check`
      // provisions nothing and reads only the repository.
      if (flags.provision && !flags.check) {
        const { refused } = await guard(process.cwd(), "web init", GATED["web init"]!, flags.offline);
        if (refused !== null) return refused;
      }
      return webAddConsumerAuth({
        root: process.cwd(),
        stagingProject: flags.stagingProject,
        account: flags.account,
        provision: flags.provision,
        check: flags.check,
      });
    }
    console.error(`Unknown web command "${command}".\n\n${HELP}`);
    return 1;
  
}

async function dispatchRegistry({ flags, command, rest }: Invocation): Promise<number> {
    if (command === "list") return registry.list();
    if (command === "add") return registry.add(process.cwd(), flags.prefix);
    if (command === "remove") return registry.remove(rest[0] ?? "");
    console.error(`Unknown registry command "${command ?? ""}".\n\n${HELP}`);
    return 1;
  
}

async function dispatchHq({ flags, command }: Invocation): Promise<number> {
    if (command === "rules") {
      return flags.print ? printRules() : hqRules(process.cwd(), flags.check, flags.rulesPath);
    }
    console.error(`Unknown hq command "${command ?? ""}".\n\n${HELP}`);
    return 1;
  
}

async function dispatchAccess({ flags, command }: Invocation): Promise<number> {
    if (command === "sync" && !flags.dryRun) {
      const { refused } = await guard(process.cwd(), "access sync", GATED["access sync"]!, flags.offline);
      if (refused !== null) return refused;
    }
    if (command === "sync") return accessSync(process.cwd(), flags.project, flags.dryRun);
    console.error(`Unknown access command "${command ?? ""}".\n\n${HELP}`);
    return 1;
  
}

async function dispatchFirebase({ flags, command, rest }: Invocation): Promise<number> {
    if (command !== "auth") {
      console.error(`Unknown firebase command "${command ?? ""}".\n\n${HELP}`);
      return 1;
    }

    const action = rest[0];
    const options = {
      project: flags.project,
      domain: flags.domain,
      supportEmail: flags.supportEmail,
      brand: flags.brand,
      openBrowser: flags.openBrowser,
    };
    if (action === "setup") {
      const { refused } = await guard(
        process.cwd(),
        "firebase auth setup",
        GATED["firebase auth setup"]!,
        flags.offline,
      );
      if (refused !== null) return refused;
      return configureGoogleAuth(process.cwd(), options);
    }
    if (action === "check") return checkGoogleAuthConfiguration(process.cwd(), options);

    console.error(`Unknown firebase auth command "${action ?? ""}".\n\n${HELP}`);
    return 1;
  
}

async function dispatchBrand({ flags, command, dir }: Invocation): Promise<number> {
    const brandDir = resolve(process.cwd(), flags.dir === "hq/product" ? "hq/brand" : flags.dir);
    const identity = await resolveBrandIdentity(process.cwd(), {
      name: flags.name,
      prefix: flags.prefix,
    });
    const brandName = identity.name;
    if (command === "status") {
      return brandStatus(brandDir, brandName);
    }
    const options = {
      brandDir,
      name: brandName,
      prefix: identity.prefix,
    };
    if (command === "build") {
      return brandBuild(options);
    }
    if (command === "explore" || command === "refresh") {
      return brandExplore(options);
    }
    if (command === "finalize") {
      return brandFinalize({ ...options, selection: flags.selection });
    }
    if (command === "migrate") {
      return brandMigrate(options);
    }
    if (command === "check") {
      return brandCheck(options);
    }
    if (command === "init") {
      return brandInit({ ...options, root: process.cwd() });
    }
    if (command === undefined) {
      return brandInit({ ...options, root: process.cwd() });
    }
    console.error(`Unknown brand command "${command ?? ""}".\n\n${HELP}`);
    return 1;
  
}

async function dispatchInbox({ flags, command, dir }: Invocation): Promise<number> {
    if (command === "validate") {
      return validateInbox(resolve(process.cwd(), flags.dir === "hq/product" ? INBOX_DIR : flags.dir));
    }
    console.error(`Unknown inbox command "${command ?? ""}".\n\n${HELP}`);
    return 1;
  
}

async function dispatchReview({ flags, command, rest, dir }: Invocation): Promise<number> {
    if (command === "prepare") return prepareReview(dir, process.cwd(), flags.base);
    if (command === "prompt") return reviewPrompt(dir, process.cwd());
    if (command === "validate") return validateReview(process.cwd(), flags.base, rest[0], flags.prBodyFile);
    if (command === "needed") return reviewNeeded(flags.base, flags.priorReview, flags.json);
    if (command === "delivery") {
      return reviewDelivery(flags.beforeCommentId, flags.commentId, flags.bodyFile, flags.prBodyFile);
    }
    console.error(`Unknown review command "${command ?? ""}".\n\n${HELP}`);
    return 1;
  
}

async function dispatchTeam({ command }: Invocation): Promise<number> {
    if (command === "validate") return teamValidate(process.cwd());
    console.error(`Unknown team command "${command ?? ""}".\n\n${HELP}`);
    return 1;
  
}

async function dispatchContextLookup(command: string | undefined, rest: string[], flags: Invocation["flags"]): Promise<number | undefined> {
  if (command === "profile") {
    if (rest.length > 1) throw new Error("Use morpheus context profile [YYYY-MM-DD].");
    const { summarizeContextTraces } = await import("../context-search/trace-summary.js");
    console.log(JSON.stringify(await summarizeContextTraces(process.cwd(), { since: rest[0] }), null, 2));
    return 0;
  }
  if (command === "task-prompt") return (await import("../context-search/task-start.js")).runTaskPromptHook();
  if (command === "engine") throw new Error("Context search now uses only Tantivy; engine overrides are retired.");
  if (command === "runtime" && rest.length === 1 && rest[0] === "install") {
    const { installTantivyRuntime } = await import("../context-search/runtime.js");
    console.log("Tantivy ready: " + await installTantivyRuntime());
    return 0;
  }
  if (command !== "search" && command !== "coverage" && command !== "task-read") return;
  const search = await import("./context-search.js");
  const cwd = process.cwd();
  if (command === "coverage") return search.runContextCoverage(cwd, flags.json);
  if (command === "task-read") return search.runTaskRead(cwd, rest, flags.sessionId);
  return search.runContextSearch(cwd, rest.join(" "), {
    json: flags.json, maxTokens: flags.maxTokens, sessionId: flags.sessionId,
  });
}

async function dispatchContext({ flags, command, rest }: Invocation): Promise<number> {
  if (command === "twin") return (await import("../twin/curator.js")).runCurator(rest);
    // `--offline` reaches these the way it reaches `doctor`: each consults a
    // remote, and on an unreachable one the declaration already answers the
    // question. `brief` also checks the installed CLI and is
    // a preparation step that fails visibly if current source cannot be obtained.
    const off = offlineDeclared(flags.offline);
    const search = await dispatchContextLookup(command, rest, flags);
    if (search !== undefined) return search;
    if (command === "refresh") return contextRefresh(process.cwd(), off);
    // The PostToolUse read hook. `index.ts` routes it before loading the CLI;
    // this is the same entry for anything that calls `run` directly.
    if (command === "record-read") return (await import("../session/read-hook.js")).runReadHook();
    if (command === "check") return contextCheck(process.cwd(), off);
    if (command === "brief" || command === "start") {
      const input = await sessionHookInput();
      // Legacy update hooks run the previous CLI until the pull finishes.
      // Finish device setup when the newly installed CLI first starts a project session.
      await (await import("./self.js")).reportContextMcpSetup();
      return startSession(process.cwd(), { ...input, ...(flags.sessionId ? { sessionId: flags.sessionId } : {}) }, { offline: off });
    }
    // Not gated, and deliberately: this is the command that makes a project
    // able to be fresh, so refusing it without a receipt would lock out the
    // repair for the state it is diagnosing.
    if (command === "install") {
      return contextInstall(process.cwd(), { check: flags.check, handle: flags.handle });
    }
    if (command === "status" || command === undefined) return contextStatus(process.cwd(), off);
    console.error(`Unknown context command "${command}".\n\n${HELP}`);
    return 1;
  
}


async function dispatchQa({ flags, command, rest }: Invocation): Promise<number> {
    if (command === "comments") {
      return dispatchQaComments(process.cwd(), rest[0], rest.slice(1), flags.project);
    }
    if (command === "preview") return dispatchQaPreview(process.cwd(), rest[0], rest.slice(1));
    if (command === "guide") return dispatchQaGuide();
    console.error(`Unknown qa command "${command ?? ""}".\n\n${HELP}`);
    return 1;
  
}

async function dispatchCto({ command, rest }: Invocation): Promise<number> {
    if (command === "guide") {
      const guide = ctoGuide(rest[0]);
      if (!guide.ok) {
        console.error(guide.message);
        return 1;
      }
      // console.log ends the line itself, so stdout carries the file exactly.
      console.log(guide.text.replace(/\n$/, ""));
      return 0;
    }
    console.error(`Unknown cto command "${command ?? ""}".\n\n${HELP}`);
    return 1;
}

async function dispatchProduct({ command, rest }: Invocation): Promise<number> {
    if (command === "guide") {
      const guide = productGuide(rest[0]);
      if (!guide.ok) {
        console.error(guide.message);
        return 1;
      }
      console.log(guide.text.replace(/\n$/, ""));
      return 0;
    }
    console.error(`Unknown product command "${command ?? ""}".\n\n${HELP}`);
    return 1;
}

async function dispatchSkills({ flags, command, rest }: Invocation): Promise<number> {
    if (command === "guide") return showProjectSkillGuide(rest[0]);
    if (command === "list" || command === undefined) return listProjectSkills(flags.json);
    if (command === "sync") return syncProjectSkillEntrypoints(process.cwd(), flags.check);
    console.error(`Unknown skills command "${command}".\n\n${HELP}`);
    return 1;
}

async function dispatchCheck({ flags, command, dir }: Invocation): Promise<number> {
    if (command === "pr") return pr(dir, flags.base);
    console.error(`Unknown check command "${command ?? ""}".\n\n${HELP}`);
    return 1;
  
}

async function dispatchPm(invocation: Invocation): Promise<number> {
  const command = invocation.command;
  const handler = command !== undefined && Object.hasOwn(PM_COMMANDS, command) ? PM_COMMANDS[command] : undefined;
  if (handler) return handler(invocation);
  console.error(`Unknown pm command "${command ?? ""}".\n\n${HELP}`);
  return 1;
}

const PM_COMMANDS: Record<string, (invocation: Invocation) => Promise<number> | number> = {
  validate: ({ dir }) => validate(dir),
  index: ({ dir, flags }) => index(dir, flags.check),
  claim: ({ dir, rest, flags }) => claim(
    dir, rest.find(arg => arg !== "--ios") ?? "", process.cwd(), flags.sessionId, flags.offline, rest.includes("--ios"),
  ),
  resume: ({ rest, flags }) => resume(rest[0] ?? "", process.cwd(), flags.sessionId),
  unbind: ({ rest, flags }) => unbind(rest[0] ?? "", process.cwd(), flags.sessionId),
  cleanup: ({ dir, rest, flags }) => {
    if (flags.offline) { console.error("Cleanup requires fresh remote evidence; offline cleanup is refused."); return 1; }
    if (rest.slice(1).some(arg => arg !== "--release-stale-sessions")) { console.error("Usage: morpheus pm cleanup <ID> [--dry-run] [--release-stale-sessions]"); return 1; }
    return cleanup(dir, rest[0] ?? "", process.cwd(), flags.dryRun || flags.check, rest.includes("--release-stale-sessions"));
  },
  worktrees: ({ rest, flags }) => worktrees(process.cwd(), rest[0], flags.dryRun || flags.check),
  station: async ({ rest }) => {
    if (rest.length) { console.error("Usage: morpheus pm station"); return 1; }
    console.log(await stationStatus(process.cwd()));
    return 0;
  },
  claims: ({ dir }) => claims(dir, process.cwd()),
  "qa-batch": ({ dir, rest, flags }) => batchLookup(dir, rest, flags.json),
  "link-qa-batch": async ({ dir, rest, flags }) => {
    const { refused } = await guard(process.cwd(), "pm link-qa-batch", GATED["pm link-qa-batch"]!, flags.offline);
    if (refused !== null) return refused;
    return linkBatch(dir, rest);
  },
  tagged: ({ dir, rest, flags }) => tagged(dir, process.cwd(), rest, flags.json),
  "link-issue": async ({ dir, rest, flags }) => {
    const { refused } = await guard(
      process.cwd(),
      "pm link-issue",
      GATED["pm link-issue"]!,
      flags.offline,
    );
    if (refused !== null) return refused;
    return linkIssue(dir, rest[0] ?? "", rest[1] ?? "");
  },
  block: pmBlock,
  unblock: ({ dir, rest }) => unblock(dir, rest[0] ?? ""),
  ship: ({ dir, rest, flags }) => ship(dir, rest, process.cwd(), flags.check),
  "migrate-ids": ({ dir, flags }) => migrateIds(dir, flags.check),
  new: async ({ dir, rest, flags }) => {
    const { refused, contained } = await guard(process.cwd(), "pm new", GATED["pm new"]!, flags.offline);
    if (refused !== null) return refused;
    const [kind, ...titleParts] = rest;
    return create(
      dir,
      kind ?? "",
      titleParts.join(" "),
      { priority: flags.priority, goal: flags.goal, slug: flags.slug, issue: flags.issue, tags: flags.tags, qaBatches: flags.qaBatches, offline: flags.offline || contained },
      process.cwd(),
    );
  },
};

async function pmBlock({ dir, rest, flags }: Invocation): Promise<number> {
  const { refused, contained } = await guard(
    process.cwd(),
    "pm block",
    GATED["pm block"]!,
    flags.offline,
  );
  if (refused !== null) return refused;
  // `block` raises an `❗` item in the owner's inbox, which is a required
  // record. Without the `noteWrite` below, the next gated command is
  // refused for drift this session authored, naming a file it just wrote.
  const outcome = await block(dir, process.cwd(), rest[0] ?? "", {
    ...(flags.needs ? { needs: flags.needs } : {}),
    ...(flags.owner ? { owner: flags.owner } : {}),
    ...(flags.context ? { context: flags.context } : {}),
    // From what the gate actually did, not from the declaration alone. A
    // sticky `MORPHEUS_OFFLINE=1` — set by a wrapper, outliving the
    // condition — would otherwise stop the one command whose purpose is
    // visibility from being visible, in a session where nothing else is
    // degraded and while claiming still pushes fine.
    push: !contained,
    offline: flags.offline || contained,
  });
  // Exactly what it wrote, and only when it wrote. A failed `block`
  // touches nothing, and re-fingerprinting there would silently clear
  // drift the session never read; passing the whole required inbox set
  // would have the receipt assert a record was read that this session
  // neither read nor wrote.
  await noteWrite(process.cwd(), outcome.written);
  return outcome.code;
}


async function dispatchProfile({ flags, command }: Invocation): Promise<number> {
  const options = { since: flags.since, repo: flags.repo, out: flags.out, json: flags.json };
  if (command === "extract") return profileExtract(options);
  if (command === "report" || command === undefined) return profileReport(options);
  console.error(`Unknown profile command "${command}".\n\n${HELP}`);
  return 1;
}

async function dispatchWaitCi({ flags, command, rest }: Invocation): Promise<number> {
  return waitCiCommand({
    target: command,
    extra: rest,
    repo: flags.repo,
    timeout: flags.timeout,
    requiredOnly: flags.requiredOnly,
    run: flags.run,
    attempt: flags.attempt,
    workflow: flags.workflow,
    branch: flags.branch,
    sha: flags.sha,
  });
}

async function dispatchPollGuard({ command }: Invocation): Promise<number> {
  if (command !== undefined) {
    console.error(`poll-guard takes no arguments; it reads a PreToolUse hook payload on stdin.`);
    return 0;
  }
  return pollGuardCommand();
}

const groups: Record<string, (invocation: Invocation) => Promise<number>> = {
  "self": dispatchSelf,
  "doctor": dispatchDoctor,
  "ios": dispatchIos,
  "codebase-memory": dispatchCodebaseMemory,
  "complexity": dispatchComplexity,
  "heartbeat": dispatchHeartbeat,
  "gh-manager": dispatchGhManager,
  "voice": dispatchVoice,
  "tokens": dispatchTokens,
  "research-library": dispatchResearchLibrary,
  "product-research": dispatchProductResearch,
  "init": dispatchInit,
  "web": dispatchWeb,
  "registry": dispatchRegistry,
  "hq": dispatchHq,
  "access": dispatchAccess,
  "firebase": dispatchFirebase,
  "brand": dispatchBrand,
  "inbox": dispatchInbox,
  "review": dispatchReview,
  "team": dispatchTeam,
  "context": dispatchContext,
  "check": dispatchCheck,
  "qa": dispatchQa,
  "cto": dispatchCto,
  "product": dispatchProduct,
  "skills": dispatchSkills,
  "profile": dispatchProfile,
  "wait-ci": dispatchWaitCi,
  "poll-guard": dispatchPollGuard,
  pm: dispatchPm,
};

export async function dispatch(flags: Flags): Promise<number> {
  const [group, command, ...rest] = flags.positional;
  const handler = group && Object.hasOwn(groups, group) ? groups[group] : undefined;
  if (!handler) {
    console.error(`Unknown command "${group ?? ""}".\n\n${HELP}`);
    return 1;
  }
  return handler({ flags, command, rest, dir: resolve(process.cwd(), flags.dir) });
}
