import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { checkSwiftPin, MORPHEUS_URL, runSwiftPin, updateSwiftPin } from "../src/ios/swift-pin.js";

vi.mock("node:child_process", () => ({ execFileSync: vi.fn() }));

const lock = "project.xcworkspace/xcshareddata/swiftpm/Package.resolved";
const pinned = "0.1.1";
const latest = "0.1.10";
const sha = (letter: string) => letter.repeat(40);
const tag = (version: string, letter: string) =>
  `${sha("b")}\trefs/tags/v${version}\n${sha(letter)}\trefs/tags/v${version}^{}`;
const tags = [tag(pinned, "a"), tag("0.1.2", "d"), tag(latest, "c"), tag("1.0.0-rc.1", "e")].join("\n");
const dirs: string[] = [];

function projectText(version: string) {
  return `= {
\t\t\tisa = XCRemoteSwiftPackageReference;
\t\t\trepositoryURL = "${MORPHEUS_URL}";
\t\t\trequirement = {
\t\t\t\tkind = exactVersion;
\t\t\t\tversion = ${version};
\t\t\t};
\t\t};
`;
}

function lockText(version: string, letter: string, otherVersion = "1.0.0", otherIdentity = "other") {
  return JSON.stringify({ version: 3, pins: [
    { identity: "morpheus", kind: "remoteSourceControl", location: MORPHEUS_URL, state: { version, revision: sha(letter) } },
    { identity: otherIdentity, kind: "remoteSourceControl", location: "https://example.org/other.git", state: { version: otherVersion, revision: sha("d") } },
  ] });
}

function fixture() {
  const root = mkdtempSync(join(tmpdir(), "swift-pin-test-"));
  dirs.push(root);
  const project = join(root, "App.xcodeproj");
  mkdirSync(dirname(join(project, lock)), { recursive: true });
  const write = (version: string, text = lockText(version, "a")) => {
    writeFileSync(join(project, "project.pbxproj"), projectText(version));
    writeFileSync(join(project, lock), text);
  };
  write(pinned);
  return {
    root,
    input: { project, scheme: "App", remote: () => tags },
    write,
    policy(enabled?: boolean) {
      mkdirSync(join(root, ".morpheus"), { recursive: true });
      writeFileSync(join(root, ".morpheus/swift-pin.json"), JSON.stringify({
        project: "App.xcodeproj", scheme: "App", autoUpdateOnIosTaskStart: enabled,
      }));
    },
    assertOriginal() {
      expect(readFileSync(join(project, "project.pbxproj"), "utf8")).toBe(projectText(pinned));
      expect(readFileSync(join(project, lock), "utf8")).toBe(lockText(pinned, "a"));
    },
  };
}

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
  vi.restoreAllMocks();
  vi.mocked(execFileSync).mockReset();
});

