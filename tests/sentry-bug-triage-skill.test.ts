import { lstat, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import matter from "@11ty/gray-matter";
import { describe, expect, it, vi } from "vitest";
import { run } from "../src/cli/run.js";
import { SENTRY_BUG_TRIAGE_SKILL } from "../src/sentry/skill.js";
import { scaffold } from "../src/init/index.js";
import { sentryBugTriagePointerSkill } from "../src/init/templates.js";
import { projectSkillCatalog, syncProjectSkills } from "../src/project-skills.js";

const REPO = join(import.meta.dirname, "..");
const PATHS = [
  ".agents/skills/sentry-bug-triage/SKILL.md",
  ".claude/skills/sentry-bug-triage/SKILL.md",
];

describe("Sentry bug-triage skill distribution", () => {
  it("serves the canonical guide and one cross-provider routing description", async () => {
    for (const path of PATHS) {
      expect(await readFile(join(REPO, path), "utf8")).toBe(SENTRY_BUG_TRIAGE_SKILL);
    }
    const canonical = matter(SENTRY_BUG_TRIAGE_SKILL).data;
    expect(canonical.description).toContain("performance");
    expect(SENTRY_BUG_TRIAGE_SKILL).toContain("Sentry MCP is missing");
    expect(SENTRY_BUG_TRIAGE_SKILL).toContain("nonfatal Sentry");
    expect(SENTRY_BUG_TRIAGE_SKILL).toContain("sentry-instrument");
    expect(matter(sentryBugTriagePointerSkill()).data).toEqual(canonical);
    expect(projectSkillCatalog().find((skill) => skill.name === "sentry-bug-triage")).toEqual({
      name: "sentry-bug-triage",
      description: canonical.description,
      providers: ["agents", "claude"],
      projectKinds: ["company", "personal", "internal"],
      distribution: "pointer",
      guide: "morpheus skills guide sentry-bug-triage",
    });
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    try {
      expect(await run(["skills", "guide", "sentry-bug-triage"])).toBe(0);
      expect(log.mock.calls).toEqual([[SENTRY_BUG_TRIAGE_SKILL.trimEnd()]]);
    } finally {
      log.mockRestore();
    }
  });

  it.each(["company", "personal", "internal"] as const)(
    "installs both pointers in a new %s project and an existing one",
    async (kind) => {
      const root = await mkdtemp(join(tmpdir(), "sentry-bug-triage-"));
      try {
        await scaffold(root, { name: "Acme", prefix: "AC", kind, owner: "example" });
        for (const path of PATHS) {
          expect(await readFile(join(root, path), "utf8")).toBe(sentryBugTriagePointerSkill());
        }
        expect((await syncProjectSkills(root, kind, true)).issues).toEqual([]);
        expect((await syncProjectSkills(root, kind, false)).created).toEqual([]);
      } finally {
        await rm(root, { recursive: true, force: true });
      }
    },
  );

  it("upgrades only exact legacy Sentry pointers in an existing project", async () => {
    const root = await mkdtemp(join(tmpdir(), "sentry-pointer-upgrade-"));
    const legacy = `---
name: sentry-bug-triage
description: Investigate bugs in Morpheus-managed apps with Sentry error reports, and capture important handled errors as nonfatal events in iOS apps. Use when diagnosing or fixing an app bug.
---

# Sentry bug triage

Run morpheus skills guide sentry-bug-triage while investigating an app bug. Check relevant Sentry events through the connected MCP. For iOS, verify SDK integration and capture important handled errors as nonfatal events. If the MCP or iOS SDK is absent, tell the human and prompt them to set it up. If the guide is unknown, update Morpheus.
`;
    try {
      await scaffold(root, { name: "Acme", prefix: "AC", kind: "company", owner: "example" });
      await writeFile(join(root, PATHS[0]!), legacy);
      await writeFile(join(root, PATHS[1]!), `${legacy}\nProject-specific note.\n`);
      expect((await syncProjectSkills(root, "company", true)).issues)
        .toContain(`${PATHS[0]}: outdated Morpheus Sentry pointer (run morpheus skills sync)`);
      const result = await syncProjectSkills(root, "company", false);
      expect(result.issues).toEqual([]);
      expect(await readFile(join(root, PATHS[0]!), "utf8")).toBe(sentryBugTriagePointerSkill());
      expect(await readFile(join(root, PATHS[1]!), "utf8")).toBe(`${legacy}\nProject-specific note.\n`);

      const shared = join(root, "shared-sentry-skill.md");
      await writeFile(shared, legacy);
      await rm(join(root, PATHS[0]!));
      await symlink(shared, join(root, PATHS[0]!));
      expect((await syncProjectSkills(root, "company", false)).issues).toEqual([]);
      expect((await lstat(join(root, PATHS[0]!))).isSymbolicLink()).toBe(true);
      expect(await readFile(shared, "utf8")).toBe(legacy);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
