#!/usr/bin/env node
// Explicit, user-run installation only. Never called by Morpheus init or npm hooks.
import {
  cp,
  lstat,
  mkdir,
  mkdtemp,
  readFile,
  realpath,
  rename,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { homedir, tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { execFileSync } from "node:child_process";
import { withInstallReservation } from "./install-guard.mjs";
import {
  LEGACY,
  legacyPaths,
  installCopyFilter,
  legacyStatusLine,
  settingsMigration,
  withFactoryMarketplaceEntry,
  withoutLegacyMarketplaceEntry,
} from "./install-lib.mjs";
const source = fileURLToPath(new URL("..", import.meta.url));
const codexHome = process.env.CODEX_HOME || join(homedir(), ".codex");
const marketplace = join(homedir(), ".agents", "plugins", "marketplace.json");
const destination = join(homedir(), "plugins", "factory");
const factoryHome =
  process.env.FACTORY_HOME || join(homedir(), ".local", "share", "factory");
const claudeSettings = join(
  process.env.CLAUDE_CONFIG_DIR || join(homedir(), ".claude"),
  "settings.json",
);
const temp = await mkdtemp(join(tmpdir(), "factory-install-"));
// The Claude Code half is registered too unless explicitly skipped; routing stays at the
// saved mode either way, so registration alone never starts delegating.
const withClaude = !process.argv.includes("--codex-only");
const run = (command, args, options = {}) =>
  execFileSync(command, args, { stdio: "inherit", ...options });
const quiet = (command, args) =>
  execFileSync(command, args, { encoding: "utf8", stdio: "pipe" });
const codex = (args) =>
  execFileSync("codex", ["plugin", ...args], { cwd: homedir(), encoding: "utf8", stdio: "pipe" });
const exists = async (path) => {
  try {
    await stat(path);
    return true;
  } catch {
    return false;
  }
};
const readJSON = async (path, fallback) => {
  try {
    return JSON.parse(await readFile(path, "utf8"));
  } catch (e) {
    if (e.code === "ENOENT") return fallback;
    throw e;
  }
};
const writeJSON = (path, value) =>
  writeFile(path, JSON.stringify(value, null, 2) + "\n", { mode: 0o600 });
async function writeCatalog(bytes, mode = 0o600) {
  await mkdir(dirname(marketplace), { recursive: true });
  const next = marketplace + "." + randomUUID();
  try {
    await writeFile(next, bytes, { flag: "wx", mode });
    await rename(next, marketplace);
  } finally {
    await rm(next, { force: true });
  }
}
function installClaudePlugin(path) {
  const markets = JSON.parse(quiet("claude", ["plugin", "marketplace", "list", "--json"]));
  if (markets.some?.((m) => m.name === "factory-local"))
    quiet("claude", ["plugin", "marketplace", "update", "factory-local"]);
  else quiet("claude", ["plugin", "marketplace", "add", path]);
  const installed = JSON.parse(quiet("claude", ["plugin", "list", "--json"]));
  const id = "factory@factory-local";
  if (installed.some?.((p) => p.id === id || p.name === id))
    quiet("claude", ["plugin", "update", id]);
  else quiet("claude", ["plugin", "install", id]);
}
// An install of this package under its old name is migrated, step by step, and each
// step is reported in `report`. A step that fails is reported too and never fails the
// install. Migration is two phases: `migrateLegacySettings` runs before the Claude half
// (so our status line never chains the dead recorder) and only writes state the old
// plugin can live without; `removeLegacy` runs once the new install has committed, so a
// failed install never leaves the user with neither plugin.
const legacy = legacyPaths(homedir());
const report = [];
const step = async (label, action) => {
  try {
    const detail = await action();
    report.push(`${label}: ${detail ?? "done"}`);
  } catch (e) {
    report.push(`${label}: FAILED (${e.message}); finish it by hand`);
  }
};
async function legacyPresent(catalog) {
  return (
    (await exists(legacy.install)) ||
    (await exists(legacy.config)) ||
    Boolean(catalog?.plugins?.some((p) => p?.name === LEGACY.name))
  );
}
async function migrateLegacySettings() {
  await step("settings", async () => {
    const plan = settingsMigration(
      await exists(join(factoryHome, "config.json")),
      await readJSON(legacy.config, null),
    );
    if (plan.skip) return plan.skip;
    const { config, dropped } = plan;
    const { configWrite } = await import(
      pathToFileURL(join(destination, "src", "store.mjs")).href
    );
    await configWrite(config);
    return (
      `carried mode "${config.mode ?? "off"}" and the model/effort maps` +
      (dropped.length
        ? `; dropped ${dropped.join(", ")} (threshold now means percent used; it is back at its default)`
        : "")
    );
  });
  if (withClaude) {
    await step("Claude status line", async () => {
      const settings = await readJSON(claudeSettings, {});
      const next = legacyStatusLine(settings, await readJSON(legacy.statusLineChain, null));
      if (next === undefined) return "the old recorder was not installed";
      if (next.statusLine) settings.statusLine = next.statusLine;
      else delete settings.statusLine;
      await writeJSON(claudeSettings, settings);
      return next.statusLine ? "restored the status line it had chained" : "removed the old recorder";
    });
  }
}
async function removeLegacy(catalogName) {
  if (withClaude) {
    await step("Claude plugin", () => {
      for (const args of [
        ["plugin", "uninstall", LEGACY.claudePlugin],
        ["plugin", "marketplace", "remove", LEGACY.claudeMarketplace],
      ]) {
        try {
          quiet("claude", args);
        } catch (e) {
          if (!/not installed|not found|unknown|does not exist/i.test(String(e.stderr ?? e.message)))
            throw e;
        }
      }
      return `uninstalled ${LEGACY.claudePlugin} and its marketplace`;
    });
  }
  await step("Codex plugin", () => {
    try {
      codex(["remove", `${LEGACY.name}@${catalogName}`]);
    } catch (e) {
      if (!/not installed|not found|unknown/i.test(String(e.stderr ?? e.message))) throw e;
    }
    return `removed ${LEGACY.name}@${catalogName}`;
  });
  await step("personal marketplace", async () => {
    const { catalog, mode } = await readCatalog();
    const next = withoutLegacyMarketplaceEntry(catalog);
    if (!next) return "had no old entry";
    await writeCatalog(JSON.stringify(next, null, 2) + "\n", mode);
    return `dropped the ${LEGACY.name} entry`;
  });
  await step("old install copy", async () => {
    await rm(legacy.install, { recursive: true, force: true });
    return `removed ${legacy.install}`;
  });
  report.push(
    `left ${legacy.store} (old run records; delete it once no session that used the old plugin is open) and any hooks.state entries for ${LEGACY.name} in ${join(codexHome, "config.toml")} (inert; Codex owns that file while it runs)`,
  );
}
let migrating = false;
async function readCatalog() {
  try {
    const info = await lstat(marketplace);
    if (!info.isFile()) throw new Error("Personal marketplace must be a regular file");
    const bytes = await readFile(marketplace);
    return { bytes, mode: info.mode & 0o777, catalog: JSON.parse(bytes) };
  } catch (e) {
    if (e.code === "ENOENT") return {};
    throw e;
  }
}
// Copy, install, check and test the package in a staging directory before anything is replaced.
async function stageVerified() {
  const staged = join(temp, "factory");
  await cp(source, staged, { recursive: true, filter: installCopyFilter });
  run(
    "pnpm",
    [
      "install",
      "--frozen-lockfile",
      "--config.node-linker=hoisted",
    ],
    {
      cwd: staged,
    },
  );
  run(process.execPath, ["scripts/check.mjs"], { cwd: staged });
  // Darwin's per-user TMPDIR can exceed the Unix socket path limit in bridge tests.
  run("pnpm", ["test"], { cwd: staged, env: { ...process.env, TMPDIR: "/tmp" } });
  return staged;
}
async function stampInstallation(staged) {
  const manifestPath = join(staged, ".codex-plugin", "plugin.json");
  const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  const installationId = `codex.${Date.now()}`;
  manifest.version = manifest.version.split("+")[0] + "+" + installationId;
  await writeFile(manifestPath, JSON.stringify(manifest, null, 2) + "\n");
  await writeFile(
    join(staged, "src", "installation.mjs"),
    `export const installationId = ${JSON.stringify(installationId)};\n`,
  );
}
// Register and verify the new copy; the caller restores the previous copy on failure.
async function checkMarketplace(catalogName) {
  const { marketplaces } = JSON.parse(codex(["marketplace", "list", "--json"]));
  const matches = marketplaces.filter(market => market.name === catalogName);
  if (matches.length !== 1 || await realpath(matches[0].root) !== await realpath(homedir()))
    throw new Error("Codex did not resolve the personal marketplace to this home directory.");
}

async function activate(plugin, { probe, probeClaude }) {
  const installed = JSON.parse(codex(["add", plugin, "--json"]));
  const stamp = root => readFile(join(root, "src", "installation.mjs"), "utf8");
  if (installed.pluginId !== plugin || await stamp(installed.installedPath) !== await stamp(destination))
    throw new Error("Codex did not install the staged Factory package.");
  await probe(installed.installedPath);
  console.log(`Verified installed MCP tools at ${installed.installedPath}`);
  // The old name's status line must be gone before ours installs, or ours would chain
  // the dead recorder; so its settings migrate between the Codex and Claude halves.
  if (migrating) await migrateLegacySettings();
  if (withClaude) {
    await probeClaude(destination);
    installClaudePlugin(join(destination, "claude-plugin"));
    run(process.execPath, [
      join(destination, "scripts", "bridge.mjs"),
      "statusline",
      "install",
    ]);
    console.log("Registered the Claude Code plugin and status-line recorder.");
  }
}
// Codex's installed list, not the catalog or source, records whether factory was registered.
// Without a source copy, the documented cache copy is the only restorable package, and
// `codex plugin add` replaces it, so it is set aside first.
const cacheVersion = /^(?!\.{1,2}$)[0-9A-Za-z._+-]+$/;
async function priorRegistration(catalogName, plugin, hadCopy, backup) {
  const { installed } = JSON.parse(codex(["list", "--marketplace", catalogName, "--json"]));
  if (!Array.isArray(installed)) throw new Error("Codex returned an unreadable plugin list.");
  const entries = installed.filter(p => p?.pluginId === plugin && p.installed === true);
  if (entries.length > 1) throw new Error(`Codex listed ${plugin} more than once.`);
  if (!entries.length) return { registered: false };
  const [{ version, enabled }] = entries;
  const prior = { registered: true, disabled: enabled === false };
  if (hadCopy) return prior;
  const parent = join(codexHome, "plugins", "cache", catalogName, "factory");
  const cached = join(parent, String(version));
  try {
    if (typeof version !== "string" || !cacheVersion.test(version)) throw new Error("unsafe version");
    if (dirname(await realpath(cached)) !== await realpath(parent)) throw new Error("outside the plugin cache");
    const manifest = JSON.parse(await readFile(join(cached, ".codex-plugin", "plugin.json"), "utf8"));
    if (manifest.name !== "factory" || manifest.version !== version) throw new Error("manifest mismatch");
  } catch (e) {
    throw new Error(`${plugin} is installed, but ${destination} is missing and its cached copy ${cached} cannot be verified (${e.message}). The install was rolled back. Restore ${destination} from a known Factory copy, or accept losing the installed copy with \`codex plugin remove ${plugin}\`, then rerun.`);
  }
  await cp(cached, backup, { recursive: true });
  return { ...prior, backup };
}
async function removeRegistration(plugin) {
  try {
    codex(["remove", plugin, "--json"]);
  } catch (e) {
    if (!/not installed|not found|unknown/i.test(String(e.stderr ?? e.message))) throw e;
  }
}
// Undo in dependency order: the prior source must be back before Codex re-adds it, and the
// candidate catalog must still resolve while Codex re-adds or removes the registration.
async function rollback(done, { plugin, prior, previous, snapshot: { bytes, mode } }) {
  if (done.next) await rm(destination, { recursive: true, force: true });
  if (done.previous) await rename(previous, destination);
  if (done.add) {
    if (!prior.registered) await removeRegistration(plugin);
    else if (!prior.backup) codex(["add", plugin, "--json"]);
    else {
      await cp(prior.backup, destination, { recursive: true });
      try {
        codex(["add", plugin, "--json"]);
      } finally {
        await rm(destination, { recursive: true, force: true });
      }
    }
    if (prior.disabled)
      console.error(`${plugin} was disabled before this install and Codex re-enabled it on restore; disable it again in Codex.`);
  }
  if (done.catalog) await (bytes ? writeCatalog(bytes, mode) : rm(marketplace));
}
async function swapInstall(staged, snapshot, nextCatalog, probes) {
  const { catalog, mode } = snapshot;
  const { name: catalogName } = nextCatalog;
  const plugin = `factory@${catalogName}`;
  migrating = await legacyPresent(catalog);
  await mkdir(dirname(destination), { recursive: true });
  const transaction = await mkdtemp(join(dirname(destination), ".factory-install-"));
  const next = join(transaction, "next");
  const previous = join(transaction, "previous");
  const done = {};
  let prior;
  try {
    if (catalog !== nextCatalog) {
      await writeCatalog(JSON.stringify(nextCatalog, null, 2) + "\n", mode);
      done.catalog = true;
    }
    await checkMarketplace(catalogName);
    const hadCopy = await exists(destination);
    prior = await priorRegistration(catalogName, plugin, hadCopy, join(transaction, "cached"));
    await cp(staged, next, { recursive: true, dereference: true });
    if (hadCopy) {
      await rename(destination, previous);
      done.previous = true;
    }
    await rename(next, destination);
    done.next = true;
    done.add = true;
    await activate(plugin, probes);
  } catch (e) {
    try {
      await rollback(done, { plugin, prior, previous, snapshot });
    } catch (failure) {
      throw new Error(`${e.message}\nFactory rollback failed: ${failure.message}\nCheck ${transaction} for a backup.`);
    }
    await rm(transaction, { recursive: true, force: true });
    throw e;
  }
  await rm(transaction, { recursive: true, force: true });
  // Only now, with factory committed, is the old plugin removed.
  if (migrating) await removeLegacy(catalogName);
}
async function install() {
  if (process.platform !== "darwin")
    throw new Error("This release is supported on macOS execution hosts only.");
  // Validate early and re-read after staging so intervening catalog edits survive.
  withFactoryMarketplaceEntry((await readCatalog()).catalog);
  const staged = await stageVerified();
  const probes = await import(
    pathToFileURL(join(staged, "scripts", "probe.mjs")).href
  );
  await stampInstallation(staged);
  const homes = [factoryHome];
  if (await legacyPresent((await readCatalog()).catalog)) homes.push(legacy.store);
  await withInstallReservation(homes, async () => {
    const snapshot = await readCatalog();
    const nextCatalog = withFactoryMarketplaceEntry(snapshot.catalog);
    await swapInstall(staged, snapshot, nextCatalog, probes);
  });
  console.log(
    `Installed a standalone copy at ${destination}. Factory is experimental; routing remains at this machine's saved setting (off on first install). Start a new Codex task${withClaude ? " and Claude session" : ""} to load the plugin and review/trust its hooks. Then run doctor and explicitly enable model-directed mode with \`enable manual\` (\`automatic\` remains a compatibility alias).`,
  );
}
try {
  await install();
} catch (e) {
  console.error(e.message);
  if (migrating)
    report.push(
      `the install failed, so ${LEGACY.name} was left installed; rerun after fixing the error above`,
    );
  process.exitCode = 1;
} finally {
  if (report.length)
    console.log(
      `Migration from ${LEGACY.name}:\n` + report.map((line) => `  - ${line}`).join("\n"),
    );
  await rm(temp, { recursive: true, force: true });
}
