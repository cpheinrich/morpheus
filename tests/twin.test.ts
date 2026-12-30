import { it, expect, vi, afterEach } from "vitest";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import type { Firestore } from "@google-cloud/firestore";
import { checkoutIdentity } from "../src/session/start.js";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { blank, migrate, type State } from "../src/twin/model.js";
import {
  curate,
  decode,
  revise,
  saveOwner,
  twinPath,
  batch,
} from "../src/twin/store.js";
import { registerGuidance } from "../src/twin/mcp.js";
import * as bindings from "../src/twin/binding.js";
import { Guidance } from "../src/twin/search.js";

const one = {
  ...blank("Preferences"),
  id: "alpha",
  title: "contrast",
  text: "Use contrast",
  managedBy: "agent" as const,
};
const two = {
  ...one,
  id: "beta",
  domain: "Health" as const,
  related: [one.id],
  text: "private words",
};
const data: State["data"] = {
  schema: "twin/2",
  mode: "draft",
  entries: [one, two],
};
const raw = { revision: 7, payload: JSON.stringify(data) };
const input = {
  revision: 7,
  since: null,
  through: "2026-01-01T00:00:00.000Z",
  missed: ["drive"],
  reviewed: 3,
  questions: [],
  changes: [{ evidence: "qa", row: { ...one, text: "New wording" } }],
};
afterEach(() => {
  vi.restoreAllMocks();
});

function fixture() {
  const docs = new Map<string, any>([[twinPath, raw]]);
  function ref(path: string): any {
    return {
      path,
      collection: (id: string) => ({
        doc: (key: string) => ref(path + "/" + id + "/" + key),
      }),
      get: async () => ({ data: () => docs.get(path) }),
      create: async (value: unknown) => {
        docs.set(path, value);
      },
    };
  }
  const set = (r: any, v: unknown) => docs.set(r.path, v);
  const db = {
    doc: ref,
    runTransaction: (fn: any) =>
      fn({ get: (r: any) => r.get(), set, create: set }),
  } as unknown as Firestore;
  return { docs, db };
}
it("migrates legacy rows without publishing, retaining historical rejections", () => {
  const { access, managedBy, ...row } = one;
  const old = { ...row, agents: false, trusted: true };
  const value = migrate({
    schema: "twin/1",
    mode: "draft",
    entries: ["Proposed", "Confirmed", "Rejected"].map((status) => ({
      ...old,
      status,
      id: status,
    })),
  });
  expect(value.entries.map((r) => [r.status, r.managedBy, r.access])).toEqual([
    ["Active", "agent", "private"],
    ["Active", "owner", "private"],
    ["Retired", "owner", "private"],
  ]);
});
it("retains failed checkpoints, archives once, rejects replay and protects restored wording", async () => {
  const { docs, db } = fixture();
  await curate(db, input);
  expect(docs.get(twinPath + "/history/7")).toEqual(raw);
  const latest = docs.get(twinPath + "/learning/latest");
  expect(latest.checkpoints.drive).toBeUndefined();
  expect(latest.checkpoints.qa).toEqual(input.through);
  expect(latest.changed).toEqual(["alpha"]);
  await expect(curate(db, input)).rejects.toThrow("Stale");
  expect(await saveOwner(db, { revision: 7, undo: true })).toBeNull();
  await curate(db, {
    ...input,
    revision: 8,
    since: input.through,
    through: "2026-01-02T00:00:00.000Z",
    changes: [],
  });
  expect(docs.get(twinPath + "/learning/latest")).toMatchObject({
    changed: [],
    undoIds: ["alpha"],
  });
  const restored = await saveOwner(db, { revision: 8, undo: true });
  expect(restored?.data.entries).toEqual([{ ...one, managedBy: "owner" }, two]);
  expect(await saveOwner(db, { revision: 9, undo: true })).toBeNull();
});
it("protects edited rows, rejects expansion on outcome data and limits growth", async () => {
  const { db } = fixture();
  const next = await saveOwner(db, {
    revision: 7,
    data: { ...data, entries: [{ ...one, text: "Owner edit" }, two] },
  });
  expect(next!.data.entries.map((e) => e.managedBy)).toEqual([
    "owner",
    "agent",
  ]);
  expect(() => revise(next!, batch.parse(input))).toThrow();
  const many = Array.from({ length: 6 }, (_, i) => ({
    evidence: "qa",
    row: { ...one, id: "new" + i },
  }));
  expect(
    revise(decode(raw), batch.parse({ ...input, changes: many.slice(0, 5) }))
      .changed,
  ).toHaveLength(5);
  expect(() =>
    revise(decode(raw), batch.parse({ ...input, changes: many })),
  ).toThrow();
  for (const evidence of ["drive", "outcomes"])
    expect(() =>
      revise(
        decode(raw),
        batch.parse({ ...input, changes: [{ evidence, row: one }] }),
      ),
    ).toThrow();
});
it("keeps predictions, retired entries and questions out of guidance", () => {
  const g = new Guidance({
    revision: 7,
    data: {
      ...data,
      entries: [
        one,
        { ...two, status: "Retired" },
        { ...one, id: "q", kind: "Question" },
        { ...one, id: "p", kind: "Prediction" },
      ],
    },
  });
  expect(g.search("contrast")).toEqual([one]);
  expect(g.read("p")?.kind).toBe("Prediction");
});
it("binds feedback to shown results, separates personal context and fails closed after removal", async () => {
  const { db, docs } = fixture();
  const cwd = process.cwd();
  const projects = [dirname((await checkoutIdentity(cwd)).common)];
  const binding = vi
    .spyOn(bindings, "binding")
    .mockReturnValue({ projectId: "synthetic", projects, curator: false });
  const server = new McpServer({ name: "test", version: "1" });
  registerGuidance(server, cwd, async () => db);
  const [a, b] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "test", version: "1" });
  await server.connect(b);
  await client.connect(a);
  const call = async (name: string, args: Record<string, unknown>) => {
    const response = await client.callTool({ name, arguments: args });
    return JSON.parse((response.content as { text: string }[])[0]!.text);
  };
  const found = await call("search_guidance", { query: "contrast" });
  expect(found.items.map((r: any) => r.id)).toEqual(["alpha"]);
  expect((await call("read_guidance", { id: "beta" })).items).toEqual([two]);
  expect(
    (await call("get_related_guidance", { id: "alpha" })).items[0].id,
  ).toBe("beta");
  const outcome = { receipt: found.receipt, outcome: "better" };
  expect(
    (await call("record_guidance_outcome", { ...outcome, id: "beta" })).error,
  ).toBeDefined();
  expect(
    await call("record_guidance_outcome", { ...outcome, id: "alpha" }),
  ).toEqual({ recorded: true });
  const events = [...docs]
    .filter(([k]) => k.includes("analytics"))
    .map(([, v]) => v);
  expect(events.map((e) => e.operation)).toEqual([
    "search",
    "read",
    "related",
    "outcome",
  ]);
  expect(JSON.stringify(events)).not.toMatch(
    /alpha|beta|contrast|private words/,
  );
  binding.mockReturnValue(undefined);
  expect((await call("read_guidance", { id: "alpha" })).error).toBeDefined();
  await client.close();
});

