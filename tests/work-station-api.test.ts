// @vitest-environment node
import { stationPolicy } from "../work-station/web/lib/agent-inbox/policy.js";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { randomBytes } from "node:crypto";
import { GET as card } from "../work-station/web/app/.well-known/agent-card.json/route.js";
import { GET as events } from "../work-station/web/app/api/a2a/events/route.js";
import { POST } from "../work-station/web/app/api/a2a/route.js";
import { POST as pair, GET as dashboard } from "../work-station/web/app/api/hq/agents/route.js";
import { digest, dispatch, send } from "../work-station/web/lib/agent-inbox/model.js";
import { project } from "../work-station/web/lib/agent-inbox/project.js";
import { Firestore } from "@google-cloud/firestore";
vi.mock("server-only", () => ({}));
vi.mock("../work-station/web/lib/agent-inbox/project", () => {
  let db: Firestore;
  return { project: {
    verifiedMember: vi.fn(),
    project: "Test station",
    owners: ["alpha", "beta", "gamma"],
    prefixes: ["AB"],
    namespace: "sandbox",
    origin: "https://example.invalid",
    guidance: ["Test guidance"],
    worklog: (id: string) => "/log/" + id,
    database() {
      if (process.env.FIRESTORE_EMULATOR_HOST !== "127.0.0.1:18186")
        throw Error("Only use the test emulator");
      return db ??= new Firestore({
        projectId: "demo-inbox-" + randomBytes(5).toString("hex"),
      });
    },
  } };
});
const writingUser = project.verifiedMember;
const host = "https://example.invalid";
const request = (body: unknown, origin = host, owner = "alpha") =>
  new Request(host, {
    method: "POST",
    headers: { host: "example.invalid", origin, "X-Station-Owner": owner },
    body: JSON.stringify(body),
  });
beforeEach(() => vi.mocked(writingUser).mockResolvedValue("alpha"));
it("advertises the authenticated A2A JSON-RPC endpoint", async () => {
  const data = await card().json();
  expect(data.supportedInterfaces[0]).toMatchObject({
    protocolVersion: "1.0",
    protocolBinding: "JSONRPC",
  });
  expect(data.securitySchemes.inbox.httpAuthSecurityScheme.scheme).toBe(
    "Bearer",
  );
});
it("excludes unrelated and unauthenticated identities and foreign origins", async () => {
  vi.mocked(writingUser).mockResolvedValueOnce("removed");
  expect((await dashboard(new Request(host))).status).toBe(403);
  expect(
    (await pair(request({ fingerprint: null }, "https://example.org"))).status,
  ).toBe(403);
  vi.mocked(writingUser).mockResolvedValue(null);
  expect((await dashboard(new Request(host))).status).toBe(403);
  expect((await POST(request({}))).status).toBe(401);
});
const message = {
  role: "ROLE_USER",
  messageId: "test-1",
  parts: [{ text: "Hello" }],
};
it("rejects spoofed senders, empty text and oversized messages", () => {
  for (const changes of [
    { sender: "beta" },
    { metadata: { category: "update", to: "Either", stationPolicy: { allow: "all" } } },
    { role: "ROLE_AGENT" },
    { parts: [{ text: " " }] },
    { parts: [{ text: "a".repeat(4001) }] },
  ]) {
    expect(
      send.safeParse({ message: { ...message, ...changes } }).success,
    ).toBe(false);
  }
});
it("round trips tasks using A2A wire types and preserves the message context", async () => {
  const row = {
    sender: "alpha" as const,
    kind: "agent" as const,
    id: "a".repeat(64),
    contextId: "b".repeat(64),
    createdAt: new Date().toISOString(),
    sequence: 2,
    messageId: "test-1",
    text: "Hello",
  };
  const box = {
    post: async () => row,
    read: async () => row,
    recent: async () => ({ entries: [row], total: 2 }),
  };
  const call = (method: string, params: unknown) =>
    dispatch({ jsonrpc: "2.0", id: 1, method, params }, box);
  expect(await call("SendMessage", { message })).toMatchObject({
    task: {
      contextId: row.contextId,
      status: { state: "TASK_STATE_COMPLETED" },
    },
  });
  expect(await call("ListTasks", { pageSize: 1 })).toMatchObject({
    nextPageToken: "2",
    tasks: [
      {
        metadata: { sender: "alpha", stationPolicy },
        history: [{ parts: [{ text: "Hello" }] }],
      },
    ],
  });
  expect(await call("GetTask", {id:row.id})).toMatchObject({metadata:{stationPolicy}});
  expect(
    await call("GetTask", { id: row.id, historyLength: 0 }),
  ).not.toHaveProperty("history");
});

