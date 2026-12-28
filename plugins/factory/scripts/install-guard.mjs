// Uses the existing bridge startup protocol, including clients from older installs.
// Keep this dependency-free: the installer runs before node_modules exists.
import http from "node:http";
import { chmod, lstat, mkdir, readFile, readdir, realpath, rmdir, unlink, utimes } from "node:fs/promises";
import { join } from "node:path";

const busy = "Factory installation refused: a bridge, startup or unfinished worker is present. Finish delegated work and let the bridge exit before retrying; no installed files were changed.";
const installing = "Factory installation is in progress; retry after it finishes.";

function shutdown(socketPath) {
  return new Promise((resolve, reject) => {
    const request = http.request({ socketPath, path: "/rpc", method: "POST", timeout: 5000 }, response => {
      let body = "";
      response.setEncoding("utf8");
      response.on("data", chunk => {
        body += chunk;
        if (body.length > 65536) request.destroy(new Error("Bridge response too large"));
      });
      response.on("end", () => {
        try {
          const reply = JSON.parse(body);
          if (reply.error || reply.result?.stopping !== true) throw new Error(busy);
          resolve();
        } catch (error) { reject(error); }
      });
      response.on("error", reject);
    });
    request.on("error", reject);
    request.on("timeout", () => request.destroy(new Error("Bridge did not confirm idle shutdown")));
    request.end(JSON.stringify({ method: "shutdown", args: {} }));
  });
}

async function drain(root) {
  const socket = join(root, "bridge.sock");
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const info = await lstat(socket);
      if (!info.isSocket()) throw new Error(busy);
      await shutdown(socket);
    } catch (error) {
      if (error.code === "ENOENT") return;
      if (error.code !== "ECONNREFUSED") throw error;
      // A dead bridge may have left its socket. Check its workers before unlinking it.
      await checkWorkers(root);
      await unlink(socket);
      return;
    }
    await new Promise(resolve => setTimeout(resolve, 50));
  }
  throw new Error("Bridge acknowledged shutdown but did not exit; installation refused.");
}

async function checkWorkers(root) {
  let entries;
  try {
    entries = await readdir(join(root, "runs"));
  } catch (error) {
    if (error.code === "ENOENT") return;
    throw error;
  }
  for (const id of entries.filter(id => /^[0-9a-f-]{36}$/.test(id))) {
    let record;
    try {
      record = JSON.parse(await readFile(join(root, "runs", id, "process.json"), "utf8"));
    } catch (error) {
      if (error.code === "ENOENT") continue;
      throw error;
    }
    if (record?.state !== "exited") throw new Error(busy);
  }
}

async function reserve(root) {
  const lock = join(root, "startup.lock");
  try {
    await mkdir(lock, { mode: 0o700 });
  } catch (error) {
    if (error.code === "EEXIST") throw new Error(busy);
    throw error;
  }
  const server = http.createServer((request, response) => {
    request.resume();
    response.writeHead(503, { "Content-Type": "application/json", Connection: "close" });
    response.end(JSON.stringify({ error: installing }));
  });
  // Old clients reclaim startup locks after 30s. Keep it fresh until the refusal
  // socket is listening; afterward even old clients receive an error before reclaim.
  const heartbeat = setInterval(() => {
    const now = new Date();
    void utimes(lock, now, now).catch(() => {});
  }, 1000);
  const release = async () => {
    // Keep answering until the lock is released. Never unlink somebody else's socket.
    try { await rmdir(lock); }
    finally { await new Promise(resolve => server.close(resolve)); }
  };
  try {
    await drain(root);
    await new Promise((resolve, reject) => {
      server.once("error", reject);
      // Unlike bridge startup, never unconditionally unlink an existing socket.
      server.listen(join(root, "bridge.sock"), resolve);
    });
    await chmod(join(root, "bridge.sock"), 0o600);
    await checkWorkers(root);
    return release;
  } catch (error) {
    await release();
    if (error.code === "EADDRINUSE") throw new Error(busy);
    throw error;
  } finally {
    clearInterval(heartbeat);
  }
}

export async function withInstallReservation(roots, action) {
  const releases = [], seen = new Set();
  try {
    for (const path of roots) {
      await mkdir(path, { recursive: true, mode: 0o700 });
      const root = await realpath(path);
      if (seen.has(root)) continue;
      seen.add(root);
      releases.push(await reserve(root));
    }
    return await action();
  } finally {
    // Release all acquired homes even when a later reservation or rollback fails.
    const results = await Promise.allSettled(releases.reverse().map(release => release()));
    const failed = results.find(result => result.status === "rejected");
    if (failed) throw failed.reason;
  }
}
