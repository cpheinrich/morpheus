import { rm } from "node:fs/promises";
import { isAbsolute } from "node:path";
import { z } from "zod";
import { assertInspectionExecutable, createInspectionRuntime, prepareInspectionGraph } from "./fleet-inspection.mjs";
import { materializeSourceSnapshot, sourceSnapshotDefaults } from "./fleet-source-snapshot.mjs";
import { deepSourceOperation, isContextAction, querySourceContext, querySourceGraph } from "./fleet-source-tools.mjs";
import { createWarmSourceReader } from "./fleet-warm-source.mjs";

const directory = z.string().refine(value => isAbsolute(value) && !/[\x00-\x1f\x7f]/.test(value));
export const deepSourceEnrollment = z.strictObject({
  scratch: directory,
  projects: z.array(z.string().regex(/^[A-Za-z0-9_-]{1,128}$/)).min(1).max(16),
  contextBinary: directory.optional(),
  tantivyPython: directory.optional(),
  graphBinary: directory.optional(),
  snapshotBlobMiB: z.number().int().min(1).max(64).default(sourceSnapshotDefaults.snapshotBlobMiB),
  snapshotTotalMiB: z.number().int().min(1).max(512).default(sourceSnapshotDefaults.snapshotTotalMiB),
}).refine(config => config.contextBinary || config.graphBinary);

const inactiveMs = 5 * 60_000;
const retryMs = 30_000;
const maxSnapshots = 2;
const maxSavedResults = 16;
const preparing = reason => ({ status: "preparing", reason });
const unavailable = reason => ({ status: "unavailable", reason });

function contextServer(config, { root, temp }) {
  const env = { PATH: "/usr/bin:/bin", HOME: temp, TMPDIR: temp, LC_ALL: "C",
    MORPHEUS_CONTEXT_WORKTREE_PIN: "1", GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: "/dev/null",
    GIT_OPTIONAL_LOCKS: "0", GIT_NO_LAZY_FETCH: "1", GIT_ALLOW_PROTOCOL: "" };
  if (config.tantivyPython) env.MORPHEUS_TANTIVY_PYTHON = config.tantivyPython;
  return { command: "/usr/bin/env", cwd: root, args: ["-i", ...Object.entries(env).map(([key, value]) => `${key}=${value}`),
    config.contextBinary, "context", "mcp"] };
}

async function graphServer(config, entry, revision, signal, trustedExecutable) {
  if (entry.graph) return entry.graph;
  await trustedExecutable(config.graphBinary);
  // A native daemon's Unix socket must fit macOS's short path limit.
  entry.runtime = await createInspectionRuntime("live-qa");
  try {
    entry.graph = await prepareInspectionGraph(config.graphBinary, entry.snapshot.root, revision, entry.runtime, {}, signal);
    return entry.graph;
  } catch (error) {
    await rm(entry.runtime, { recursive: true, force: true });
    entry.runtime = undefined;
    throw error;
  }
}

async function runQuery(config, entry, revision, input, trustedExecutable) {
  if (isContextAction(input)) {
    await trustedExecutable(config.contextBinary);
    if (config.tantivyPython) await trustedExecutable(config.tantivyPython);
    const signal = AbortSignal.any([entry.stop.signal, AbortSignal.timeout(35_000)]);
    return querySourceContext(contextServer(config, entry.snapshot), entry.snapshot, input, signal);
  }
  const prepare = AbortSignal.any([entry.stop.signal, AbortSignal.timeout(150_000)]);
  const server = await graphServer(config, entry, revision, prepare, trustedExecutable);
  const signal = AbortSignal.any([entry.stop.signal, AbortSignal.timeout(40_000)]);
  return querySourceGraph(server, entry.snapshot, revision, input, signal);
}

function savedResult(entry, key) {
  const result = entry.results.get(key);
  if (result && Date.now() < result.expires) return result.response;
  entry.results.delete(key);
}

