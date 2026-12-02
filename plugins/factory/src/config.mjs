import { z } from "zod";
import { homedir } from "node:os";
import { join } from "node:path";
import { readFile, stat } from "node:fs/promises";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
const exec = promisify(execFile);

export const home = () =>
  process.env.FACTORY_HOME ||
  join(homedir(), ".local", "share", "factory");
export const fleetControllerPath = () => join(home(), "fleet-controller.json");
export const modeSchema = z.enum(["off", "manual", "automatic"]);
/**
 * Repository-owned release status. Factory is experimental and ships off: installing or
 * updating it enables nothing. A machine opts in only through its own private
 * `config.json` `mode` (`bridge.mjs enable manual|automatic`), which every reinstall keeps.
 */
export const release = Object.freeze({ status: "experimental", defaultMode: "off" });
// Whether this machine has opted in. A global `off` beats every project or task choice.
export const activation = (config) => ({
  status: release.status,
  mode: config.mode,
  enabled: config.mode !== "off",
});
/**
 * A Claude model id or family alias as the CLI's --model accepts it, optionally with the
 * bracketed context suffix the CLI understands (`sonnet[1m]`). The first character may
 * not be a dash, so a value can never be read by the CLI as another flag.
 */
export const modelIdPattern = /^[a-zA-Z0-9][a-zA-Z0-9_.-]*(\[[a-zA-Z0-9]+\])?$/;
export const fleetProvider = z.enum(["codex", "claude"]);
export const fleetModel = z.string().regex(/^[a-zA-Z0-9_-][a-zA-Z0-9_.-]{0,127}$/);
export const workerSpeed = z.enum(["standard", "fast"]);
/**
 * Aliases that resolve to whatever the CLI currently considers best are refused: the
 * subscription allowlist existed to stop one of these selecting a paid-credit-only
 * model, and that is the only part of it worth keeping. A family alias (opus, sonnet,
 * haiku, fable) or a full id names one thing and is passed through.
 */
export const MOVING_MODEL_ALIASES = new Set(["best", "latest", "default", "newest", "auto"]);
const fixedModel = z
  .string()
  .regex(modelIdPattern)
  .refine((model) => !MOVING_MODEL_ALIASES.has(model.toLowerCase()), {
    message: "A moving alias (best, latest, default, newest, auto) cannot be the fallback model.",
  });
/**
 * A reference to a secret, never the secret itself: `env:NAME`, `secret:/path` (a 0600
 * file) or `exec:/path/to/command arg…` (a command whose stdout is the value, split on
 * whitespace and run without a shell). The exec form is what lets a credentials manager
 * such as `darwin-env get NAME` stay the single source of truth.
 */
export const SECRET_REF_PREFIXES = ["env:", "secret:", "exec:"];
export const secretRef = z
  .string()
  .min(1)
  .refine((v) => SECRET_REF_PREFIXES.some((p) => v.startsWith(p) && v.length > p.length), {
    message: "keyRef must be env:NAME, secret:path or exec:command, never a raw key",
  });
