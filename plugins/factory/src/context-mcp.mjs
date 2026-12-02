import { execFileSync } from "node:child_process";
import { lstatSync, realpathSync } from "node:fs";
import { join } from "node:path";
import { gitEnv, within } from "./workspace.mjs";

const name = "morpheus_context";
const pin = "MORPHEUS_CONTEXT_WORKTREE_PIN";
const server = { command: "morpheus", args: ["context", "mcp"], env: { [pin]: "1" } };

function hasManifest(root) {
  return lstatSync(join(root, "morpheus.json"), { throwIfNoEntry: false })?.isFile();
}

function morpheusRoot(cwd) {
  if (!cwd) return;
  try {
    if (hasManifest(cwd)) return cwd;
    const root = execFileSync("git", ["rev-parse", "--show-toplevel"], {
      cwd, env: gitEnv(), encoding: "utf8", timeout: 2_000, stdio: ["ignore", "pipe", "ignore"],
    }).trim();
    if (root && within(realpathSync(cwd), realpathSync(root)) && hasManifest(root)) return root;
  } catch {
    // An unavailable context server should not prevent launch on an unrelated checkout.
  }
}

export function contextMcpArgs(cwd, worker) {
  const root = morpheusRoot(cwd);
  if (!root) return [];
  if (worker === "claude") {
    return ["--mcp-config", JSON.stringify({ mcpServers: { [name]: server } })];
  }
  return codexContextMcpArgs(root);
}

export function requiredContextMcpArgs(root) {
  if (!hasManifest(root)) throw new Error("Inspection checkout requires a regular morpheus.json");
  return codexContextMcpArgs(root, { required: true });
}

function codexContextMcpArgs(root, options) {
  const { command, args } = server;
  return codexMcpArgs(name, { command, args, [`env.${pin}`]: server.env[pin], cwd: root, ...options });
}

export function codexMcpArgs(serverName, config) {
  return Object.entries(config).flatMap(([key, value]) => [
    "-c", `mcp_servers.${serverName}.${key}=${JSON.stringify(value)}`,
  ]);
}
