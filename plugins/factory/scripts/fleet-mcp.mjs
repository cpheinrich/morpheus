import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import { dashboardMetadata } from "../src/fleet-display.mjs";
import { delegatedMarker, fleetModel, fleetProvider, workerSpeed, home } from "../src/config.mjs";
import { call } from "../src/client.mjs";
import { codexRootId } from "./codex-root.mjs";
import { withFleetSession } from "./fleet-session.mjs";

import { workspaceIntent } from "../src/fleet-workspace.mjs";

const id = z.string().regex(/^[a-zA-Z0-9_-]{1,128}$/);
const task = { taskId: z.string().uuid() };
const artifact = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/);
const text = z.string().min(1).max(65536);
const operation = z.discriminatedUnion("op", [
  z.object({ op: z.literal("submit"), project: id, revision: z.string().regex(/^[0-9a-f]{40}$/), text, workspace: workspaceIntent.optional(), display: dashboardMetadata, provider: fleetProvider.optional(), model: fleetModel.optional(), speed: workerSpeed.optional(), messageId: id }),
  z.object({ op: z.literal("get"), ...task }),
  z.object({ op: z.literal("readiness"), project: id, provider: fleetProvider.optional() }),
  z.object({ op: z.literal("wait"), ...task }),
  z.object({ op: z.literal("answer"), ...task, attemptId: z.string().uuid(), questionId: id, text, messageId: id }),
  z.object({ op: z.literal("cancel"), ...task }),
  z.object({ op: z.literal("download"), ...task, name: artifact }),
]);

export async function authorizeFleetProjects(config, rootId, project, workspace, { checkoutPath, checkoutPaths } = {}, authorize = call) {
  const projects = workspace ? Object.keys(workspace.revisions ?? Object.fromEntries(workspace.repositories.map(r => [r.project, r.revision]))) : [project];
  const authorizedPaths = new Map();
  for (const target of projects) {
    const projectPath = config.projects?.[target];
    if (!projectPath) throw new Error("Workspace project has no controller enrollment");
    await authorize("factory.remoteAuthorize", { rootId, projectPath, checkoutPath: checkoutPaths?.[target] ?? (target === project ? checkoutPath : undefined) });
    authorizedPaths.set(target, projectPath);
  }
  return authorizedPaths;
}

async function fleetWriteGuard(client, reread, rootId, operation, checkout) {
  const { op, taskId } = operation;
  if (op === "cancel") return reread;
  if (op !== "submit" && op !== "answer") return;
  const source = op === "submit" ? operation : (await client.call("get", { rootId, taskId })).task.source;
  const authorizedPaths = await authorizeFleetProjects(await reread(), rootId, source.project, source.workspace, checkout);
  return async () => {
    const config = await reread();
    for (const [project, path] of authorizedPaths) {
      if (config.projects?.[project] !== path) throw new Error("Factory project enrollment changed during the write. Retry explicitly.");
    }
  };
}

export async function fleetOperation(rootId, operation, { seconds, checkoutPath, checkoutPaths, signal } = {}) {
  if (process.env[delegatedMarker]) throw new Error("Delegated workers cannot use the remote Factory.");
  const { submitFleetTask, waitForFleetTask } = await import("../src/fleet-client.mjs");
  return withFleetSession(async (client, reread) => {
    const { op, ...input } = operation;
    const body = { ...input, rootId };
    const beforeSend = await fleetWriteGuard(client, reread, rootId, operation, { checkoutPath, checkoutPaths });
    let result = op === "wait" ? await waitForFleetTask(client, body, seconds, { signal }) :
      op === "submit" ? await submitFleetTask({ call: (op, body) => client.call(op, body, beforeSend) }, body) :
      await client.call(op, body, beforeSend);
    if (op === "download") {
      const directory = join(home(), "fleet-downloads");
      await mkdir(directory, { recursive: true, mode: 0o700 });
      const path = join(directory, `${randomUUID()}-${input.name}`);
      await writeFile(path, Buffer.from(result.bytes, "base64"), { flag: "wx", mode: 0o600 });
      result = { artifact: result.artifact, path };
    }
    return result;
  });
}

export function registerFleetTool(server) {
  server.registerTool("factory_remote", {
    description: "Use Fleet for an enrolled project, provider and exact commit. Inspect project readiness, submit a bounded brief, wait for a question or completion, answer routine clarifications within user authorization, cancel, or download a result artifact. Write display.title and display.summary for every new submission. Supply stable message IDs on submit and answer so retries do not duplicate work. The plugin binds operations to the current Codex root.",
    inputSchema: { operation },
  }, async ({ operation }, extra) => {
    try {
      const rootId = codexRootId(extra);
      const result = await fleetOperation(rootId, operation, { signal: extra?.signal });
      return { content: [{ type: "text", text: JSON.stringify(result) }] };
    } catch (error) {
      return { isError: true, content: [{ type: "text", text: error.code === "ENOENT" ? "Remote Factory enrollment is missing on this controller." : error.message }] };
    }
  });
}