describe("checking a Swift pin", () => {
  it("validates the old tag commit and selects the latest stable version numerically", () => {
    const { input } = fixture();
    expect(checkSwiftPin(input)).toEqual({
      pin: { version: pinned, revision: sha("a") },
      latest: { tag: `v${latest}`, version: latest, revision: sha("c") },
    });
  });

  it("rejects a moved or missing pinned tag even when a newer stable tag exists", () => {
    const { input } = fixture();
    expect(() => checkSwiftPin({ ...input, remote: () => `${tag(pinned, "f")}\n${tag(latest, "c")}` }))
      .toThrow("differs from tag");
    expect(() => checkSwiftPin({ ...input, remote: () => tag(latest, "c") })).toThrow("no stable Morpheus tag");
    expect(() => checkSwiftPin({ ...input, remote: () => `${tags}\n${sha("e")}\trefs/tags/${latest}` }))
      .toThrow("Conflicting Morpheus tags");
  });

  it("recognizes SwiftPM v2 and rejects a malformed lock before querying tags", () => {
    const f = fixture();
    const real = lockText(pinned, "a");
    f.write(pinned, real.replace('"version":3', '"version":2'));
    expect(checkSwiftPin(f.input).pin.version).toBe(pinned);
    const remote = vi.fn();
    f.write(pinned, real.replace('"version":3,', ""));
    expect(() => checkSwiftPin({ ...f.input, remote })).toThrow("SwiftPM version 2 or 3");
    f.write(pinned, real.replace('"kind":"remoteSourceControl",', ""));
    expect(() => checkSwiftPin({ ...f.input, remote })).toThrow("invalid pin identity, kind, location or state");
    expect(remote).not.toHaveBeenCalled();
  });

  it("validates optional SwiftPM lock metadata when present", () => {
    const f = fixture();
    const real = JSON.parse(lockText(pinned, "a"));
    const remote = vi.fn(() => tags);
    f.write(pinned, JSON.stringify({ ...real, originHash: {} }));
    expect(() => checkSwiftPin({ ...f.input, remote })).toThrow("invalid originHash");
    real.pins[0].originalLocation = [1];
    f.write(pinned, JSON.stringify(real));
    expect(() => checkSwiftPin({ ...f.input, remote })).toThrow("invalid state for morpheus");
    expect(remote).not.toHaveBeenCalled();
    real.pins[0].originalLocation = null;
    f.write(pinned, JSON.stringify({ ...real, originHash: null }));
    expect(checkSwiftPin(f.input).pin.version).toBe(pinned);
    real.pins[0].originalLocation = MORPHEUS_URL;
    f.write(pinned, JSON.stringify({ ...real, originHash: "fixture" }));
    expect(checkSwiftPin(f.input).pin.version).toBe(pinned);
  });

  it("rejects mismatched, missing and duplicate entries before looking up tags", () => {
    const { input, write } = fixture();
    const remote = vi.fn();
    write(pinned, lockText(latest, "c"));
    expect(() => checkSwiftPin({ ...input, remote })).toThrow("requires 0.1.1 but Package.resolved pins 0.1.10");
    write(pinned, '{"version":3,"pins":[]}');
    expect(() => checkSwiftPin({ ...input, remote })).toThrow("one Morpheus pin");
    const resolved = JSON.parse(lockText(pinned, "a"));
    resolved.pins.push(resolved.pins[0]);
    write(pinned, JSON.stringify(resolved));
    expect(() => checkSwiftPin({ ...input, remote })).toThrow("duplicate package identity");
    expect(remote).not.toHaveBeenCalled();
  });
});

describe("updating a Swift pin", () => {
  it("resolves in scratch, verifies the live tag again and publishes both files only for the package", () => {
    const f = fixture();
    const remote = vi.fn(() => tags);
    const resolvePackages = vi.fn((project: string, _scratch: string, scheme: string) => {
      expect(scheme).toBe("App");
      expect(readFileSync(join(project, "project.pbxproj"), "utf8")).toBe(projectText(latest));
      f.assertOriginal();
      writeFileSync(join(project, lock), lockText(latest, "c"));
    });
    expect(updateSwiftPin({ ...f.input, remote, resolvePackages }).changed).toBe(true);
    expect(remote).toHaveBeenCalledTimes(2);
    expect(checkSwiftPin(f.input).pin.version).toBe(latest);
    resolvePackages.mockClear();
    expect(updateSwiftPin({ ...f.input, resolvePackages }).changed).toBe(false);
    expect(resolvePackages).not.toHaveBeenCalled();
  });

  it("preserves both files when resolution fails, picks another revision or changes another pin", () => {
    const f = fixture();
    const update = (resolvePackages: (project: string) => void) =>
      updateSwiftPin({ ...f.input, resolvePackages });
    expect(() => update(() => { throw new Error("resolver failed"); })).toThrow("resolver failed");
    expect(() => update(project => writeFileSync(join(project, lock), lockText(latest, "e"))))
      .toThrow("different Morpheus version or commit");
    expect(() => update(project => writeFileSync(join(project, lock), lockText(latest, "c", "2.0.0"))))
      .toThrow("unrelated package pin");
    expect(() => update(project => writeFileSync(join(project, lock), lockText(latest, "c", "2.0.0", "morpheus"))))
      .toThrow("duplicate package identity");
    expect(() => update(project => writeFileSync(join(project, lock), '{}')))
      .toThrow("SwiftPM version 2 or 3");
    f.assertOriginal();
  });

  it("refuses linked project and lock files before writing a scratch result", () => {
    const f = fixture();
    const paths = ["project.pbxproj", lock];
    for (const file of paths) {
      const path = join(f.input.project, file);
      const content = readFileSync(path, "utf8");
      const outside = join(f.root, "dependency-file");
      writeFileSync(outside, content);
      rmSync(path);
      symlinkSync(outside, path);
      const resolvePackages = vi.fn();
      expect(() => updateSwiftPin({ ...f.input, resolvePackages })).toThrow("must use regular paths");
      expect(resolvePackages).not.toHaveBeenCalled();
      expect(readFileSync(outside, "utf8")).toBe(content);
      rmSync(path);
      writeFileSync(path, content);
    }
  });

  it("preserves both files if another stable tag appears during resolution", () => {
    const f = fixture();
    const remote = vi.fn(() => `${tags}\n${tag("0.1.11", "e")}`).mockReturnValueOnce(tags);
    expect(() => updateSwiftPin({ ...f.input, remote, resolvePackages(project) {
      writeFileSync(join(project, lock), lockText(latest, "c"));
    } })).toThrow("tag changed during resolution");
    f.assertOriginal();
  });
});

