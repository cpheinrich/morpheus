import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir, mkdtemp, readFile, realpath, rm, stat, symlink, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { codexArgs } from "../src/codex-exec.mjs";
import { codexPermission } from "../src/config.mjs";
import { requiredContextMcpArgs } from "../src/context-mcp.mjs";
import { assertInspectionRoute, createInspectionRuntime, indexInspection, inspectionCodexArgs, inspectionProfile, prepareInspection } from "../src/fleet-inspection.mjs";
import { enrolledSandbox, readWorkerConfig } from "../src/gateway-worker.mjs";

const native = process.env.FACTORY_TEST_CBM_BINARY;
const codex = process.env.FACTORY_TEST_CODEX_BINARY;
const git = (cwd, ...args) => execFileSync("/usr/bin/git", ["-C", cwd, ...args], {
  env: { PATH: "/usr/bin:/bin", GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_NOSYSTEM: "1" }, encoding: "utf8",
}).trim();

async function cloneFixture(t) {
  const base = await realpath(await mkdtemp(join(tmpdir(), "fg-")));
  t.after(() => rm(base, { recursive: true, force: true }));
  const root = join(base, "repo");
  const directory = join(base, "state", "admission");
  await mkdir(root);
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const binary = join(base, "fake-cbm");
  git(root, "init", "-q");
  await writeFile(join(root, "morpheus.json"), "{}");
  await writeFile(join(root, "fixture.ts"), "export function localInspectionMarker() { return 37; }\n");
  await writeFile(join(root, ".gitignore"), "*.private\n");
  git(root, "add", ".");
  git(root, "-c", "user.name=fixture", "-c", "user.email=fixture@example.invalid", "commit", "-qm", "fixture");
  const sha = git(root, "rev-parse", "HEAD");
  await writeFile(binary, `#!/bin/sh
set -eu
printf '%s\\n' "$*" >> "$CBM_CACHE_DIR/commands"
[ "$HOME" = "$CBM_CACHE_DIR" ] && [ "$TMPDIR" = "$CBM_CACHE_DIR" ] &&
  [ -d "$CBM_RUNTIME_DIR" ] && [ "$CBM_RUNTIME_DIR" != "$CBM_CACHE_DIR" ] &&
  [ "$PWD" = "$CBM_ALLOWED_ROOT" ] && [ -z "${'${OPENAI_API_KEY-}'}${'${CBM_PRIVATE_FIXTURE-}'}" ]
case "$*" in
  --version) echo 'codebase-memory-mcp 0.10.8' ;;
  '--cbm-daemon-internal --cbm-daemon-permanent')
    echo "$$" > "$CBM_RUNTIME_DIR/pid.tmp"
    mv "$CBM_RUNTIME_DIR/pid.tmp" "$CBM_RUNTIME_DIR/pid"
    exec /bin/sleep 60 ;;
  'daemon status')
    [ -s "$CBM_RUNTIME_DIR/pid" ]
    printf '  pid: %s\\n' "$(cat "$CBM_RUNTIME_DIR/pid")" ;;
  'cli --json list_projects --limit 2') printf '{"structuredContent":{"projects":[{"name":"fixture","root_path":"%s"}]}}\\n' "$PWD" ;;
  'cli --json index_status --project fixture --verbose') echo '{"structuredContent":{"status":"ready","git":{"head_sha":"${sha}"}}}' ;;
esac
`, { mode: 0o700 });
  const runtime = await createInspectionRuntime("11111111-1111-4111-8111-111111111111");
  t.after(() => rm(runtime, { recursive: true, force: true }));
  return { base, directory, root, sha, binary, runtime };
}

function mcpConfig(args, server = "codebase_memory") {
  const prefix = `mcp_servers.${server}.`;
  return Object.fromEntries(args.filter(arg => arg.startsWith(prefix)).map(arg => {
    const [key, ...value] = arg.slice(prefix.length).split("=");
    return [key, JSON.parse(value.join("="))];
  }));
}