export function createSourceInspectionReader(projects, config, { trustedExecutable = assertInspectionExecutable } = {}) {
  const warm = createWarmSourceReader(projects);
  // Recheck the current ref grant on every deep request, including cache hits,
  // with a separate per-mirror admission slot so polling leaves warm reads available.
  const admitDeep = createWarmSourceReader(projects);
  const snapshots = new Map();
  const enrolled = new Set(config?.projects ?? []);
  if ([...enrolled].some(project => !Object.hasOwn(projects, project))) throw new Error("Unknown deep source project");
  let stopped = false;

  function dispose(key, entry) {
    if (entry.closing) return entry.closing;
    clearTimeout(entry.expiry);
    entry.closing = (async () => {
      entry.stop.abort();
      await entry.pending;
      try {
        await entry.snapshot?.close();
        if (entry.runtime) await rm(entry.runtime, { recursive: true, force: true });
      } finally {
        snapshots.delete(key);
      }
    })();
    return entry.closing;
  }

  function expire(key, entry, ms = inactiveMs) {
    clearTimeout(entry.expiry);
    entry.expiry = setTimeout(() => void dispose(key, entry).catch(() => {}), ms).unref();
  }

  function startSnapshot(key, project, revision) {
    const entry = { results: new Map(), stop: new AbortController() };
    snapshots.set(key, entry);
    const signal = AbortSignal.any([entry.stop.signal, AbortSignal.timeout(60_000)]);
    entry.pending = materializeSourceSnapshot(config.scratch, projects[project].mirror, revision, signal, config)
      .then(snapshot => { entry.snapshot = snapshot; }, () => { entry.failed = true; })
      .finally(() => {
        entry.pending = undefined;
        if (!entry.closing) expire(key, entry, entry.failed ? retryMs : inactiveMs);
      });
  }

  function deepQuery(key, entry, revision, input) {
    if (entry.closing) return preparing("capacity");
    if (entry.failed) return unavailable("snapshot_unavailable");
    if (!entry.snapshot) return preparing("snapshot");
    const requestKey = JSON.stringify(input);
    const cached = savedResult(entry, requestKey);
    if (cached) return cached;
    if (entry.pending) return preparing(entry.queryKey === requestKey ? "query" : "capacity");
    clearTimeout(entry.expiry);
    entry.queryKey = requestKey;
    entry.pending = runQuery(config, entry, revision, input, trustedExecutable)
      .then(fields => ({ status: "available", ...fields }), () => unavailable("tool_unavailable"))
      .then(response => {
        if (entry.results.size >= maxSavedResults) entry.results.delete(entry.results.keys().next().value);
        entry.results.set(requestKey, { response, expires: response.status === "available" ? Infinity : Date.now() + retryMs });
      }).finally(() => {
        entry.pending = undefined;
        if (!entry.closing) expire(key, entry);
      });
    return preparing("query");
  }

  async function inspectSource(operation) {
    const parsed = deepSourceOperation.safeParse(operation);
    if (!parsed.success) return warm(operation);
    const { project, revision, request: input } = parsed.data;
    const base = { project, revision, action: input.action, findings: [] };
    const binary = isContextAction(input) ? config?.contextBinary : config?.graphBinary;
    if (stopped || !enrolled.has(project) || !binary) return { ...base, ...unavailable("tool_unavailable") };
    const admitted = await admitDeep({ op: "inspect_source", project, revision, request: { action: "status" } });
    if (admitted.status !== "available") return { ...base, status: admitted.status, reason: "source" };
    if (stopped) return { ...base, ...unavailable("tool_unavailable") };
    const key = `${project}/${revision}`;
    const entry = snapshots.get(key);
    if (entry) return { ...base, ...deepQuery(key, entry, revision, input) };
    if (snapshots.size >= maxSnapshots) {
      const idle = [...snapshots].find(([, item]) => !item.pending && !item.closing);
      if (idle) void dispose(...idle).catch(() => {});
      return { ...base, ...preparing("capacity") };
    }
    startSnapshot(key, project, revision);
    return { ...base, ...preparing("snapshot") };
  }

  return { inspectSource, async close() {
    stopped = true;
    await Promise.allSettled([...snapshots].map(([key, entry]) => dispose(key, entry)));
  } };
}
