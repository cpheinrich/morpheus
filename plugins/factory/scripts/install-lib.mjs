// Pure helpers for scripts/install.mjs. This module must stay free of dependencies: the
// installer runs it before the package's node_modules exist.
import { join } from "node:path";

const factoryEntry = {
  name: "factory",
  source: { source: "local", path: "./plugins/factory" },
  policy: { installation: "AVAILABLE", authentication: "ON_INSTALL" },
  category: "Development",
};

export function withFactoryMarketplaceEntry(catalog = { name: "personal", plugins: [] }) {
  if (typeof catalog?.name !== "string" || !/^[A-Za-z0-9_-]+$/.test(catalog.name) ||
      !Array.isArray(catalog.plugins) || catalog.plugins.some(p => typeof p?.name !== "string"))
    throw new Error("Invalid existing personal marketplace");
  const existing = catalog.plugins.filter(p => p.name === factoryEntry.name);
  if (existing.length > 1 || (existing.length === 1 &&
      (existing[0].source?.source !== factoryEntry.source.source ||
       existing[0].source?.path !== factoryEntry.source.path)))
    throw new Error("Existing factory marketplace entry has a different or ambiguous source. Resolve it explicitly before installing.");
  return existing.length ? catalog : { ...catalog, plugins: [...catalog.plugins, factoryEntry] };
}

// The package was called codex-claude until 2026-10-31. An earlier install leaves these
// behind; migrating them is part of installing factory, and each step is reported.
export const LEGACY = Object.freeze({
  name: "codex-claude",
  claudePlugin: "codex-claude@codex-claude-local",
  claudeMarketplace: "codex-claude-local",
  statusLinePattern: /plugins\/codex-claude\/scripts\/claude-statusline\.mjs/,
});

export function legacyPaths(home) {
  return {
    install: join(home, "plugins", LEGACY.name),
    store: join(home, ".local", "share", LEGACY.name),
    config: join(home, ".local", "share", LEGACY.name, "config.json"),
    statusLineChain: join(home, ".local", "share", LEGACY.name, "statusline-chain.json"),
  };
}

// Settings that keep their meaning across the rename. `threshold` is deliberately
// dropped: it used to be "percent remaining" and now means "percent used", so an old
// value would route in reverse. `subscriptionModels` was deprecated by factory and is
// dropped rather than carried as noise. Unknown keys are left out so the strict schema
// still parses the result.
const CARRIED = [
  "mode",
  "maxConcurrent",
  "disconnectGraceSeconds",
  "maxRunSeconds",
  "maxSupervisionReplies",
  "memorySharing",
  "modelFallback",
  "modelMap",
  "effortMap",
  "codexModels",
  "codexModelMap",
  "codexEffortMap",
  "projects",
  "memorySources",
];
export function migrateConfig(legacy) {
  const next = {};
  const dropped = [];
  for (const [key, value] of Object.entries(legacy ?? {})) {
    if (CARRIED.includes(key)) next[key] = value;
    else if (key !== "version") dropped.push(key);
  }
  return { config: next, dropped };
}

// Whether an install writes settings at all. It never replaces a factory config.json, whose
// `mode` is this machine's own opt-in choice, and with no old install it writes nothing, so
// Factory stays at its default `off`. Only an old install's saved settings carry over.
export function settingsMigration(hasFactoryConfig, legacy) {
  if (!legacy) return { skip: "no old config.json" };
  if (hasFactoryConfig)
    return { skip: "factory already has a config.json; the old one was left alone" };
  return migrateConfig(legacy);
}

// What the Claude status line should be once the old recorder is gone: whatever it
// had chained, or nothing. Returns undefined when the old recorder is not installed.
export function legacyStatusLine(settings, chain) {
  const command = settings?.statusLine?.command;
  if (!command || !LEGACY.statusLinePattern.test(command)) return undefined;
  return { statusLine: chain?.previous ?? null };
}

// The personal Codex marketplace without the old entry; null when nothing changes.
export function withoutLegacyMarketplaceEntry(catalog) {
  const plugins = catalog?.plugins;
  if (!Array.isArray(plugins)) return null;
  const kept = plugins.filter((p) => p?.name !== LEGACY.name);
  if (kept.length === plugins.length) return null;
  return { ...catalog, plugins: kept };
}

// What a staged install never copies: dependency and build output (the nested host package
// builds only when its explicit setup runs) and private operator configuration,
// which lives in FACTORY_HOME and must not ride along if one was dropped into a checkout.
const NOT_INSTALLED = new Set(["node_modules", ".git", "__pycache__", "dist", "hosts.json", "factory.json", "fleet-controller.json", "fleet-studio.json", ".env"]);
export function installCopyFilter(path) {
  const name = path.split("/").pop();
  return !NOT_INSTALLED.has(name) && !name.startsWith(".env.");
}
