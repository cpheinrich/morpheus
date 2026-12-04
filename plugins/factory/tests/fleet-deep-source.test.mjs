import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { once } from "node:events";
import { appendFile, lstat, mkdir, mkdtemp, readdir, realpath, rm, symlink, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { createFleetApi } from "../src/fleet-api.mjs";
import { createSourceInspectionReader, deepSourceEnrollment } from "../src/fleet-deep-source.mjs";
import { materializeSourceSnapshot } from "../src/fleet-source-snapshot.mjs";
import { querySourceGraph } from "../src/fleet-source-tools.mjs";

const cli = fileURLToPath(new URL("../../../dist/cli/index.js", import.meta.url));
const graphBinary = process.env.FACTORY_TEST_CBM_BINARY;
const tantivyPython = process.env.FACTORY_TEST_TANTIVY_PYTHON;
const trustedExecutable = async () => {};
const git = (cwd, ...args) => execFileSync("/usr/bin/git", ["-C", cwd, ...args], {
  encoding: "utf8", stdio: ["ignore", "pipe", "pipe"],
}).trim();

async function fixture(t, outside = false) {
  const directory = await mkdtemp(join(await realpath(tmpdir()), "source-qa-fixture-"));
  const cleanup = [];
  t.after(async () => {
    for (const close of cleanup) await close();
    await rm(directory, { recursive: true, force: true });
  });
  const repository = join(directory, "repo");
  const mirror = join(directory, "mirror.git");
  const scratch = join(directory, "scratch");
  await mkdir(scratch, { mode: 0o700 });
  git(directory, "init", "--initial-branch=main", repository);
  git(repository, "config", "user.name", "Fixture");
  git(repository, "config", "user.email", "fixture@example.invalid");
  await writeFile(join(repository, "morpheus.json"), "{}\n");
  await writeFile(join(repository, "AGENTS.md"), "# Fixture\n\nThe saffron workflow is pinned.\n");
  await writeFile(join(repository, "sample.ts"),
    "export function route() { return helper(); }\nexport function helper() { return 3; }\n", { mode: 0o700 });
  await writeFile(join(repository, "internal.md"), "Not in the Context corpus.\n");
  await symlink(outside ? "/etc/passwd" : "AGENTS.md", join(repository, "CLAUDE.md"));
  git(repository, "add", ".");
  git(repository, "commit", "-m", "Pinned main");
  const main = git(repository, "rev-parse", "HEAD");
  git(repository, "switch", "-c", "preview");
  await writeFile(join(repository, "AGENTS.md"), "# Fixture\n\nThe lavender workflow is pinned.\n");
  git(repository, "commit", "-am", "Approved preview");
  const preview = git(repository, "rev-parse", "HEAD");
  git(repository, "switch", "-c", "other", "main");
  git(repository, "commit", "--allow-empty", "-m", "Unapproved branch");
  const other = git(repository, "rev-parse", "HEAD");
  git(repository, "switch", "main");
  await writeFile(join(repository, "AGENTS.md"), "# Fixture\n\nThe new main content is different.\n");
  git(repository, "commit", "-am", "Advance main");
  git(directory, "clone", "--mirror", repository, mirror);
  git(mirror, "remote", "set-url", "origin", "/must-stay-offline");
  const projects = { fixture: { mirror, scratch, mainRef: "refs/heads/main", branches: { [preview]: "refs/heads/preview" } } };
  return { directory, repository, mirror, scratch, main, preview, other, projects, cleanup };
}

function reader(t, f, config, dependencies = { trustedExecutable }) {
  const source = createSourceInspectionReader(f.projects, { scratch: f.scratch, projects: ["fixture"], ...config }, dependencies);
  f.cleanup.push(() => source.close());
  return source;
}

async function listen(t, inspectSource) {
  const config = { users: { reader: { role: "source_reader", projects: ["fixture"] }, viewer: { role: "viewer" } } };
  const server = createServer(createFleetApi({ config, verifyToken: async uid => ({ uid }), inspectSource }));
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => { server.close(); server.closeAllConnections(); });
  return async (revision, request, { uid = "reader", project = "fixture" } = {}) => {
    const response = await fetch(`http://127.0.0.1:${server.address().port}/v1`, {
      method: "POST", headers: { Authorization: `Bearer ${uid}`, "Content-Type": "application/json" },
      body: JSON.stringify({ op: "inspect_source", project, revision, request }),
    });
    return { code: response.status, body: await response.json() };
  };
}