export const configSchema = z
  .object({
    version: z.literal(1).default(1),
    mode: modeSchema.default(release.defaultMode),
    // A pooled gateway is used while its account is below this share of usage; at or
    // above it the coordinator falls back to native. 90 leaves a little headroom.
    threshold: z.number().min(1).max(100).default(90),
    gateways: z
      .array(
        z.object({
          name: z.string().min(1),
          provider: z.enum(["claude", "codex"]),
          baseUrl: z.string().min(1),
          keyRef: secretRef,
        }),
      )
      .default([]),
    // The sub2api admin login that reads gateway quota. References, never values: the
    // bridge service inherits the environment of whichever session first started it,
    // which is rarely the shell that exported FACTORY_ADMIN_EMAIL, so an `exec:` or
    // `secret:` reference is what makes quota readable from a desktop session. Absent,
    // the service falls back to FACTORY_ADMIN_EMAIL / FACTORY_ADMIN_PASSWORD in its env.
    admin: z
      .object({ emailRef: secretRef, passwordRef: secretRef })
      .nullable()
      .default(null),
    maxConcurrent: z.number().int().min(1).max(8).default(2),
    disconnectGraceSeconds: z.number().int().min(5).max(300).default(60),
    maxRunSeconds: z.number().int().min(10).max(28800).default(7200),
    maxSupervisionReplies: z.number().int().min(0).max(50).default(8),
    memorySharing: z.boolean().default(false),
    // Deprecated and ignored: earlier releases launched only models in this list, which
    // blocked every model the Claude CLI gained after the plugin shipped. The CLI is the
    // authority on what the subscription can run (an unavailable id fails the run with a
    // clear error and no cost). Accepted so an installed configuration keeps parsing.
    subscriptionModels: z.array(z.string().regex(modelIdPattern)).optional(),
    // Used when neither an explicit model nor modelMap names one for the active Codex model.
    // Codex ships models faster than this map is updated; "gpt-6.1-sol" blocked delegation
    // until the user was asked to pick a Claude model. A family alias follows whatever the
    // installed Claude CLI resolves it to. null restores the refusal.
    modelFallback: fixedModel.nullable().default("opus"),
    modelMap: z.record(z.string(), z.string()).default({
      "gpt-6-astra": "opus",
      "gpt-5.6-sol": "opus",
      "gpt-5.6-terra": "sonnet",
      "gpt-5.6-luna": "haiku",
      "gpt-5.5": "opus",
    }),
    effortMap: z
      .record(z.string(), z.enum(["low", "medium", "high", "xhigh", "max"]))
      .default({
        none: "low",
        minimal: "low",
        low: "low",
        medium: "medium",
        high: "high",
        xhigh: "xhigh",
        max: "max",
        ultra: "max",
      }),
    // Claude-coordinated sessions delegate to Codex with these explicit mappings.
    codexModels: z
      .array(z.string().regex(/^[a-zA-Z0-9_.-]+$/))
      .default([
        "gpt-6-astra",
        "gpt-5.6-sol",
        "gpt-5.6-terra",
        "gpt-5.6-luna",
        "gpt-5.5",
      ]),
    codexModelMap: z.record(z.string(), z.string()).default({
      fable: "gpt-6-astra",
      opus: "gpt-5.6-sol",
      sonnet: "gpt-5.6-terra",
      haiku: "gpt-5.6-luna",
    }),
    codexEffortMap: z
      .record(
        z.string(),
        z.enum(["minimal", "low", "medium", "high", "xhigh", "max", "ultra"]),
      )
      .default({
        low: "low",
        medium: "medium",
        high: "high",
        xhigh: "xhigh",
        max: "max",
      }),
    projects: z.record(z.string(), modeSchema).default({}),
    // File paths must be explicitly selected; never expose the entire cross-project Codex store.
    memorySources: z
      .record(
        z.string(),
        z.object({
          codex: z.array(z.string()).default([]),
          claude: z.array(z.string()).default([]),
        }),
      )
      .default({}),
  })
  .strict();
export const defaults = () => configSchema.parse({});
// The primary is the agent coordinating the conversation, running on this host's native
// login. A gateway is a separate pooled subscription reached as an API, so any gateway is a
// delegate, including one of the coordinator's own provider: only the coordinator's own
// native login is excluded, because handing work to it would be circular. Calling the Factory
// delegation tool is itself the delegation decision: it picks the gateway with the most
// headroom below the threshold, then falls back to the other provider's native subscription.
// `manual` and the legacy `automatic` value therefore differ only as saved compatibility labels;
// neither value dispatches a user prompt by itself. A result delegates when it names a gateway
// or another provider (see `delegates`).
export function route(config, task, gateways, operation, primary = "codex") {
  const mode = config.projects[task.project] ?? config.mode;
  if (config.mode === "off" || mode === "off" || task.disabled)
    return { executor: primary, reason: "Delegation disabled" };
  const below = (gateways ?? []).filter(
    (g) => g.usedPercent != null && g.usedPercent < config.threshold,
  );
  const roomiest = (list) =>
    list.reduce((a, b) => (b.usedPercent < a.usedPercent ? b : a));
  const describe = (g) =>
    `${g.name} gateway (${g.provider}) at ${g.usedPercent}% used, below ${config.threshold}%`;
  const override = operation ?? task.override;
  if (override === "codex" || override === "claude") {
    const pooled = below.filter((g) => g.provider === override);
    if (pooled.length) {
      const g = roomiest(pooled);
      return { executor: override, reason: `Explicit override; ${describe(g)}`, gateway: g };
    }
    return override === primary
      ? { executor: primary, reason: `Explicit override; no ${override} gateway below ${config.threshold}%, so it stays here` }
      : { executor: override, reason: `Explicit override; native ${override} on this host` };
  }
  if (below.length === 0) {
    const other = primary === "codex" ? "claude" : "codex";
    return {
      executor: other,
      reason: `Factory delegation requested; no gateway is below ${config.threshold}% used, so use native ${other} on this host`,
    };
  }
  const best = roomiest(below);
  return { executor: best.provider, reason: `${describe(best)}; most headroom`, gateway: best };
}
// Whether a routing decision hands the work to a worker. Staying with the coordinator's own
// native login is the one route that does not.
export const delegates = (decision, primary) =>
  Boolean(decision.gateway) || decision.executor !== primary;
