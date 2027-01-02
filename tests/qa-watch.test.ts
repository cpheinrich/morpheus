import { randomUUID } from "node:crypto";
import { mkdtemp, rm, stat } from "node:fs/promises";
import { join } from "node:path";
import { Timestamp, type Firestore } from "@google-cloud/firestore";
import { describe, expect, it, vi } from "vitest";
import { eligible, transition, wake } from "../src/qa/watch.js";
import { authorizedProject, localFiles, poll, register, verifiedAuthors, deliver } from "../src/qa/watch-local.js";
import { execFileSync } from "node:child_process";

vi.mock("node:child_process", async importOriginal => ({
  ...await importOriginal<typeof import("node:child_process")>(), execFileSync: vi.fn(),
}));

const owner = randomUUID();
const id = randomUUID();
const project = "sample-qa";
const authors = ["self"];
const batch = { id, uid: "self", schemaVersion: 1, platform: "web", reference: "AB-QA-ABC",
  submittedAt: Timestamp.fromMillis(100), commentIds: ["first"] };

function store() {
  const data = new Map<string, any>();
  let time = 0;
  const get = async (key: string) => ({
    exists: data.has(key), data: () => data.get(key), readTime: Timestamp.fromMillis(time),
    get: (name: string) => data.get(key)[name],
  });
  const query = {
    doc: (key: string) => "qaSubmissions/" + key, limit: vi.fn().mockReturnThis(),
    where: vi.fn().mockReturnThis(), orderBy: vi.fn().mockReturnThis(), startAfter: vi.fn().mockReturnThis(),
    get: vi.fn(async () => ({ readTime: Timestamp.fromMillis(time), docs: [] as any[] })),
  };
  const db = {
    collection: (name: string) => name === "qaSubmissions" ? query : { doc: (key: string) => name + "/" + key },
    runTransaction: async (body: Function) => body({ get, set: (key: string, value: unknown) => data.set(key, value) }),
  } as unknown as Firestore;
  const add = (key: string) => data.set(query.doc(key), { ...batch, id: key });
  add(id);
  async function offer(key: string) {
    add(key);
    const value = await transition(db, { id: key, owner, action: "offer" }, authors);
    if (typeof value === "string") throw Error(value);
    return { id: key, owner, token: value.token };
  }
  return { db, query, data, offer, advance: (ms: number) => { time += ms; } };
}

