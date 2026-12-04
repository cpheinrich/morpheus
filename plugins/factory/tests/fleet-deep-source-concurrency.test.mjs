import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { createSourceInspectionReader } from "../src/fleet-deep-source.mjs";

test("deep readiness polling leaves an exact warm read available on the same mirror", async t => {
  const root = await mkdtemp(join(await realpath(tmpdir()), "fleet-deep-concurrency-"));
  let reader;
  t.after(async () => {
    await reader?.close();
    await rm(root, { recursive: true, force: true });
  });
  const git = (cwd, ...args) => execFileSync("/usr/bin/git", ["-C", cwd, ...args], {
    encoding: "utf8", stdio: ["ignore", "pipe", "pipe"],
  }).trim();
  const upstream = join(root, "repo"), mirror = join(root, "mirror.git"), scratch = join(root, "scratch");
  await mkdir(scratch, { mode: 0o700 });
  git(root, "init", "--initial-branch=main", upstream);
  await writeFile(join(upstream, "AGENTS.md"), "# Pinned guidance\n");
  git(upstream, "add", "AGENTS.md");
  git(upstream, "-c", "user.name=Fixture", "-c", "user.email=fixture@example.invalid", "commit", "-m", "Pin source");
  const revision = git(upstream, "rev-parse", "HEAD");
  git(root, "clone", "--mirror", upstream, mirror);

  reader = createSourceInspectionReader({ fixture: { mirror, mainRef: "refs/heads/main" } }, {
    scratch, projects: ["fixture"], contextBinary: join(root, "context"), graphBinary: join(root, "graph"),
  });
  const inspect = request => reader.inspectSource({ op: "inspect_source", project: "fixture", revision, request });
  const context = { action: "context_read", path: "AGENTS.md", from: 1, to: 1 };
  const graph = { action: "graph_search", query: "route" };
  const read = { action: "read", path: "AGENTS.md", from: 1, to: 1 };

  for (const [first, second] of [[context, graph], [graph, context]]) {
    const [admitted, busy, warm] = await Promise.all([inspect(first), inspect(second), inspect(read)]);
    assert.deepEqual(warm, { project: "fixture", revision, status: "available",
      findings: [{ path: "AGENTS.md", line: 1, text: "# Pinned guidance" }] });
    assert.equal(admitted.status, "preparing");
    assert.deepEqual(busy, { project: "fixture", revision, action: second.action, findings: [],
      status: "preparing", reason: "source" });
  }
});