// A worker never inherits a credential the configuration names: the admin login and every
// gateway's key variable. The provider's own variables are the exception. Native mode
// strips every ANTHROPIC_*/OPENAI_* variable, so by now one is present only because the
// selected gateway route set it, even when a keyRef names that same variable.
const ROUTE_VARIABLES = new Set(["ANTHROPIC_AUTH_TOKEN", "ANTHROPIC_BASE_URL", "OPENAI_API_KEY"]);
export function withoutReferencedSecrets(env, config) {
  const refs = [
    ...config.gateways.map((g) => g.keyRef),
    ...(config.admin ? [config.admin.emailRef, config.admin.passwordRef] : []),
  ];
  const clean = { ...env };
  for (const ref of refs) {
    const name = ref.startsWith("env:") ? ref.slice(4) : null;
    if (name && !ROUTE_VARIABLES.has(name)) delete clean[name];
  }
  return clean;
}

// Resolve a key reference to its value at spawn time. `env:NAME` reads the named
// environment variable; `secret:path` reads a 0600 file; `exec:command arg…` runs the
// command without a shell and takes its trimmed stdout. Never a raw key, and the value
// is never logged: errors name the reference, not what it produced.
export async function resolveKeyRef(keyRef, { run = exec, env = process.env } = {}) {
  if (keyRef.startsWith("env:")) {
    const value = env[keyRef.slice(4)];
    if (!value) throw new Error(`Environment variable ${keyRef.slice(4)} is not set`);
    return value;
  }
  if (keyRef.startsWith("secret:")) {
    const path = keyRef.slice(7);
    try {
      const info = await stat(path);
      if (info.mode & 0o077)
        throw new Error(`has group/world permissions; chmod 600 ${path}`);
      return (await readFile(path, "utf8")).trim();
    } catch (error) {
      throw new Error(`Cannot read secret ${path}: ${error.message}`);
    }
  }
  if (keyRef.startsWith("exec:")) {
    const [command, ...args] = keyRef.slice(5).trim().split(/\s+/);
    if (!command) throw new Error(`Invalid keyRef "${keyRef}": exec: needs a command`);
    let stdout;
    try {
      ({ stdout } = await run(command, args, {
        env,
        encoding: "utf8",
        timeout: 15000,
        maxBuffer: 64 * 1024,
        stdio: ["ignore", "pipe", "ignore"],
      }));
    } catch (error) {
      // The child's stderr and stdout stay out of the message: they may hold the value.
      throw new Error(
        `Cannot resolve ${keyRef}: ${command} ${typeof error.code === "number" ? `exited ${error.code}` : `could not run (${error.code ?? error.message})`}`,
      );
    }
    const value = String(stdout).trim();
    if (!value) throw new Error(`Cannot resolve ${keyRef}: ${command} printed nothing`);
    return value;
  }
  throw new Error(`Invalid keyRef "${keyRef}": use env:NAME, secret:path or exec:command`);
}

