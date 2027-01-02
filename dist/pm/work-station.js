import { createHash, randomUUID } from "node:crypto";
import { readdir, realpath, stat, writeFile, rename } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { checkoutIdentity } from "../session/start.js";
import { offlineDeclared } from "../session/gate.js";
import { parseArtifact } from "./parse.js";
/** Enrollment belongs to this user and the entire linked checkout family. */
export function stationOutbox(common, home = homedir()) {
    const identity = createHash("sha256").update(common).digest("hex");
    return join(home, ".config", "morpheus", "work-station", identity, "outbox");
}
/** Inspect the local queue without reading events, profiles or agent credentials. */
export async function stationStatus(cwd, home = homedir()) {
    const { common } = await checkoutIdentity(cwd);
    try {
        const files = await readdir(stationOutbox(common, home), { withFileTypes: true });
        const count = files.filter(file => file.isFile() && file.name.endsWith(".json")).length;
        const next = count ? "Use the paired listener to flush pending updates." : "Keep one listener running for live delivery.";
        return `Work Station: checkout enrolled locally. Queued events: ${count}. ${next} Pairing and listener health are unverified.`;
    }
    catch (error) {
        if (error.code !== "ENOENT")
            throw error;
        return "Work Station: checkout not enrolled. Pair in HQ, verify access, then enroll only if task titles can be shared with all members.";
    }
}
/** Local handoff only. Repository contents never select a destination or command. */
export async function publishTask(cwd, productDir, phase, task, title, offline = false, home = homedir()) {
    const base = join(home, ".config", "morpheus", "work-station");
    if (offlineDeclared(offline))
        return;
    try {
        if (!(await stat(base)).isDirectory())
            return;
        const { common } = await checkoutIdentity(cwd);
        const dir = stationOutbox(common, home);
        if (!(await stat(dir)).isDirectory())
            return;
        const roadmap = await realpath(join(productDir, "roadmap"));
        if ((await checkoutIdentity(roadmap)).common !== common)
            return;
        const messageId = randomUUID();
        const createdAt = new Date().toISOString();
        const { items } = await parseArtifact(productDir, "roadmap");
        const qaBatches = items.find(item => item.data.id === task)?.data.qaBatches;
        const event = { version: 1, messageId, createdAt, task, phase, title: title.slice(0, 512), qaBatches };
        const path = join(dir, createdAt.replaceAll(":", "-") + "-" + messageId);
        await writeFile(path + ".tmp", JSON.stringify(event), { mode: 0o600, flag: "wx" });
        await rename(path + ".tmp", path + ".json");
    }
    catch (error) {
        if (error.code !== "ENOENT") {
            console.warn("Work Station could not queue the task event. Check local enrollment.");
        }
    }
}
//# sourceMappingURL=work-station.js.map