async function finish(call) {
  const signal = AbortSignal.timeout(65_000);
  for (;;) {
    const result = await call();
    if (result.status !== "preparing") return result;
    await delay(40, undefined, { signal });
  }
}

test("deep requests use the source role and revision grants and preserve the Git fast path", async t => {
  const f = await fixture(t);
  const { inspectSource } = reader(t, f, { contextBinary: "/missing/operator/binary" }, {});
  const request = await listen(t, inspectSource);
  const action = { action: "context_read", path: "AGENTS.md", from: 1, to: 3 };
  assert.equal((await request(f.main, action, { uid: "viewer" })).code, 403);
  assert.equal((await request(f.main, action, { project: "unrelated" })).code, 403);
  assert.equal((await request(f.main, { ...action, path: "../AGENTS.md" })).code, 400);
  assert.equal((await request(f.main, { ...action, path: ".git/AGENTS.md" })).code, 400);
  assert.equal((await request(f.main, { ...action, from: 0 })).code, 400);
  assert.equal((await request(f.main, { ...action, to: 101 })).code, 400);
  assert.equal((await request(f.main, { ...action, worktree: "/tmp" })).code, 400);
  assert.equal((await request(f.main, { action: "graph_trace", symbol: "route", depth: 4, direction: "both" })).code, 400);
  const read = async (sha, action) => (await request(sha, action)).body;
  assert.deepEqual(await read(f.other, action), { project: "fixture", revision: f.other, action: action.action,
    findings: [], status: "unavailable", reason: "source" });
  assert.deepEqual(await readdir(f.scratch), []);
  const fast = await read(f.main, { action: "search", query: "saffron" });
  assert.deepEqual(fast.findings, [{ path: "AGENTS.md", line: 3, text: "The saffron workflow is pinned." }]);
  assert.deepEqual(await readdir(f.scratch), []);
  const first = await read(f.preview, action);
  assert.deepEqual(first, { project: "fixture", revision: f.preview, action: action.action, findings: [],
    status: "preparing", reason: "snapshot" });
  const final = await finish(() => read(f.preview, action));
  assert.deepEqual(final, { ...first, status: "unavailable", reason: "tool_unavailable" });
});

test("materialized source verifies bytes and refuses out-of-scope links", async t => {
  const f = await fixture(t);
  const snapshot = await materializeSourceSnapshot(f.scratch, f.mirror, f.main, AbortSignal.timeout(15_000));
  try {
    assert.equal(git(snapshot.root, "rev-parse", "HEAD"), f.main);
    assert.equal((await lstat(snapshot.root)).mode & 0o777, 0o500);
    assert.equal((await lstat(join(snapshot.root, "sample.ts"))).mode & 0o777, 0o500);
    assert.equal(snapshot.files.has("CLAUDE.md"), false);
  } finally {
    await snapshot.close();
  }
  const unsafe = await fixture(t, true);
  await assert.rejects(materializeSourceSnapshot(unsafe.scratch, unsafe.mirror, unsafe.main, AbortSignal.timeout(15_000)),
    /link leaves its source tree/);
  assert.deepEqual(await readdir(unsafe.scratch), []);
});

