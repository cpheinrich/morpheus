import { access, readFile, realpath, stat } from "node:fs/promises";
import { dirname, isAbsolute, join, parse, resolve } from "node:path";
import { CONTEXT_MCP_PREFIX, isContextSearchOutput } from "../context-search/output.js";
import { CANONICAL_INPUTS } from "./lease.js";
import { fingerprint, readRecords } from "./inputs.js";
import { projectPolicy } from "./policy.js";
import {
  appendEvidence,
  contentLines,
  creditRuns,
  readEvidence,
  sessionTag,
  type EvidenceEntry,
  type Provider,
} from "./evidence.js";

/**
 * The PostToolUse hook: append what this tool call showed the model of the
 * project's required records to `local/sessions/reads.jsonl`.
 *
 * It never prints and never fails the tool call — a hook error on every Read
 * would be noise in every session, and missing evidence already fails safe:
 * refresh asks for the read rather than certifying it.
 */

/**
 * Shell output past these sizes is not credited. Claude Code keeps ~30,000
 * characters of a large Bash result in `tool_response.stdout` while showing
 * the model a 2 KB persisted preview (measured in local transcripts: stdout
 * 29,620–29,984 characters beside previews of 1,326–2,396), so text near that
 * size is not evidence of anything the model saw. Codex truncates tool output
 * for the model on its own, smaller terms; its cap is lower and line-bounded.
 */
export const CLAUDE_TEXT_CAP_BYTES = 20_000;
export const OTHER_TEXT_CAP_BYTES = 8_000;
export const OTHER_TEXT_CAP_LINES = 200;

const MAX_PAYLOAD_BYTES = 8 * 1024 * 1024;

type Json = Record<string, unknown>;
const isObject = (v: unknown): v is Json => typeof v === "object" && v !== null && !Array.isArray(v);
const isCount = (n: unknown): n is number => typeof n === "number" && Number.isSafeInteger(n) && n >= 0;

interface FileRead {
  path: string;
  from: number;
  count: number;
  /** What the tool returned, when the payload carries it — checked against disk. */
  content?: string;
}

/** An image, PDF or notebook result is not lines of a record. */
function notTextLines(response: unknown, file: Json | null): boolean {
  if (isObject(response) && typeof response["type"] === "string" && response["type"] !== "text") return true;
  return isObject(response) && file === null && "type" in response;
}

/**
 * Claude Code's Read result: `tool_response` is the tool's own output,
 * `{ type: "text", file: { filePath, content, startLine, numLines, totalLines } }`
 * — the same object transcripts record as `toolUseResult`. `content` is the raw
 * lines without numbering, so it can be compared to the file.
 */
export function fileRead(payload: Json): FileRead | null {
  if (payload["tool_name"] !== "Read") return null;
  const input = isObject(payload["tool_input"]) ? payload["tool_input"] : {};
  const response = payload["tool_response"];
  const file = isObject(response) && isObject(response["file"]) ? response["file"] : null;
  const path = typeof file?.["filePath"] === "string" ? file["filePath"] : input["file_path"];
  if (typeof path !== "string" || !path) return null;
  if (file && typeof file["content"] === "string" && isCount(file["startLine"]) && isCount(file["numLines"])) {
    return { path, from: Math.max(1, file["startLine"]), count: file["numLines"], content: file["content"] };
  }
  if (notTextLines(response, file)) return null;
  return requestedRange(path, input);
}

/** A payload without the recorded shape still names the range it asked for. */
function requestedRange(path: string, input: Json): FileRead {
  const offset = isCount(input["offset"]) ? input["offset"] : 1;
  const limit = isCount(input["limit"]) && input["limit"] > 0 ? input["limit"] : 2000;
  return { path, from: Math.max(1, offset), count: limit };
}

/**
 * Text a shell-like tool returned. Claude's Bash result is
 * `{ stdout, stderr, … }`; Codex's payload shape for its shell tools is not
 * documented, so the common spellings are accepted and anything else is
 * treated as not understood — which keeps the session on the old assertion
 * rather than refusing reads the hook could not see.
 */
export function outputText(response: unknown): string | null {
  if (typeof response === "string") return response;
  if (!isObject(response)) return null;
  for (const key of ["stdout", "output", "aggregated_output", "formatted_output"]) {
    if (typeof response[key] === "string") return response[key];
  }
  return null;
}