test("binds CBM CLI and scout to the same private runtime and cache in a sanitized environment", async t => {
  const f = await cloneFixture(t);
  // The real worker's admission state can exceed a Unix socket path limit by itself.
  f.directory = join(f.directory, "nested-admission-".repeat(8));
  await mkdir(f.directory, { mode: 0o700 });
  const anotherRuntime = await createInspectionRuntime("11111111-1111-4111-8111-111111111111");
  t.after(() => rm(anotherRuntime, { recursive: true, force: true }));
  assert.notEqual(anotherRuntime, f.runtime);
  assert.equal((await stat(f.runtime)).mode & 0o777, 0o700);
  assert.ok(Buffer.byteLength(join(f.runtime, "cbm-daemon-4294967295", "cbm-0123456789abcdef.sock")) < 104);
  const previous = process.env.CBM_PRIVATE_FIXTURE;
  process.env.CBM_PRIVATE_FIXTURE = "synthetic-secret";
  t.after(() => previous === undefined ? delete process.env.CBM_PRIVATE_FIXTURE : process.env.CBM_PRIVATE_FIXTURE = previous);
  const args = await indexInspection(f.binary, f.root, f.sha, f.directory, f.runtime, {});
  const cache = join(f.directory, "graph");
  const config = mcpConfig(args);
  assert.deepEqual(config.args, ["-i", "PATH=/usr/bin:/bin", `HOME=${cache}`, `TMPDIR=${cache}`,
    `CBM_CACHE_DIR=${cache}`, `CBM_RUNTIME_DIR=${f.runtime}`, `CBM_ALLOWED_ROOT=${f.root}`, f.binary, "--tool-profile=scout"]);
  assert.equal(config.cwd, f.root);
  assert.equal(config.required, true);
  assert.deepEqual(config.enabled_tools, ["list_projects", "index_status", "check_index_coverage", "search_graph",
    "trace_path", "get_code_snippet", "get_architecture"]);
  assert.deepEqual(Object.entries(config).filter(([key]) => key.includes("approval_mode")),
    config.enabled_tools.map(name => [`tools.${name}.approval_mode`, "approve"]));
  const calls = (await readFile(join(cache, "commands"), "utf8")).trim().split("\n")
    .filter(command => command !== "daemon status" && !command.startsWith("--cbm-daemon-internal"));
  assert.deepEqual(calls, ["--version", "config set auto_watch false", `cli --json index_repository --repo-path ${f.root} --mode full`,
    "cli --json list_projects --limit 2", "cli --json index_status --project fixture --verbose"]);
  await assert.rejects(indexInspection(f.binary, f.root, f.sha, f.directory, f.runtime, {}), { code: "EEXIST" });
  const argv = codexArgs(null, { inspectionArgs: [...requiredContextMcpArgs(f.root), ...args, ...inspectionCodexArgs()] },
    codexPermission("plan"), null, f.root);
  assert.ok(argv.includes(`mcp_servers.morpheus_context.cwd=${JSON.stringify(f.root)}`));
  assert.ok(argv.includes('mcp_servers.morpheus_context.env.MORPHEUS_CONTEXT_WORKTREE_PIN="1"'));
  assert.ok(argv.includes("mcp_servers.morpheus_context.required=true"));
  assert.deepEqual(Object.keys(mcpConfig(argv, "morpheus_context")).filter(key => key.includes("approval_mode")), []);
  assert.equal(codexArgs(null, {}, codexPermission("plan"), null, f.root)
    .includes("mcp_servers.morpheus_context.required=true"), false);
  for (const flag of ["--ignore-user-config", 'sandbox_mode="read-only"', 'approval_policy="never"', "shell_tool", "unified_exec", "hooks"])
    assert.ok(argv.includes(flag), flag);
});