test("operator snapshot budgets retain small defaults and reject values outside their ceilings", () => {
  const config = { scratch: "/scratch", projects: ["fixture"], contextBinary: "/fixture/morpheus" };
  assert.deepEqual(deepSourceEnrollment.parse(config), { ...config, snapshotBlobMiB: 8, snapshotTotalMiB: 128 });
  const largest = { ...config, snapshotBlobMiB: 64, snapshotTotalMiB: 512 };
  assert.deepEqual(deepSourceEnrollment.parse(largest), largest);
  for (const [key, limit] of [["snapshotBlobMiB", 64], ["snapshotTotalMiB", 512]]) {
    for (const value of [0, 1.5, "2", limit + 1])
      assert.deepEqual(deepSourceEnrollment.safeParse({ ...config, [key]: value }).error?.issues.map(issue => issue.path), [[key]]);
  }
});

test("snapshots allow exact byte limits and refuse a one-byte excess per blob or per tree", async t => {
  const f = await fixture(t);
  git(f.repository, "rm", "-r", ".");
  const bytes = Buffer.alloc(1024 * 1024, 0x7f);
  const first = join(f.repository, "first.bin");
  await Promise.all([writeFile(first, bytes), writeFile(join(f.repository, "second.bin"), bytes)]);
  git(f.repository, "add", ".");
  git(f.repository, "commit", "-m", "Two paths sharing one exact-size blob");
  const exact = git(f.repository, "rev-parse", "HEAD");
  await appendFile(first, "x");
  git(f.repository, "commit", "-am", "One byte over both limits");
  const excess = git(f.repository, "rev-parse", "HEAD");
  git(f.mirror, "fetch", "--no-tags", f.repository, "main:main");

  const materialize = (revision, snapshotBlobMiB, snapshotTotalMiB) =>
    materializeSourceSnapshot(f.scratch, f.mirror, revision, AbortSignal.timeout(15_000), { snapshotBlobMiB, snapshotTotalMiB });
  const snapshot = await materialize(exact, 1, 2);
  try {
    assert.equal(git(snapshot.root, "rev-parse", "HEAD"), exact);
    assert.deepEqual([...snapshot.files], ["first.bin", "second.bin"]);
    assert.equal(git(snapshot.root, "hash-object", "first.bin"), git(f.mirror, "rev-parse", `${exact}:first.bin`));
  } finally {
    await snapshot.close();
  }
  await assert.rejects(materialize(exact, 1, 1), /exceeds its size budget/);
  await assert.rejects(materialize(excess, 1, 3), /exceeds its size budget/);
  await assert.rejects(materialize(excess, 2, 2), /exceeds its size budget/);
  assert.deepEqual(await readdir(f.scratch), []);

  const config = deepSourceEnrollment.parse({
    scratch: f.scratch, projects: ["fixture"], contextBinary: "/missing/operator/binary", snapshotTotalMiB: 2,
  });
  const { inspectSource } = reader(t, f, config, {});
  const action = "context_search";
  const request = { op: "inspect_source", project: "fixture", revision: excess, request: { action, query: "fixture" } };
  assert.deepEqual(await finish(() => inspectSource(request)), {
    project: "fixture", revision: excess, action, findings: [], status: "unavailable", reason: "snapshot_unavailable",
  });
  assert.deepEqual(await readdir(f.scratch), []);
});

test("snapshot verification rejects checkout bytes transformed by Git", async t => {
  const f = await fixture(t);
  await writeFile(join(f.repository, ".gitattributes"), "AGENTS.md text eol=crlf\n");
  git(f.repository, "add", ".gitattributes");
  git(f.repository, "commit", "-m", "Transform the checked-out record");
  git(f.mirror, "fetch", "--no-tags", f.repository, "main:main");
  await assert.rejects(
    materializeSourceSnapshot(f.scratch, f.mirror, git(f.repository, "rev-parse", "HEAD"), AbortSignal.timeout(15_000)),
    /Materialized source differs from its Git blob/);
  assert.deepEqual(await readdir(f.scratch), []);
});

