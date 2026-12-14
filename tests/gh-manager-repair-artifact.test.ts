import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
// @ts-expect-error The Actions entry is plain JavaScript outside the TypeScript build.
import { readRepairArtifact } from "../.github/actions/gh-manager/fleet-repair-artifact.mjs";

const proof = { version: 1, binding: "fixture" };
const id = "9102";
const context = { runId: "123", sha: "a".repeat(40) };
const name = "fleet-repair-123-1-fixture";
const scratch: string[] = [];

afterEach(() => {
  vi.unstubAllGlobals();
  for (const dir of scratch.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function fixture(entries = ["proof.json"]) {
  const cwd = mkdtempSync(join(tmpdir(), "manager-proof-"));
  scratch.push(cwd);
  for (const entry of entries) writeFileSync(join(cwd, entry), JSON.stringify(proof));
  execFileSync("zip", ["-q", "fixture.zip", ...entries], { cwd });
  const bytes = readFileSync(join(cwd, "fixture.zip"));
  const digest = createHash("sha256").update(bytes).digest("hex");
  const metadata = { id: Number(id), name, digest: `sha256:${digest}`, expired: false, size_in_bytes: bytes.length,
    workflow_run: { id: Number(context.runId), head_sha: context.sha, head_branch: "main", repository_id: 99, head_repository_id: 99 } };
  const download = vi.fn(async () => new Response(bytes));
  vi.stubGlobal("fetch", download);
  const api = vi.fn(async (path: string) => path.endsWith("/zip")
    ? new Response(null, { status: 302, headers: { location: "https://assets.example/receipt" } }) : Response.json(metadata));
  const expected = { id, name, digest, context, limit: 4096 };
  return { metadata, api, download, bytes, read: () => readRepairArtifact(api, expected, "proof.json", cwd) };
}

describe("Manager repair private Actions artifact", () => {
  it("uses the exact ID and verifies the archive bytes before returning the fixed entry", async () => {
    const f = fixture();
    await expect(f.read()).resolves.toEqual(proof);
    expect(f.api.mock.calls).toEqual([[`/actions/artifacts/${id}`], [`/actions/artifacts/${id}/zip`]]);
    expect(f.download).toHaveBeenCalledExactlyOnceWith(new URL("https://assets.example/receipt"), {
      redirect: "error", signal: expect.any(AbortSignal),
    });
  });

  it.each<[string, (metadata: ReturnType<typeof fixture>["metadata"]) => void]>([
    ["same name, different artifact", m => { m.id++; }],
    ["same name, different run", m => { m.workflow_run.id++; }],
    ["stale run head", m => { m.workflow_run.head_sha = "b".repeat(40); }],
    ["expired proof", m => { m.expired = true; }],
    ["unexpected server digest", m => { m.digest = `sha256:${"b".repeat(64)}`; }],
  ])("refuses %s before reading archive bytes", async (_name, change) => {
    const f = fixture();
    change(f.metadata);
    await expect(f.read()).rejects.toThrow("artifact is unavailable or mismatched");
    expect(f.api.mock.calls).toEqual([[`/actions/artifacts/${id}`]]);
    expect(f.download).not.toHaveBeenCalled();
  });

  it("refuses a substituted archive served under verified metadata", async () => {
    const f = fixture();
    f.bytes[0] = f.bytes[0]! ^ 1;
    await expect(f.read()).rejects.toThrow("artifact is unavailable or mismatched");
  });

  it("refuses an otherwise authentic archive with an extra entry", async () => {
    await expect(fixture(["proof.json", "extra.json"]).read()).rejects.toThrow("artifact is unavailable or mismatched");
  });
});