test("inspection requires a regular manifest at the exact root", async t => {
  const f = await cloneFixture(t);
  const manifest = join(f.root, "morpheus.json");
  await rm(manifest);
  assert.throws(() => requiredContextMcpArgs(f.root), /requires a regular morpheus.json/);
  await symlink("fixture.ts", manifest);
  assert.throws(() => requiredContextMcpArgs(f.root), /requires a regular morpheus.json/);
  const regular = codexArgs(null, {}, codexPermission("plan"), null, f.root);
  assert.equal(regular.some(arg => arg.startsWith("mcp_servers.morpheus_context.")), false);
});

test("rejects stale Git, aliased roots, outside symlinks, ignored extras and stale graph metadata", async t => {
  const f = await cloneFixture(t);
  const fresh = async (name, root = f.root, sha = f.sha) => {
    const directory = join(f.base, "state", name);
    await mkdir(directory, { mode: 0o700 });
    return indexInspection(f.binary, root, sha, directory, f.runtime, {});
  };
  await assert.rejects(fresh("wrong-head", f.root, "0".repeat(40)), /checkout changed/);
  const alias = join(f.base, "alias");
  await symlink(f.root, alias);
  await assert.rejects(fresh("alias", alias), /checkout changed/);
  const outside = join(f.base, "outside.private");
  await writeFile(outside, "synthetic outside");
  await writeFile(join(f.root, "ignored.private"), "synthetic ignored");
  await assert.rejects(fresh("ignored"), /checkout changed/);
  await rm(join(f.root, "ignored.private"));
  await symlink(outside, join(f.root, "outside.ts"));
  git(f.root, "add", "outside.ts");
  git(f.root, "-c", "user.name=fixture", "-c", "user.email=fixture@example.invalid", "commit", "-qm", "outside link");
  await assert.rejects(fresh("link", f.root, git(f.root, "rev-parse", "HEAD")), /out-of-scope symlink/);
  await rm(join(f.root, "outside.ts"));
  git(f.root, "add", "-u");
  git(f.root, "-c", "user.name=fixture", "-c", "user.email=fixture@example.invalid", "commit", "-qm", "new revision");
  await assert.rejects(fresh("stale-graph", f.root, git(f.root, "rev-parse", "HEAD")), /Graph revision differs/);
});

test("inspection requires an explicit dedicated Codex route and refuses missing executables", async t => {
  const f = await cloneFixture(t);
  const config = { fleetInspection: { project: "inspection", binary: join(f.base, "missing") }, cwd: f.root };
  const source = { profile: inspectionProfile, project: "inspection", checkout: "git", revision: f.sha };
  assertInspectionRoute(config, source, "codex");
  assertInspectionRoute({}, { project: "regular" }, "codex");
  for (const [cfg, src, provider, resume, inputs] of [
    [{}, source, "codex"], [config, { ...source, profile: undefined }, "codex"],
    [config, { ...source, project: "regular" }, "codex"], [config, source, "claude"],
    [config, source, "codex", "previous"], [config, source, "codex", null, {}],
    [config, { ...source, workspace: {} }, "codex"],
  ]) assert.throws(() => assertInspectionRoute(cfg, src, provider, resume, inputs), /dedicated Codex Git admission/);
  assert.equal(await enrolledSandbox({ sandbox: "read-only", authority: "operator" }, source), false);
  assert.equal(await enrolledSandbox({ sandbox: "workspace-write" }, { project: "regular", checkout: "git" }), true);
  const step = {};
  await assert.rejects(prepareInspection(config, source, f.directory, step), { code: "ENOENT" });
  assert.equal(step.summary, "Codebase Memory 0.10.8 is missing or is not an operator-protected executable.");
  const configPath = join(f.base, "worker.json");
  await writeFile(configPath, JSON.stringify({ version: 1, jobId: "fixture", cwd: f.root,
    gateway: { name: "fixture", provider: "codex", baseUrl: "https://example.invalid", keyRef: "env:FIXTURE_KEY" },
    model: "gpt-6.1-sol", effort: "medium", sandbox: "read-only", approvalPolicy: "never",
    maxRunSeconds: 60, maxLogBytes: 65536, fleetInspection: config.fleetInspection }), { mode: 0o600 });
  await assert.rejects(readWorkerConfig(configPath), /dedicated protected read-only Codex configuration/);
});