test("real Context MCP searches and reads the approved preview with cited lines", { skip: !tantivyPython }, async t => {
  const f = await fixture(t);
  const wrapper = join(f.directory, "trusted-morpheus");
  await writeFile(wrapper, `#!/bin/sh\nexec "${process.execPath}" "${cli}" "$@"\n`, { mode: 0o700 });
  const source = reader(t, f, { contextBinary: wrapper, tantivyPython });
  const request = await listen(t, source.inspectSource);
  const read = async (sha, action) => (await request(sha, action)).body;
  const search = { action: "context_search", query: "lavender workflow" };
  const result = await finish(() => read(f.preview, search));
  assert.deepEqual(result.findings, [{ path: "AGENTS.md", from: 1, to: 3 }]);
  assert.equal(result.revision, f.preview);
  assert.match(result.excerpt, /lavender workflow/);
  assert.doesNotMatch(result.excerpt, /saffron|new main content/);
  const cited = await finish(() => read(f.preview, { action: "context_read", ...result.findings[0] }));
  assert.equal(cited.status, "available");
  assert.deepEqual(cited.findings, result.findings);
  const singleLine = await finish(() => read(f.preview, { action: "context_read", path: "AGENTS.md", from: 3, to: 3 }));
  assert.deepEqual(singleLine.findings, [{ path: "AGENTS.md", from: 3, to: 3 }]);
  const outside = await finish(() => read(f.preview, { action: "context_read", path: "internal.md", from: 1, to: 1 }));
  assert.equal(outside.status, "unavailable");
  git(f.mirror, "update-ref", "-d", "refs/heads/preview");
  assert.deepEqual(await read(f.preview, search), { project: "fixture", revision: f.preview,
    action: search.action, findings: [], status: "preparing", reason: "source" });
  await source.close();
  assert.deepEqual(await readdir(f.scratch), []);
});

test("real Codebase Memory indexes and traces the detached revision with source lines", { skip: !graphBinary }, async t => {
  const f = await fixture(t);
  const source = reader(t, f, { graphBinary });
  const request = await listen(t, source.inspectSource);
  const graph = async action => (await request(f.main, action)).body;
  const result = await finish(() => graph({ action: "graph_search", query: "route" }));
  assert.deepEqual(result, { project: "fixture", revision: f.main, action: "graph_search", status: "available",
    findings: [{ path: "sample.ts", from: 1, to: 1, symbol: "sample.route", label: "Function" }], truncated: false });
  const traced = await finish(() => graph({ action: "graph_trace", symbol: "sample.route", direction: "outbound", depth: 2 }));
  assert.deepEqual(traced, { project: "fixture", revision: f.main, action: "graph_trace", status: "available",
    anchor: result.findings[0], findings: [{ path: "sample.ts", from: 2, to: 2, symbol: "sample.helper",
      label: "Function", direction: "outbound", hop: 1 }], truncated: false });
});

