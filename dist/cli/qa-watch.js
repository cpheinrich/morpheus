import { execFileSync } from "node:child_process";
import { readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { Firestore } from "@google-cloud/firestore";
import { z } from "zod";
import { transition, uuid, wake } from "../qa/watch.js";
import { authorizedProject, listen, localFiles, register, verifiedAuthors } from "../qa/watch-local.js";
const help = `morpheus qa watch <command> [--project <configured-id>]
  register (--thread <Codex UUID> | --monitor) [--author <verified-email> ...]
  run [--station-owner NAME]  foreground listener, once per minute
  status | pause | resume | stop
  ack | wait | continue | done <batch-uuid> <delivery-token>
  recover <batch-uuid> --confirmed-idle
Configure morpheus.json qa.watch.projects and run morpheus qa guide.`;
function argumentsFor(args) {
    const { values, positionals } = parseArgs({ args, allowPositionals: true, options: {
            project: { type: "string" }, thread: { type: "string" }, monitor: { type: "boolean" },
            "station-owner": { type: "string" }, author: { type: "string", multiple: true }, "confirmed-idle": { type: "boolean" },
        } });
    const [command, id, token] = positionals;
    if (values["station-owner"] !== undefined && command !== "run")
        throw Error();
    const action = z.enum(["ack", "wait", "continue", "done", "recover"]).safeParse(command);
    const arity = action.success ? (command === "recover" ? 2 : 3) : 1;
    if (positionals.length !== arity || Boolean(values["confirmed-idle"]) !== (command === "recover"))
        throw Error();
    if (command !== "register" && (values.thread || values.monitor || values.author))
        throw Error();
    return { values, command, id, token, action };
}
async function control(command, files) {
    const mode = await files.mode();
    if (command === "status") {
        const { checked, failure, pending, stationCursor, stationFailure } = await files.progress();
        const { thread, authors } = await files.registration();
        console.log(JSON.stringify({ mode, provider: thread ? "codex" : "monitor", authors: authors.length,
            pending: pending.length, stationCursor, stationFailure, checked, failure, stale: !checked || Date.now() - checked > 150_000 }));
        return;
    }
    if (mode === "stopped" && command !== "stop")
        throw Error();
    await files.save("mode", command === "pause" ? "paused" : command === "resume" ? "running" : "stopped");
}
async function execute(input, project, files, db, root, check) {
    const { command, values, action, id, token } = input;
    if (command === "register") {
        if (Boolean(values.monitor) === Boolean(values.thread))
            throw Error();
        const thread = values.monitor ? null : uuid.parse(values.thread);
        return register(db, files, await verifiedAuthors(project, values.author ?? []), thread);
    }
    if (command === "run") {
        const owner = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/).optional().parse(values["station-owner"]);
        return listen(db, files, project, check, owner ? { root, owner } : undefined);
    }
    if (!action.success)
        throw Error();
    const { owner, authors } = await files.registration();
    if (["ack", "continue", "recover"].includes(action.data) && await files.mode() !== "running")
        throw Error();
    const result = await transition(db, { action: action.data, id: uuid.parse(id), owner,
        token: action.data === "recover" ? undefined : uuid.parse(token) }, authors);
    if (typeof result === "string")
        throw Error();
    const marker = "tracking-" + owner + "-" + uuid.parse(id);
    if (result.state === "done")
        await rm(join(files.dir, marker), { force: true });
    else
        await files.save(marker, true);
    if (action.data === "recover") {
        await files.save("retry-" + owner + "-" + uuid.parse(id), true);
        console.log(wake(project, id, result.token));
    }
    else
        console.log(result.state);
}
export async function runWatch(args) {
    if (!args.length || ["help", "--help", "-h"].includes(args[0])) {
        console.log(help);
        return 0;
    }
    try {
        const input = argumentsFor(args);
        const root = execFileSync("git", ["rev-parse", "--show-toplevel"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
        const configured = async () => authorizedProject(JSON.parse(await readFile(join(root, "morpheus.json"), "utf8")), input.values.project);
        const project = await configured();
        const files = localFiles(project);
        if (["status", "pause", "resume", "stop"].includes(input.command)) {
            await control(input.command, files);
            return 0;
        }
        const db = new Firestore({ projectId: project, preferRest: true });
        try {
            await execute(input, project, files, db, root, async () => { if (await configured() !== project)
                throw Error(); });
        }
        finally {
            await db.terminate();
        }
        return 0;
    }
    catch {
        console.error("QA watch refused or unavailable. Check configuration, login, listener ownership and reservation state. Run morpheus qa watch help.");
        return 1;
    }
}
//# sourceMappingURL=qa-watch.js.map