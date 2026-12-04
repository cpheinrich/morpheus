import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { z } from "zod";
import { snapshotPath } from "./fleet-source-snapshot.mjs";

const term = z.string().trim().min(1).max(256).refine(value => !/[\x00-\x1f\x7f]/.test(value));
const path = z.string().refine(snapshotPath);
const line = z.number().int().min(1).max(10_000_000);
const symbol = term;
const depth = z.number().int().min(1).max(3);
const direction = z.enum(["inbound", "outbound", "both"]);
const range = z.object({ path, from: line, to: line }).refine(value => value.to >= value.from);
const contextAction = {
  context_search: z.strictObject({ action: z.literal("context_search"), query: term }),
  context_read: z.strictObject({ action: z.literal("context_read"), path: path.refine(value => value.endsWith(".md")),
    from: line, to: line }).refine(value => value.to >= value.from && value.to - value.from < 100),
};

export const deepSourceOperation = z.strictObject({
  op: z.literal("inspect_source"),
  project: z.string().regex(/^[A-Za-z0-9_-]{1,128}$/),
  revision: z.string().regex(/^[a-f0-9]{40}$/),
  request: z.union([...Object.values(contextAction),
    z.strictObject({ action: z.literal("graph_search"), query: term }),
    z.strictObject({ action: z.literal("graph_trace"), symbol, direction, depth }),
  ]),
});
export const isContextAction = input => Object.hasOwn(contextAction, input.action);

const graphTools = new Set(["list_projects", "index_status", "search_graph", "trace_path"]);
const contextTools = new Set(["search_project_context", "read_project_record"]);
const maxFindings = 10;
const maxMcpBytes = 256 * 1024;

async function withMcp(server, allowed, signal, startupTimeout, use) {
  const client = new Client({ name: "factory-live-qa-source", version: "1" });
  const transport = new StdioClientTransport({ ...server, stderr: "ignore" });
  try {
    await client.connect(transport, { signal, timeout: startupTimeout });
    return await use(async (name, args) => {
      if (!allowed.has(name)) throw new Error("Source tool is outside the allowlist");
      const result = await client.callTool({ name, arguments: args }, undefined, { signal, timeout: 30_000 });
      if (result.isError || Buffer.byteLength(JSON.stringify(result)) > maxMcpBytes)
        throw new Error("Source tool result unavailable");
      return result.structuredContent ?? JSON.parse(result.content[0].text);
    });
  } finally {
    await client.close();
  }
}

function assertion(snapshot, value) {
  const citation = range.parse(value);
  if (!snapshot.files.has(citation.path)) throw new Error("Source tool citation is outside the snapshot");
  return citation;
}

const contextResult = z.object({
  outcome: z.enum(["ok", "empty"]), excerpt: z.string().max(16_384).optional(),
  citations: z.array(range).max(100).optional(), partial: z.boolean().optional(), truncated: z.boolean().optional(),
  next: range.optional(),
});

function contextResponse(snapshot, input, raw) {
  const output = contextResult.parse(raw);
  const search = input.action === "context_search";
  const citations = search ? output.citations : output.outcome === "ok" ? [raw] : [];
  if (output.outcome === "ok" && (!output.excerpt || !citations?.length))
    throw new Error("Source tool result lacks citations");
  const findings = (citations ?? []).map(citation => assertion(snapshot, citation));
  if (!search && findings.some(citation => citation.path !== input.path || citation.from !== input.from || citation.to > input.to))
    throw new Error("Source record citation does not match requested range");
  return { findings, excerpt: output.outcome === "ok" ? output.excerpt : "",
    ...(output.partial ? { partial: true } : {}),
    ...(output.truncated ? { truncated: true } : {}),
    ...(output.next ? { next: assertion(snapshot, output.next) } : {}) };
}

export async function querySourceContext(server, snapshot, input, signal) {
  if (input.action === "context_read" && !snapshot.files.has(input.path))
    throw new Error("Source record is outside the snapshot");
  return withMcp(server, contextTools, signal, 5_000, async call => {
    const value = input.action === "context_search"
      ? await call("search_project_context", { query: input.query, max_tokens: 1000 })
      : await call("read_project_record", { path: input.path, from: input.from, to: input.to, max_tokens: 1000 });
    return contextResponse(snapshot, input, value);
  });
}

const nativeLabel = z.string().min(1).max(100);
const nativeName = z.string().min(1).max(1024);
const nativePrefix = nativeName.or(z.literal(""));
const nativePath = path.or(z.literal(""));
const nativeLine = z.string().regex(/^[1-9][0-9]*-[1-9][0-9]*$/);
const nativeLines = nativeLine.or(z.literal(""));
const row = z.tuple([nativeName, nativeLabel, nativePath, nativeLines, z.number()]);
const group = z.object({ qn_prefix: nativePrefix, file: nativePath,
  rows: z.array(z.tuple([nativeName, nativeLabel, nativeLines, z.number(), z.number()])).max(32) });
const matchResponse = z.object({ total: z.int().nonnegative(), has_more: z.boolean(),
  rows: z.array(row).max(32).nullable().optional(), groups: z.array(group).max(32).nullable().optional() });
const traceSide = z.object({ groups: z.array(z.object({ qn_prefix: nativePrefix,
  rows: z.array(z.tuple([nativeName, depth])).max(maxFindings) })).max(maxFindings).nullable().optional() });
const traceResponse = z.object({ callers: traceSide.optional(), callees: traceSide.optional(),
  callers_total: z.int().nonnegative().optional(), callees_total: z.int().nonnegative().optional(),
  truncated: z.boolean().optional() });
