import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { writeFileSync } from "node:fs";
import { join } from "node:path";

const numericId = /^[1-9][0-9]{0,19}$/;
const sha256 = /^[a-f0-9]{64}$/;
const invalid = () => new Error("Manager Fleet artifact is unavailable or mismatched");

export function matchesRepairArtifact(metadata, { id, name, digest, context, limit }) {
  const run = metadata?.workflow_run;
  return numericId.test(id) && sha256.test(digest) && String(metadata?.id) === id &&
    metadata.name === name && metadata.digest === `sha256:${digest}` && metadata.expired === false &&
    Number.isSafeInteger(metadata.size_in_bytes) && metadata.size_in_bytes > 0 && metadata.size_in_bytes <= limit &&
    String(run?.id) === context.runId && run.head_sha === context.sha && run.head_branch === "main" &&
    Number.isSafeInteger(run.repository_id) && run.repository_id > 0 && run.repository_id === run.head_repository_id;
}

async function readBounded(response, limit) {
  if (!response.ok || !response.body) throw invalid();
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.byteLength;
    if (size > limit) throw invalid();
    chunks.push(chunk);
  }
  return Buffer.concat(chunks, size);
}

export async function readRepairArtifact(api, expected, entry, scratch) {
  const { id, digest, limit } = expected;
  if (!numericId.test(id) || !sha256.test(digest)) throw invalid();
  const path = `/actions/artifacts/${id}`;
  const metadata = await api(path).then(response => response.json());
  if (!matchesRepairArtifact(metadata, expected)) throw invalid();
  const bytes = await readArchive(await api(`${path}/zip`), digest, limit, metadata.size_in_bytes);
  return readEntry(bytes, entry, scratch, limit);
}

async function readArchive(redirect, digest, limit, size) {
  if (redirect.status !== 302) throw invalid();
  const url = new URL(redirect.headers.get("location"));
  if (url.protocol !== "https:" || url.username || url.password) throw invalid();
  const bytes = await readBounded(await fetch(url, { redirect: "error", signal: AbortSignal.timeout(30_000) }), limit);
  if (bytes.length !== size || createHash("sha256").update(bytes).digest("hex") !== digest) throw invalid();
  return bytes;
}

function readEntry(bytes, entry, scratch, limit) {
  const archive = join(scratch, "github-artifact.zip");
  writeFileSync(archive, bytes, { mode: 0o600, flag: "wx" });
  const run = (...args) => execFileSync("/usr/bin/unzip", args, {
    env: { LC_ALL: "C" }, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], maxBuffer: limit, timeout: 10_000,
  });
  if (run("-Z1", archive) !== `${entry}\n`) throw invalid();
  return JSON.parse(run("-p", archive, entry));
}
