import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { evidenceSchema, PinEvidence, Submission } from "../src/qa/evidence.js";

const id = "7cb7c780-4c47-4000-8000-000000000001";
const capturedAt = "2027-01-01T12:00:05.000Z";
const sections = Object.fromEntries(["state", "target", "timeline", "configuration", "diagnostics", "device", "screenshot"]
  .map(key => [key, { status: "unavailable", reason: "no-collector" }]));
const frame = { capturedAt: "2027-01-01T12:00:00.000Z", state: {}, reason: "offscreen" };
const pin = { schemaVersion: 1, id, screen: "Home", capturedAt, sections, frames: [frame] };

test("portable contract matches the published JSON Schema", () => {
  expect(JSON.parse(readFileSync("packages/swift/ScreenQA/evidence.schema.json", "utf8"))).toEqual(evidenceSchema());
});

test("history includes the fifth second and excludes stale, future, out-of-order or ambiguous samples", () => {
  expect(PinEvidence.parse(pin)).toEqual(pin);
  for (const frames of [
    [{ ...frame, capturedAt: "2027-01-01T11:59:59.999Z" }],
    [{ ...frame, capturedAt: "2027-01-01T12:00:05.001Z" }],
    [{ ...frame, capturedAt }, frame], Array(6).fill(frame), [{ ...frame, jpegBase64: "abcd" }],
  ]) expect(PinEvidence.safeParse({ ...pin, frames }).success).toBe(false);
  expect(PinEvidence.safeParse({ ...pin, sections: {} }).success).toBe(false);
});

test("submission requires distinct finalized comments", () => {
  const submission = { schemaVersion: 1, id, reference: "QA-7CB7C780-4C47", uid: "tester",
    submittedAt: capturedAt, platform: "macos", commentIds: ["a", "b"] };
  expect(Submission.parse(submission)).toEqual(submission);
  for (const commentIds of [[], ["a", "a"]]) expect(Submission.safeParse({ ...submission, commentIds }).success).toBe(false);
});