describe("the task-start and PR review commands", () => {
  it("skips automatic writes when the profile or switch is absent or off", () => {
    const f = fixture();
    expect(runSwiftPin(f.root, "prepare")).toBe(0);
    f.policy();
    expect(runSwiftPin(f.root, "prepare")).toBe(0);
    f.policy(false);
    expect(runSwiftPin(f.root, "prepare")).toBe(0);
    expect(execFileSync).not.toHaveBeenCalled();
    f.assertOriginal();
  });

  it.each([
    ["prepare", true],
    ["update", false],
  ] as const)("updates with %s (startup switch %s)", (mode, enabled) => {
    const f = fixture();
    f.policy(enabled);
    vi.mocked(execFileSync).mockImplementation((file, args) => {
      if (file === "xcrun") {
        expect(args).toContain("App");
        writeFileSync(join(args![args!.indexOf("-project") + 1]!, lock), lockText(latest, "c"));
        return Buffer.alloc(0);
      }
      return args?.includes("ls-remote") ? tags : "";
    });
    expect(runSwiftPin(f.root, mode)).toBe(0);
    expect(checkSwiftPin(f.input).pin.version).toBe(latest);
  });

  it("rejects a profile whose project directory links out of the checkout", () => {
    const f = fixture();
    const outside = fixture();
    f.policy(true);
    rmSync(f.input.project, { recursive: true });
    symlinkSync(outside.input.project, f.input.project, "dir");
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(runSwiftPin(f.root, "prepare")).toBe(0);
    expect(errors).toHaveBeenCalledWith(expect.stringContaining("must use regular paths"));
    expect(execFileSync).not.toHaveBeenCalled();
    outside.assertOriginal();
  });

  it("leaves the claim usable when preparation fails and gives CI a same-PR repair instruction", () => {
    const f = fixture();
    f.policy(true);
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    const warnings = vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.mocked(execFileSync).mockImplementation((_file, args) => args?.includes("ls-remote") ? tags : "dirty");
    expect(runSwiftPin(f.root, "prepare")).toBe(0);
    expect(errors).toHaveBeenCalledWith(expect.stringContaining("clean claimed worktree"));
    f.assertOriginal();
    expect(runSwiftPin(f.root, "check")).toBe(0);
    expect(warnings).toHaveBeenCalledWith(expect.stringContaining("Newer stable tag v0.1.10"));
    f.write(latest, lockText(pinned, "a"));
    expect(runSwiftPin(f.root, "check")).toBe(1);
    expect(errors).toHaveBeenCalledWith(expect.stringContaining("authorized to update the Morpheus package during review"));
  });
});

