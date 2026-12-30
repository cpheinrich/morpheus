import { execFileSync } from "node:child_process";
import { gitSubprocessEnv } from "../git-env.js";
import { homedir } from "node:os";
import { dirname, isAbsolute, join } from "node:path";
import { lstatSync, readFileSync } from "node:fs";
import { z } from "zod";
const config = z.strictObject({
    curator: z.boolean().default(false),
    projectId: z.string().regex(/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/),
    // Exact local clones, never a repository-supplied project name or origin.
    projects: z.array(z.string().refine(isAbsolute)).min(1),
});
export function binding() {
    try {
        const path = join(homedir(), ".morpheus", "twin.json");
        const info = lstatSync(path);
        if (!info.isFile() ||
            info.uid !== process.getuid?.() ||
            (info.mode & 0o077) !== 0)
            return;
        return config.parse(JSON.parse(readFileSync(path, "utf8")));
    }
    catch {
        return;
    }
}
// Registration is synchronous. Verify a linked checkout's backlink before advertising
// personal tools, then revalidate the live binding on every read.
export function enrolled(cwd, config) {
    if (!config || process.env.FIRESTORE_EMULATOR_HOST)
        return false;
    try {
        const args = [
            "rev-parse",
            "--path-format=absolute",
            "--show-toplevel",
            "--git-common-dir",
            "--git-dir",
        ];
        const [root, common, own] = execFileSync("git", args, {
            cwd,
            env: gitSubprocessEnv(),
            encoding: "utf8",
            timeout: 2500,
            stdio: ["ignore", "pipe", "ignore"],
        })
            .trimEnd()
            .split("\n");
        if (!root ||
            !common ||
            !own ||
            !config.projects.some((p) => join(p, ".git") === common))
            return false;
        if (own === common)
            return join(root, ".git") === common;
        return (dirname(own) === join(common, "worktrees") &&
            readFileSync(join(own, "gitdir"), "utf8").trimEnd() === join(root, ".git"));
    }
    catch {
        return false;
    }
}
//# sourceMappingURL=binding.js.map