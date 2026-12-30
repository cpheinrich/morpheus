import { batch as batchSchema } from "../src/twin/store.js";
import { afterEach, expect, it, vi } from "vitest";
import { runCurator } from "../src/twin/curator.js";

const { open, read, commit } = vi.hoisted(() => ({
  open: vi.fn(),
  read: vi.fn(),
  commit: vi.fn(),
}));
vi.mock("@google-cloud/firestore", () => ({
  Firestore: class {
    constructor() {
      open();
    }
    doc = commit;
    terminate = vi.fn();
  },
}));
vi.mock("../src/twin/binding.js", () => ({
  binding: () => ({ curator: true, projectId: "owner-project" }),
}));
vi.mock("node:fs/promises", () => ({
  readFile: read,
  writeFile: vi.fn(),
  mkdir: vi.fn(),
  unlink: vi.fn(),
  lstat: () => ({
    uid: process.getuid?.(),
    mode: 0o700,
    isDirectory: () => true,
  }),
}));
afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
  vi.restoreAllMocks();
});
it("rejects emulator destinations before opening Firestore", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.stubEnv("FIRESTORE_EMULATOR_HOST", "localhost:8080");
  for (const action of ["prepare", "apply"])
    expect(await runCurator([action])).toBe(1);
  expect(open).not.toHaveBeenCalled();
});
it("cannot apply one project's review to another project with the same revision", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.stubEnv("FIRESTORE_EMULATOR_HOST", "");
  const batch = {
    revision: 7,
    since: null,
    through: "2026-01-01T00:00:00.000Z",
    missed: [],
    reviewed: 0,
    questions: [],
    changes: [],
  };
  expect(batchSchema.parse(batch)).toEqual(batch);
  read
    .mockResolvedValueOnce(JSON.stringify(batch))
    .mockResolvedValueOnce(
      JSON.stringify({ batch, projectId: "other-project" }),
    );
  expect(await runCurator(["apply"])).toBe(1);
  expect(open).toHaveBeenCalledOnce();
  expect(read).toHaveBeenCalledTimes(2);
  expect(commit).not.toHaveBeenCalled();
});