function withinCap(text: string, provider: Provider): boolean {
  const bytes = Buffer.byteLength(text, "utf8");
  if (provider === "claude") return bytes <= CLAUDE_TEXT_CAP_BYTES;
  return bytes <= OTHER_TEXT_CAP_BYTES && contentLines(text).length <= OTHER_TEXT_CAP_LINES;
}

const exists = (path: string) => access(path).then(() => true, () => false);

/**
 * The Morpheus checkout containing `start`, without spawning Git — this runs
 * after every tool call. A worktree's `.git` is a file and a main checkout's a
 * directory; either marks the root.
 *
 * Only a checkout that ignores `local/` qualifies. The log must never become an
 * untracked file in a repository that did not opt into local session state.
 */
export async function projectRoot(start: string): Promise<string | null> {
  let dir: string;
  try {
    dir = await realpath(start);
    if (!(await stat(dir)).isDirectory()) dir = dirname(dir);
  } catch {
    return null;
  }
  const top = parse(dir).root;
  for (;;) {
    if (await exists(join(dir, ".git"))) break;
    if (dir === top) return null;
    dir = dirname(dir);
  }
  if (!(await exists(join(dir, "morpheus.json")))) return null;
  const ignore = await readFile(join(dir, ".gitignore"), "utf8").catch(() => "");
  const ignoresLocal = ignore.split("\n").some((l) => /^\/?local(\/\*?)?$/.test(l.trim()));
  return ignoresLocal ? dir : null;
}

async function requiredIds(root: string, providerSession: string): Promise<readonly string[]> {
  return (await projectPolicy(root, providerSession)).requiredInputs ?? CANONICAL_INPUTS;
}

/** Evidence from one Read of a file, if that file is a required record. */
async function fromFileRead(read: FileRead, cwd: string, session: string, at: string, providerSession: string): Promise<{ root: string | null; entries: EvidenceEntry[] }> {
  const absolute = isAbsolute(read.path) ? read.path : resolve(cwd, read.path);
  const target = await realpath(absolute).catch(() => null);
  if (!target) return { root: null, entries: [] };
  const root = await projectRoot(dirname(target));
  if (!root) return { root: null, entries: [] };
  const ids = await requiredIds(root, providerSession);
  const entries: EvidenceEntry[] = [];
  // `CLAUDE.md` is a symlink to `AGENTS.md`: reading either is reading the record.
  for (const record of await readRecords(root, ids)) {
    if (record.content === null) continue;
    if ((await realpath(join(root, record.id)).catch(() => null)) !== target) continue;
    const lines = contentLines(record.content);
    const from = read.from;
    const end = read.from + read.count - 1;
    // What the tool returned must be what is on disk now; otherwise the file
    // changed between the read and this hook, and the hash would vouch for
    // text the model never saw. Compared in the tool's own numbering: Claude
    // Code counts a trailing newline as one more, empty line, so a Read that
    // reaches end-of-file returns the text *with* its final newline and a
    // `totalLines` one above an editor's. Comparing editor-numbered lines
    // discarded every such Read — the whole-file read and, worst, the tail
    // where new records are appended.
    if (read.content !== undefined && record.content.split("\n").slice(from - 1, end).join("\n") !== read.content) continue;
    // Credit in an editor's numbering; the phantom last line is no line.
    const to = Math.min(lines.length, end);
    if (to < from) continue;
    entries.push({ v: 1, kind: "read", at, session, record: record.id, fingerprint: fingerprint(record.content), from, to, lines: lines.length, via: "Read" });
  }
  return { root, entries };
}

/** Evidence from text a shell-like tool returned, matched against every required record. */
async function fromText(text: string, root: string, session: string, at: string, via: string, providerSession: string): Promise<EvidenceEntry[]> {
  const output = contentLines(text);
  const entries: EvidenceEntry[] = [];
  for (const record of await readRecords(root, await requiredIds(root, providerSession))) {
    if (record.content === null) continue;
    const lines = contentLines(record.content);
    for (const run of creditRuns(lines, output)) {
      entries.push({ v: 1, kind: "read", at, session, record: record.id, fingerprint: record.fingerprint, from: run.from, to: run.to, lines: lines.length, via });
    }
  }
  return entries;
}

/**
 * Handle one hook payload. Returns what it appended, per checkout, for tests;
 * the CLI discards it.
 */
