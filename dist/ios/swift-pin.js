import { execFileSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, isAbsolute, join, relative, resolve } from "node:path";
import { isDeepStrictEqual } from "node:util";
export const MORPHEUS_URL = "https://github.com/cpheinrich/morpheus.git";
const POLICY = ".morpheus/swift-pin.json";
const PROJECT_FILE = "project.pbxproj";
const LOCK_FILE = "project.xcworkspace/xcshareddata/swiftpm/Package.resolved";
const STABLE = /^v?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
const SHA = /^[0-9a-f]{40}$/;
const LOCK_KINDS = new Set(["localSourceControl", "remoteSourceControl", "registry"]);
const REPAIR = "The PR owner is authorized to update the Morpheus package during review. " +
    "In the clean claimed worktree, run morpheus ios swift-pin update, then rerun the affected tests and review.";
const read = (path) => readFileSync(path, "utf8");
const normalize = (url) => String(url).trim().toLowerCase().replace(/\/+$/, "").replace(/\.git$/, "");
const isMorpheusRemote = (url) => normalize(url) === normalize(MORPHEUS_URL);
const errorMessage = (error) => error instanceof Error ? error.message : String(error);
function versionParts(version) {
    const match = STABLE.exec(String(version));
    if (!match)
        return undefined;
    const [, major, minor, patch] = match.map(Number);
    if (![major, minor, patch].every(Number.isSafeInteger))
        return undefined;
    return [major, minor, patch];
}
function isVersion(version) {
    return typeof version === "string" && !version.startsWith("v") && versionParts(version) !== undefined;
}
function compareVersions(a, b) {
    const [am, an, ap] = versionParts(a);
    const [bm, bn, bp] = versionParts(b);
    return am - bm || an - bn || ap - bp;
}
function tagRefs(output) {
    const tags = new Map();
    for (const line of output.split("\n")) {
        if (!line.trim())
            continue;
        const match = /^([0-9a-f]{40})\s+refs\/tags\/(\S+)$/.exec(line);
        if (!match)
            throw new Error("Malformed Morpheus tag lookup response.");
        const sha = match[1];
        const ref = match[2];
        const peeled = ref.endsWith("^{}");
        const name = peeled ? ref.slice(0, -3) : ref;
        if (!versionParts(name))
            continue;
        const kind = peeled ? "peeled" : "direct";
        const entry = tags.get(name) ?? {};
        if (entry[kind] && entry[kind] !== sha)
            throw new Error(`Conflicting Morpheus tag references for ${name}.`);
        entry[kind] = sha;
        tags.set(name, entry);
    }
    return tags;
}
function stableTags(output) {
    const releases = new Map();
    for (const [tag, entry] of tagRefs(output)) {
        const version = tag.replace(/^v/, "");
        const revision = entry.peeled ?? entry.direct;
        const prior = releases.get(version);
        if (prior && prior.revision !== revision)
            throw new Error(`Conflicting Morpheus tags for ${version}.`);
        if (!prior || tag.startsWith("v"))
            releases.set(version, { version, tag, revision });
    }
    if (!releases.size)
        throw new Error("Morpheus has no stable vX.Y.Z release tag.");
    return releases;
}
function morpheusReference(pbxproj) {
    const blocks = [...pbxproj.matchAll(/=\s*\{\s*isa = XCRemoteSwiftPackageReference;([\s\S]*?)\n\t\t\};/g)]
        .filter(([, body]) => isMorpheusRemote(/repositoryURL = "?([^";\n]+)"?;/.exec(body ?? "")?.[1]));
    if (blocks.length !== 1)
        throw new Error(`The Xcode project must declare Morpheus exactly once (found ${blocks.length}).`);
    return blocks[0];
}
function declaration(pbxproj) {
    const body = morpheusReference(pbxproj)[1];
    const requirement = /requirement = \{([\s\S]*?)\};/.exec(body)?.[1] ?? "";
    const kind = /kind = (\w+);/.exec(requirement)?.[1];
    const version = /version = "?([^";\s]+)"?;/.exec(requirement)?.[1];
    if (kind !== "exactVersion" || !isVersion(version)) {
        throw new Error("The Xcode project must declare Morpheus as exactVersion X.Y.Z.");
    }
    return version;
}
function lockIdentity(pin) {
    if (typeof pin?.identity !== "string" || !pin.identity.trim() ||
        typeof pin.location !== "string" || !pin.kind || !LOCK_KINDS.has(pin.kind) || !pin.state) {
        throw new Error("Package.resolved contains an invalid pin identity, kind, location or state.");
    }
    const { version, revision, branch } = pin.state;
    if ([version, revision, branch, pin.originalLocation].some(field => field != null && typeof field !== "string") ||
        (typeof version !== "string" && typeof revision !== "string")) {
        throw new Error(`Package.resolved contains an invalid state for ${pin.identity}.`);
    }
    return pin.identity.toLowerCase();
}
function lockEntries(text) {
    const data = JSON.parse(text);
    if ((data?.version !== 2 && data?.version !== 3) || !Array.isArray(data.pins)) {
        throw new Error("Package.resolved must have a SwiftPM version 2 or 3 pins array.");
    }
    if (data.version === 3 && data.originHash != null && typeof data.originHash !== "string") {
        throw new Error("Package.resolved contains an invalid originHash.");
    }
    const identities = data.pins.map(lockIdentity);
    if (new Set(identities).size !== identities.length) {
        throw new Error("Package.resolved contains a duplicate package identity.");
    }
    return data.pins;
}
function lockedPin(text) {
    const matches = lockEntries(text).filter(pin => isMorpheusRemote(pin?.location));
    const match = matches[0];
    const { version, revision, branch } = match?.state ?? {};
    if (matches.length !== 1 || match?.identity?.toLowerCase() !== "morpheus" ||
        match.kind !== "remoteSourceControl" || branch || !isVersion(version) || !revision || !SHA.test(revision)) {
        throw new Error("Package.resolved must contain one Morpheus pin with a stable version and a full commit SHA.");
    }
    return { version, revision };
}
function inspect(pbxproj, lock, remote) {
    const required = declaration(pbxproj);
    const pin = lockedPin(lock);
    if (required !== pin.version) {
        throw new Error(`The Xcode project requires ${required} but Package.resolved pins ${pin.version}.`);
    }
    const releases = stableTags(remote());
    const pinned = releases.get(pin.version);
    if (!pinned)
        throw new Error(`Package.resolved pins ${pin.version}, which has no stable Morpheus tag.`);
    if (pinned.revision !== pin.revision) {
        throw new Error(`Package.resolved revision ${pin.revision.slice(0, 12)} differs from tag ${pinned.tag} commit ${pinned.revision.slice(0, 12)}.`);
    }
    const latest = [...releases.values()].sort((a, b) => compareVersions(b.version, a.version))[0];
    return { pin, latest };
}
function listTags() {
    const args = ["-c", "core.askPass=", "-c", "http.https://github.com/.extraHeader=", "ls-remote", "--tags", MORPHEUS_URL];
    const env = { ...process.env, GIT_TERMINAL_PROMPT: "0", GCM_INTERACTIVE: "never" };
    try {
        return execFileSync("git", args, { env, encoding: "utf8", timeout: 20_000, stdio: ["ignore", "pipe", "ignore"] });
    }
    catch {
        throw new Error("Could not list Morpheus release tags. Check network or read access to the upstream repository.");
    }
}
export function checkSwiftPin({ project, remote = listTags }) {
    const { projectPath, lockPath } = pinPaths(project);
    return inspect(read(projectPath), read(lockPath), remote);
}
function moveRequirement(pbxproj, version) {
    const match = morpheusReference(pbxproj);
    const pattern = /(requirement = \{[^}]*?\bversion = "?)([0-9.]+)("?;)/;
    const updated = match[0].replace(pattern, (_value, left, _old, right) => left + version + right);
    return pbxproj.slice(0, match.index) + updated + pbxproj.slice(match.index + match[0].length);
}
function resolveWithXcode(project, scratch, scheme) {
    execFileSync("xcrun", ["xcodebuild", "-resolvePackageDependencies", "-project", project,
        "-scheme", scheme, "-derivedDataPath", join(scratch, "DerivedData"),
        "-clonedSourcePackagesDirPath", join(scratch, "SourcePackages"), "-scmProvider", "system"], { timeout: 360_000, stdio: ["ignore", "inherit", "inherit"] });
}
function otherPins(lock) {
    return lockEntries(lock).filter(pin => !isMorpheusRemote(pin?.location))
        .sort((a, b) => String(a?.identity).localeCompare(String(b?.identity)));
}
function resolveLock(input, pbxproj, lock, release) {
    const scratch = mkdtempSync(join(tmpdir(), "morpheus-swift-pin-"));
    try {
        const project = join(scratch, basename(input.project));
        const path = join(project, LOCK_FILE);
        cpSync(input.project, project, { recursive: true, dereference: true });
        writeFileSync(join(project, PROJECT_FILE), pbxproj);
        (input.resolvePackages ?? resolveWithXcode)(project, scratch, input.scheme);
        const result = read(path);
        const pin = lockedPin(result);
        if (declaration(read(join(project, PROJECT_FILE))) !== release.version ||
            pin.version !== release.version || pin.revision !== release.revision) {
            throw new Error("Xcode resolved a different Morpheus version or commit than the stable tag.");
        }
        if (!isDeepStrictEqual(otherPins(lock), otherPins(result))) {
            throw new Error("Xcode changed an unrelated package pin.");
        }
        return result;
    }
    finally {
        rmSync(scratch, { force: true, recursive: true });
    }
}
function requireRealPaths(...paths) {
    if (paths.some(path => realpathSync(path) !== path)) {
        throw new Error("The Xcode project and lockfile must use regular paths inside the claimed checkout.");
    }
}
function installPin(projectPath, lockPath, project, lock, updated, resolved) {
    requireRealPaths(projectPath, lockPath);
    const staged = mkdtempSync(join(dirname(projectPath), ".morpheus-pin-"));
    try {
        const backup = join(staged, "previous-project");
        const nextProject = join(staged, "next-project");
        const nextLock = join(staged, "next-lock");
        writeFileSync(backup, project);
        writeFileSync(nextProject, updated);
        writeFileSync(nextLock, resolved);
        if (read(projectPath) !== project || read(lockPath) !== lock) {
            throw new Error("The project or lockfile changed during resolution.");
        }
        renameSync(nextProject, projectPath);
        try {
            renameSync(nextLock, lockPath);
        }
        catch (error) {
            renameSync(backup, projectPath);
            throw error;
        }
    }
    finally {
        rmSync(staged, { force: true, recursive: true });
    }
}
function pinPaths(project) {
    const bundle = realpathSync(project);
    const projectPath = join(bundle, PROJECT_FILE);
    const lockPath = join(bundle, LOCK_FILE);
    requireRealPaths(projectPath, lockPath);
    return { bundle, projectPath, lockPath };
}
export function updateSwiftPin(input) {
    const remote = input.remote ?? listTags;
    const { bundle, projectPath, lockPath } = pinPaths(input.project);
    const project = read(projectPath);
    const lock = read(lockPath);
    const { pin, latest } = inspect(project, lock, remote);
    if (pin.version === latest.version)
        return { changed: false, latest };
    const nextProject = moveRequirement(project, latest.version);
    const nextLock = resolveLock({ ...input, project: bundle }, nextProject, lock, latest);
    const confirmed = inspect(nextProject, nextLock, remote).latest;
    if (!isDeepStrictEqual(latest, confirmed))
        throw new Error("The newest Morpheus tag changed during resolution. Run the updater again.");
    installPin(projectPath, lockPath, project, lock, nextProject, nextLock);
    return { changed: true, latest };
}
function readPolicy(root) {
    let content;
    try {
        content = read(join(root, POLICY));
    }
    catch (error) {
        if (error.code === "ENOENT")
            return undefined;
        throw error;
    }
    const policy = JSON.parse(content);
    if (!policy || typeof policy.project !== "string" || !policy.project.endsWith(".xcodeproj") ||
        isAbsolute(policy.project) || typeof policy.scheme !== "string" || !policy.scheme.trim() ||
        (policy.autoUpdateOnIosTaskStart !== undefined && typeof policy.autoUpdateOnIosTaskStart !== "boolean")) {
        throw new Error(`${POLICY} needs a relative .xcodeproj path, an Xcode scheme and an optional boolean autoUpdateOnIosTaskStart.`);
    }
    const checkout = realpathSync(root);
    const project = resolve(checkout, policy.project);
    const rel = relative(checkout, project);
    if (rel === ".." || rel.startsWith("../") || rel.startsWith("..\\"))
        throw new Error(`${POLICY} project must be in this repository.`);
    requireRealPaths(project);
    return { project, scheme: policy.scheme, autoUpdateOnIosTaskStart: policy.autoUpdateOnIosTaskStart };
}
function checkAndReport(policy) {
    const { pin, latest } = checkSwiftPin(policy);
    if (pin.version === latest.version) {
        console.log(`Morpheus package pin matches stable tag ${latest.tag}.`);
        return;
    }
    const annotation = process.env.GITHUB_ACTIONS === "true" ? "::warning::" : "Warning: ";
    console.warn(`${annotation}Morpheus pin ${pin.version} is valid. Newer stable tag ${latest.tag} is available. ${REPAIR}`);
}
function updateAndReport(root, policy) {
    const dirty = execFileSync("git", ["status", "--porcelain"], { cwd: root, encoding: "utf8" });
    if (dirty)
        throw new Error("Commit pending changes and run the updater in a clean claimed worktree.");
    const { changed, latest } = updateSwiftPin(policy);
    console.log(`Morpheus package ${changed ? "updated to" : "already at"} ${latest.tag} (${latest.revision}).`);
}
export function runSwiftPin(root, mode) {
    if (mode !== "check" && mode !== "update" && mode !== "prepare") {
        console.error("Usage: morpheus ios swift-pin check|update");
        return 1;
    }
    try {
        const policy = readPolicy(root);
        if (mode === "prepare" && policy?.autoUpdateOnIosTaskStart !== true)
            return 0;
        if (!policy)
            throw new Error(`Missing ${POLICY}.`);
        if (mode === "check")
            checkAndReport(policy);
        else
            updateAndReport(root, policy);
        return 0;
    }
    catch (error) {
        console.error(`Morpheus package ${mode === "prepare" ? "warning" : "error"}: ${errorMessage(error)}\n${REPAIR}`);
        return mode === "prepare" ? 0 : 1;
    }
}
//# sourceMappingURL=swift-pin.js.map