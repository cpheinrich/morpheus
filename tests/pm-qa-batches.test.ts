import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, expect, it } from "vitest";
import { parseArgs } from "../src/cli/args.js";
import { createItem } from "../src/pm/new-item.js";
import { linkQaBatch, lookupQaBatch, parseQaBatches } from "../src/pm/qa-batches.js";
import { parseArtifact } from "../src/pm/parse.js";
import { publishTask, stationOutbox } from "../src/pm/work-station.js";

const batch = { id: "12345678-abcd-4000-8000-000000000001", reference: "EX-QA-A7B", project: "example-app", platform: "ios" } as const;
const second = { ...batch, id: "12345678-abcd-4000-8000-000000000002", reference: "QA-12345678-ABCD", platform: "web" } as const;
const raw = Object.values(batch).join(",");
let root: string;
afterEach(async () => { if (root) await rm(root, { recursive: true, force: true }); });

it("accepts repeated flags and rejects ambiguous or malformed links", () => {
  const flags = parseArgs(["--qa-batch", raw, "--qa-batch", Object.values(second).join(",")]);
  expect(parseQaBatches(flags.qaBatches!)).toMatchObject({ data: [batch, second] });
  expect(parseQaBatches([raw, raw.replace("abcd", "ABCD")]).success).toBe(false);
  for (const bad of [raw + ",extra", raw.replace("ios", "android"), raw.replace(batch.id, "123"),
    raw.replace(batch.reference, "QA-12345678-0000"), raw.replace(batch.project, "https://example.org")]) {
    expect(parseQaBatches([bad]).success).toBe(false);
  }
});

it("preserves existing metadata and does not rewrite or silently replace a UUID", async () => {
  root = await mkdtemp(join(process.cwd(), ".qa-test-"));
  const item = await createItem({ productDir: root, kind: "roadmap", prefix: "EX", cwd: root,
    title: "Fix picker", qaBatches: [batch], issues: [42] });
  expect(await linkQaBatch(root, item.id, second)).toBe(true);
  const before = await readFile(item.path, "utf8");
  expect(await linkQaBatch(root, item.id, second)).toBe(false);
  await expect(linkQaBatch(root, item.id, { ...batch, platform: "tvos" })).rejects.toThrow("Conflicting");
  expect(await readFile(item.path, "utf8")).toBe(before);
  expect((await parseArtifact(root, "roadmap")).items[0]?.data).toMatchObject({ issues: [42], qaBatches: [batch, second] });
});

it("joins a branch-only claim and a shipped item to the same UUID and queues receipt metadata", async () => {
  root = await mkdtemp(join(process.cwd(), ".qa-test-"));
  const git = (...args: string[]) => execFileSync("git", args, { cwd: root, stdio: "ignore" });
  git("init", "-b", "main");
  git("remote", "add", "origin", ".");
  const productDir = join(root, "hq/product");
  await mkdir(join(productDir, "roadmap"), { recursive: true });
  const item = (id: string, status: string) => writeFile(join(productDir, "roadmap", id + "-fix.md"),
    `---\nid: ${id}\ntitle: Fix picker\nstatus: ${status}\ncreated: 2026-01-01\nupdated: 2026-01-01\nqaBatches: ${JSON.stringify([batch])}\n---\n`);
  await item("EX-001", "in-progress");
  git("add", "hq");
  git("-c", "user.name=Fixture", "-c", "user.email=fixture@example.org", "commit", "-m", "claim");
  git("branch", "ex-001-fix");
  await rm(join(productDir, "roadmap/EX-001-fix.md"));
  await item("EX-002", "shipped");
  await mkdir(join(root, ".agent/worklog"), { recursive: true });
  await writeFile(join(root, ".agent/worklog/fix.md"), "---\nroadmap: EX-002\n---\n");
  expect(await lookupQaBatch(root, productDir, batch.id.toUpperCase())).toMatchObject({
    claims: [{ id: "EX-001", branch: "ex-001-fix", qaBatches: [batch] }],
    items: [{ id: "EX-002", status: "shipped" }], worklogs: [".agent/worklog/fix.md"], issues: [],
  });
  expect(await lookupQaBatch(root, productDir, second.id)).toMatchObject({ claims: [], items: [], worklogs: [] });
  const dir = stationOutbox(join(root, ".git"), root);
  await mkdir(dir, { recursive: true });
  await publishTask(root, productDir, "claimed", "EX-002", "Fix picker", false, root);
  const [file] = await readdir(dir);
  expect(JSON.parse(await readFile(join(dir, file!), "utf8"))).toMatchObject({ qaBatches: [batch] });
});