export async function recordRead(raw: string, now = new Date()): Promise<Map<string, EvidenceEntry[]>> {
  const written = new Map<string, EvidenceEntry[]>();
  const hook = hookPayload(raw);
  if (!hook) return written;
  const { payload, session, provider, cwd, providerSession } = hook;
  const at = now.toISOString();

  const add = (root: string, entries: EvidenceEntry[]) => written.set(root, [...(written.get(root) ?? []), ...entries]);
  const cwdRoot = await projectRoot(cwd);

  // A failed Read showed the model an error, not the file.
  const failed = payload["hook_event_name"] === "PostToolUseFailure";
  const read = provider === "claude" && !failed ? fileRead(payload) : null;
  if (failed && payload["tool_name"] === "Read") return written;
  if (read) {
    const result = await fromFileRead(read, cwd, session, at, providerSession);
    if (result.root) add(result.root, result.entries);
  } else {
    const entries = await fromHookText(payload, cwdRoot, session, provider, at, providerSession, failed);
    if (entries === null) return written;
    if (cwdRoot) add(cwdRoot, entries);
  }
  if (cwdRoot && !written.has(cwdRoot)) add(cwdRoot, []);
  await appendWithLiveness(written, session, provider, at, now);
  return written;
}

async function fromHookText(
  payload: Json, root: string | null, session: string, provider: Provider, at: string, providerSession: string, failed: boolean,
): Promise<EvidenceEntry[] | null> {
  const mcpTool = toolLabel(payload);
  if (!failed && root && mcpTool.startsWith(CONTEXT_MCP_PREFIX)) {
    await recordContextMcpResult(payload, root, providerSession, provider, mcpTool).catch(() => {});
    return [];
  }
  const text = shownText(payload, failed);
  // An unsupported result shape provides no liveness evidence.
  if (text === null) return null;
  if (!root || !withinCap(text, provider)) return [];
  if (!isContextSearchOutput(text)) return fromText(text, root, session, at, toolLabel(payload), providerSession);
  if (!failed) await recordTaskResult(payload, root, providerSession, text).catch(() => {});
  return [];
}

async function recordContextMcpResult(payload: Json, root: string, session: string, provider: Provider, tool: string) {
  const operation = tool === CONTEXT_MCP_PREFIX + "search_project_context" ? "search"
    : tool === CONTEXT_MCP_PREFIX + "read_project_record" ? "read" : undefined;
  if (!operation) return;
  const shown = mcpResultText(payload["tool_response"], provider);
  if (!shown || !withinCap(shown, provider)) return;
  const text = provider === "claude" ? serializedExcerpt(shown) : shown;
  if (!isContextSearchOutput(text)) return;
  const { contextMcpScope } = await import("../context-search/mcp-scope.js");
  const input = isObject(payload["tool_input"]) ? payload["tool_input"] : {};
  const worktree = input["worktree"];
  if (worktree !== undefined && typeof worktree !== "string") return;
  const scope = await contextMcpScope(root, session, worktree);
  const { observeTaskContext } = await import("../context-search/task-start.js");
  await observeTaskContext(scope.root, session, text, operation);
}

function mcpResultText(response: unknown, provider: Provider): string | null {
  if (typeof response === "string") return response;
  if (isObject(response) && response["isError"] === true) return null;
  const structured = isObject(response) ? response["structuredContent"] : undefined;
  // Codex presents structured content in preference to the fallback text block.
  if (provider === "codex" && isObject(structured)) {
    return typeof structured["excerpt"] === "string" ? structured["excerpt"] : null;
  }
  const blocks = isObject(response) ? response["content"] : response;
  if (!Array.isArray(blocks)) return null;
  const first: unknown = blocks[0];
  return isObject(first) && first["type"] === "text" && typeof first["text"] === "string" ? first["text"] : null;
}

/**
 * Claude Code shows the model a structured MCP result as one JSON string, and passes the hook
 * the same string as `tool_response` (captured from Claude Code 2.1.322). The excerpt the model
 * read is that object's `excerpt`, JSON-escaped, so it is decoded here and then checked against
 * the cited source like any other excerpt. Anything else is validated exactly as shown.
 */
function serializedExcerpt(shown: string): string {
  if (!shown.startsWith("{")) return shown;
  try {
    const value: unknown = JSON.parse(shown);
    if (isObject(value) && value["outcome"] === "ok" && value["isError"] !== true && typeof value["excerpt"] === "string") {
      return value["excerpt"];
    }
  } catch {
    // Not a serialized result.
  }
  return shown;
}

