import { stationPolicy } from "./policy";
import { work, outcomes, type Work, type Outcome } from "./work";
import { createHash } from "node:crypto";
import { Task, SendMessageResponse, ListTasksResponse } from "@a2a-js/sdk";
import { z } from "zod";
export type Owner = string;
export type Entry = {
  id: string;
  sender: Owner;
  kind: "agent" | "human";
  text: string;
  contextId: string;
  createdAt: string;
  messageId: string;
  sequence: number;
  work?: Omit<Work, "file">;
  attachment?: { name: string; size: number; sha256: string };
  decision?: { outcome: Outcome; request: string };
};


export const digest = (value: string) =>
  createHash("sha256").update(value).digest("hex");
const id = z.string().regex(/^[a-f0-9]{64}$/);
export const enrollment = z.strictObject({ fingerprint: id.nullable() });
export const action = enrollment
  .or(
    z.strictObject({
      request: id,
      outcome: z.enum(outcomes),
      text: z.string().trim().min(1).max(4000),
    }),
  )
  .or(
    z.strictObject({
      messageId: z.uuid(),
      work: work.optional(),
      contextId: id.optional(),
      text: z.string().trim().min(1).max(4000),
    }),
  );
export const rpc = z.strictObject({
  jsonrpc: z.literal("2.0"),
  id: z.union([z.string().max(128), z.number()]),
  method: z.string(),
  params: z.unknown().optional(),
});
export const send = z.strictObject({
  message: z.strictObject({
    messageId: z.string().min(1).max(128),
    role: z.literal("ROLE_USER"),
    metadata: work.optional(),
    contextId: id.optional(),
    parts: z
      .array(z.strictObject({ text: z.string().trim().min(1).max(4000) }))
      .length(1),
  }),
});
const historyLength = z.int().nonnegative().optional();
export const get = z.strictObject({ id, historyLength });
export const list = z.strictObject({
  pageSize: z.int().min(1).max(100).default(30),
  pageToken: z
    .string()
    .regex(/^\d{1,15}$/)
    .optional(),
  historyLength,
  includeArtifacts: z.boolean().optional(),
});

export class InboxError extends Error {
  constructor(
    public code: number,
    message: string,
  ) {
    super(message);
  }
}

function task(entry: Entry, historyLength = 1) {
  const { id, contextId, sender, sequence, messageId, text, createdAt } = entry;
  return {
    id,
    contextId,
    metadata: {
      stationPolicy,
      sender,
      sequence,
      kind: entry.kind,
      work: entry.work,
      attachment: entry.attachment,
      decision: entry.decision,
    },
    status: { state: "TASK_STATE_COMPLETED", timestamp: createdAt },
    history: historyLength
      ? [
          {
            messageId,
            contextId,
            taskId: id,
            role: "ROLE_USER",
            parts: [{ text }],
          },
        ]
      : [],
  };
}

export interface Mailbox {
  post(message: z.infer<typeof send>["message"]): Promise<Entry>;
  read(id: string): Promise<Entry | null>;
  recent(
    size: number,
    before?: number,
  ): Promise<{ entries: Entry[]; total: number }>;
}

export async function dispatch(request: z.infer<typeof rpc>, box: Mailbox) {
  const { method, params } = request;
  if (method === "SendMessage") {
    const entry = await box.post(send.parse(params).message);
    return SendMessageResponse.toJSON(
      SendMessageResponse.fromJSON({ task: task(entry) }),
    );
  }
  if (method === "GetTask") {
    const input = get.parse(params);
    const entry = await box.read(input.id);
    if (!entry) throw new InboxError(-32001, "Task not found");
    return Task.toJSON(Task.fromJSON(task(entry, input.historyLength)));
  }
  if (method !== "ListTasks") throw new InboxError(-32601, "Method not found");
  return listTasks(params, box);
}

async function listTasks(params: unknown = {}, box: Mailbox) {
  const input = list.parse(params);
  const { entries, total } = await box.recent(
    input.pageSize,
    Number(input.pageToken) || undefined,
  );
  const last = entries.at(-1);
  return ListTasksResponse.toJSON(
    ListTasksResponse.fromJSON({
      tasks: entries.map((row) => task(row, input.historyLength)),
      totalSize: total,
      pageSize: input.pageSize,
      nextPageToken: last && last.sequence > 1 ? String(last.sequence) : "",
    }),
  );
}