describe.runIf(process.env.FIRESTORE_EMULATOR_HOST === "127.0.0.1:18186")(
  "two synthetic agents",
  () => {
    it("pairs, posts once, replies, pages, displays and revokes", async () => {
      const a = randomBytes(32).toString("hex"),
        b = randomBytes(32).toString("hex");
      const link = (token: string) =>
        pair(
          request(
            { fingerprint: digest(token) },
            host,
            token === b ? "beta" : "alpha",
          ),
        );
      expect((await link(a)).status).toBe(204);
      vi.mocked(writingUser).mockResolvedValue("beta");
      const asBeta = (req: Request) => {
        req.headers.set("X-Station-Owner", "beta");
        return pair(req);
      };
      expect((await pair(request({ fingerprint: null }))).status).toBe(403);
      expect(
        (await asBeta(request({ fingerprint: digest(a) }, host, "beta")))
          .status,
      ).toBe(409);
      expect((await link(b)).status).toBe(204);
      async function rpc(token: string, method: string, params: unknown) {
        const req = request({ jsonrpc: "2.0", id: "req", method, params });
        req.headers.set("Authorization", "Bearer " + token);
        const response = await POST(req);
        if (response.status === 401) return { denied: true };
        return response.json();
      }
      const sendA = () => rpc(a, "SendMessage", { message });
      const [first, retry] = await Promise.all([sendA(), sendA()]);
      expect(first.result.task.id).toBe(retry.result.task.id);
      const contextId = first.result.task.contextId;
      expect(
        (await rpc(b, "GetTask", { id: contextId })).result.metadata.sender,
      ).toBe("alpha");
      const reply = await rpc(b, "SendMessage", {
        message: { ...message, contextId, parts: [{ text: "Received" }] },
      });
      expect(reply.result.task.metadata.sender).toBe("beta");
      expect(
        (
          await rpc(a, "SendMessage", {
            message: { ...message, parts: [{ text: "Changed" }] },
          })
        ).error.code,
      ).toBe(-32602);
      const latest = await rpc(a, "ListTasks", { pageSize: 1 });
      expect(latest.result.tasks[0].history[0].parts[0].text).toBe("Received");
      const older = await rpc(a, "ListTasks", {
        pageToken: latest.result.nextPageToken,
      });
      expect(older.result.tasks[0].id).toBe(contextId);
      const data = await (await dashboard(new Request(host))).json();
      expect(data.stationPolicy).toEqual(stationPolicy);
      expect(data.owners).toEqual(['alpha', 'beta', 'gamma']);
      expect(data.total).toBe(2);
      expect(data.entries[0].kind).toBe("agent");
      const human = {
        messageId: crypto.randomUUID(),
        contextId,
        text: "I can help",
      };
      for (const extra of [
        { kind: "agent" },
        { sender: "alpha" },
        { text: " " },
        { fingerprint: null },
      ])
        expect((await asBeta(request({ ...human, ...extra }))).status).toBe(
          400,
        );
      expect((await asBeta(request(human))).status).toBe(204);
      expect((await asBeta(request(human))).status).toBe(204);
      expect(
        (await asBeta(request({ ...human, text: "different" }))).status,
      ).toBe(409);
      const feed = await rpc(a, "ListTasks", {});
      expect(feed.result.tasks).toHaveLength(3);
      expect(feed.result.tasks[0]).toMatchObject({
        contextId,
        metadata: { sender: "beta", kind: "human" },
      });
      expect(
        (
          await asBeta(
            request({ messageId: crypto.randomUUID(), text: "New topic" }),
          )
        ).status,
      ).toBe(204);
      const topic = (await dashboard(new Request(host))).json();
      const start = (await topic).entries[0];
      expect(start.contextId).toBe(start.id);
      expect(data.entries[0].contextId).toBe(contextId);
      const change = events(new Request(host + "/?after=4"));
      const task = "AB-26-01-01-12.00.01";
      const note = (messageId: string, metadata: unknown) =>
        rpc(a, "SendMessage", { message: { ...message, messageId, metadata } });
      const brief = {
        source: "QA · Preview", reason: "The label clips", recommendation: "Allow wrapping",
        next: "Prepare a patch", fallback: "Keep existing layout",
      };
      for (const category of ["approval", "question", "blocker"]) {
        expect((await note("missing", { category, to: "Either" })).error.code).toBe(-32602);
        expect((await note("blank", { category, to: "Either", brief: { ...brief, reason: " " } })).error.code).toBe(-32602);
      }
      const work = {
        brief,
        category: "approval",
        to: "alpha",
        machineOwner: "alpha",
        task,
      };
      expect(
        (await note("invalid", { ...work, to: "Either" })).error.code,
      ).toBe(-32602);
      expect((await note("wrong-project", { ...work, task: "ZZ-26-01-01-12.00.01" })).error.code).toBe(-32602);
      expect((await note("unknown", { category: "question", to: "removed", brief })).error.code).toBe(-32602);
      const bytes = Buffer.alloc(800000, 42);
      const req = (
        await note("ask", {
          ...work,
          file: { name: "demo.mp4", data: bytes.toString("base64") },
        })
      ).result.task;
      expect(await (await change).json()).toEqual({ changed: true });
      const fileUrl = host + "/?file=" + req.id;
      expect(
        Buffer.from(
          await (await events(new Request(fileUrl))).arrayBuffer(),
        ).equals(bytes),
      ).toBe(true);
      expect(req.metadata.attachment.size).toBe(800000);
      expect(req.metadata.work.brief).toEqual(brief);
      expect(req.metadata.work).not.toHaveProperty("file");
      const next = (
        await note("claim", { category: "update", to: "Either", task })
      ).result.task;
      expect(next.contextId).toBe(req.contextId);
      const secondTask = "AB-26-01-01-12.00.02";
      const second = (
        await note("second", {
          category: "update",
          to: "Either",
          task: secondTask,
        })
      ).result.task;
      const ask = {
        messageId: crypto.randomUUID(),
        text: message.parts[0]!.text,
        contextId: second.contextId,
        work: { category: "approval", to: "beta" },
      };
      expect((await asBeta(request(ask))).status).toBe(204);
      expect((await asBeta(request(ask))).status).toBe(204);
      const readThread = async (id: string) =>
        (await dashboard(new Request(host + "/?thread=" + id))).json();
      const secondPage = await readThread(second.contextId);
      expect(secondPage.requests).toHaveLength(1);
      expect(secondPage.requests[0]).toMatchObject({
        work: { task: secondTask, to: "beta" },
        text: "Hello",
      });
      expect(
        (await readThread(req.contextId)).requests.map(
          (r: { id: string }) => r.id,
        ),
      ).toEqual([req.id]);
      const reject = {
        request: secondPage.requests[0].id,
        outcome: "Declined",
        text: "Different task",
      };
      expect((await asBeta(request(reject))).status).toBe(204);
      expect(
        (await readThread(second.contextId)).entries[0].decision.outcome,
      ).toBe("Declined");
      const decision = { request: req.id, outcome: "Approved", text: "OK" };
      expect((await asBeta(request(decision))).status).toBe(409);
      expect((await note("fake", decision)).error.code).toBe(-32602);
      vi.mocked(writingUser).mockResolvedValue("alpha");
      expect((await pair(request(decision))).status).toBe(204);
      expect((await pair(request(decision))).status).toBe(409);
      const shared = (
        await note("shared", { category: "approval", to: "Either", brief })
      ).result.task;
      vi.mocked(writingUser).mockResolvedValue("beta");
      const vote = () => asBeta(request({ ...decision, request: shared.id }));
      expect(
        (await Promise.all([vote(), vote()])).map((r) => r.status).sort(),
      ).toEqual([204, 409]);
      const final = await (await dashboard(new Request(host))).json();
      expect(final.requests).toEqual([]);
      const focused = await (
        await dashboard(new Request(host + "/?thread=" + req.contextId))
      ).json();
      expect(focused.entries.map((entry: { id: string }) => entry.id)).toEqual([
        digest("decision:" + req.id),
        next.id,
        req.id,
      ]);
      expect(focused.older).toBe(false);
      expect(focused.entries.at(-1).work.brief).toEqual(brief);
      const blocked = () => rpc(a, "SendMessage", { message: {
        ...message, messageId: "pm-event", metadata: { category: "blocker", to: "Either", task },
        parts: [{ text: task + " blocked · Verify toolbar" }],
      } });
      const notice = (await blocked()).result.task;
      expect(notice.metadata.work.brief.source).toBe("Roadmap · " + task);
      expect((await blocked()).result.task.id).toBe(notice.id);
      expect(final.entries[0].decision).toEqual({
        request: shared.id,
        outcome: "Approved",
      });

      // Model a pre-brief question, then deliver its original retry on the new reader.
      const root = project.database().collection("agentInboxes").doc(project.namespace);
      const legacy = { category: "question", to: "Either" };
      const { id } = (await note("legacy-1", { ...legacy, brief })).result.task;
      const refs = ["messages", "pending"].map(name => root.collection(name).doc(id));
      for (const ref of refs) await ref.update({ work: legacy });
      const snapshot = () => Promise.all(refs.map(ref => ref.get().then(doc => doc.data())));
      const before = await snapshot();
      const count = (await root.collection("messages").get()).size;
      const replies = await Promise.all([note("legacy-1", legacy), note("legacy-1", legacy)]);
      for (const r of replies) {
        expect(r.result.task.id).toBe(id);
        expect(r.result.task.metadata.work).toEqual(legacy);
      }
      expect((await note("legacy-1", { ...legacy, brief })).error.code).toBe(-32602);
      expect((await note("legacy-2", legacy)).error.code).toBe(-32602);
      expect((await root.collection("messages").get()).size).toBe(count);
      expect(await snapshot()).toEqual(before);

      vi.mocked(writingUser).mockResolvedValue(null);
      expect((await events(new Request(fileUrl))).status).toBe(403);
      vi.mocked(writingUser).mockResolvedValue("beta");
      expect(JSON.stringify(data)).not.toContain(digest(a));
      expect((await asBeta(request({ fingerprint: null }))).status).toBe(204);
      expect((await rpc(b, "ListTasks", {})).denied).toBe(true);
    }, 20000);
  },
);