const escapeRegex = value => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const qualifiedName = (prefix, name) => prefix ? `${prefix}.${name}` : name;
const grpcRoute = /^__grpc__[A-Za-z_][A-Za-z0-9_]*\/[A-Za-z_][A-Za-z0-9_]*$/;
const httpRoute = /^__route__(?:ANY|GET|HEAD|POST|PUT|DELETE|CONNECT|OPTIONS|TRACE|PATCH)__\/[^\x00-\x1f\x7f]*$/;

function graphFinding(snapshot, projectPrefix, [qn, label, path, lines]) {
  // Native 0.10.8 emits synthetic HTTP routes with no source lines.
  if (label === "Route" && httpRoute.test(qn) && lines === "") {
    if (path && !snapshot.files.has(path)) throw new Error("Source tool citation is outside the snapshot");
    return [];
  }
  // Protobuf routes have source ranges and use a project-independent qualified name.
  const isGrpc = label === "Route" && grpcRoute.test(qn) && path.endsWith(".proto");
  if (!isGrpc && !qn.startsWith(projectPrefix)) throw new Error("Graph symbol is outside the project");
  const symbolText = symbol.parse(isGrpc ? `/${qn}` : qn.slice(projectPrefix.length));
  // Reserve the leading slash for route symbols. Source symbols start with a module name.
  if (!isGrpc && symbolText.startsWith("/")) throw new Error("Graph symbol is outside the project");
  const [from, to] = nativeLine.parse(lines).split("-").map(Number);
  const finding = { ...assertion(snapshot, { path, from, to }), symbol: symbolText, label };
  return [{ qn, finding }];
}

function graphMatches(snapshot, project, raw, { omitExternalBuiltin = false } = {}) {
  const result = matchResponse.parse(raw);
  const rows = result.rows ?? result.groups?.flatMap(({ qn_prefix, file, rows }) =>
    rows.map(([name, label, lines]) => [qualifiedName(qn_prefix, name), label, file, lines])) ?? [];
  if ((result.total > 0 && !rows.length) || rows.length > 32) throw new Error("Unexpected graph response");
  const projectPrefix = `${project}.`;
  // Native 0.10.8 can include this Python builtin alongside project definitions in a broad search.
  const sourceRows = omitExternalBuiltin ? rows.filter(([qn, label, file, lines]) =>
    !(qn === "builtins.dict.get" && label === "Method" && file && lines &&
      !qn.startsWith(projectPrefix) && !snapshot.files.has(file))) : rows;
  return { truncated: result.has_more || sourceRows.length < rows.length,
    matches: sourceRows.flatMap(row => graphFinding(snapshot, projectPrefix, row)) };
}

async function graphTrace(call, snapshot, project, input) {
  const route = input.symbol.slice(1);
  const root = input.symbol.startsWith("/") && grpcRoute.test(route) ? route : qualifiedName(project, input.symbol);
  const raw = await call("trace_path", { project, function_name: root, direction: input.direction,
    depth: input.depth, limit: maxFindings, mode: "calls", format: "json" });
  if (raw.error === "function not found") return { findings: [], truncated: false };
  const traced = traceResponse.parse(raw);
  const hops = [["inbound", traced.callers], ["outbound", traced.callees]].flatMap(([direction, side]) =>
    (side?.groups ?? []).flatMap(({ qn_prefix, rows }) => rows.map(([name, hop]) =>
      ({ qn: qualifiedName(qn_prefix, name), direction, hop }))));
  const selected = hops.slice(0, maxFindings);
  // Trace rows omit files and lines. Resolve the anchor and every reported endpoint on this graph.
  const qn_pattern = `^(${[root, ...selected.map(item => item.qn)].map(escapeRegex).join("|")})$`;
  const found = graphMatches(snapshot, project, await call("search_graph", { project, qn_pattern, limit: 32, format: "json" }));
  const locations = new Map(found.matches.map(({ qn, finding }) => [qn, finding]));
  if (!locations.has(root) || selected.some(item => !locations.has(item.qn)) || raw.error)
    throw new Error("Trace is missing source provenance");
  return { anchor: locations.get(root), findings: selected.map(({ qn, ...hop }) => ({ ...locations.get(qn), ...hop })),
    truncated: Boolean(traced.truncated || hops.length > maxFindings) };
}

const projectList = z.object({ projects: z.tuple([z.object({ name: nativeName, root_path: z.string() })]) });
const indexStatus = z.object({ status: z.literal("ready"), git: z.object({ head_sha: z.string() }) });

export async function querySourceGraph(server, snapshot, revision, input, signal) {
  return withMcp(server, graphTools, signal, 20_000, async call => {
    const { projects: [entry] } = projectList.parse(await call("list_projects", { limit: 2 }));
    if (entry.root_path !== snapshot.root) throw new Error("Graph project differs from snapshot");
    const index = indexStatus.parse(await call("index_status", { project: entry.name, verbose: true }));
    if (index.git.head_sha !== revision) throw new Error("Graph revision differs from snapshot");
    if (input.action === "graph_trace") return graphTrace(call, snapshot, entry.name, input);
    const { matches, truncated } = graphMatches(snapshot, entry.name, await call("search_graph", { project: entry.name, query: input.query,
      limit: maxFindings, format: "json" }), { omitExternalBuiltin: true });
    return { findings: matches.map(({ finding }) => finding), truncated };
  });
}