// The sub2api admin login used to read gateway quota. Configured references win; the
// service's own FACTORY_ADMIN_EMAIL / FACTORY_ADMIN_PASSWORD are the fallback. A
// reference that cannot be resolved reports why instead of throwing, so doctor and
// inspect can show the reason while routing fails closed on the missing quota.
export async function resolveAdminCredentials(config, options = {}) {
  const env = options.env ?? process.env;
  if (!config.admin)
    return {
      adminEmail: env.FACTORY_ADMIN_EMAIL,
      adminPassword: env.FACTORY_ADMIN_PASSWORD,
      source: env.FACTORY_ADMIN_EMAIL && env.FACTORY_ADMIN_PASSWORD ? "env" : "missing",
    };
  try {
    const [adminEmail, adminPassword] = await Promise.all([
      resolveKeyRef(config.admin.emailRef, options),
      resolveKeyRef(config.admin.passwordRef, options),
    ]);
    return { adminEmail, adminPassword, source: "config" };
  } catch (error) {
    return { adminEmail: undefined, adminPassword: undefined, source: "config", error: error.message };
  }
}

// Each gateway request is bounded so an unresponsive gateway reads as unknown quota
// instead of holding an inspection or a start open.
const GATEWAY_TIMEOUT_MS = 15000;

// Read the provider pools in sub2api Simple Mode. The roomiest eligible account
// gives its pool a score; sub2api chooses which account serves each request.
export async function readGatewayQuota(
  gateways,
  { adminEmail, adminPassword, adminKey, fetchImpl = globalThis.fetch, now } = {},
) {
  if (!gateways.length) return [];
  if (!adminKey && (!adminEmail || !adminPassword))
    return gateways.map((g) => ({ ...g, usedPercent: null }));
  const baseUrl = gateways[0].baseUrl.replace(/\/+$/, "");
  const inventory = gatewayInventory(baseUrl, { adminEmail, adminPassword, adminKey, fetchImpl });
  const pools = new Map();
  return Promise.all(gateways.map(async (gateway) => {
    if (gateway.baseUrl.replace(/\/+$/, "") !== baseUrl)
      return { ...gateway, usedPercent: null, error: "Gateway origin differs from the admin origin" };
    const { provider } = gateway;
    if (!pools.has(provider))
      pools.set(provider, inventory.then((result) => poolUsage(result, provider, now, Boolean(adminKey))));
    try {
      return { ...gateway, ...await pools.get(provider) };
    } catch (error) {
      return { ...gateway, usedPercent: null, error: error.message };
    }
  }));
}