test("authentic 0.10.8 MCP returns only the admitted graph and refuses mutation or another project", { skip: !native }, async t => {
  const f = await cloneFixture(t);
  const config = mcpConfig(await indexInspection(native, f.root, f.sha, f.directory, f.runtime, {}));
  const transport = new StdioClientTransport({ command: config.command, args: config.args, cwd: config.cwd, stderr: "ignore" });
  const client = new Client({ name: "factory-inspection-test", version: "1" });
  t.after(() => client.close());
  await client.connect(transport);
  const { tools } = await client.listTools();
  assert.deepEqual(tools.map(tool => tool.name).sort(), config.enabled_tools.toSorted());
  const projects = await client.callTool({ name: "list_projects", arguments: {} });
  const rows = JSON.parse(projects.content[0].text).projects;
  assert.deepEqual(rows.map(row => row.root_path), [f.root]);
  const result = await client.callTool({ name: "search_graph", arguments: {
    project: rows[0].name, name_pattern: "localInspectionMarker", format: "json",
  } });
  assert.match(JSON.stringify(result), /localInspectionMarker/);
  const toolError = async (name, arguments_) => {
    const answer = await client.callTool({ name, arguments: arguments_ });
    assert.doesNotMatch(JSON.stringify(answer), /localInspectionMarker/);
    assert.match(JSON.stringify(answer), /error|not available|not found/i);
  };
  await toolError("index_repository", { repo_path: f.base });
  await toolError("search_graph", { project: "unrelated-project", name_pattern: "localInspectionMarker", format: "json" });
});

function sendResponse(res, id, item) {
  const events = [
    { type: "response.output_item.added", output_index: 0, item },
    { type: "response.output_item.done", output_index: 0, item },
    { type: "response.completed", response: { id, status: "completed", output: [item] } },
  ];
  res.writeHead(200, { "content-type": "text/event-stream" });
  res.end(events.map(event => `data: ${JSON.stringify(event)}\n\n`).join(""));
}

function toolOutput(request, callId) {
  return request.input.find(item => item.type === "function_call_output" && item.call_id === callId)?.output;
}

function listedProjects(output) {
  try { return JSON.parse(output.split("\nOutput:\n").at(-1)).projects; }
  catch { return []; }
}