describe("up to next major Morpheus requirements", () => {
  function ranged() {
    const { input } = fixture();
    const path = join(input.project, "project.pbxproj");
    const text = projectText(pinned).replace("exactVersion", "upToNextMajorVersion").replace("version =", "minimumVersion =");
    writeFileSync(path, text);
    input.remote = () => [tags, tag("0.9.0", "e"), tag("1.0.0", "f")].join("\n");
    return { input, path, text };
  }

  it("resolves the newest minor without moving the project floor or crossing a major", () => {
    const { input, path, text } = ranged();
    const seen: string[] = [];
    updateSwiftPin({ ...input, resolvePackages(project) {
      seen.push(readFileSync(join(project, "project.pbxproj"), "utf8"));
      writeFileSync(join(project, lock), lockText("0.9.0", "e"));
    } });
    expect(seen).toEqual([text.replace(pinned, "0.9.0"), text]);
    expect(readFileSync(path, "utf8")).toBe(text);
    expect(checkSwiftPin(input).pin.version).toBe("0.9.0");
  });

  it("keeps local workspace dependencies visible to both resolutions", () => {
    const { input, path, text } = ranged();
    const project = join(dirname(input.project), "apps/ios/App.xcodeproj");
    mkdirSync(dirname(join(project, lock)), { recursive: true });
    const local = "../../packages/LocalKit";
    mkdirSync(join(dirname(project), local), { recursive: true });
    writeFileSync(join(dirname(project), local, "Package.swift"), "fixture");
    writeFileSync(join(project, "project.pbxproj"), text + `relativePath = ${local};`);
    writeFileSync(join(project, lock), lockText(pinned, "a"));
    updateSwiftPin({ ...input, project, resolvePackages(copy) {
      expect(readFileSync(join(dirname(copy), local, "Package.swift"), "utf8")).toBe("fixture");
      writeFileSync(join(copy, lock), lockText("0.9.0", "e"));
    } });
    expect(readFileSync(path, "utf8")).toBe(text);
    expect(readFileSync(join(dirname(project), local, "Package.swift"), "utf8")).toBe("fixture");
  });

  it.each(["0.1.0", "1.0.0"])("rejects out-of-range lock %s before tag lookup", version => {
    const { input } = ranged();
    writeFileSync(join(input.project, lock), lockText(version, "f"));
    expect(() => checkSwiftPin(input)).toThrow("requires 0.1.1");
  });
});

it("fails review on a stale secondary project and tells the author how to repair it", () => {
  const f = fixture();
  f.write(latest, lockText(latest, "c"));
  f.policy(true);
  const mini = join(f.root, "Mini.xcodeproj");
  mkdirSync(dirname(join(mini, lock)), { recursive: true });
  writeFileSync(join(mini, "project.pbxproj"), projectText(pinned).replace(/\s+/g, " ")
    .replace("exactVersion", "upToNextMajorVersion").replace("version =", "minimumVersion ="));
  writeFileSync(join(mini, lock), lockText(pinned, "a"));
  const path = join(f.root, ".morpheus/swift-pin.json");
  writeFileSync(path, JSON.stringify({ ...JSON.parse(readFileSync(path, "utf8")),
    additionalProjects: [{ project: "Mini.xcodeproj", scheme: "Mini" }] }));
  vi.mocked(execFileSync).mockReturnValue(tags);
  const errors = vi.spyOn(console, "error").mockImplementation(() => {});
  expect(runSwiftPin(f.root, "check")).toBe(1);
  expect(errors).toHaveBeenCalledWith(expect.stringContaining("Mini.xcodeproj pins 0.1.1"));
  expect(errors).toHaveBeenCalledWith(expect.stringContaining("morpheus ios swift-pin update"));
  writeFileSync(join(mini, lock), lockText(latest, "c"));
  expect(runSwiftPin(f.root, "check")).toBe(0);
});
