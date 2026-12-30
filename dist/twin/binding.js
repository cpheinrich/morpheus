import { homedir } from "node:os";
import { isAbsolute, join } from "node:path";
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
//# sourceMappingURL=binding.js.map