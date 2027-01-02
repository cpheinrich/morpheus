import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, readdir, rename, rm, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { z } from "zod";
import { coordinate } from "./watch-station.js";
import { withLock } from "../scheduler/tick.js";
import { cursor, page, projectId, transition, uuid, wake } from "./watch.js";
export function authorizedProject(manifest, requested) {
    const projects = z.object({ qa: z.object({ watch: z.object({
                projects: z.array(projectId).nonempty(),
            }) }) }).parse(manifest).qa.watch.projects;
    const id = projectId.parse(requested ?? (projects.length === 1 ? projects[0] : undefined));
    if (!projects.includes(id))
        throw new Error("Project outside QA configuration");
    return id;
}
function gcloud(args) {
    return execFileSync("gcloud", ["auth", ...args, "--quiet", "--no-log-http", "--verbosity=error"], {
        encoding: "utf8", timeout: 30_000, stdio: ["ignore", "pipe", "ignore"],
        env: { ...process.env, CLOUDSDK_CORE_DISABLE_FILE_LOGGING: "true" },
    }).trim();
}
export async function verifiedAuthors(project, emails) {
    const account = z.email().parse(gcloud(["list", "--filter=status:ACTIVE", "--format=value(account)"]));
    const token = gcloud(["print-access-token", "--account=" + account]);
    const result = [];
    for (const address of emails.length ? emails : [account]) {
        const email = z.email().parse(address).toLowerCase();
        const response = await fetch("https://identitytoolkit.googleapis.com/v1/projects/" + project + "/accounts:lookup", {
            method: "POST", body: JSON.stringify({ email: [email] }), signal: AbortSignal.timeout(15_000),
            headers: { Authorization: "Bearer " + token, "Content-Type": "application/json", "X-Goog-User-Project": project }, redirect: "error",
        });
        if (!response.ok)
            throw new Error("Firebase Auth lookup failed");
        const { users } = z.object({ users: z.array(z.object({
                email: z.string().toLowerCase(), emailVerified: z.literal(true), disabled: z.literal(false).optional(),
                localId: z.string().min(1),
            })).length(1) }).parse(await response.json());
        if (users[0].email !== email)
            throw new Error("Author mismatch");
        result.push(users[0].localId);
    }
    return result;
}
export function localFiles(project, home = homedir()) {
    const dir = join(home, ".morpheus", "qa-watch", projectId.parse(project));
    async function save(name, data) {
        await mkdir(dir, { recursive: true, mode: 0o700 });
        const temp = join(dir, randomUUID());
        await writeFile(temp, JSON.stringify(data), { mode: 0o600, flag: "wx" });
        await rename(temp, join(dir, name));
    }
    async function read(name) {
        return JSON.parse(await readFile(join(dir, name), "utf8"));
    }
    return {
        dir, save, registration: () => read("registration"),
        progress: () => read("progress"), mode: () => read("mode"),
        async exclusive(body) {
            await mkdir(dir, { recursive: true, mode: 0o700 });
            return withLock(join(dir, "listener"), body);
        },
    };
}
export async function register(db, files, authors, thread) {
    await files.exclusive(async () => {
        const previous = await files.mode().catch(error => {
            if (error.code !== "ENOENT")
                throw error;
        });
        if (previous && previous !== "stopped")
            throw new Error("Already registered");
        const start = await db.collection("qaSubmissions").limit(1).get();
        await files.save("registration", { owner: randomUUID(), authors, thread });
        await files.save("progress", { after: cursor(start.readTime), pending: [] });
        await files.save("mode", "running");
    });
}
export function deliver(thread, message) {
    if (thread === null)
        return console.log(message);
    execFileSync("codex", ["queue", "--thread", uuid.parse(thread), "--resume", "--message", message], {
        stdio: "ignore", timeout: 30_000,
    });
}
async function checkpoint(db, files, { owner, authors }) {
    const progress = await files.progress();
    const pending = new Set(progress.pending);
    const recoveries = (await readdir(files.dir)).filter(name => name.startsWith("retry-" + owner + "-"));
    for (const name of recoveries)
        pending.add(uuid.parse(name.slice(-36)));
    if (pending.size < 50) {
        const fresh = await page(db, progress.after, authors);
        for (const id of fresh.ids)
            pending.add(id);
        progress.after = fresh.after;
    }
    // A crash between reservation and delivery must replay the same UUID.
    if (pending.size !== progress.pending.length || recoveries.length) {
        await files.save("progress", { ...progress, pending: [...pending] });
        for (const name of recoveries)
            await rm(join(files.dir, name), { force: true });
    }
    return { pending, progress };
}
export async function poll(db, files, project, send = deliver) {
    const registration = await files.registration();
    const { owner, authors, thread } = registration;
    const { pending, progress } = await checkpoint(db, files, registration);
    for (const id of pending) {
        if (await files.mode() !== "running")
            break;
        const result = await transition(db, { action: "offer", id, owner }, authors);
        if (result === "full")
            break;
        if (result === "handled")
            pending.delete(id);
        else if (result !== "pending" && await files.mode() === "running") {
            send(thread, wake(project, id, result.token));
        }
    }
    await files.save("progress", { ...progress, pending: [...pending], checked: Date.now(), failure: false });
}
export async function listen(db, files, project, check, station) {
    await files.exclusive(async () => {
        while (true) {
            const mode = await files.mode();
            if (mode === "stopped")
                return;
            if (mode === "running") {
                try {
                    await check();
                    await poll(db, files, project);
                    if (station) {
                        try {
                            await coordinate(files, station.root, station.owner, deliver);
                        }
                        catch {
                            await files.save("progress", { ...await files.progress(), stationFailure: true });
                        }
                    }
                }
                catch {
                    await files.save("progress", { ...await files.progress(), failure: true, checked: Date.now() });
                }
            }
            await delay(60_000);
        }
    });
}
//# sourceMappingURL=watch-local.js.map