test("real Codebase Memory finds a Next.js handler and protobuf route on a broad GET search",
  { skip: !graphBinary }, async t => {
    const f = await fixture(t);
    const nextRoute = "app/api/items/[id]/route.ts";
    await mkdir(join(f.repository, "app/api/items/[id]"), { recursive: true });
    await writeFile(join(f.repository, "package.json"), '{"dependencies":{"next":"16.0.0"}}\n');
    await writeFile(join(f.repository, nextRoute), "export function GET() { return helper(); }\nfunction helper() { return 3; }\n");
    await writeFile(join(f.repository, "fixture.proto"),
      'syntax = "proto3";\nservice Fixture {\n  rpc Get (Request) returns (Request);\n}\nmessage Request {}\n');
    git(f.repository, "add", ".");
    git(f.repository, "commit", "-m", "Add Next.js handler and protobuf route");
    const revision = git(f.repository, "rev-parse", "HEAD");
    git(f.mirror, "fetch", "--no-tags", f.repository, "main:main");
    const source = reader(t, f, { graphBinary });
    const request = await listen(t, source.inspectSource);
    const graph = async action => (await request(revision, action)).body;
    const result = await finish(() => graph({ action: "graph_search", query: "GET" }));
    const handler = { path: nextRoute, from: 1, to: 1, symbol: "app.api.items.[id].route.GET", label: "Function" };
    const route = { path: "fixture.proto", from: 3, to: 3, symbol: "/__grpc__Fixture/Get", label: "Route" };
    const definition = { path: "fixture.proto", from: 3, to: 3, symbol: "fixture.Get", label: "Function" };
    const bySymbol = (a, b) => a.symbol.localeCompare(b.symbol);
    assert.deepEqual({ ...result, findings: result.findings.slice().sort(bySymbol) }, {
      project: "fixture", revision, action: "graph_search", status: "available", truncated: false,
      findings: [route, handler, definition].sort(bySymbol),
    });
    assert.deepEqual(await finish(() => graph({ action: "graph_trace", symbol: route.symbol, direction: "both", depth: 2 })),
      { project: "fixture", revision, action: "graph_trace", status: "available", anchor: route, findings: [], truncated: false });
  });

