import { Firestore } from "@google-cloud/firestore";
import { createHash } from "node:crypto";
import { readFile, writeFile, mkdir, lstat, unlink } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { binding } from "./binding.js";
import { curate, decode, twinPath } from "./store.js";
import { sources } from "./model.js";
async function prepare(db) {
    const ref = db.doc(twinPath);
    const through = new Date();
    const current = decode((await ref.get()).data());
    if (!current.revision)
        throw Error();
    const prior = (await ref.collection("learning").doc("latest").get()).data();
    const since = prior?.at ?? null;
    const checkpoints = prior?.checkpoints ?? {};
    const events = await ref
        .collection("analytics")
        .where("at", ">=", new Date(checkpoints.outcomes ?? 0))
        .where("at", "<", through)
        .orderBy("at")
        .get();
    const entries = new Map(current.data.entries.map((e) => [
        createHash("sha256").update(e.id).digest("hex").slice(0, 24),
        e.id,
    ]));
    const analytics = events.docs.map((doc) => {
        const { at, operation, ids, ms, warm, project, processId, client, revision, outcome, receipt, } = doc.data();
        return {
            at: at.toDate(),
            operation,
            ids: ids.map((key) => entries.get(key)),
            ms,
            warm,
            project,
            processId,
            client,
            revision,
            outcome,
            receipt: receipt ?? doc.id,
        };
    });
    const batch = {
        revision: current.revision,
        since,
        through: through.toISOString(),
        missed: sources,
        reviewed: 0,
        questions: [],
        changes: [],
    };
    return { batch, checkpoints, analytics, data: current.data };
}
export async function runCurator(args) {
    const config = binding();
    if (process.env.FIRESTORE_EMULATOR_HOST ||
        !config?.curator ||
        args.length !== 1 ||
        !["prepare", "apply"].includes(args[0])) {
        console.error("Use context twin prepare|apply on the enrolled curator host.");
        return 1;
    }
    const db = new Firestore({ projectId: config.projectId, preferRest: true });
    const dir = join(homedir(), ".morpheus", "curator");
    const analysis = join(dir, "review.json");
    const changes = join(dir, "changes.json");
    try {
        await mkdir(dir, { mode: 0o700, recursive: true });
        const meta = await lstat(dir);
        if (!meta.isDirectory() ||
            meta.uid !== process.getuid?.() ||
            meta.mode & 0o077)
            throw Error();
        if (args[0] === "prepare") {
            const review = { projectId: config.projectId, ...(await prepare(db)) };
            await unlink(analysis).catch(() => { });
            await writeFile(analysis, JSON.stringify(review), {
                mode: 0o600,
                flag: "wx",
            });
            console.log("Private review ready. Write only the completed batch to changes.json.");
        }
        else {
            const input = JSON.parse(await readFile(changes, "utf8"));
            const { batch, projectId } = JSON.parse(await readFile(analysis, "utf8"));
            if (projectId !== config.projectId ||
                input.through !== batch.through ||
                input.revision !== batch.revision ||
                input.since !== batch.since)
                throw Error();
            const result = await curate(db, input);
            console.log(JSON.stringify({
                at: result.at,
                revision: result.revision,
                changed: result.changed.length,
                missed: result.missed,
            }));
            await Promise.all([analysis, changes].map((path) => unlink(path).catch(() => { })));
        }
        return 0;
    }
    catch {
        console.error("Curator could not complete. Check enrollment, batch, source access and revision before retrying.");
        return 1;
    }
    finally {
        await db.terminate();
    }
}
//# sourceMappingURL=curator.js.map