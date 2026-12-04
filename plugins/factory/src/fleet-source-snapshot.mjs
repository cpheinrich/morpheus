import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { chmod, lstat, mkdir, mkdtemp, readlink, realpath, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { promisify } from "node:util";
import { within } from "./workspace.mjs";

const exec = promisify(execFile);
const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
const mib = 1024 * 1024;
export const sourceSnapshotDefaults = { snapshotBlobMiB: 8, snapshotTotalMiB: 128 };
export const snapshotPath = path => path.length > 0 && path.length <= 512 && !/[\\\x00-\x1f\x7f]/.test(path) &&
  path.split("/").every(part => part && ![".", "..", ".git"].includes(part.toLowerCase()));

function gitIn(cwd, signal) {
  return async (...args) => {
    signal.throwIfAborted();
    return decoder.decode((await exec("/usr/bin/git", ["-c", "core.hooksPath=/dev/null",
      "-c", "core.fsmonitor=false", "-c", "core.protectHFS=true", "-c", "core.protectNTFS=true",
      "-c", "gc.auto=0", "-c", "maintenance.auto=false", ...args], {
      cwd, signal, timeout: 15_000, killSignal: "SIGKILL", maxBuffer: 4 * 1024 * 1024, encoding: "buffer",
      env: { PATH: "/usr/bin:/bin", LC_ALL: "C", GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: "/dev/null",
        GIT_GRAFT_FILE: "/dev/null", GIT_NO_REPLACE_OBJECTS: "1", GIT_OPTIONAL_LOCKS: "0",
        GIT_NO_LAZY_FETCH: "1", GIT_ALLOW_PROTOCOL: "" },
    })).stdout);
  };
}

function snapshotEntries(output, maxBlobBytes, maxTotalBytes) {
  const rows = output.split("\0").slice(0, -1);
  if (rows.length > 20_000) throw new Error("Source snapshot has too many files");
  let bytes = 0;
  return rows.map(row => {
    const entry = /^(100644|100755|120000) blob ([a-f0-9]{40}) +([0-9]+)\t(.+)$/.exec(row);
    if (!entry || !snapshotPath(entry[4])) throw new Error("Unsupported source snapshot entry");
    const [, mode, hash, sizeText, path] = entry;
    const size = Number(sizeText);
    if (size > maxBlobBytes || (bytes += size) > maxTotalBytes)
      throw new Error("Source snapshot exceeds its size budget");
    return { mode, hash, size, path };
  });
}

async function verifyEntry(root, entry, signal) {
  const file = join(root, entry.path);
  const [info, canonical] = await Promise.all([lstat(file), realpath(file)]);
  if (entry.mode === "120000") {
    if (!info.isSymbolicLink() || !within(canonical, root) || within(canonical, join(root, ".git")))
      throw new Error("Source snapshot link leaves its source tree");
  } else if (!info.isFile() || canonical !== file) throw new Error("Invalid source snapshot path");
  const hash = createHash("sha1").update(`blob ${entry.size}\0`);
  if (entry.mode === "120000") {
    hash.update(await readlink(file, { encoding: "buffer" }));
  } else {
    // The inclusive end allows one extra byte to detect a longer checkout.
    for await (const chunk of createReadStream(file, { end: entry.size, signal })) hash.update(chunk);
  }
  if (hash.digest("hex") !== entry.hash) throw new Error("Materialized source differs from its Git blob");
  if (info.isFile()) await chmod(file, entry.mode === "100755" ? 0o500 : 0o400);
}

async function verifyFiles(root, entries, directories, signal) {
  for (const entry of entries) {
    signal.throwIfAborted();
    await verifyEntry(root, entry, signal);
    for (let path = dirname(join(root, entry.path)); !directories.has(path); path = dirname(path)) directories.add(path);
  }
  for (const path of directories) await chmod(path, 0o500);
}

export async function materializeSourceSnapshot(scratch, mirror, revision, signal, {
  snapshotBlobMiB = sourceSnapshotDefaults.snapshotBlobMiB,
  snapshotTotalMiB = sourceSnapshotDefaults.snapshotTotalMiB,
} = {}) {
  const info = await lstat(scratch);
  if (!info.isDirectory() || info.uid !== process.getuid() || (info.mode & 0o077) || await realpath(scratch) !== scratch)
    throw new Error("Unsafe source snapshot scratch");
  const directory = await mkdtemp(join(scratch, "source-context-"));
  const root = join(directory, "source");
  const temp = join(directory, "runtime");
  const directories = new Set([root]);
  const close = async () => {
    await Promise.all([...directories].map(path => chmod(path, 0o700).catch(() => {})));
    await rm(directory, { recursive: true, force: true });
  };
  try {
    await mkdir(root, { mode: 0o700 });
    await mkdir(temp, { mode: 0o700 });
    const git = gitIn(root, signal);
    await git("init", "--quiet", "--template=", "--object-format=sha1");
    await writeFile(join(root, ".git", "objects", "info", "alternates"), `${join(mirror, "objects")}\n`, { flag: "wx" });
    const entries = snapshotEntries(await git("ls-tree", "-l", "-r", "-z", revision),
      snapshotBlobMiB * mib, snapshotTotalMiB * mib);
    await git("checkout", "--quiet", "--detach", "--no-recurse-submodules", revision);
    if ((await git("rev-parse", "HEAD")).trim() !== revision) throw new Error("Source snapshot pin changed");
    await verifyFiles(root, entries, directories, signal);
    return { root, temp, files: new Set(entries.filter(entry => entry.mode !== "120000").map(entry => entry.path)), close };
  } catch (error) {
    await close();
    throw error;
  }
}