async function quotaHeaders(baseUrl, { adminEmail, adminPassword, adminKey, fetchImpl }) {
  if (adminKey) return { "x-api-key": adminKey };
  const login = await fetchImpl(`${baseUrl}/api/v1/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email: adminEmail, password: adminPassword }),
    redirect: "error",
    signal: AbortSignal.timeout(GATEWAY_TIMEOUT_MS),
  });
  if (!login.ok) throw new Error(`login HTTP ${login.status}`);
  const token = (await login.json())?.data?.access_token;
  if (!token) throw new Error("no access token");
  return { authorization: `Bearer ${token}` };
}

async function gatewayInventory(baseUrl, options) {
  const headers = await quotaHeaders(baseUrl, options);
  const get = (path) => options.fetchImpl(`${baseUrl}/api/v1/admin${path}`, {
    headers, redirect: "error",
    signal: AbortSignal.timeout(GATEWAY_TIMEOUT_MS),
  });
  const items = [];
  for (let page = 1, pages = 1; page <= pages; page++) {
    const response = await get(`/accounts?page=${page}`);
    if (!response.ok) throw new Error(`accounts HTTP ${response.status}`);
    const data = (await response.json())?.data;
    if (!Array.isArray(data?.items)) throw new Error("accounts response has no items");
    items.push(...data.items);
    pages = data.pages ?? 1;
  }
  return { get, items };
}

function eligibleGatewayAccount(account, platform, now) {
  const planType = account.credentials?.plan_type;
  const plan = typeof planType === "string" ? planType.trim().toLowerCase() : "";
  return account.platform === platform && account.type === "oauth"
    && (platform !== "openai" || !["", "free", "abnormal"].includes(plan))
    && account.status === "active" && account.schedulable === true
    && !(account.auto_pause_on_expired && Number.isFinite(account.expires_at) && account.expires_at * 1000 <= now)
    && ![account.rate_limit_reset_at, account.overload_until, account.temp_unschedulable_until]
      .some((until) => until && Date.parse(until) > now);
}

async function poolUsage({ get, items }, provider, now, scoped) {
  const platform = provider === "claude" ? "anthropic" : "openai";
  const checkedAt = now ?? Date.now();
  const accounts = items.filter((account) => eligibleGatewayAccount(account, platform, checkedAt) &&
    (!scoped || !Number.isFinite(account.expires_at) || account.expires_at * 1000 > checkedAt));
  const readings = await Promise.allSettled(
    accounts.map((account) => gatewayAccountUsage(get, account, provider, now, scoped)),
  );
  let best = { usedPercent: null };
  for (const reading of readings) {
    if (reading.status === "rejected") {
      if (best.usedPercent == null && !best.error) best = { usedPercent: null, error: reading.reason.message };
      continue;
    }
    const usage = reading.value;
    if (usage.usedPercent != null && (best.usedPercent == null || usage.usedPercent < best.usedPercent))
      best = usage;
  }
  return best;
}

async function scopedCodexUsage(get, account, now) {
  const response = await get(`/openai/accounts/${encodeURIComponent(account.id)}/quota`);
  if (!response.ok) throw new Error(`Codex quota HTTP ${response.status}`);
  const rate = (await response.json())?.data?.rate_limit;
  if (rate?.limit_reached === true || rate?.allowed === false) return { usedPercent: 100 };
  const source = {};
  for (const window of [rate?.primary_window, rate?.secondary_window]) {
    const name = { 18000: "5h", 604800: "7d" }[window?.limit_window_seconds];
    if (!name || !Number.isFinite(window.reset_at)) continue;
    source[`codex_${name}_used_percent`] = window.used_percent;
    source[`codex_${name}_reset_at`] = window.reset_at;
  }
  return accountUsage("codex", source, now ?? Date.now());
}

async function gatewayAccountUsage(get, account, provider, now, scoped) {
  // Scoped Codex reads use the dedicated upstream quota endpoint. The legacy
  // account usage endpoint can spend a model request and timestamp an old snapshot.
  if (scoped && provider === "codex") return scopedCodexUsage(get, account, now);
  if (provider === "codex") return accountUsage(provider, account.extra ?? {}, now ?? Date.now());
  // Claude's stored 5h counter has no reset. Read usage through sub2api's upstream cache.
  const id = encodeURIComponent(account.id);
  const response = await get(`/accounts/${id}/usage?source=active&force=true`);
  if (!response.ok) throw new Error(`usage HTTP ${response.status}`);
  const data = (await response.json())?.data;
  if (!data || typeof data !== "object") throw new Error("usage response has no data");
  return accountUsage(provider, data, now ?? Date.now());
}

// An account is as full as its most-used window: a subscription with an empty 5-hour
// window but a nearly spent week has no headroom. A window whose reset time has passed is
// skipped, since its figure belongs to a finished window; a window with no reset time is
// counted as read. A missing, non-numeric or negative figure is unreadable, not zero.
// `source` is Claude's live usage data (`five_hour`/`seven_day` of
// `{ utilization (percent), resets_at }` and `updated_at`) or Codex's stored account extra.
// Returns usedPercent null when no window is readable, which routing treats as no headroom.
export function accountUsage(provider, source, now = Date.now()) {
  const live = (resetAt) => {
    if (resetAt == null) return true;
    const ms = typeof resetAt === "number" ? resetAt * 1000 : Date.parse(resetAt);
    return !Number.isFinite(ms) || ms > now;
  };
  const claude = provider === "claude";
  const windows = claude
    ? [
        { name: "5h", used: source.five_hour?.utilization, resetAt: source.five_hour?.resets_at },
        { name: "7d", used: source.seven_day?.utilization, resetAt: source.seven_day?.resets_at },
      ]
    : [
        { name: "5h", used: source.codex_5h_used_percent, resetAt: source.codex_5h_reset_at },
        { name: "7d", used: source.codex_7d_used_percent, resetAt: source.codex_7d_reset_at },
      ];
  const stamp = claude ? source.updated_at : source.codex_usage_updated_at;
  const updatedAt = typeof stamp === "string" && stamp ? stamp : null;
  const read = windows
    .filter((w) => Number.isFinite(w.used) && w.used >= 0 && live(w.resetAt))
    .map((w) => ({ name: w.name, usedPercent: Math.round(w.used) }));
  if (!read.length) return { usedPercent: null, windows: {}, updatedAt };
  return {
    usedPercent: Math.max(...read.map((w) => w.usedPercent)),
    windows: Object.fromEntries(read.map((w) => [w.name, w.usedPercent])),
    updatedAt,
  };
}
// Claude exposes subscription windows only to its status line, which records them.
// A snapshot older than maxAgeMs is unknown, never a reason to assume headroom.
export function claudeRemaining(snapshot, now = Date.now(), maxAgeMs = 20 * 60000) {
  if (
    !snapshot ||
    !Number.isFinite(snapshot.recordedAt) ||
    now - snapshot.recordedAt > maxAgeMs ||
    snapshot.recordedAt > now + 60000
  )
    return null;
  const windows = ["five_hour", "seven_day"]
    .map((name) => snapshot.rateLimits?.[name])
    .filter((v) => v != null);
  if (
    !windows.length ||
    windows.some(
      (v) =>
        !Number.isFinite(v.used_percentage) ||
        v.used_percentage < 0 ||
        v.used_percentage > 100 ||
        !Number.isFinite(v.resets_at) ||
        v.resets_at * 1000 <= now,
    )
  )
    return null;
  return Math.min(...windows.map((v) => 100 - v.used_percentage));
}
/**
 * The Claude model and effort for a delegated run, with where the model came from:
 * `override` (named by the user for this run), `mapped` (modelMap), or `fallback`
 * (modelFallback, when the active Codex model has no mapping). The provenance travels
 * with the run's selection so a coordinator can say what ran without asking.
 */
const UNSUPPORTED_MODEL =
  "Unsupported Claude model identifier. Pass a full model id or a family alias as `claude --model` accepts it.";
// Override first, then modelMap, then modelFallback; a source with an empty model is
// reported as unsupported rather than falling through.
function chosenModel(config, requested, override) {
  const mapped = requested == null ? undefined : config.modelMap[requested];
  const fallback = config.modelFallback ?? null;
  if (override.model != null) return [override.model, "override"];
  if (mapped != null) return [mapped, "mapped"];
  if (fallback) return [fallback, "fallback"];
  return [undefined, undefined];
}
function assertModelAllowed(model, source, requested) {
  if (!model && source) throw new Error(UNSUPPORTED_MODEL);
  if (!model)
    throw new Error(
      `No Claude model mapping for Codex model "${requested ?? "unknown"}" and modelFallback is disabled. Add it to modelMap, set modelFallback (for example "opus"), or pass an explicit model.`,
    );
  if (typeof model !== "string" || !modelIdPattern.test(model))
    throw new Error(UNSUPPORTED_MODEL);
  if (MOVING_MODEL_ALIASES.has(model.toLowerCase()))
    throw new Error(
      `Claude model alias "${model}" moves with releases and could select a paid-credit-only model; name the model explicitly.`,
    );
}
export function modelSelection(config, snapshot, override = {}) {
  const requested = snapshot.model ?? null;
  const [model, source] = chosenModel(config, requested, override);
  const effort = override.effort ?? config.effortMap[snapshot.reasoningEffort];
  assertModelAllowed(model, source, requested);
  if (!["low", "medium", "high", "xhigh", "max"].includes(effort))
    throw new Error("No effort mapping for the current Codex selection.");
  return {
    model,
    effort,
    source,
    codexModel: requested,
    ...(source === "fallback"
      ? { reason: `No modelMap entry for Codex model "${requested ?? "unknown"}"; used modelFallback "${model}".` }
      : {}),
  };
}
export function permissionMode(snapshot) {
  // Approval mode and filesystem confinement are independent. No prompt-only sandbox emulation.
  if (snapshot.sandbox?.type !== "dangerFullAccess")
    throw new Error(
      "This version delegates only verified full-access sessions. Restricted sandbox inheritance is not yet supported; permissions were not widened.",
    );
  if (snapshot.approvalPolicy === "never") return "bypassPermissions";
  if (snapshot.approvalPolicy === "on-request") return "default";
  throw new Error("Unsupported approval policy; delegation refused.");
}
export function subscriptionEnv(env) {
  const clean = { ...env };
  for (const key of Object.keys(clean)) {
    if (
      /^(ANTHROPIC_|CLAUDE_CODE_(USE_|OAUTH_TOKEN|API_KEY|BASE_URL|SIMPLE|SAFE_MODE|EFFORT_LEVEL|PROJECT_DIR_NAME)|FACTORY_ADMIN_)/.test(
        key,
      ) ||
      key === "CLAUDECODE"
    )
      delete clean[key];
  }
  return { ...clean, [delegatedMarker]: "1" };
}
export function codexSelection(config, session = {}, override = {}) {
  const family = /\b(fable|opus|sonnet|haiku)\b/.exec(
    String(session.model || "").replace(/[-_]/g, " "),
  )?.[1];
  const model = override.model ?? config.codexModelMap[family];
  const effort = codexWorkerEffort(config, override.effort ?? session.effort);
  if (model && !config.codexModels.includes(model))
    throw new Error(
      "No approved Codex model mapping. Configure codexModelMap/codexModels explicitly.",
    );
  if (override.effort && !effort)
    throw new Error("Unsupported Codex effort override.");
  // An unknown Claude model or effort defers to Codex's own configured default.
  return { model: model ?? null, effort: effort ?? null };
}
const codexEfforts = new Set(["none", "minimal", "low", "medium", "high", "xhigh", "max", "ultra"]);
export function codexWorkerEffort(config, effort) {
  if (!effort) return null;
  if (!codexEfforts.has(effort)) return null;
  // The provider-neutral contract includes the cross-provider edge values. Current Codex
  // models use low/max at those edges, including saved configs created before these aliases.
  return config.codexEffortMap[effort] ?? { minimal: "low", ultra: "max" }[effort] ?? effort;
}
export function codexRootEffort(effort) {
  if (!effort || !codexEfforts.has(effort)) return null;
  // A Codex root already speaks native Codex effort. Only translate the two neutral edge aliases;
  // codexEffortMap belongs to the Claude-to-Codex boundary and must not rewrite native choices.
  return { minimal: "low", ultra: "max" }[effort] ?? effort;
}
// Claude permission modes map onto Codex's sandbox. Nothing is widened: only an
// explicit bypass reaches full access, and unknown modes refuse.
export function codexPermission(mode, writableRoots = []) {
  if (mode === "bypassPermissions")
    return {
      name: "danger-full-access",
      args: ["--dangerously-bypass-approvals-and-sandbox"],
    };
  // Codex exec cannot ask, so a mode that asks before every edit (`default`) may only read.
  const sandbox = { plan: "read-only", default: "read-only", acceptEdits: "workspace-write", auto: "workspace-write" }[mode];
  if (!sandbox)
    throw new Error(
      `Claude permission mode ${mode ?? "unknown"} has no verified Codex sandbox; delegation refused.`,
    );
  const args = [
    "-c",
    `sandbox_mode="${sandbox}"`,
    "-c",
    'approval_policy="never"',
  ];
  // A linked worktree keeps its Git metadata outside the checkout; commits need it. Other
  // task-owned checkouts are writable roots too. A read-only sandbox receives none.
  if (sandbox === "workspace-write" && writableRoots.length)
    args.push(
      "-c",
      `sandbox_workspace_write.writable_roots=${JSON.stringify(writableRoots)}`,
    );
  return { name: sandbox, args };
}
export function codexEnv(env) {
  const clean = { ...env };
  for (const key of Object.keys(clean))
    if (
      /^(OPENAI_|CODEX_API_KEY|CODEX_THREAD_ID|CLAUDE_CODE_SESSION_ID|FACTORY_ADMIN_)/.test(key) ||
      key === "CLAUDECODE"
    )
      delete clean[key];
  return { ...clean, [delegatedMarker]: "1" };
}
// Set on every delegated worker so its own copy of this plugin never delegates back.
export const delegatedMarker = "FACTORY_DELEGATED";
