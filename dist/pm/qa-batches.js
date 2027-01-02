import { readFile, writeFile } from "node:fs/promises";
import { join, relative } from "node:path";
import matter from "@11ty/gray-matter";
import { listClaims } from "./claim.js";
import { today, updateFrontmatter } from "./frontmatter.js";
import { findDuplicateIds, parseArtifact, parseDir } from "./parse.js";
import { JournalEntry, QaBatch, QaBatches, QaBatchId, RoadmapItem } from "./schema.js";
export function parseQaBatches(values) {
    return QaBatches.safeParse(values.map(value => {
        const [id, reference, project, platform, ...extra] = value.split(",");
        return extra.length ? null : { id, reference, project, platform };
    }));
}
export async function linkQaBatch(productDir, id, input) {
    const batch = QaBatch.parse(input);
    const { items } = await parseArtifact(productDir, "roadmap");
    const matches = items.filter(item => item.data.id === id.toUpperCase());
    const item = matches[0];
    if (!item || matches.length !== 1)
        throw new Error(`Expected one valid roadmap item for ${id}.`);
    const batches = item.data.qaBatches ?? [];
    const existing = batches.find(b => b.id === batch.id);
    if (existing) {
        if (JSON.stringify(existing) !== JSON.stringify(batch))
            throw new Error("Conflicting metadata for this QA batch UUID.");
        return false;
    }
    const raw = await readFile(item.path, "utf8");
    const qaBatches = [...batches, batch];
    const next = updateFrontmatter(raw, { qaBatches, updated: today() });
    const parsed = RoadmapItem.parse(matter(next).data);
    if (JSON.stringify(parsed.qaBatches) !== JSON.stringify(qaBatches))
        throw new Error("Cannot update QA links.");
    await writeFile(item.path, next);
    return true;
}
export async function lookupQaBatch(root, productDir, uuid) {
    const id = QaBatchId.parse(uuid);
    const matches = (item) => item.qaBatches?.some(batch => batch.id === id);
    const claims = (await listClaims(root, productDir, true)).filter(matches);
    const roadmap = await parseArtifact(productDir, "roadmap");
    const items = roadmap.items.filter(item => matches(item.data)).map(({ data }) => data);
    const ids = new Set([...claims, ...items].map(item => item.id));
    const journal = await parseDir(join(root, ".agent/worklog"), JournalEntry.pick({ roadmap: true, qaBatches: true }));
    const worklogs = journal.items.filter(({ data }) => matches(data) || (data.roadmap && ids.has(data.roadmap)))
        .map(({ path }) => relative(root, path));
    return { id, claims, items, worklogs, issues: [...roadmap.issues, ...findDuplicateIds(roadmap.items), ...journal.issues] };
}
//# sourceMappingURL=qa-batches.js.map