it("does not advertise owner tools to another clone but accepts a registered worktree", () => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "twin-enroll-")));
  const main = join(dir, "owner");
  const linked = join(dir, "linked");
  const git = (...args: string[]) =>
    execFileSync("git", args, { cwd: dir, stdio: "ignore" });
  try {
    git("init", main);
    git(
      "-C",
      main,
      "-c",
      "user.name=Fixture",
      "-c",
      "user.email=fixture@example.org",
      "commit",
      "--allow-empty",
      "-m",
      "empty",
    );
    git("-C", main, "worktree", "add", "--detach", linked);
    git("clone", main, join(dir, "other"));
    vi.spyOn(bindings, "binding").mockReturnValue({
      projectId: "synthetic",
      projects: [main],
      curator: false,
    });
    const server = () => new McpServer({ name: "test", version: "1" });
    expect(registerGuidance(server(), main)).toBe(true);
    expect(registerGuidance(server(), linked)).toBe(true);
    expect(registerGuidance(server(), join(dir, "other"))).toBe(false);
  } finally {
    rmSync(dir, { force: true, recursive: true });
  }
});
it("does not undo across an intervening owner save", async () => {
  const { db } = fixture();
  await curate(db, input);
  await saveOwner(db, { revision: 8, data });
  await curate(db, {
    ...input,
    revision: 9,
    since: input.through,
    through: "2026-01-02T00:00:00.000Z",
    changes: [],
  });
  expect(await saveOwner(db, { revision: 9, undo: true })).toBeNull();
});