test("Codex executes the approved graph search and refuses an unavailable required Context server",
  { skip: !native || !codex, timeout: 90_000 }, async t => {
  const f = await cloneFixture(t);
  const args = await indexInspection(native, f.root, f.sha, f.directory, f.runtime, {});
  const listId = "call_scout_list";
  const searchId = "call_scout_search";
  const scratch = join(f.directory, "scratch");
  const bin = join(f.base, "bin");
  await mkdir(scratch);
  await mkdir(bin);
  await writeFile(join(bin, "morpheus"), `#!${process.execPath}
if (process.env.MORPHEUS_CONTEXT_WORKTREE_PIN !== "1" || process.env.OPENAI_API_KEY ||
    process.cwd() !== ${JSON.stringify(f.root)}) process.exit(9);
const readline = require("node:readline");
readline.createInterface({input: process.stdin}).on("line", line => {
  const {id, method, params} = JSON.parse(line);
  if (id === undefined) return;
  const result = method === "initialize"
    ? {protocolVersion: params.protocolVersion, capabilities: {tools: {}}, serverInfo: {name: "context-fixture", version: "1"}}
    : {tools: [{name: "get_context_overview", inputSchema: {type: "object"}}]};
  console.log(JSON.stringify({jsonrpc: "2.0", id, result}));
});
`, { mode: 0o700 });
  const requests = [];
  const server = createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    if (req.url === "/v1/responses") {
      const request = JSON.parse(Buffer.concat(chunks));
      requests.push(request);
      if (requests.length === 1) {
        return sendResponse(res, "resp_scout_list", {
          type: "function_call", id: "fc_scout_list", call_id: listId, status: "completed",
          namespace: "mcp__codebase_memory", name: "list_projects", arguments: "{}",
        });
      }
      if (requests.length === 2) {
        const project = listedProjects(toolOutput(request, listId))?.find(row => row.root_path === f.root)?.name;
        return sendResponse(res, "resp_scout_call", {
          type: "function_call", id: "fc_scout_search", call_id: searchId, status: "completed",
          namespace: "mcp__codebase_memory", name: "search_graph",
          arguments: JSON.stringify({ project: project ?? "missing-fixture", name_pattern: "localInspectionMarker", format: "json" }),
        });
      }
      if (requests.length === 3) {
        return sendResponse(res, "resp_scout_done", {
          type: "message", id: "msg_scout_done", role: "assistant", status: "completed", content: [{
            type: "output_text", annotations: [],
            text: JSON.stringify({ outcome: "completed", summary: "Fixture inspected.", evidence: [], question: "" }),
          }],
        });
      }
    }
    res.writeHead(400, { "content-type": "application/json" }).end('{"error":{"message":"synthetic end of probe"}}');
  });
  server.listen(0, "127.0.0.1");
  t.after(() => { server.closeAllConnections(); server.close(); });
  await once(server, "listening");
  const gateway = { baseUrl: `http://127.0.0.1:${server.address().port}` };
  const [, ...argv] = codexArgs(null, { model: "gpt-5.4", effort: "low",
    inspectionArgs: [...requiredContextMcpArgs(f.root), ...args, ...inspectionCodexArgs()] }, codexPermission("plan"), gateway, f.root);
  const launch = () => {
    const child = spawn(codex, argv, { cwd: scratch, stdio: ["pipe", "pipe", "pipe"],
      env: { HOME: scratch, CODEX_HOME: scratch, PATH: `${bin}:/usr/bin:/bin`, OPENAI_API_KEY: "synthetic-token" } });
    t.after(() => { child.kill("SIGKILL"); });
    let output = "";
    child.stdout.on("data", chunk => { output += chunk; });
    child.stderr.on("data", chunk => { output += chunk; });
    child.stdin.end("Inspect the synthetic checkout.");
    return once(child, "close").then(([code]) => ({ code, output }));
  };
  const ready = await launch();
  assert.equal(ready.code, 0, ready.output);
  assert.equal(requests.length, 3, ready.output);
  const [request, listed, searched] = requests;
  const names = tools => tools.flatMap(tool => [tool.name ?? tool.type, ...names(tool.tools ?? [])]);
  const advertised = names(request.tools);
  assert.ok(advertised.some(name => name.endsWith("search_graph")), JSON.stringify(request.tools));
  assert.ok(advertised.some(name => name.endsWith("get_context_overview")), JSON.stringify(advertised));
  assert.deepEqual(advertised.filter(name => /shell|exec|apply_patch|web_search|spawn|browser|image|create_goal|update_goal/i.test(name)), []);
  const listOutput = toolOutput(listed, listId);
  assert.deepEqual(listedProjects(listOutput)?.map(row => row.root_path), [f.root], JSON.stringify(listOutput));
  const searchOutput = toolOutput(searched, searchId);
  assert.match(JSON.stringify(searchOutput), /localInspectionMarker/);
  assert.match(JSON.stringify(searchOutput), /fixture\.ts/);
  const before = requests.length;
  await rm(join(bin, "morpheus"));
  const failed = await launch();
  assert.equal(failed.code, 1, failed.output);
  assert.match(failed.output, /morpheus_context/);
  assert.equal(requests.length, before);
});