async function recordTaskResult(payload: Json, root: string, session: string, text: string): Promise<void> {
  const input = isObject(payload["tool_input"]) ? payload["tool_input"] : {};
  const command = payload["tool_name"] === "Bash" ? input["command"] : undefined;
  const directory = contextCommandDirectory(command);
  const workdir = directory === undefined ? input["workdir"] ?? input["cwd"] : directory;
  const source = workdir === undefined ? root
    : typeof workdir === "string" && isAbsolute(workdir) ? await projectRoot(workdir) : null;
  if (!source) return;
  if (process.env.MORPHEUS_CONTEXT_WORKTREE_PIN === "1" && source !== root) return;
  const { observeTaskContext } = await import("../context-search/task-start.js");
  await observeTaskContext(source, session, text);
}

/**
 * Recognize only a literal directory followed by one context lookup. This selects
 * the source to verify; the command alone never earns read credit. Expansions,
 * redirects and further shell commands have ambiguous provenance and earn none.
 */
function contextCommandDirectory(command: unknown): string | null | undefined {
  if (typeof command !== "string" || !/^\s*cd(?:\s|$)/.test(command)) return undefined;
  const word = String.raw`(?:'[^'\r\n]*'|"[^"\x24\x60\\\r\n]*"|[A-Za-z0-9_./:@%+=,-]+)`;
  const pattern = new RegExp(String.raw`^cd[ \t]+(?:--[ \t]+)?(${word})[ \t]*&&[ \t]*(?:pnpm[ \t]+)?morpheus[ \t]+context[ \t]+(?:search|task-read)(?:[ \t]+${word})+[ \t]*$`);
  const match = pattern.exec(command.trim());
  if (!match) return null;
  const directory = match[1]!;
  return directory.startsWith("'") || directory.startsWith('"') ? directory.slice(1, -1) : directory;
}

/** The payload with its session tag, provider and working directory, or null when it names no session. */
function hookPayload(raw: string): { payload: Json; session: string; provider: Provider; cwd: string; providerSession: string } | null {
  let payload: unknown;
  try {
    payload = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isObject(payload)) return null;
  const id = payload["session_id"];
  if (typeof id !== "string" || !id) return null;
  // `turn_id` is required in Codex's PostToolUse input and absent from Claude's.
  const provider: Provider = "turn_id" in payload ? "codex" : "claude";
  const cwd = typeof payload["cwd"] === "string" && payload["cwd"] ? payload["cwd"] : process.cwd();
  return { payload, session: sessionTag(id), provider, cwd, providerSession: id };
}

function toolLabel(payload: Json): string {
  return typeof payload["tool_name"] === "string" ? payload["tool_name"].slice(0, 64) || "tool" : "tool";
}

/**
 * The text the model was shown. Claude Code reports a shell command that exits non-zero as a
 * failed tool call: no `tool_response`, and the model is shown `error` instead — which is where
 * `context refresh` prints the lines it is refusing over.
 */
function shownText(payload: Json, failed: boolean): string | null {
  if (failed) return typeof payload["error"] === "string" ? payload["error"] : null;
  return outputText(payload["tool_response"]);
}

/** Appends each checkout's entries, preceded by this session's liveness entry the first time. */
async function appendWithLiveness(written: Map<string, EvidenceEntry[]>, session: string, provider: Provider, at: string, now: Date): Promise<void> {
  for (const [root, entries] of written) {
    const { entries: logged } = await readEvidence(root);
    const live = logged.some((e) => e.kind === "live" && e.session === session);
    const all: EvidenceEntry[] = live ? entries : [{ v: 1, kind: "live", at, session, provider }, ...entries];
    written.set(root, all);
    await appendEvidence(root, all, now);
  }
}

/** CLI entry: read the payload from stdin, record, and always exit 0. */
export async function runReadHook(): Promise<number> {
  try {
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const chunk of process.stdin) {
      const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk));
      size += buffer.length;
      if (size > MAX_PAYLOAD_BYTES) return 0;
      chunks.push(buffer);
    }
    await recordRead(Buffer.concat(chunks).toString("utf8"));
  } catch {
    // Missing evidence fails toward a refusal that names the read; a hook
    // error would only add noise to the tool call it follows.
  }
  return 0;
}