async function fakeGraph(t, payloads) {
  const directory = await mkdtemp(join(await realpath(tmpdir()), "source-graph-fixture-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const fake = join(directory, "mcp.mjs");
  await writeFile(fake, `
    import { createInterface } from "node:readline";
    const payloads = ${JSON.stringify(payloads)};
    for await (const line of createInterface({ input: process.stdin })) {
      const req = JSON.parse(line);
      if (req.id === undefined) continue;
      let result;
      if (req.method === "initialize") result = { protocolVersion: req.params.protocolVersion, capabilities: { tools: {} }, serverInfo: {name: "fixture", version: "1"} };
      else {
        const name = req.params.name;
        const payload = payloads[name] ?? (name === "list_projects"
          ? { projects: [{ name: "fixture", root_path: process.cwd() }] } : undefined);
        if (!payload) process.exit(10);
        if (name !== "list_projects" && req.params.arguments.project !== "fixture") process.exit(11);
        if (name === "trace_path" && req.params.arguments.function_name !== payload.function) process.exit(12);
        result = { structuredContent: payload, content: [] };
      }
      process.stdout.write(JSON.stringify({ jsonrpc: "2.0", id: req.id, result }) + "\\n");
    }`);
  return { server: { command: process.execPath, args: [fake], cwd: directory },
    snapshot: { root: directory, files: new Set(["sample.ts", "fixture.proto"]) } };
}

const graphPin = "a".repeat(40);
const ready = { status: "ready", git: { head_sha: graphPin } };
const getSearch = { action: "graph_search", query: "GET" };
const runFake = ({ server, snapshot }, input = getSearch) =>
  querySourceGraph(server, snapshot, graphPin, input, AbortSignal.timeout(5_000));

test("graph queries refuse a different project root or ready revision before search", async t => {
  await assert.rejects(runFake(await fakeGraph(t, {
    list_projects: { projects: [{ name: "fixture", root_path: "/other" }] },
  })), /Graph project differs from snapshot/);
  await assert.rejects(runFake(await fakeGraph(t, {
    index_status: { ...ready, git: { head_sha: "b".repeat(40) } },
  })), /Graph revision differs from snapshot/);
});

test("broad graph search omits native HTTP routes without lines and keeps cited results", async t => {
  const rows = [
    ["__route__GET__/api/v1", "Route", "", "", -8],
    ["__route__GET__/api/v1.json", "Route", "sample.ts", "", -8],
    ["fixture.sample.GET", "Function", "sample.ts", "1-2", -10],
    ["__grpc__Fixture/Get", "Route", "fixture.proto", "3-3", -8],
  ];
  const fake = await fakeGraph(t, { index_status: ready, search_graph: { total: rows.length, has_more: true, rows } });
  assert.deepEqual(await runFake(fake), { findings: [
    { path: "sample.ts", from: 1, to: 2, symbol: "sample.GET", label: "Function" },
    { path: "fixture.proto", from: 3, to: 3, symbol: "/__grpc__Fixture/Get", label: "Route" },
  ], truncated: true });
});

test("broad graph search omits the external Python builtin and keeps cited results", async t => {
  const rows = [
    ["fixture.sample.GET", "Function", "sample.ts", "1-2", -10],
    ["builtins.dict.get", "Method", "stdlib/builtins.pyi", "15-17", -9],
    ["__grpc__Fixture/Get", "Route", "fixture.proto", "3-3", -8],
  ];
  const fake = await fakeGraph(t, { index_status: ready, search_graph: { total: rows.length, has_more: false, rows } });
  assert.deepEqual(await runFake(fake), { findings: [
    { path: "sample.ts", from: 1, to: 2, symbol: "sample.GET", label: "Function" },
    { path: "fixture.proto", from: 3, to: 3, symbol: "/__grpc__Fixture/Get", label: "Route" },
  ], truncated: true });
});

for (const [name, row, error] of [
  ["foreign source symbol", ["foreign.sample.GET", "Function", "sample.ts", "1-2", -10], /outside the project/],
  ["foreign builtin method", ["builtins.other.get", "Method", "stdlib/builtins.pyi", "15-17", -9], /outside the project/],
  ["builtin name on a non-method", ["builtins.dict.get", "Function", "stdlib/builtins.pyi", "15-17", -9], /outside the project/],
  ["builtin name on a tracked path", ["builtins.dict.get", "Method", "sample.ts", "1-2", -9], /outside the project/],
  ["project symbol on an untracked path", ["fixture.builtins.dict.get", "Method", "stdlib/builtins.pyi", "15-17", -9], /outside the snapshot/],
  ["native name on a non-route node", ["__grpc__Fixture/Get", "Function", "fixture.proto", "3-3", -8], /outside the project/],
  ["unknown route namespace", ["foreign.Fixture/Get", "Route", "fixture.proto", "3-3", -8], /outside the project/],
  ["gRPC route outside the snapshot", ["__grpc__Fixture/Get", "Route", "other.proto", "3-3", -8], /outside the snapshot/],
  ["HTTP route outside the snapshot", ["__route__GET__/api/v1", "Route", "other.ts", "", -8], /outside the snapshot/],
]) {
  test(`graph search rejects a ${name}`, async t => {
    const fake = await fakeGraph(t, { index_status: ready, search_graph: { total: 1, has_more: false, rows: [row] } });
    await assert.rejects(runFake(fake), error);
  });
}

test("trace provenance joins grouped rows by their full qualified names", async t => {
  const qn = "__grpc__Fixture/Get";
  const groups = [
    { qn_prefix: "", file: "fixture.proto", rows: [[qn, "Route", "3-3", 0, 1]] },
    { qn_prefix: "fixture", file: "sample.ts", rows: [[qn, "Function", "1-2", 1, 0]] },
  ];
  const fake = await fakeGraph(t, { index_status: ready,
    trace_path: { function: "fixture." + qn, callers: { groups: [{ qn_prefix: "", rows: [[qn, 1]] }] } },
    search_graph: { total: 2, has_more: false, groups },
  });
  assert.deepEqual(await runFake(fake, { action: "graph_trace", symbol: qn, direction: "inbound", depth: 1 }), {
    anchor: { path: "sample.ts", from: 1, to: 2, symbol: qn, label: "Function" },
    findings: [{ path: "fixture.proto", from: 3, to: 3, symbol: "/" + qn, label: "Route", direction: "inbound", hop: 1 }],
    truncated: false,
  });
});
