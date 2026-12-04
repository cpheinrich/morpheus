import { link, lstat, mkdir, readFile, rename, rm, unlink, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { basename, dirname, join } from "node:path";
import matter from "@11ty/gray-matter";
import { BROWSER_AUTOMATION_SKILL } from "./browser-automation-skill.js";
import {
  appTweakAsoSkill,
  agenticCtoPointerSkill,
  brandReviewSkill,
  chiefProductOfficerPointerSkill,
  commentQaSkill,
  devopsEngineerPointerSkill,
  iosCaptureRefreshSkill,
  meetingIntakeSkill,
  motionDesignExplorationSkill,
  researchEngineerPointerSkill,
  swiftPackagesPointerSkill,
  sentryBugTriagePointerSkill,
  vpDesignPointerSkill,
  visualDesignPointerSkill,
  websiteInitSkill,
  type Seed,
} from "./init/templates.js";
import {
  AGENTIC_CTO_SKILL,
  DEVOPS_ENGINEER_SKILL,
  RESEARCH_ENGINEER_SKILL,
} from "./cto/skill.js";
import { CHIEF_PRODUCT_OFFICER_SKILL, VP_DESIGN_SKILL } from "./product/skill.js";

export type ProjectKind = Seed["kind"];
export type SkillProvider = "agents" | "claude";
export type SkillDistribution = "copy" | "pointer";

const ALL_KINDS: readonly ProjectKind[] = ["company", "personal", "internal"];
const USER_FACING_KINDS: readonly ProjectKind[] = ["company", "personal"];

export interface ProjectSkillDefinition {
  name: string;
  providers: readonly SkillProvider[];
  kinds: readonly ProjectKind[];
  distribution: SkillDistribution;
  /** Whether Morpheus itself carries a canonical skill directory with this name. */
  canonical: boolean;
  guide?: string;
  render: () => string;
}

/**
 * The one distribution registry for reusable project-facing skills.
 *
 * `morpheus init`, `morpheus skills list`, and `morpheus skills sync` all consume this array.
 * Descriptions are deliberately absent: they are parsed from each rendered SKILL.md, which keeps
 * the loader's routing text as the one source of truth.
 */
export const PROJECT_SKILLS: readonly ProjectSkillDefinition[] = [
  {
    name: "browser-automation",
    providers: ["agents", "claude"],
    kinds: ALL_KINDS,
    distribution: "copy",
    canonical: true,
    render: () => BROWSER_AUTOMATION_SKILL,
  },
  {
    name: "apptweak-aso",
    providers: ["agents", "claude"],
    kinds: ALL_KINDS,
    distribution: "copy",
    canonical: true,
    render: appTweakAsoSkill,
  },
  {
    name: "visual-design",
    providers: ["agents", "claude"],
    kinds: ALL_KINDS,
    distribution: "pointer",
    canonical: true,
    guide: "morpheus skills guide visual-design",
    render: visualDesignPointerSkill,
  },
  {
    name: "motion-design-exploration",
    providers: ["agents"],
    kinds: ALL_KINDS,
    distribution: "copy",
    canonical: true,
    render: motionDesignExplorationSkill,
  },
  {
    name: "comment-qa",
    providers: ["agents", "claude"],
    kinds: ALL_KINDS,
    distribution: "pointer",
    canonical: true,
    guide: "morpheus qa guide",
    render: commentQaSkill,
  },
  {
    name: "morpheus-swift-packages",
    providers: ["agents", "claude"],
    kinds: ALL_KINDS,
    distribution: "pointer",
    canonical: true,
    guide: "morpheus skills guide morpheus-swift-packages",
    render: swiftPackagesPointerSkill,
  },
  {
    name: "sentry-bug-triage",
    providers: ["agents", "claude"],
    kinds: ALL_KINDS,
    distribution: "pointer",
    canonical: true,
    guide: "morpheus skills guide sentry-bug-triage",
    render: sentryBugTriagePointerSkill,
  },
  {
    name: "ios-capture-refresh",
    providers: ["agents"],
    kinds: ALL_KINDS,
    distribution: "copy",
    canonical: true,
    render: iosCaptureRefreshSkill,
  },
  {
    name: "meeting-intake",
    providers: ["agents", "claude"],
    kinds: ALL_KINDS,
    distribution: "pointer",
    canonical: true,
    guide: "morpheus meeting-intake guide",
    render: meetingIntakeSkill,
  },
  {
    name: AGENTIC_CTO_SKILL,
    providers: ["agents", "claude"],
    kinds: ALL_KINDS,
    distribution: "pointer",
    canonical: true,
    guide: "morpheus cto guide",
    render: agenticCtoPointerSkill,
  },
  {
    name: RESEARCH_ENGINEER_SKILL,
    providers: ["agents", "claude"],
    kinds: ALL_KINDS,
    distribution: "pointer",
    canonical: true,
    guide: `morpheus cto guide ${RESEARCH_ENGINEER_SKILL}`,
    render: researchEngineerPointerSkill,
  },
  {
    name: DEVOPS_ENGINEER_SKILL,
    providers: ["agents", "claude"],
    kinds: ALL_KINDS,
    distribution: "pointer",
    canonical: true,
    guide: `morpheus cto guide ${DEVOPS_ENGINEER_SKILL}`,
    render: devopsEngineerPointerSkill,
  },
  {
    name: CHIEF_PRODUCT_OFFICER_SKILL,
    providers: ["agents", "claude"],
    kinds: ALL_KINDS,
    distribution: "pointer",
    canonical: true,
    guide: "morpheus product guide",
    render: chiefProductOfficerPointerSkill,
  },
  {
    name: VP_DESIGN_SKILL,
    providers: ["agents", "claude"],
    kinds: ALL_KINDS,
    distribution: "pointer",
    canonical: true,
    guide: `morpheus product guide ${VP_DESIGN_SKILL}`,
    render: vpDesignPointerSkill,
  },
  {
    name: "brand-review",
    providers: ["claude"],
    kinds: USER_FACING_KINDS,
    distribution: "copy",
    canonical: true,
    render: brandReviewSkill,
  },
  {
    name: "website-init",
    providers: ["claude"],
    kinds: USER_FACING_KINDS,
    distribution: "pointer",
    canonical: false,
    guide: "morpheus web init",
    render: websiteInitSkill,
  },
];

/** Skills that are useful only while operating Morpheus itself, not inside a managed project. */
export const MORPHEUS_ONLY_SKILLS = ["launch-company", "voice-handoff", "voice-import"] as const;

export interface ProjectSkillCatalogEntry {
  name: string;
  description: string;
  providers: readonly SkillProvider[];
  projectKinds: readonly ProjectKind[];
  distribution: SkillDistribution;
  guide?: string;
}

const frontmatter = (definition: ProjectSkillDefinition): { name: string; description: string } => {
  const data = matter(definition.render()).data as { name?: unknown; description?: unknown };
  if (data.name !== definition.name) {
    throw new Error(
      `Project skill ${definition.name} renders the frontmatter name ${JSON.stringify(data.name)}.`,
    );
  }
  if (typeof data.description !== "string" || data.description.trim() === "") {
    throw new Error(`Project skill ${definition.name} has no frontmatter description.`);
  }
  return { name: data.name, description: data.description };
};

/** The machine-readable catalog, with routing descriptions taken from the actual skill files. */
export function projectSkillCatalog(): ProjectSkillCatalogEntry[] {
  return PROJECT_SKILLS.map((definition) => {
    const metadata = frontmatter(definition);
    return {
      name: metadata.name,
      description: metadata.description,
      providers: definition.providers,
      projectKinds: definition.kinds,
      distribution: definition.distribution,
      ...(definition.guide ? { guide: definition.guide } : {}),
    };
  });
}

export function applicableProjectSkills(kind: ProjectKind): readonly ProjectSkillDefinition[] {
  return PROJECT_SKILLS.filter((skill) => skill.kinds.includes(kind));
}

export const projectSkillPath = (provider: SkillProvider, name: string): string =>
  `${provider === "agents" ? ".agents" : ".claude"}/skills/${name}/SKILL.md`;

export interface ProjectSkillSyncResult {
  expected: string[];
  created: string[];
  present: string[];
  issues: string[];
}

const missing = (error: unknown): boolean =>
  error instanceof Error && "code" in error && (error as NodeJS.ErrnoException).code === "ENOENT";

const alreadyExists = (error: unknown): boolean =>
  error instanceof Error && "code" in error && (error as NodeJS.ErrnoException).code === "EEXIST";

/** Publish complete contents without ever replacing a path another session already owns. */
async function publishExclusive(path: string, content: string): Promise<"created" | "present"> {
  const temporary = join(
    dirname(path),
    `.${basename(path)}.${process.pid}.${randomUUID()}.morpheus-skill-tmp`,
  );
  await writeFile(temporary, content, { encoding: "utf8", flag: "wx" });
  try {
    // A hard link is an atomic no-clobber publication of the fully closed temporary inode.
    await link(temporary, path);
    return "created";
  } catch (error) {
    if (alreadyExists(error)) return "present";
    throw error;
  } finally {
    await unlink(temporary);
  }
}

const validateExisting = (path: string, expectedName: string, content: string): string | null => {
  try {
    const data = matter(content).data as { name?: unknown; description?: unknown };
    if (data.name !== expectedName) {
      return `${path}: frontmatter name must be ${JSON.stringify(expectedName)}, got ${JSON.stringify(data.name)}`;
    }
    if (typeof data.description !== "string" || data.description.trim() === "") {
      return `${path}: frontmatter description must be a non-empty string`;
    }
    return null;
  } catch (error) {
    return `${path}: invalid skill frontmatter (${error instanceof Error ? error.message : String(error)})`;
  }
};

// An exact old Morpheus pointer is safe to migrate; any project edit keeps ownership.
const LEGACY_SENTRY_POINTER = `---
name: sentry-bug-triage
description: Investigate bugs in Morpheus-managed apps with Sentry error reports, and capture important handled errors as nonfatal events in iOS apps. Use when diagnosing or fixing an app bug.
---

# Sentry bug triage

Run morpheus skills guide sentry-bug-triage while investigating an app bug. Check relevant Sentry events through the connected MCP. For iOS, verify SDK integration and capture important handled errors as nonfatal events. If the MCP or iOS SDK is absent, tell the human and prompt them to set it up. If the guide is unknown, update Morpheus.
`;

async function validateOrUpgradeExisting(
  absolute: string,
  path: string,
  definition: ProjectSkillDefinition,
  content: string,
  check: boolean,
  result: ProjectSkillSyncResult,
): Promise<void> {
  const issue = validateExisting(path, definition.name, content);
  if (issue) {
    result.issues.push(issue);
    return;
  }
  if (definition.name !== "sentry-bug-triage" || content !== LEGACY_SENTRY_POINTER) {
    result.present.push(path);
    return;
  }
  try {
    const original = await lstat(absolute);
    if (!original.isFile()) {
      result.present.push(path); // A symlink or other project-owned path is never replaced.
      return;
    }
    if (check) {
      result.issues.push(`${path}: outdated Morpheus Sentry pointer (run morpheus skills sync)`);
      return;
    }
    const temporary = join(dirname(absolute), `.${basename(absolute)}.${randomUUID()}.morpheus-skill-tmp`);
    await writeFile(temporary, definition.render(), { encoding: "utf8", flag: "wx" });
    try {
      const latest = await lstat(absolute);
      if (!latest.isFile() || latest.ino !== original.ino || await readFile(absolute, "utf8") !== LEGACY_SENTRY_POINTER) {
        result.issues.push(`${path}: changed during Sentry pointer update; retry sync`);
        return;
      }
      await rename(temporary, absolute);
      result.present.push(path);
    } finally {
      await rm(temporary, { force: true });
    }
  } catch (writeError) {
    result.issues.push(
      `${path}: could not update Sentry pointer (${writeError instanceof Error ? writeError.message : String(writeError)})`,
    );
  }
}

/**
 * Install only missing loader-native skill entrypoints. Existing project-owned files are never
 * replaced; malformed ones are reported rather than silently treated as a working index.
 */
export async function syncProjectSkills(
  root: string,
  kind: ProjectKind,
  check: boolean,
): Promise<ProjectSkillSyncResult> {
  const result: ProjectSkillSyncResult = { expected: [], created: [], present: [], issues: [] };
  const definitions = applicableProjectSkills(kind);
  // Fail on an invalid Morpheus template before writing any part of the registry.
  for (const definition of definitions) frontmatter(definition);

  for (const definition of definitions) {
    for (const provider of definition.providers) {
      const path = projectSkillPath(provider, definition.name);
      result.expected.push(path);
      const absolute = join(root, path);
      let content: string;
      try {
        content = await readFile(absolute, "utf8");
      } catch (error) {
        if (!missing(error)) {
          result.issues.push(
            `${path}: could not read skill (${error instanceof Error ? error.message : String(error)})`,
          );
          continue;
        }
        if (check) {
          result.issues.push(`${path}: missing`);
          continue;
        }
        try {
          await mkdir(dirname(absolute), { recursive: true });
          const publication = await publishExclusive(absolute, definition.render());
          if (publication === "created") {
            result.created.push(path);
            continue;
          }

          // Every sync publishes by linking a fully written inode, so an EEXIST path is complete.
          const appeared = await readFile(absolute, "utf8");
          const issue = validateExisting(path, definition.name, appeared);
          if (issue) result.issues.push(issue);
          else result.present.push(path);
        } catch (writeError) {
          result.issues.push(
            `${path}: could not create skill (${writeError instanceof Error ? writeError.message : String(writeError)})`,
          );
        }
        continue;
      }

      await validateOrUpgradeExisting(absolute, path, definition, content, check, result);
    }
  }
  return result;
}