describe("QA watch", () => {
  it("verifies the active account by default and refuses an unverified Firebase account", async () => {
    const email = "agent@example.org";
    vi.mocked(execFileSync).mockReturnValue(email);
    const lookup = vi.fn().mockResolvedValueOnce(Response.json({ users: [{ email, emailVerified: true, localId: "self" }] }))
      .mockResolvedValueOnce(Response.json({ users: [{ email, emailVerified: false, localId: "self" }] }));
    vi.stubGlobal("fetch", lookup);
    try {
      expect(await verifiedAuthors(project, [])).toEqual(["self"]);
      expect(lookup.mock.calls[0]![1].body).toEqual(JSON.stringify({ email: [email] }));
      expect(lookup.mock.calls[0]![1].headers["X-Goog-User-Project"]).toEqual(project);
      await expect(verifiedAuthors(project, [email])).rejects.toThrow();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("queues only to an existing UUID and requests resume", () => {
    deliver(owner, "wake");
    expect(execFileSync).toHaveBeenLastCalledWith("codex", ["queue", "--thread", owner, "--resume", "--message", "wake"],
      { stdio: "ignore", timeout: 30_000 });
    expect(() => deliver("chat-name", "wake")).toThrow();
  });

  it("requires configured projects, valid final documents and an allowed UID", () => {
    const config = { qa: { watch: { projects: [project] } } };
    expect(authorizedProject(config, undefined)).toBe(project);
    expect(() => authorizedProject(config, "another-project")).toThrow();
    expect(() => authorizedProject({}, project)).toThrow();
    expect(eligible(id, batch, authors)).toBe(true);
    expect(eligible(id, { ...batch, reference: "QA-QA-ABC" }, authors)).toBe(true);
    expect(eligible(id.toUpperCase(), { ...batch, id: id.toUpperCase() }, authors)).toBe(false);
    expect(eligible(id, { ...batch, reference: "receipt-42" }, authors)).toBe(false);
    expect(eligible(id, batch, ["other"])).toBe(false);
    for (const bad of [{ id: randomUUID() }, { submittedAt: 1 }, { commentIds: [] }, { schemaVersion: 2 }]) {
      expect(eligible(id, { ...batch, ...bad }, authors)).toBe(false);
    }
  });

  it("skips a vanished marker and admits the next valid batch", async () => {
    const { db, offer } = store();
    expect(await transition(db, { action: "offer", id: randomUUID(), owner }, authors)).toBe("handled");
    expect(await offer(id)).toMatchObject({ id, owner });
  });

  it("fences stale machines and repeated wakes, including across a recovery", async () => {
    const { db, offer, advance } = store();
    const first = await offer(id);
    const second = { owner: randomUUID(), id };
    expect(await transition(db, { ...second, action: "offer" }, authors)).toBe("pending");
    advance(300_000);
    const result = await transition(db, { ...second, action: "offer" }, authors);
    if (typeof result === "string") throw Error(result);
    expect(result.token).not.toBe(first.token);
    await expect(transition(db, { ...first, action: "ack" }, authors)).rejects.toThrow("Stale");
    const ack = { ...second, action: "ack" as const, token: result.token };
    await transition(db, ack, authors);
    await expect(transition(db, ack, authors)).rejects.toThrow("Duplicate");
    advance(600_000);
    expect(await transition(db, { ...first, action: "offer" }, authors)).toBe("handled");
    await transition(db, { ...first, action: "recover" }, authors);
    await expect(transition(db, { ...ack, action: "done" }, authors)).rejects.toThrow("Stale");
  });

  it("admits two, releases waiting questions, and checks capacity again on continue", async () => {
    const { db, offer } = store();
    const a = await offer(id);
    const b = await offer(randomUUID());
    const third = randomUUID();
    for (const item of [a, b]) await transition(db, { ...item, action: "ack" }, authors);
    await expect(offer(third)).rejects.toThrow("full");
    await transition(db, { ...a, action: "wait" }, authors);
    const c = await offer(third);
    await transition(db, { ...c, action: "ack" }, authors);
    expect(await transition(db, { ...a, action: "continue" }, authors)).toBe("full");
    await transition(db, { ...b, action: "done" }, authors);
    expect(await transition(db, { ...a, action: "continue" }, authors)).toMatchObject({ state: "active" });
    await expect(transition(db, { ...b, action: "recover" }, authors)).rejects.toThrow("No open");
  });

  it("persists cursor and retries a failed send without exposing submission content", async () => {
    const home = await mkdtemp(join(process.cwd(), ".watch-test-"));
    try {
      const files = localFiles(project, home);
      const { db, query, advance, data } = store();
      await register(db, files, authors, null);
      await expect(register(db, files, authors, owner)).rejects.toThrow("Already");
      expect((await stat(join(files.dir, "registration"))).mode & 0o777).toBe(0o600);
      query.get.mockResolvedValueOnce({ readTime: batch.submittedAt,
        docs: [{ id, data: () => batch, get: () => batch.submittedAt }] });
      const send = vi.fn().mockImplementationOnce(() => { throw Error("offline"); });
      await expect(poll(db, files, project, send)).rejects.toThrow("offline");
      expect(query.where).toHaveBeenCalledWith("submittedAt", ">", Timestamp.fromMillis(0));
      expect((await files.progress()).pending).toEqual([id]);
      const { token } = data.get("qaIntake/" + id);
      advance(300_000);
      await poll(db, files, project, send);
      expect(query.startAfter).toHaveBeenCalledWith(batch.submittedAt, id);
      expect(send.mock.calls).toEqual([[null, wake(project, id, token)], [null, wake(project, id, token)]]);
      expect(send.mock.calls[0]![1]).not.toContain("AB-QA-ABC");
      await transition(db, { id, owner: (await files.registration()).owner, token, action: "ack" }, authors);
      await poll(db, files, project, send);
      expect((await files.progress()).pending).toEqual([]);
      expect(send).toHaveBeenCalledTimes(2);
    } finally {
      await rm(home, { recursive: true, force: true });
    }
  });
});
