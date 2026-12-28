import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { checkLocalReview, committedConfig, git, MISSING_CONTEXT_READ, MISSING_LABEL, parseReviewRecord, REVIEW_FLOOR_RULE, reviewRequired, trivialDiff, type LocalReviewRecord } from "../src/review/local.js";
import { checkPr, formatFindings } from "../src/check/pr.js";
import { pr as checkPrCommand } from "../src/cli/check.js";
import { prepareReview, validateReview } from "../src/cli/review.js";
import { AUTHOR_CONTEXT_SLOT } from "../src/review/packet.js";
import { authorRecordProblem } from "../src/gh-manager/verify.js";

let root: string;
let base: string;
let reviewed: string;
const path = ".agent/worklog/2026-09-10-task.md";
const TICKET_ID = "MO-26-09-22-08.00.00";
const ticketBody = (id = TICKET_ID) => `---
id: ${id}
title: "Fix deferred finding"
status: backlog
created: 2026-09-22
updated: 2026-09-22
---
`;
function commit() {
  git(root, ["add", "."]);
  git(root, ["commit", "-qm", "fixture", "--allow-empty"]);
  return git(root, ["rev-parse", "HEAD"]);
}
function record(): LocalReviewRecord {
  return { version: 1, base, reviewed, covered: reviewed, authorSession: "0b1c2d3e-4f50-4a6b-8c7d-9e0f1a2b3c4d", reviewerSession: "a1b2c3d4e5f6a7b8c", risk: "normal", elapsedMinutes: 3, outcome: "complete", summary: "Independent review found no actionable defects.", contextRead: [".agent/decisions.md"], findings: [] };
}
function save(r: LocalReviewRecord) {
  writeFileSync(join(root, path), `${r.summary}\n\n\`\`\`morpheus-review\n${JSON.stringify(r)}\n\`\`\`\n`);
  return commit();
}
function check(head: string, body = `review-record: ${path}`, labels = ["agent-reviewed"]) {
  return checkLocalReview({ root, body, labels, head, base });
}
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "local-review-"));
  execFileSync("git", ["init", "-q", root]);
  git(root, ["config", "user.name", "Test"]); git(root, ["config", "user.email", "test@example.com"]);
  mkdirSync(join(root, ".agent/worklog"), { recursive: true });
  writeFileSync(join(root, "morpheus.json"), '{}');
  writeFileSync(join(root, "code.ts"), 'export const answer = 1;'); base = commit();
  writeFileSync(join(root, "code.ts"), 'export const answer = 2;'); reviewed = commit();
});
// Git can leave a late object after directory traversal. Node 22 rmSync retries only rmdir
// without rescanning children; async rm retries traversal and Vitest awaits its promise.
afterEach(() => rm(root, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 }));

describe("independent review lifecycle", () => {
  function legacyRecord(count = 1): LocalReviewRecord {
    const original = { id: "OLD-1", severity: "substantive" as const, description: "Missing authorization guard", paths: ["code.ts"] };
    const r: LocalReviewRecord = {
      ...record(), version: 2, elapsedMinutes: 1,
      timing: { source: "clock", durationMs: 60000, evidence: "Measured fresh independent review from start to finish." },
      legacyHistory: {
        archive: { commit: reviewed, path: ".agent/worklog/legacy-history.json" },
        reason: "The original runner transcript is unavailable; retain its archived incomplete verdict.",
        turns: Array.from({ length: count }, (_, index) => ({
          outcome: "incomplete" as const, reviewerSession: null, elapsedMinutes: null, timing: null,
          evidence: "Archived PR comment retains the verdict and finding; original timing and session were not recorded.",
          summary: "Review ended before the original finding was verified.",
          findings: index === 0 ? [original] : [],
        })),
        handoff: ["OLD-1"],
      },
      findings: [{ ...original, legacyTurn: 1, disposition: "fixed", response: "Fresh reviewer inspected the integrated change and verified the guard." }],
    };
    const { archive, ...history } = r.legacyHistory!;
    writeFileSync(join(root, archive.path), JSON.stringify(history));
    archive.commit = commit();
    r.reviewed = r.covered = archive.commit;
    return r;
  }
  it("recovers an incomplete legacy review with unknown provenance and fresh measured whole-change clearance", () => {
    const r = legacyRecord();
    const head = save(r);
    expect(check(head)).toEqual([]);
    const restored = parseReviewRecord(readFileSync(join(root, path), "utf8"));
    expect(restored.legacyHistory!.turns[0]).toEqual(r.legacyHistory!.turns[0]);
    expect(restored.findings[0]?.severity).toBe("substantive");
  });
  it.each(["remove", "severity", "turn", "description", "paths", "handoff"] as const)("rejects a legacy migration that changes %s", change => {
    const r = legacyRecord();
    if (change === "remove") r.findings = [];
    if (change === "severity") r.findings[0]!.severity = "minor";
    if (change === "turn") r.findings[0]!.legacyTurn = 2;
    if (change === "description") r.findings[0]!.description = "A rewritten historical finding";
    if (change === "paths") r.findings[0]!.paths = ["other.ts"];
    if (change === "handoff") r.legacyHistory!.handoff = [];
    expect(check(save(r))[0]?.message).toContain("legacy");
  });
  it("counts historical turns at the automatic limit and requires authorization for the fresh ninth turn", () => {
    expect(check(save(legacyRecord(7)))).toEqual([]);
    const ninth = legacyRecord(8);
    expect(check(save(ninth))[0]?.message).toContain("turn 9");
    ninth.humanAuthorization = { approvedBy: "maintainer", approvedAt: "2026-12-21T12:00:00Z", reason: "Explicit authorization of the ninth review turn for this fixture." };
    expect(check(save(ninth))).toEqual([]);
    ninth.followUp = {
      reviewerSession: ninth.reviewerSession, commit: ninth.reviewed, outcome: "cleared", elapsedMinutes: 1,
      timing: ninth.timing, summary: "Checked a late correction after recovery clearance.", scopeReason: "A new correction required another ordinary review turn.",
    };
    expect(check(save(ninth))[0]?.message).toContain("turn 10");
  });
  it("does not use archival findings to clear newly raised substantive findings", () => {
    const r = legacyRecord();
    r.findings.push({ id: "NEW-1", severity: "substantive", description: "New missing boundary guard", paths: ["code.ts"], disposition: "fixed", response: "Author fixed the newly raised issue." });
    expect(check(save(r))[0]?.message).toContain("follow-up");
  });
  it("requires a scope reason after recovery clearance while permitting incomplete recovery continuation", () => {
    const r = legacyRecord();
    r.followUp = {
      reviewerSession: r.reviewerSession, commit: r.covered, outcome: "cleared", elapsedMinutes: 1,
      timing: r.timing, summary: "Verified the next review turn on the integrated change.",
    };
    expect(check(save(r))[0]?.message).toContain("explicit scope reason");
    r.followUp.scopeReason = "Reopened the cleared recovery for a late correction.";
    expect(check(save(r))).toEqual([]);
    delete r.followUp.scopeReason;
    r.initialOutcome = "incomplete";
    expect(check(save(r))).toEqual([]);
  });
  it("still requires independent measured review and resolution of historical substantive findings", () => {
    const noTiming = legacyRecord(); delete noTiming.timing;
    expect(check(save(noTiming))[0]?.message).toContain("measured timing");
    const self = legacyRecord(); self.reviewerSession = self.authorSession;
    expect(check(save(self))[0]?.message).toContain("independent");
    const incomplete = legacyRecord(); incomplete.outcome = "incomplete";
    expect(check(save(incomplete))[0]?.message).toContain("incomplete");
    const deferred = legacyRecord(); deferred.findings[0]!.disposition = "deferred"; deferred.findings[0]!.roadmap = TICKET_ID;
    expect(check(save(deferred))[0]?.message).toContain("cannot be deferred");
  });
  it("rejects borrowed historical clearance, invented legacy markers and altered measured timing", () => {
    const cleared = legacyRecord(); cleared.legacyHistory!.turns[0]!.outcome = "cleared";
    expect(check(save(cleared))[0]?.message).toContain("archive");
    const marker = legacyRecord(); delete marker.legacyHistory;
    expect(check(save(marker))[0]?.message).toContain("legacyTurn requires");
    const known = legacyRecord(); known.legacyHistory!.turns[0]!.reviewerSession = known.reviewerSession;
    expect(check(save(known))[0]?.message).toContain("archive");
    const timing = legacyRecord(); timing.legacyHistory!.turns[0]!.timing = timing.timing!;
    expect(check(save(timing))[0]?.message).toContain("archive");
  });
  it("rejects dropping a historical turn or dropping both copies of a finding after archival", () => {
    const turns = legacyRecord(8); turns.legacyHistory!.turns.pop();
    expect(check(save(turns))[0]?.message).toContain("committed archive");
    const findings = legacyRecord(); findings.findings = []; findings.legacyHistory!.turns[0]!.findings = []; findings.legacyHistory!.handoff = [];
    expect(check(save(findings))[0]?.message).toContain("committed archive");
  });
  it("requires recovery clearance of the integrated head and invalidates later source edits", () => {
    const r = legacyRecord();
    writeFileSync(join(root, "code.ts"), "export const answer = 3;");
    r.covered = commit();
    expect(check(save(r))[0]?.message).toContain("integrated covered commit");
    r.reviewed = r.covered;
    expect(check(save(r))).toEqual([]);
    writeFileSync(join(root, "code.ts"), "unreviewed code after recovery");
    expect(check(commit())[0]?.message).toContain("invalidate");
  });
  it("defaults on and refuses malformed configuration", () => {
    expect(reviewRequired({})).toBe(true);
    expect(reviewRequired({ review: { visualEvidence: {}, required: false } })).toBe(false);
    expect(() => reviewRequired({ review: { required: "false" } })).toThrow();
    expect(() => reviewRequired(null)).toThrow();
  });
  it("accepts a clean review followed only by its worklog commit", () => expect(check(save(record()))).toEqual([]));
  it("requires both a visible record pointer and the label", () => {
    const head = save(record());
    expect(check(head, `<!-- review-record: ${path} -->`)[0]?.rule).toBe("agent-review");
    expect(check(head, `review-record: ${path}`, [])).toHaveLength(1);
    expect(check(head, `review-record: ../../secret.md`)).toHaveLength(1);
  });
  it.each(["complete", "incomplete"] as const)("reports the missing label without inferring that a %s record is unfinished", outcome => {
    const head = save({ ...record(), outcome });
    expect(check(head, `review-record: ${path}`, [])).toEqual([{
      level: "error",
      rule: "agent-review",
      message: "agent-reviewed label is not applied, so the PR is not marked merge-ready. Review record validation was not run. Apply the label once independent review covers the current head; leave it absent while a correction or follow-up is pending. While review is under way, keep the PR a draft (gh pr ready --undo): conventions then wait, unreported, until it is labelled or marked ready.",
    }]);
  });
  it.each(["incomplete", "blocked"] as const)("refuses %s review", outcome => {
    expect(check(save({ ...record(), outcome }))[0]?.message).toContain(outcome);
  });
  it("refuses self-review and nonexistent commits", () => {
    expect(check(save({ ...record(), reviewerSession: "0b1c2d3e-4f50-4a6b-8c7d-9e0f1a2b3c4d" }))[0]?.message).toContain("independent");
    expect(check(save({ ...record(), reviewed: "a".repeat(40) }))).toHaveLength(1);
  });
  it("invalidates new code after completion", () => {
    save(record()); writeFileSync(join(root, "code.ts"), "unreviewed change");
    expect(check(commit())[0]?.message).toContain("invalidate");
  });
  it("permits author-only minor fixes but rejects unrelated files", () => {
    writeFileSync(join(root, "code.ts"), "minor fix"); const covered = commit();
    const r = { ...record(), covered, findings: [{ id: "F01", severity: "minor" as const, description: "Missing helpful error context", paths: ["code.ts"], disposition: "fixed" as const, response: "Added the missing context" }] };
    expect(check(save(r))).toEqual([]);
    writeFileSync(join(root, "other.ts"), "unrelated"); r.covered = commit();
    expect(check(save(r))[0]?.message).toContain("exceed");
  });
  it("requires a follow-up turn to clear substantive fixes, by the original reviewer or a recorded fresh one", () => {
    const r = record(); r.findings = [{ id: "F01", severity: "substantive", description: "Missing authorization guard", paths: ["code.ts"], disposition: "fixed", response: "Added the authorization guard" }];
    expect(check(save(r))[0]?.message).toContain("follow-up");
    r.followUp = { reviewerSession: "b2c3d4e5f6a7b8c9d", commit: reviewed, outcome: "cleared", elapsedMinutes: 2, summary: "Verified the authorization guard" };
    expect(check(save(r))[0]?.message).toContain("fresh reviewer session; record handoff");
    r.followUp.handoff = { reason: "The original reviewer session timed out and cannot be resumed.", findings: ["F01"] };
    expect(check(save(r))).toEqual([]);
    delete r.followUp.handoff;
    r.followUp.reviewerSession = r.reviewerSession;
    expect(check(save(r))).toEqual([]);
    r.followUp.outcome = "blocked";
    expect(check(save(r))).toHaveLength(1);
  });
  it("keeps incidental pre-existing defects nonblocking once tracked", () => {
    mkdirSync(join(root, "hq/product/roadmap"), { recursive: true });
    writeFileSync(join(root, "hq/product/roadmap/MO-26-09-22-08.00.00-fix-other.md"), ticketBody()); reviewed = commit();
    const r = record(); r.findings = [{ id: "F01", severity: "incidental", description: "Unrelated pre-existing defect", paths: ["other.ts"], disposition: "deferred", response: "Recorded for a separate follow-up ticket", roadmap: "MO-26-09-22-08.00.00" }];
    expect(check(save(r))).toEqual([]);
  });
  it("bounds budgets and permits only a recorded initial extension", () => {
    const r = { ...record(), risk: "small" as const, elapsedMinutes: 11 };
    expect(check(save(r))[0]?.message).toContain("budget");
    expect(check(save({ ...r, extensionReason: "Unexpectedly risky caller discovered" }))).toEqual([]);
    expect(check(save({ ...r, elapsedMinutes: 15, extensionReason: "Unexpectedly risky caller discovered" }))).toEqual([]);
    expect(check(save({ ...r, elapsedMinutes: 15.1, extensionReason: "Unexpectedly risky caller discovered" }))).toHaveLength(1);
  });
  it("refuses missing summary, duplicate records and malformed JSON", () => {
    for (const text of ['```morpheus-review\n{}\n```', '```morpheus-review\nnot json\n```', `${record().summary}\n`]) {
      writeFileSync(join(root, path), text); expect(check(commit())).toHaveLength(1);
    }
  });
  it("requires existing independent review when the proposed manifest opts out", () => {
    writeFileSync(join(root, "morpheus.json"), '{"review":{"required":false}}');
    reviewed = commit();
    expect(check(reviewed, "", [])).toEqual([{ level: "error", rule: "agent-review", message: MISSING_LABEL }]);
    expect(check(save(record()))).toEqual([]);
  });

  it("takes the tracked base when a same-named tag points to a proposed opt-out", () => {
    git(root, ["update-ref", "refs/remotes/origin/main", base]);
    writeFileSync(join(root, "morpheus.json"), '{"review":{"required":false}}');
    const head = commit();
    git(root, ["tag", "origin/main", head]);
    base = "origin/main";
    expect(check(head, "", [])).toEqual([{ level: "error", rule: "agent-review", message: MISSING_LABEL }]);
  });

  it("refuses a fully qualified tag masquerading as a missing remote-tracking ref", () => {
    writeFileSync(join(root, "morpheus.json"), '{"review":{"required":false}}');
    const head = commit();
    git(root, ["tag", "refs/remotes/origin/main", head]);
    base = "origin/main";
    expect(check(head, "", [])).toEqual([{
      level: "error", rule: "agent-review", message: "commit origin/main is not in this checkout. Fetch the trusted target branch and re-run.",
    }]);
  });

  it("reports an established opt-out until a proposed opt-in lands", () => {
    writeFileSync(join(root, "morpheus.json"), '{"review":{"required":false}}');
    base = commit();
    writeFileSync(join(root, "morpheus.json"), '{"review":{"required":true}}');
    const head = commit();
    expect(check(head, "", [])).toEqual([{
      level: "waived",
      rule: "agent-review",
      message: "independent review disabled by project review.required=false",
    }]);
    expect(authorRecordProblem(root, "", head, base)).toContain("no author record was validated");
  });
  it("wires missing evidence into PR conventions while preserving records-only work", async () => {
    const ctx = { body: "## Test plan\nRan tests", branch: "inbox-2026-09-10", changedFiles: ["code.ts"], productDir: join(root, "hq/product") };
    expect((await checkPr(ctx)).some(f => f.rule === "agent-review" && f.level === "error")).toBe(true);
    expect((await checkPr({ ...ctx, changedFiles: [path] })).some(f => f.rule === "agent-review")).toBe(false);
  });
});

describe("measured review timing", () => {
  const timing = (durationMs: number) => ({ source: "runner" as const, durationMs, evidence: "Runner invocation result total_duration_ms for this reviewer turn." });
  const measured = (durationMs = 312615): LocalReviewRecord => ({ ...record(), version: 2, elapsedMinutes: durationMs / 60000, timing: timing(durationMs) });

  it("emits a version2 template and assigns measurement to the author in the actual review packet", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    try {
      expect(await prepareReview(join(root, "hq/product"), root, base)).toBe(0);
      const output = log.mock.calls.map(args => args.join(" ")).join("\n");
      expect(output).toContain(`Trusted target commit for governing instructions: ${base}`);
      const template = JSON.parse(output.match(/```morpheus-review\n([\s\S]*?)\n```/)![1]!);
      expect(template.version).toBe(2);
      expect(template.timing).toEqual({ source: "runner", durationMs: 0, evidence: "Replace with this turn's runner result reference and measured duration." });
      expect(template.outcome).toBe("incomplete");
      expect(output).toContain("The author measures each turn from runner duration metadata");
      expect(output).toContain("Do not estimate\nelapsed time from workload");
      expect(output).toContain("Zero is a placeholder, not a measurement");
      expect(output).toContain("Find concrete defects and unneeded complexity");
      expect(output).toContain("Orient before you read the diff, using the live Morpheus Context MCP");
      expect(output).toContain("Context read, the\nrepository-relative record paths you read while orienting");
      expect(template.contextRead).toEqual(["Replace with the record paths the reviewer reported reading"]);
      expect(output).toContain("Suggested context (read with read_project_record before the diff):");
      expect(output).toContain(AUTHOR_CONTEXT_SLOT);
      expect(output).toContain("Read the PR description too, and its Test plan above all");
      expect(output).toContain("never the limit of your review");
      expect(output).toContain("Author evidence: paste the PR intent, actual Test plan results and any required visual evidence");
      expect(output).toContain("Check the live PR with `gh pr view --json title,body`");
      expect(output).toContain("mechanism that the requirements do not need is substantive; a local simplification is minor");
      expect(output).not.toContain("risk class; elapsed minutes;");
    } finally { log.mockRestore(); }
  });

  it("warns, without refusing, when a record names no records the reviewer read", () => {
    const { contextRead: _read, ...bare } = record();
    expect(check(save(bare))).toEqual([{ level: "warning", rule: "review-context", message: MISSING_CONTEXT_READ }]);
    expect(check(save(record()))).toEqual([]);
    // An empty list (no record governed the change) is the same report as an absent one.
    expect(check(save({ ...record(), contextRead: [] }))).toEqual([{ level: "warning", rule: "review-context", message: MISSING_CONTEXT_READ }]);
    expect(check(save({ ...record(), contextRead: ["/etc/passwd"] }))[0]?.level).toBe("error");
  });
  it("accepts the measured duration from issue281 instead of the reviewer's 40-minute estimate", () => {
    expect(check(save(measured()))).toEqual([]);
    expect(check(save({ ...measured(), elapsedMinutes: 40 }))[0]?.message).toContain("elapsedMinutes must equal timing.durationMs / 60000");
  });
  it("requires timing evidence on every version2 turn, including the legacy followUp field", () => {
    expect(check(save({ ...record(), version: 2 }))[0]?.message).toContain("version 2 requires measured timing");
    const r = measured();
    const turn = { reviewerSession: r.reviewerSession, commit: reviewed, outcome: "cleared" as const, elapsedMinutes: 140701 / 60000, scopeReason: "Late correction from focused regression test", summary: "Verified the correction and its regression evidence." };
    expect(check(save({ ...r, followUp: turn }))[0]?.message).toContain("version 2 requires measured timing");
    expect(check(save({ ...r, followUps: [{ ...turn, timing: timing(140701) }] }))).toEqual([]);
    expect(check(save({ ...r, followUp: { ...turn, timing: timing(140701), elapsedMinutes: 16 } }))[0]?.message).toContain("elapsedMinutes must equal");
  });
  it("keeps historical version1 records valid and validates any timing they carry", () => {
    expect(check(save(record()))).toEqual([]);
    expect(check(save({ ...measured(), version: 1 }))).toEqual([]);
    expect(check(save({ ...measured(), version: 1, elapsedMinutes: 3 }))[0]?.message).toContain("elapsedMinutes must equal");
  });
  it("preserves measured budget and floor boundaries without rounding", () => {
    expect(check(save(measured(30000)))).toEqual([]);
    expect(check(save(measured(48176)))).toEqual([]);
    expect(check(save(measured(29999)))[0]?.message).toContain("under 30 seconds");
    expect(check(save(measured(900000)))).toEqual([]);
    expect(check(save(measured(900001)))[0]?.message).toContain("exceeded its budget");
    const r = measured();
    const turn = (durationMs: number) => ({ reviewerSession: r.reviewerSession, commit: reviewed, outcome: "cleared" as const, elapsedMinutes: durationMs / 60000, timing: timing(durationMs), scopeReason: "Late correction from focused regression test", summary: "Verified the correction and its regression evidence." });
    expect(check(save({ ...r, followUps: [turn(450000)] }))).toEqual([]);
    expect(check(save({ ...r, followUps: [turn(450001)] }))[0]?.message).toContain("follow-up exceeded its budget");
  });
  it("accepts actual clock evidence but rejects unsupported sources and invalid measurements", () => {
    const r = measured();
    expect(check(save({ ...r, timing: { ...r.timing!, source: "clock", evidence: "Clock start 09:00:00.000Z; end 09:05:12.615Z, same invocation." } }))).toEqual([]);
    for (const t of [{ ...timing(312615), source: "estimate" }, timing(-1), timing(1.5), { ...timing(312615), evidence: "" }]) {
      expect(check(save({ ...r, timing: t } as LocalReviewRecord))[0]?.level).toBe("error");
    }
  });
});

describe("visible evidence and trunk integration", () => {
  it("refuses a review paragraph hidden in a comment or code fence", () => {
    const r = record();
    for (const summary of [`<!-- ${r.summary} -->`, `\`\`\`text\n${r.summary}\n\`\`\``]) {
      writeFileSync(join(root, path), `${summary}\n\n\`\`\`morpheus-review\n${JSON.stringify(r)}\n\`\`\`\n`);
      expect(check(commit())[0]?.message).toContain("visible paragraph");
    }
  });
  it("accepts a summary that names code, because inline code renders", () => {
    // Before visibleText, any summary with a backticked path could never match its own paragraph.
    const r = { ...record(), summary: "Reviewed `src/review/local.ts` and found no actionable defects." };
    expect(check(save(r))).toEqual([]);
    // Still refused when the only copy is hidden.
    for (const hidden of [`<!-- ${r.summary} -->`, `\`\`\`text\n${r.summary}\n\`\`\``, `~~~text\n${r.summary}\n~~~`]) {
      writeFileSync(join(root, path), `${hidden}\n\n\`\`\`morpheus-review\n${JSON.stringify(r)}\n\`\`\`\n`);
      expect(check(commit())[0]?.message).toContain("visible paragraph");
    }
  });
  it("keeps a review valid across a trunk merge and still checks a moved base", () => {
    git(root, ["checkout", "-qb", "new-trunk", base]);
    writeFileSync(join(root, "trunk.ts"), "new trunk code"); const newBase = commit();
    git(root, ["checkout", "--detach", reviewed]);
    git(root, ["merge", "--no-ff", "-m", "integrate trunk", newBase]); const covered = git(root, ["rev-parse", "HEAD"]);
    const r = { ...record(), covered };
    const verify = () => checkLocalReview({ root, body: `review-record: ${path}`, labels: ["agent-reviewed"], head: save(r), base: newBase });
    expect(verify()).toEqual([]);
    const followUp = { reviewerSession: r.reviewerSession, commit: covered, base: newBase, outcome: "cleared" as const, elapsedMinutes: 2, summary: "Reviewed the integration and affected paths" };
    Object.assign(r, { followUp });
    expect(verify()[0]?.message).toContain("scope reason");
    Object.assign(followUp, { scopeReason: "Explicitly include required trunk integration in the one follow-up" });
    expect(verify()).toEqual([]);
    followUp.base = reviewed; // Not trunk history at all, even though it is an ancestor of covered.
    expect(verify()[0]?.message).toContain("precede the PR's merge base");
  });
});

describe("merging trunk after coverage", () => {
  const substantive = { id: "F01", severity: "substantive" as const, description: "Missing authorization check", paths: ["code.ts"], disposition: "fixed" as const, response: "Implemented and verified the check" };
  /** A cleared two-turn review, then trunk moves; returns the new trunk tip and a verifier against it. */
  function cleared(trunkFile = "trunk.ts") {
    const r = { ...record(), findings: [substantive], followUp: { reviewerSession: "a1b2c3d4e5f6a7b8c", commit: reviewed, outcome: "cleared" as const, elapsedMinutes: 2, summary: "The original reviewer cleared the fix." } };
    const feature = save(r);
    git(root, ["checkout", "--detach", base]);
    writeFileSync(join(root, trunkFile), "export const trunk = true;"); const newBase = commit();
    git(root, ["checkout", "--detach", feature]);
    const verify = () => checkLocalReview({ root, body: `review-record: ${path}`, labels: ["agent-reviewed"], head: save(r), base: newBase });
    return { r, newBase, verify };
  }
  it("accepts an exact merge of trunk code with no record entry and no new turn", () => {
    const { r, newBase, verify } = cleared();
    git(root, ["merge", "--no-ff", "-m", "integrate trunk", newBase]);
    const original = [r.base, r.reviewed, r.covered, r.followUp!.commit];
    expect(verify()).toEqual([]);
    expect([r.base, r.reviewed, r.covered, r.followUp!.commit]).toEqual(original);
    writeFileSync(join(root, "later.ts"), "export const later = true;"); git(root, ["checkout", "-qb", "later-trunk", newBase]);
    const laterBase = commit(); git(root, ["checkout", "-q", "-"]);
    git(root, ["merge", "--no-ff", "-m", "integrate later trunk", laterBase]);
    expect(checkLocalReview({ root, body: `review-record: ${path}`, labels: ["agent-reviewed"], head: save(r), base: laterBase })).toEqual([]);
  });
  it("requires a named entry for a hand-resolved conflict and then accepts it", () => {
    const { r, newBase, verify } = cleared("code.ts");
    expect(() => git(root, ["merge", "--no-ff", "-m", "conflicting integration", newBase])).toThrow();
    writeFileSync(join(root, "code.ts"), "export const answer = 2; export const trunk = true;");
    git(root, ["add", "code.ts"]); git(root, ["commit", "-qm", "resolve"]);
    const merge = git(root, ["rev-parse", "HEAD"]);
    expect(verify()[0]?.message).toContain("hand-resolved trunk merge");
    r.trunkIntegrations = [{ commit: merge, reason: "Resolved the answer constant against trunk's new export; both sides kept." }];
    expect(verify()).toEqual([]);
  });
  it("treats an edit hidden inside a merge commit as hand-resolved", () => {
    const { r, newBase, verify } = cleared();
    git(root, ["merge", "--no-ff", "-m", "integrate trunk", newBase]);
    writeFileSync(join(root, "code.ts"), "export const answer = 3;");
    git(root, ["add", "code.ts"]); git(root, ["commit", "-q", "--amend", "--no-edit"]);
    const merge = git(root, ["rev-parse", "HEAD"]);
    expect(verify()[0]?.message).toContain("hand-resolved trunk merge");
    r.trunkIntegrations = [{ commit: merge, reason: "Adjusted the constant while resolving the merge." }];
    expect(verify()).toEqual([]);
  });
  it("refuses a merge that brings in anything but trunk", () => {
    const { r, verify } = cleared();
    git(root, ["checkout", "-qb", "side", base]);
    writeFileSync(join(root, "side.ts"), "export const side = true;"); const side = commit();
    git(root, ["checkout", "-q", "-"]);
    git(root, ["merge", "--no-ff", "-m", "integrate a side branch", side]);
    expect(verify()[0]?.message).toContain("trunk only");
    r.trunkIntegrations = [{ commit: git(root, ["rev-parse", "HEAD"]), reason: "Naming it does not make a side branch into trunk." }];
    expect(verify()[0]?.message).toContain("trunk only");
  });
  it("refuses an octopus merge even when every parent is trunk", () => {
    const { newBase, verify } = cleared();
    git(root, ["checkout", "-qb", "other-trunk", base]);
    writeFileSync(join(root, "other.ts"), "export const other = true;"); const otherBase = commit();
    git(root, ["checkout", "-q", "-"]);
    git(root, ["merge", "--no-ff", "-m", "octopus", newBase, otherBase]);
    expect(verify()[0]?.message).toContain("only two-parent");
  });
  it("refuses an entry that names a commit which is not a merge after review", () => {
    const { r, verify } = cleared();
    r.trunkIntegrations = [{ commit: reviewed, reason: "The reviewed commit itself is not an integration." }];
    expect(verify()[0]?.message).toContain("not a trunk merge");
  });
  it("still invalidates a plain code commit after the merge", () => {
    const { newBase, verify } = cleared();
    git(root, ["merge", "--no-ff", "-m", "integrate trunk", newBase]);
    writeFileSync(join(root, "code.ts"), "unreviewed code"); commit();
    expect(verify()[0]?.message).toContain("invalidate");
  });
  it("accepts a merge between reviewed and covered when only minor fixes surround it", () => {
    git(root, ["checkout", "--detach", base]);
    writeFileSync(join(root, "trunk.ts"), "export const trunk = true;"); const newBase = commit();
    git(root, ["checkout", "--detach", reviewed]);
    git(root, ["merge", "--no-ff", "-m", "integrate trunk", newBase]);
    writeFileSync(join(root, "code.ts"), "minor fix"); const covered = commit();
    const r = { ...record(), covered, findings: [{ id: "F01", severity: "minor" as const, description: "Missing helpful error context", paths: ["code.ts"], disposition: "fixed" as const, response: "Added the missing context" }] };
    const verify = () => checkLocalReview({ root, body: `review-record: ${path}`, labels: ["agent-reviewed"], head: save(r), base: newBase });
    expect(verify()).toEqual([]);
    writeFileSync(join(root, "other.ts"), "unrelated"); r.covered = commit();
    expect(verify()[0]?.message).toContain("exceed");
  });
  it("still parses a record carrying the retired documentationIntegrations field", () => {
    const { r, newBase, verify } = cleared();
    git(root, ["merge", "--no-ff", "-m", "integrate trunk", newBase]);
    r.documentationIntegrations = [{ base: newBase, commit: git(root, ["rev-parse", "HEAD"]), reason: "Written under the documentation-only rule of 2026-09-16.", sources: [{ commit: newBase, reviewRecord: ".agent/worklog/2026-09-10-docs.md" }] }];
    expect(verify()).toEqual([]);
  });
});

describe("turn sequence", () => {
  const substantive = { id: "F01", severity: "substantive" as const, description: "Missing authorization guard", paths: ["code.ts"], disposition: "fixed" as const, response: "Added the authorization guard" };
  function turn(commit: string, outcome: "cleared" | "incomplete" | "blocked", elapsedMinutes = 2) {
    return { reviewerSession: "a1b2c3d4e5f6a7b8c", commit, outcome, elapsedMinutes, summary: `Follow-up returned ${outcome} after inspecting the fix.` };
  }
  it("treats followUps of one as the legacy followUp", () => {
    const r = { ...record(), findings: [substantive], followUps: [turn(reviewed, "cleared")] };
    expect(check(save(r))).toEqual([]);
    expect(check(save({ ...r, followUp: turn(reviewed, "cleared") }))[0]?.message).toContain("not both");
  });
  it("follows a blocked or an incomplete turn freely, and a cleared one only as a late correction", () => {
    writeFileSync(join(root, "code.ts"), "first fix"); const first = commit();
    writeFileSync(join(root, "code.ts"), "second fix"); const covered = commit();
    const r = { ...record(), covered, findings: [substantive], followUps: [turn(first, "blocked"), turn(covered, "cleared")] };
    expect(check(save(r))).toEqual([]);
    expect(check(save({ ...r, followUps: [turn(first, "cleared"), turn(covered, "cleared")] }))[0]?.message).toContain("a turn after a cleared turn is a late correction");
    // An incomplete turn is followed with no human authorization at all.
    expect(check(save({ ...r, followUps: [turn(first, "incomplete"), turn(covered, "cleared")] }))).toEqual([]);
    expect(check(save({ ...r, followUps: [turn(first, "blocked"), turn(covered, "blocked")] }))[0]?.message).toContain("final follow-up must clear");
  });
  it("holds every follow-up to the follow-up ceiling at its boundary", () => {
    writeFileSync(join(root, "code.ts"), "first fix"); const first = commit();
    writeFileSync(join(root, "code.ts"), "second fix"); const covered = commit();
    const r = { ...record(), covered, findings: [substantive], followUps: [turn(first, "blocked", 7.5), turn(covered, "cleared", 7.5)] };
    expect(check(save(r))).toEqual([]);
    expect(check(save({ ...r, followUps: [turn(first, "blocked", 7.5), turn(covered, "cleared", 7.6)] }))[0]?.message).toContain("follow-up exceeded its budget");
    expect(check(save({ ...r, followUps: [turn(first, "blocked", 7.6), turn(covered, "cleared", 7.5)] }))[0]?.message).toContain("follow-up exceeded its budget");
  });
  it("keeps the turns in commit order", () => {
    writeFileSync(join(root, "code.ts"), "first fix"); const first = commit();
    writeFileSync(join(root, "code.ts"), "second fix"); const second = commit();
    const r = { ...record(), covered: second, findings: [substantive], followUps: [turn(second, "blocked"), turn(second, "cleared")] };
    expect(check(save(r))).toEqual([]);
    git(root, ["checkout", "-qb", "side", first]);
    writeFileSync(join(root, "code.ts"), "side fix"); const side = commit();
    git(root, ["checkout", "-q", "-"]);
    expect(check(save({ ...r, followUps: [turn(side, "blocked"), turn(second, "cleared")] }))[0]?.message).toContain("commit order");
  });
  it("carries a base moved by the second turn through the third", () => {
    git(root, ["checkout", "-qb", "new-trunk", base]);
    writeFileSync(join(root, "trunk.ts"), "new trunk code"); const newBase = commit();
    git(root, ["checkout", "--detach", reviewed]);
    git(root, ["merge", "--no-ff", "-m", "integrate trunk", newBase]); const integrated = git(root, ["rev-parse", "HEAD"]);
    writeFileSync(join(root, "code.ts"), "second fix"); const covered = commit();
    const second = { ...turn(integrated, "blocked"), base: newBase, scopeReason: "Explicitly include required trunk integration in this follow-up" };
    const r = { ...record(), covered, findings: [substantive], followUps: [second, turn(covered, "cleared")] };
    const verify = (rec: LocalReviewRecord) => checkLocalReview({ root, body: `review-record: ${path}`, labels: ["agent-reviewed"], head: save(rec), base: newBase });
    expect(verify(r)).toEqual([]);
    expect(verify({ ...r, followUps: [{ ...second, scopeReason: undefined }, turn(covered, "cleared")] })[0]?.message).toContain("scope reason");
    // A later turn may only move the base forward, never back to the original.
    expect(verify({ ...r, followUps: [second, { ...turn(covered, "cleared"), base, scopeReason: "Attempt to rewind the base to the original trunk" }] })[0]?.message).toContain("move forward");
  });
});

describe("late corrections after clearance", () => {
  const substantive = { id: "F01", severity: "substantive" as const, description: "Missing authorization guard", paths: ["code.ts"], disposition: "fixed" as const, response: "Added the authorization guard" };
  const minor = { id: "F01", severity: "minor" as const, description: "Missing helpful error context", paths: ["code.ts"], disposition: "fixed" as const, response: "Added the missing context" };
  const scopeReason = "Late CI correction: two legacy UI tests assumed the old layout";
  function turn(commit: string, outcome: "cleared" | "incomplete" | "blocked", elapsedMinutes = 2) {
    return { reviewerSession: "a1b2c3d4e5f6a7b8c", commit, outcome, elapsedMinutes, summary: `Follow-up returned ${outcome} after inspecting the fix.` };
  }
  it("lets the first follow-up after a clean initial review clear a late correction, only with a scope reason", () => {
    save(record());
    writeFileSync(join(root, "code.ts"), "late CI correction"); const corrected = commit();
    expect(check(corrected)[0]?.message).toContain("invalidate");
    const r = { ...record(), covered: corrected, followUps: [{ ...turn(corrected, "cleared"), scopeReason }] };
    expect(check(save(r))).toEqual([]);
    expect(check(save({ ...r, followUps: [turn(corrected, "cleared")] }))[0]?.message).toContain("needs an explicit scope reason");
    expect(check(save({ ...r, followUps: [{ ...turn(corrected, "cleared", 7.6), scopeReason }] }))[0]?.message).toContain("follow-up exceeded its budget");
    expect(check(save({ ...r, followUps: [{ ...turn(corrected, "blocked"), scopeReason }] }))[0]?.message).toContain("final follow-up must clear");
  });
  it("serves a minor-only initial review the same way", () => {
    writeFileSync(join(root, "code.ts"), "minor fix"); const minorFix = commit();
    expect(check(save({ ...record(), covered: minorFix, findings: [minor] }))).toEqual([]);
    writeFileSync(join(root, "code.ts"), "late CI correction"); const corrected = commit();
    const r = { ...record(), covered: corrected, findings: [minor], followUps: [{ ...turn(corrected, "cleared"), scopeReason }] };
    expect(check(save(r))).toEqual([]);
    expect(check(save({ ...r, followUps: [turn(corrected, "cleared")] }))[0]?.message).toContain("needs an explicit scope reason");
  });
  it("spends the last turn on a correction after a cleared fix follow-up", () => {
    writeFileSync(join(root, "code.ts"), "first fix"); const first = commit();
    writeFileSync(join(root, "code.ts"), "late CI correction"); const corrected = commit();
    const r = { ...record(), covered: corrected, findings: [substantive], followUps: [turn(first, "cleared"), { ...turn(corrected, "cleared"), scopeReason }] };
    expect(check(save(r))).toEqual([]);
    expect(check(save({ ...r, followUps: [turn(first, "cleared"), turn(corrected, "cleared")] }))[0]?.message).toContain("a turn after a cleared turn is a late correction");
    // The scope reason belongs on the turn that spends the slot, not the one that cleared before it.
    expect(check(save({ ...r, followUps: [{ ...turn(first, "cleared"), scopeReason }, turn(corrected, "cleared")] }))[0]?.message).toContain("a turn after a cleared turn is a late correction");
    // Without the correction turn, the correction commit is exactly the uncovered code the rule refuses.
    expect(check(save({ ...r, covered: first, followUps: [turn(first, "cleared")] }))[0]?.message).toContain("invalidate");
  });
  it("continues after an incomplete turn without anyone's approval", () => {
    writeFileSync(join(root, "code.ts"), "first fix"); const first = commit();
    writeFileSync(join(root, "code.ts"), "late CI correction"); const corrected = commit();
    const r = { ...record(), covered: corrected, findings: [substantive], followUps: [turn(first, "incomplete"), { ...turn(corrected, "cleared"), scopeReason }] };
    expect(check(save(r))).toEqual([]);
  });
  it("spends multiple ordinary turns on late corrections after clearance", () => {
    writeFileSync(join(root, "code.ts"), "first fix"); const first = commit();
    writeFileSync(join(root, "code.ts"), "second fix"); const second = commit();
    writeFileSync(join(root, "code.ts"), "late CI correction"); const corrected = commit();
    const followUps = [turn(first, "blocked"), turn(second, "cleared"), { ...turn(corrected, "cleared"), scopeReason }, { ...turn(corrected, "cleared"), scopeReason }];
    const r = { ...record(), covered: corrected, findings: [substantive], followUps };
    expect(check(save(r))).toEqual([]);
  });
  it("keeps a named hand-resolved trunk merge valid once a correction turn moves covered past it", () => {
    save(record());
    git(root, ["checkout", "-qb", "new-trunk", base]);
    writeFileSync(join(root, "code.ts"), "export const answer = 1; export const trunk = true;"); const newBase = commit();
    git(root, ["checkout", "-q", "-"]);
    expect(() => git(root, ["merge", "--no-ff", "-m", "conflicting integration", newBase])).toThrow();
    writeFileSync(join(root, "code.ts"), "export const answer = 2; export const trunk = true;");
    git(root, ["add", "code.ts"]); git(root, ["commit", "-qm", "resolve"]); const merge = git(root, ["rev-parse", "HEAD"]);
    const r = { ...record(), trunkIntegrations: [{ commit: merge, reason: "Resolved the answer constant against trunk's new export; both sides kept." }] };
    const verify = (rec: LocalReviewRecord) => checkLocalReview({ root, body: `review-record: ${path}`, labels: ["agent-reviewed"], head: save(rec), base: newBase });
    expect(verify(r)).toEqual([]);
    writeFileSync(join(root, "code.ts"), "late CI correction"); const corrected = commit();
    expect(verify({ ...r, covered: corrected, followUps: [{ ...turn(corrected, "cleared"), scopeReason }] })).toEqual([]);
    // Naming a plain commit in that range is still stray: only trunk merges are integrations.
    expect(verify({ ...r, covered: corrected, followUps: [{ ...turn(corrected, "cleared"), scopeReason }], trunkIntegrations: [{ commit: corrected, reason: "The correction commit is not a trunk merge." }] })[0]?.message).toContain("not a trunk merge");
  });
  it("still invalidates a code commit after a cleared correction", () => {
    writeFileSync(join(root, "code.ts"), "late CI correction"); const corrected = commit();
    const r = { ...record(), covered: corrected, followUps: [{ ...turn(corrected, "cleared"), scopeReason }] };
    expect(check(save(r))).toEqual([]);
    writeFileSync(join(root, "code.ts"), "another unreviewed change");
    expect(check(commit())[0]?.message).toContain("invalidate");
  });
});

describe("review evidence floors and shapes", () => {
  it("refuses an author-chosen reviewer label and accepts runner-issued ids", () => {
    for (const label of ["reviewer-mo-26-09-18-b", "7f3a9c2e", "claude-fable-review-7k2q"]) {
      expect(check(save({ ...record(), reviewerSession: label }))[0]?.message).toContain("runner-issued");
    }
    for (const id of ["/root/task_review", "/root/author/review", "a1b2c3d4e5f6a7b8c", "claude-code-subagent/a5f6df64ce8403def", "codex:0b1c2d3e-4f50-4a6b-8c7d-9e0f1a2b3c4e", "0B1C2D3E-4F50-4A6B-8C7D-9E0F1A2B3C4E"]) {
      expect(check(save({ ...record(), reviewerSession: id }))).toEqual([]);
    }
  });
  it("refuses a reviewer session that already reviewed another task in this repository", () => {
    writeFileSync(join(root, ".agent/worklog/2026-09-09-earlier.md"), `Earlier review.\n\n\`\`\`morpheus-review\n${JSON.stringify({ ...record(), summary: "Earlier review." })}\n\`\`\`\n`);
    reviewed = commit();
    expect(check(save(record()))[0]?.message).toContain("already appears in .agent/worklog/2026-09-09-earlier.md");
    // A provider prefix or a change of case does not make a reused session fresh.
    expect(check(save({ ...record(), reviewerSession: "claude-code-subagent/a1b2c3d4e5f6a7b8c" }))[0]?.message).toContain("already appears");
    expect(check(save({ ...record(), reviewerSession: "A1B2C3D4E5F6A7B8C" }))[0]?.message).toContain("already appears");
    expect(check(save({ ...record(), reviewerSession: "c3d4e5f6a7b8c9d0e" }))).toEqual([]);
  });
  it.each([1, 2] as const)("accepts OpenCode initial and follow-up identities in version %s", version => {
    const timing = { source: "clock" as const, durationMs: 180000, evidence: "Measured independent review from start to finish." };
    const r: LocalReviewRecord = {
      ...record(), version, timing,
      authorSession: "ses_d5f246513ffecBikRIrp5tKOmX",
      reviewerSession: "ses_d5f265768ffes0Khbo4m3Dk2ai",
      followUp: {
        reviewerSession: "opencode:ses_d5f265768ffes0Khbo4m3Dk2ai", commit: reviewed,
        scopeReason: "Late correction verified by the original reviewer", outcome: "cleared",
        elapsedMinutes: 3, timing, summary: "Verified the correction and focused tests.",
      },
    };
    expect(check(save(r))).toEqual([]);
  });
  it("rejects malformed OpenCode reviewer IDs at the issued-format boundaries", () => {
    for (const id of [
      "ses_d5f265768ffes0Khbo4m3Dk2a", "ses_d5f265768ffes0Khbo4m3Dk2aiX",
      "ses_g5f265768ffes0Khbo4m3Dk2ai", "ses_d5f265768ffes0Khbo4m3Dk2a_",
      "SES_d5f265768ffes0Khbo4m3Dk2ai", "ses_review_session_label",
    ]) {
      expect(check(save({ ...record(), reviewerSession: id }))[0]?.message, id).toContain("runner-issued");
    }
  });
  it("rejects prefixed OpenCode self-review in initial and follow-up turns", () => {
    const authorSession = "ses_d5f246513ffecBikRIrp5tKOmX";
    expect(check(save({ ...record(), authorSession, reviewerSession: `opencode/${authorSession}` }))[0]?.message).toContain("independent");
    const r: LocalReviewRecord = { ...record(), authorSession, reviewerSession: "ses_d5f265768ffes0Khbo4m3Dk2ai" };
    r.followUp = {
      reviewerSession: `opencode:${authorSession}`, commit: reviewed, outcome: "cleared", elapsedMinutes: 2,
      scopeReason: "Late correction after the first review", summary: "Verified the correction and focused tests.",
      handoff: { reason: "Original reviewer session is no longer available.", findings: [] },
    };
    expect(check(save(r))[0]?.message).toContain("independent");
  });
  it("keeps differently cased OpenCode suffixes independent and requires their handoff", () => {
    const authorSession = "ses_d5f265768ffes0Khbo4m3Dk2ai";
    const reviewerSession = "ses_d5f265768ffeS0Khbo4m3Dk2ai";
    expect(check(save({ ...record(), authorSession, reviewerSession }))).toEqual([]);
    const r: LocalReviewRecord = { ...record(), reviewerSession: authorSession };
    r.followUp = {
      reviewerSession, commit: reviewed, outcome: "cleared", elapsedMinutes: 2,
      scopeReason: "Late correction after the first review", summary: "Verified the correction and focused tests.",
    };
    expect(check(save(r))[0]?.message).toContain("fresh reviewer session; record handoff");
    r.followUp.handoff = { reason: "Original reviewer session is no longer available.", findings: [] };
    expect(check(save(r))).toEqual([]);
  });
  it("rejects reused OpenCode IDs but preserves case when searching historical records", () => {
    const reviewerSession = "ses_d5f265768ffes0Khbo4m3Dk2ai";
    writeFileSync(join(root, ".agent/worklog/earlier.md"), `Earlier review.\n\n\`\`\`morpheus-review\n${JSON.stringify({ ...record(), reviewerSession: `opencode:${reviewerSession}` })}\n\`\`\`\n`);
    reviewed = commit();
    for (const session of [reviewerSession, `opencode/${reviewerSession}`]) {
      expect(check(save({ ...record(), reviewerSession: session }))[0]?.message).toContain("already appears");
    }
    expect(check(save({ ...record(), reviewerSession: "ses_d5f265768ffeS0Khbo4m3Dk2ai" }))).toEqual([]);
  });
  it("scopes task-path reuse to the exact OpenCode parent ID", () => {
    const authorSession = "ses_d5f265768ffes0Khbo4m3Dk2ai";
    const previous = { ...record(), authorSession, reviewerSession: "/root/review" };
    writeFileSync(join(root, ".agent/worklog/earlier.md"), `\`\`\`morpheus-review\n${JSON.stringify(previous)}\n\`\`\`\n`);
    reviewed = commit();
    expect(check(save({ ...record(), authorSession: `opencode:${authorSession}`, reviewerSession: "/root/review" }))[0]?.message).toContain("already appears");
    expect(check(save({ ...record(), authorSession: "ses_d5f265768ffeS0Khbo4m3Dk2ai", reviewerSession: "/root/review" }))).toEqual([]);
  });
  it("requires a globally scoped parent session for task paths and rejects malformed paths", () => {
    expect(check(save({ ...record(), reviewerSession: "/root/review", authorSession: "author-label" }))[0]?.message).toContain("parent session");
    for (const id of ["/root", "/root/../review", "/root/review/", "/root//review", "/root/review-name", "codex:/root/review"]) {
      expect(check(save({ ...record(), reviewerSession: id }))[0]?.message).toContain("runner-issued");
    }
  });
  it("scopes task-path reuse to the parent session with exact structured path matching", () => {
    const previous = { ...record(), reviewerSession: "/root/review" };
    writeFileSync(join(root, ".agent/worklog/earlier.md"), `Example /root/other.\n\n\`\`\`morpheus-review\n${JSON.stringify(previous)}\n\`\`\`\n`);
    reviewed = commit();
    expect(check(save({ ...record(), reviewerSession: "/root/review" }))[0]?.message).toContain("already appears");
    expect(check(save({ ...record(), reviewerSession: "/root/review", authorSession: `codex:${previous.authorSession.toUpperCase()}` }))[0]?.message).toContain("already appears");
    expect(check(save({ ...record(), reviewerSession: "/root/review", authorSession: "1b1c2d3e-4f50-4a6b-8c7d-9e0f1a2b3c4d" }))).toEqual([]);
    expect(check(save({ ...record(), reviewerSession: "/root/other" }))).toEqual([]);
    expect(check(save({ ...record(), reviewerSession: "/root/review_extra" }))).toEqual([]);
  });
  it.each(["authorSession", "reviewerSession"] as const)("normalizes whitespace in historical %s before checking task reuse", field => {
    const previous = { ...record(), reviewerSession: "/root/review" };
    previous[field] = `  ${previous[field]}  `;
    writeFileSync(join(root, ".agent/worklog/earlier.md"), `Earlier review.\n\n\`\`\`morpheus-review\n${JSON.stringify(previous)}\n\`\`\`\n`);
    reviewed = commit();
    expect(check(save({ ...record(), reviewerSession: "/root/review" }))[0]?.message).toContain("already appears");
  });
  it("rejects prefixed self review and preserves task-path follow-up identity", () => {
    expect(check(save({ ...record(), reviewerSession: `codex:${record().authorSession.toUpperCase()}` }))[0]?.message).toContain("independent");
    const r: LocalReviewRecord = { ...record(), reviewerSession: "/root/review" };
    r.followUp = { reviewerSession: "/root/review", commit: reviewed, scopeReason: "Late correction verified by original reviewer", outcome: "cleared", elapsedMinutes: 2, summary: "Verified the correction and focused tests." };
    expect(check(save(r))).toEqual([]);
    // A different task path is a fresh reviewer: allowed, but only with its handoff recorded.
    r.followUp.reviewerSession = "/root/other";
    expect(check(save(r))[0]?.message).toContain("fresh reviewer session; record handoff");
    r.followUp.handoff = { reason: "The /root/review session was lost when the runner restarted.", findings: [] };
    expect(check(save(r))).toEqual([]);
    // Replacement never extends to the author reviewing their own change.
    r.followUp.reviewerSession = `codex:${record().authorSession}`;
    expect(check(save(r))[0]?.message).toContain("independent");
  });
  it("floors the initial review at 30 seconds for normal and high risk only", () => {
    expect(check(save({ ...record(), elapsedMinutes: 0.49 }))[0]?.message).toContain("under 30 seconds");
    expect(check(save({ ...record(), elapsedMinutes: 0.5 }))).toEqual([]);
    expect(check(save({ ...record(), risk: "high", elapsedMinutes: 0.4 }))[0]?.message).toContain("under 30 seconds");
    expect(check(save({ ...record(), risk: "small", elapsedMinutes: 0.4 }))).toEqual([]);
  });
  it("gives small risk a ten-minute ceiling and a five-minute follow-up ceiling", () => {
    expect(check(save({ ...record(), risk: "small", elapsedMinutes: 10 }))).toEqual([]);
    expect(check(save({ ...record(), risk: "small", elapsedMinutes: 10.1 }))[0]?.message).toContain("budget");
    const turn = (elapsedMinutes: number) => ({ reviewerSession: "a1b2c3d4e5f6a7b8c", commit: reviewed, outcome: "cleared" as const, elapsedMinutes, scopeReason: "Late CI correction: one legacy test assumed the old layout", summary: "Cleared the correction after inspecting the fix." });
    expect(check(save({ ...record(), risk: "small", followUps: [turn(5)] }))).toEqual([]);
    expect(check(save({ ...record(), risk: "small", followUps: [turn(5.1)] }))[0]?.message).toContain("follow-up exceeded");
  });
});

describe("tracked deferrals", () => {
  const incidental = { id: "F01", severity: "incidental" as const, description: "Cron job has no year and fires every anniversary", paths: ["ops/cron.yaml"], disposition: "deferred" as const, response: "Cannot bite before the next anniversary; tracked." };
  it("requires a roadmap item for a deferred or open finding and checks it exists", () => {
    expect(check(save({ ...record(), findings: [incidental] }))[0]?.message).toContain("without a roadmap item");
    expect(check(save({ ...record(), findings: [{ ...incidental, disposition: "open" }] }))[0]?.message).toContain("without a roadmap item");
    expect(check(save({ ...record(), findings: [{ ...incidental, roadmap: "MO-26-09-22-08.00.00" }] }))[0]?.message).toContain("no such roadmap item");
    mkdirSync(join(root, "hq/product/roadmap"), { recursive: true });
    writeFileSync(join(root, "hq/product/roadmap/MO-26-09-22-08.00.00-fix-cron-year.md"), ticketBody());
    reviewed = commit();
    expect(check(save({ ...record(), findings: [{ ...incidental, roadmap: "MO-26-09-22-08.00.00" }] }))).toEqual([]);
    expect(check(save({ ...record(), findings: [{ ...incidental, disposition: "open", roadmap: "MO-26-09-22-08.00.00" }] }))).toEqual([]);
    expect(check(save({ ...record(), findings: [{ ...incidental, roadmap: "not-an-id" }] }))).toHaveLength(1);
  });
  it("allows a new deferred ticket after a cleared follow-up without admitting other edits", () => {
    const ticket = "hq/product/roadmap/MO-26-09-22-08.00.00-fix-cron-year.md";
    writeFileSync(join(root, "code.ts"), "reviewed late correction");
    const followUp = commit();
    mkdirSync(join(root, "hq/product/roadmap"), { recursive: true });
    writeFileSync(join(root, ticket), ticketBody());
    const r: LocalReviewRecord = {
      ...record(),
      covered: commit(),
      findings: [{ ...incidental, roadmap: "MO-26-09-22-08.00.00" }],
      followUps: [{
        reviewerSession: "a1b2c3d4e5f6a7b8c", commit: followUp, outcome: "cleared",
        elapsedMinutes: 2, summary: "Cleared the corrected source.", scopeReason: "Reviewed a late source correction.",
      }],
    };
    expect(check(save(r))).toEqual([]);
    writeFileSync(join(root, "code.ts"), "unreviewed source");
    expect(check(save({ ...r, covered: commit() }))[0]?.message).toContain("exceed the reviewer's recorded conditions");
  });

  it("does not allow editing a deferred ticket already present at follow-up clearance", () => {
    const ticket = "hq/product/roadmap/MO-26-09-22-08.00.00-fix-cron-year.md";
    mkdirSync(join(root, "hq/product/roadmap"), { recursive: true });
    writeFileSync(join(root, ticket), ticketBody());
    const followUp = commit();
    writeFileSync(join(root, ticket), `${ticketBody()}\nUnreviewed change to the existing item.`);
    const r: LocalReviewRecord = {
      ...record(),
      covered: commit(),
      findings: [{ ...incidental, roadmap: "MO-26-09-22-08.00.00" }],
      followUps: [{
        reviewerSession: "a1b2c3d4e5f6a7b8c", commit: followUp, outcome: "cleared",
        elapsedMinutes: 2, summary: "Cleared the original ticket.", scopeReason: "Reviewed the initial ticket filing.",
      }],
    };
    expect(check(save(r))[0]?.message).toContain("the final follow-up must clear the covered commit");
  });
  it("rejects a second path for a deferral ID already present at clearance", () => {
    const dir = join(root, "hq/product/roadmap");
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "MO-26-09-22-08.00.00-z-original.md"), ticketBody());
    const followUp = commit();
    writeFileSync(join(dir, "MO-26-09-22-08.00.00-a-duplicate.md"), ticketBody());
    const r: LocalReviewRecord = {
      ...record(),
      covered: commit(),
      findings: [{ ...incidental, roadmap: "MO-26-09-22-08.00.00" }],
      followUps: [{
        reviewerSession: "a1b2c3d4e5f6a7b8c", commit: followUp, outcome: "cleared",
        elapsedMinutes: 2, summary: "Cleared the original ticket.", scopeReason: "Reviewed the initial ticket filing.",
      }],
    };
    expect(check(save(r))[0]?.message).toContain("the final follow-up must clear the covered commit");
  });
  it("does not ask a fixed finding for a roadmap item", () => {
    expect(check(save({ ...record(), findings: [{ ...incidental, disposition: "fixed", response: "Added the year field to the schedule." }] }))).toEqual([]);
  });
});

describe("conditional clearance", () => {
  const condition = { paths: ["code.ts"], evidence: "pnpm vitest run tests/code.test.ts must pass with the guard in place" };
  const substantive = { id: "TE-7", severity: "substantive" as const, description: "Two call sites on the operator path still bypass the guard", paths: ["code.ts"], disposition: "fixed" as const, response: "Routed both call sites through the guard." };
  const met: LocalReviewRecord["findings"][number] = { ...substantive, condition, conditionMet: "Ran the named vitest file at the covered commit: 12 passed." };
  it("lets a conditionally cleared substantive finding merge without a follow-up, within the condition's paths", () => {
    writeFileSync(join(root, "code.ts"), "guarded operator path"); const covered = commit();
    const r: LocalReviewRecord = { ...record(), covered, findings: [{ ...substantive, condition }] };
    expect(check(save(r))[0]?.message).toContain("record conditionMet");
    r.findings = [met];
    expect(check(save(r))).toEqual([]);
    writeFileSync(join(root, "other.ts"), "an edit the condition did not cover"); r.covered = commit();
    expect(check(save(r))[0]?.message).toContain("exceed the minor finding paths and reviewer conditions");
  });
  it("still requires a follow-up when any substantive finding is unconditional or disputed", () => {
    const findings: LocalReviewRecord["findings"] = [met, { ...substantive, id: "TE-8" }];
    expect(check(save({ ...record(), findings }))[0]?.message).toContain("require a follow-up");
    expect(check(save({ ...record(), findings: [{ ...substantive, condition, disposition: "disputed", response: "The operator path is unreachable in production." }] }))[0]?.message).toContain("require a follow-up");
  });
  it("refuses conditionMet that has no reviewer condition behind it", () => {
    expect(check(save({ ...record(), findings: [{ ...substantive, conditionMet: "Ran the tests; all passed." }] }))[0]?.message).toContain("without a reviewer condition");
  });
  it("lets a conditional follow-up clearance cover a later fix, but only within its paths", () => {
    const turn = { reviewerSession: "a1b2c3d4e5f6a7b8c", commit: reviewed, outcome: "cleared" as const, elapsedMinutes: 2, summary: "Cleared on condition that TE-7 is fixed within code.ts." };
    writeFileSync(join(root, "code.ts"), "guarded operator path"); const covered = commit();
    const r = { ...record(), covered, findings: [met], followUps: [turn] };
    expect(check(save(r))).toEqual([]);
    expect(check(save({ ...r, findings: [{ ...substantive, id: "TE-9" }] }))[0]?.message).toContain("final follow-up must clear the covered commit");
    writeFileSync(join(root, "other.ts"), "outside the condition"); r.covered = commit();
    expect(check(save(r))[0]?.message).toContain("exceed the reviewer's recorded conditions");
  });

  it("allows a newly filed deferred finding ticket alongside conditioned fixes", () => {
    const ticket = "hq/product/roadmap/MO-26-09-22-08.00.00-fix-cron-year.md";
    mkdirSync(join(root, "hq/product/roadmap"), { recursive: true });
    writeFileSync(join(root, ticket), ticketBody());
    writeFileSync(join(root, "code.ts"), "guarded operator path");
    const covered = commit();
    const r: LocalReviewRecord = { ...record(), covered, findings: [
      met,
      { id: "INC-1", severity: "incidental", description: "Pre-existing cron omission", paths: ["ops/cron.yaml"], disposition: "deferred", response: "Filed a separate roadmap ticket.", roadmap: "MO-26-09-22-08.00.00" },
    ] };
    expect(check(save(r))).toEqual([]);
  });

  it("does not treat an existing roadmap edit as deferred ticket filing", () => {
    const ticket = "hq/product/roadmap/MO-26-09-22-08.00.00-fix-cron-year.md";
    mkdirSync(join(root, "hq/product/roadmap"), { recursive: true });
    writeFileSync(join(root, ticket), ticketBody());
    reviewed = commit();
    writeFileSync(join(root, ticket), `${ticketBody()}\nModified an existing roadmap item`);
    const covered = commit();
    const deferred = { id: "INC-1", severity: "incidental" as const, description: "Pre-existing cron omission", paths: ["ops/cron.yaml"], disposition: "deferred" as const, response: "Tracked by the existing ticket.", roadmap: "MO-26-09-22-08.00.00" };
    const r: LocalReviewRecord = { ...record(), covered, findings: [deferred] };
    expect(check(save(r))[0]?.message).toContain("author-only fixes exceed");
  });

  it("does not allow an unrelated new roadmap item alongside a deferred ticket", () => {
    mkdirSync(join(root, "hq/product/roadmap"), { recursive: true });
    writeFileSync(join(root, "hq/product/roadmap/MO-26-09-22-08.00.00-fix-cron-year.md"), ticketBody());
    const unrelated = "hq/product/roadmap/MO-26-09-22-09.00.00-unrelated.md";
    writeFileSync(join(root, unrelated), "Unrelated ticket");
    const covered = commit();
    const r: LocalReviewRecord = { ...record(), covered, findings: [{ id: "INC-1", severity: "incidental", description: "Pre-existing cron omission", paths: ["ops/cron.yaml"], disposition: "deferred", response: "Filed a separate roadmap ticket.", roadmap: "MO-26-09-22-08.00.00" }] };
    expect(check(save(r))[0]?.message).toContain("author-only fixes exceed");
  });

  it("does not allow edits to the static roadmap README with a deferred ticket", () => {
    mkdirSync(join(root, "hq/product/roadmap"), { recursive: true });
    writeFileSync(join(root, "hq/product/roadmap/MO-26-09-22-08.00.00-fix-cron-year.md"), ticketBody());
    writeFileSync(join(root, "hq/product/roadmap/README.md"), "Unreviewed prose");
    const covered = commit();
    const r: LocalReviewRecord = { ...record(), covered, findings: [{ id: "INC-1", severity: "incidental", description: "Pre-existing cron omission", paths: ["ops/cron.yaml"], disposition: "deferred", response: "Filed a separate roadmap ticket.", roadmap: "MO-26-09-22-08.00.00" }] };
    expect(check(save(r))[0]?.message).toContain("author-only fixes exceed");
  });

  it("rejects an ID-prefixed directory containing a nested Markdown file", () => {
    const nested = "hq/product/roadmap/MO-26-09-22-08.00.00-notes";
    mkdirSync(join(root, nested), { recursive: true });
    writeFileSync(join(root, nested, "policy.md"), ticketBody());
    const covered = commit();
    const r: LocalReviewRecord = { ...record(), covered, findings: [{ id: "INC-1", severity: "incidental", description: "Pre-existing cron omission", paths: ["ops/cron.yaml"], disposition: "deferred", response: "Filed a separate roadmap ticket.", roadmap: TICKET_ID }] };
    expect(check(save(r))[0]?.message).toContain("no such roadmap item");
  });

  it("rejects edits to a ticket introduced by a trunk merge after reviewed", () => {
    const branch = git(root, ["branch", "--show-current"]);
    const ticket = "hq/product/roadmap/MO-26-09-22-08.00.00-fix-cron-year.md";
    git(root, ["checkout", "-q", "-b", "trunk", reviewed]);
    mkdirSync(join(root, "hq/product/roadmap"), { recursive: true });
    writeFileSync(join(root, ticket), ticketBody());
    const trunk = commit();
    git(root, ["checkout", "-q", branch]);
    git(root, ["merge", "-q", "--no-ff", "-m", "Integrate trunk", "trunk"]);
    writeFileSync(join(root, ticket), `${ticketBody()}\nAuthor edit after trunk introduced the item.`);
    const covered = commit();
    const r: LocalReviewRecord = { ...record(), covered, findings: [{ id: "INC-1", severity: "incidental", description: "Pre-existing cron omission", paths: ["ops/cron.yaml"], disposition: "deferred", response: "Trunk had filed the ticket.", roadmap: TICKET_ID }] };
    const head = save(r);
    expect(checkLocalReview({ root, body: `review-record: ${path}`, labels: ["agent-reviewed"], head, base: trunk })[0]?.message).toContain("author-only fixes exceed");
  });

  it("allows the deferred ticket after a conditional follow-up and before covered", () => {
    mkdirSync(join(root, "hq/product/roadmap"), { recursive: true });
    writeFileSync(join(root, "hq/product/roadmap/MO-26-09-22-08.00.00-fix-cron-year.md"), ticketBody());
    writeFileSync(join(root, "code.ts"), "guarded operator path");
    const covered = commit();
    const r: LocalReviewRecord = { ...record(), covered, findings: [
      met,
      { id: "INC-1", severity: "incidental", description: "Pre-existing cron omission", paths: ["ops/cron.yaml"], disposition: "deferred", response: "Filed a separate roadmap ticket.", roadmap: "MO-26-09-22-08.00.00" },
    ], followUps: [{ reviewerSession: "a1b2c3d4e5f6a7b8c", commit: reviewed, outcome: "cleared", elapsedMinutes: 2, summary: "Cleared on condition that TE-7 is fixed within code.ts." }] };
    expect(check(save(r))).toEqual([]);
  });

  it("still rejects a deferred ticket added after the covered commit", () => {
    const r: LocalReviewRecord = { ...record(), findings: [{ id: "INC-1", severity: "incidental", description: "Pre-existing cron omission", paths: ["ops/cron.yaml"], disposition: "deferred", response: "Filed a separate roadmap ticket.", roadmap: "MO-26-09-22-08.00.00" }] };
    mkdirSync(join(root, "hq/product/roadmap"), { recursive: true });
    writeFileSync(join(root, "hq/product/roadmap/MO-26-09-22-08.00.00-fix-cron-year.md"), ticketBody());
    commit();
    expect(check(save(r))[0]?.message).toContain("changes after covered commit invalidate");
  });
});


describe("human-authorized turns beyond the automatic eight", () => {
  const authorization = { approvedBy: "Chris Heinrich", approvedAt: "2026-09-25T18:00:00Z", reason: "Explicitly approved one additional review for the late CI correction." };
  /** Nine turns: the initial review and eight cleared late corrections, the last one past the cap. */
  function extraTurns() {
    const r = record();
    r.followUps = Array.from({ length: 8 }, () => ({ reviewerSession: r.reviewerSession, commit: reviewed, outcome: "cleared" as const, elapsedMinutes: 2, scopeReason: "Late CI correction requires another bounded review.", summary: "Verified the correction and its focused regression test." }));
    return r;
  }
  it("accepts the eighth automatically and requires explicit authorization for the ninth", () => {
    const r = extraTurns();
    expect(check(save({ ...r, followUps: r.followUps!.slice(0, 7) }))).toEqual([]);
    expect(check(save(r))[0]?.message).toBe("review turn 9 is beyond the 8 automatic turns (the initial review counts); each ordinary turn beyond the cap needs explicit humanAuthorization");
    r.followUps![7]!.humanAuthorization = authorization;
    expect(check(save(r))).toEqual([]);
  });
  it("requires separate authorization for the tenth turn", () => {
    const r = extraTurns(); r.followUps![7]!.humanAuthorization = authorization;
    r.followUps!.push({ ...r.followUps![0]! });
    expect(check(save(r))[0]?.message).toContain("review turn 10 is beyond the 8 automatic turns");
    r.followUps![8]!.humanAuthorization = {
      ...authorization,
      approvedAt: "2026-09-25T18:15:00Z",
      reason: "Explicitly authorized the tenth ordinary review turn for this PR.",
    };
    expect(check(save(r))).toEqual([]);
  });
  it("retains final-clearance and coverage requirements, and a fresh reviewer still records its handoff", () => {
    const r = extraTurns(); r.followUps![7]!.humanAuthorization = authorization;
    r.followUps![7]!.reviewerSession = "b2c3d4e5f6a7b8c9d";
    expect(check(save(r))[0]?.message).toContain("fresh reviewer session; record handoff");
    r.followUps![7]!.handoff = { reason: "The earlier reviewer session expired before the correction landed.", findings: [] };
    expect(check(save(r))).toEqual([]);
    r.followUps![7]!.outcome = "blocked";
    expect(check(save(r))).toHaveLength(1);
    r.followUps![7]!.outcome = "cleared";
    save(r); writeFileSync(join(root, "code.ts"), "unreviewed correction");
    expect(check(commit())[0]?.message).toContain("invalidate");
  });
  it("rejects empty or malformed authorization evidence", () => {
    const r = extraTurns();
    for (const bad of [{ ...authorization, approvedBy: " " }, { ...authorization, approvedAt: "yesterday" }, { ...authorization, reason: "" }]) {
      r.followUps![7]!.humanAuthorization = bad;
      expect(check(save(r))).toHaveLength(1);
    }
  });
  it("still validates historical authorizations on the fourth and sixth turns", () => {
    const r = extraTurns(); r.followUps = r.followUps!.slice(0, 5);
    r.followUps[2]!.humanAuthorization = authorization;
    r.followUps[4]!.humanAuthorization = { ...authorization, reason: "Authorized turn six under the five-turn contract." };
    expect(check(save(r))).toEqual([]);
  });
  it.each(["2026-09-25T18:00Z", "2026-09-25T18:00+00:00"])(
    "preserves minute-precision authorization timestamp %s",
    approvedAt => {
      const r = extraTurns();
      r.followUps![7]!.humanAuthorization = { ...authorization, approvedAt };
      expect(check(save(r))).toEqual([]);
    },
  );
});

describe("one bounded automatic final verification", () => {
  function fourTurns(kind: "late-test" | "finding-fix", changedPath: string, contents: string): LocalReviewRecord {
    mkdirSync(join(root, changedPath.split("/").slice(0, -1).join("/")), { recursive: true });
    writeFileSync(join(root, changedPath), contents);
    const corrected = commit();
    const r = record();
    r.covered = corrected;
    r.followUps = [
      { reviewerSession: r.reviewerSession, commit: reviewed, outcome: "cleared", elapsedMinutes: 2, scopeReason: "Inspect the first narrow correction.", summary: "Cleared the first correction." },
      { reviewerSession: r.reviewerSession, commit: reviewed, outcome: "cleared", elapsedMinutes: 2, scopeReason: "Inspect the second narrow correction.", summary: "Cleared the second correction." },
      { reviewerSession: r.reviewerSession, commit: corrected, outcome: "cleared", elapsedMinutes: 5, scopeReason: "Verify the final narrow correction after CI.", summary: "Cleared the narrow final correction.", verification: { kind, paths: [changedPath], evidence: "Ran the focused regression and inspected the exact changed lines." } },
    ];
    return r;
  }
  it("accepts one five-minute test-only correction and refuses the next millisecond", () => {
    const r = fourTurns("late-test", "tests/guard.test.ts", "expect(guard()).toBe(false);\n");
    expect(check(save(r))).toEqual([]);
    r.followUps![2]!.elapsedMinutes = 5 + 1 / 60000;
    expect(check(save(r))[0]?.message).toContain("5-minute ceiling");
  });
  it("accepts a small fix to an existing finding path, but no new source path", () => {
    const r = fourTurns("finding-fix", "code.ts", "export const answer = 3;\n");
    r.findings = [{ id: "F01", severity: "substantive", description: "The original guard returns the wrong answer.", paths: ["code.ts"], disposition: "fixed", response: "Corrected the guard and reran its regression." }];
    expect(check(save(r))).toEqual([]);
    r.findings[0]!.paths = ["other.ts"];
    expect(check(save(r))[0]?.message).toContain("previously recorded finding path");
  });
  it("refuses implementation under late-test, excessive lines, and an attested path mismatch", () => {
    const r = fourTurns("late-test", "tests/guard.test.ts", "expect(guard()).toBe(false);\n");
    r.followUps![2]!.verification!.paths = ["code.ts"];
    expect(check(save(r))[0]?.message).toContain("test files only");
    r.followUps![2]!.verification!.paths = ["tests/guard.test.ts"];
    writeFileSync(join(root, "tests/guard.test.ts"), Array.from({ length: 81 }, (_, i) => `expect(value).toBe(${i});`).join("\n"));
    const large = commit();
    r.covered = large; r.followUps![2]!.commit = large;
    expect(check(save(r))[0]?.message).toContain("test-line");
    r.followUps![2]!.verification!.paths = ["tests/other.test.ts"];
    expect(check(save(r))[0]?.message).toContain("outside its attested scope");
  });
  it("does not classify a helper inside tests/ as a test-only correction", () => {
    const r = fourTurns("late-test", "tests/helper.ts", "export const bypass = true;\n");
    expect(check(save(r))[0]?.message).toContain("test files only");
  });
  it.each(["architecture.md", "docs/runbooks/independent-review.md", ".agent/decisions.md"])("excludes review authority prose from automatic verification: %s", changedPath => {
    const r = fourTurns("finding-fix", changedPath, "New review policy.\n");
    r.findings = [{ id: "F01", severity: "substantive", description: "The policy statement was inaccurate.", paths: [changedPath], disposition: "fixed", response: "Corrected the statement." }];
    expect(check(save(r))[0]?.message).toContain("normative policy");
  });
  it("counts as an ordinary turn, takes a handoff like any turn, and never resumes an incomplete predecessor", () => {
    const r = fourTurns("late-test", "tests/guard.test.ts", "expect(guard()).toBe(false);\n");
    const another = { reviewerSession: r.reviewerSession, commit: r.covered, outcome: "cleared" as const, elapsedMinutes: 1, scopeReason: "Another correction.", summary: "Another review." };
    r.followUps!.push(...Array.from({ length: 4 }, () => ({ ...another })));
    expect(check(save(r))).toEqual([]);
    r.followUps!.push({ ...another });
    expect(check(save(r))[0]?.message).toContain("review turn 9 is beyond the 8 automatic turns");
    r.followUps!.splice(3);
    r.followUps![2]!.reviewerSession = "b2c3d4e5f6a7b8c9d";
    expect(check(save(r))[0]?.message).toContain("fresh reviewer session; record handoff");
    r.followUps![2]!.reviewerSession = r.reviewerSession;
    r.followUps![1]!.outcome = "incomplete";
    expect(check(save(r))[0]?.message).toContain("cannot resume an incomplete");
  });
  it("does not turn finalization bookkeeping into an extra implementation review", () => {
    const r = fourTurns("late-test", "tests/guard.test.ts", "expect(guard()).toBe(false);\n");
    r.followUps![1]!.finalization = { paths: [path], evidence: "Re-read the review record.", attestation: "Only the already-cleared record was finalized." };
    expect(check(save(r))[0]?.message).toContain("nothing follows finalization automatically");
  });
  it("enforces the cumulative budget at its boundary and keeps historical authorized turns valid", () => {
    const r = fourTurns("late-test", "tests/guard.test.ts", "expect(guard()).toBe(false);\n");
    r.elapsedMinutes = 13;
    r.followUps![0]!.elapsedMinutes = 6;
    r.followUps![1]!.elapsedMinutes = 6;
    expect(check(save(r))).toEqual([]);
    r.followUps![1]!.elapsedMinutes += 0.0001;
    expect(check(save(r))[0]?.message).toContain("cumulative");
    r.elapsedMinutes = 3;
    delete r.followUps![2]!.verification;
    r.followUps![2]!.humanAuthorization = { approvedBy: "Chris Heinrich", approvedAt: "2026-10-23T17:00:00Z", reason: "Authorized one additional same-reviewer turn." };
    expect(check(save(r))).toEqual([]);
  });
});

describe("one automatic finalization-only turn", () => {
  const session = "a1b2c3d4e5f6a7b8c";
  const attestation = { evidence: "Re-read the paragraph against the cleared diff; it restates the reviewed behaviour and adds no requirement.", attestation: "Finalization only: explanatory prose for the change I already cleared. No new implementation was reviewed." };
  function finalize(paths: string[], over: Record<string, unknown> = {}) {
    return { reviewerSession: session, commit: reviewed, outcome: "cleared" as const, elapsedMinutes: 1, scopeReason: "Finalize the explanatory documentation for the already-cleared fix.", summary: "Cleared the explanatory paragraph; nothing else changed.", finalization: { paths, ...attestation }, ...over };
  }
  function docCommit(text: string) {
    mkdirSync(join(root, "docs/runbooks"), { recursive: true });
    writeFileSync(join(root, "docs/runbooks/guide.md"), text);
    return commit();
  }
  it("clears an explanatory documentation commit beyond the cap, without a human decision", () => {
    const r = record();
    r.followUps = Array.from({ length: 7 }, () => ({ reviewerSession: session, commit: reviewed, outcome: "cleared" as const, elapsedMinutes: 2, scopeReason: "Late CI correction requires another bounded review.", summary: "Verified the correction and its focused regression test." }));
    // A ninth ordinary turn needs authorization. Finalization uses its own allowance.
    expect(check(save({ ...r, followUps: [...r.followUps, { ...finalize(["docs/runbooks/guide.md"]), finalization: undefined }] }))[0]?.message).toContain("humanAuthorization");
    const covered = docCommit("Explains the behaviour that was already reviewed.");
    r.covered = covered;
    r.followUps.push(finalize(["docs/runbooks/guide.md"], { commit: covered }));
    expect(check(save(r))).toEqual([]);
  });
  function cleared(overrides: Partial<LocalReviewRecord> = {}) {
    const covered = docCommit("Explains the behaviour that was already reviewed.");
    const r: LocalReviewRecord = { ...record(), covered, followUps: [{ reviewerSession: session, commit: reviewed, outcome: "cleared" as const, elapsedMinutes: 2, scopeReason: "Initial clearance of the implementation.", summary: "Cleared the implementation and its tests." }, finalize(["docs/runbooks/guide.md"], { commit: covered })], ...overrides };
    return r;
  }
  it("allows only one finalization turn per pull request", () => {
    const r = cleared();
    r.followUps!.splice(1, 0, finalize(["docs/runbooks/guide.md"]));
    expect(check(save(r))[0]?.message).toContain("one automatic finalization-only turn");
  });
  it("caps the turn at five minutes", () => {
    const r = cleared();
    r.followUps![1]!.elapsedMinutes = 5.5;
    expect(check(save(r))[0]?.message).toContain("capped at 5 minutes");
    r.followUps![1]!.elapsedMinutes = 5;
    expect(check(save(r))).toEqual([]);
  });
  it("may be taken by a fresh reviewer, but only with its handoff recorded", () => {
    const r = cleared();
    r.followUps![1]!.reviewerSession = "b2c3d4e5f6a7b8c9d";
    expect(check(save(r))[0]?.message).toContain("fresh reviewer session; record handoff");
    r.followUps![1]!.handoff = { reason: "The reviewer that cleared the implementation could not be resumed.", findings: [] };
    expect(check(save(r))).toEqual([]);
  });
  it.each(["blocked", "incomplete"] as const)("leaves a %s finalization turn blocked rather than clearing", outcome => {
    const r = cleared();
    r.followUps![1]!.outcome = outcome;
    expect(check(save(r))[0]?.message).toContain("blocked");
  });
  it("allows continuation after finalization, historical authorization included, and still requires finalization scope", () => {
    const r = cleared();
    r.followUps!.push({ reviewerSession: session, commit: r.covered, outcome: "cleared", elapsedMinutes: 2, scopeReason: "Another look after finalization.", summary: "Verified the explicitly authorized correction after finalization.", humanAuthorization: { approvedBy: "Chris Heinrich", approvedAt: "2026-09-27T12:30:00Z", reason: "Authorized another substantive turn after the finalization turn." } });
    expect(check(save(r))).toEqual([]);
    // This correction fits within the ordinary automatic limit.
    delete r.followUps![2]!.humanAuthorization;
    expect(check(save(r))).toEqual([]);
    const bare = cleared();
    delete bare.followUps![1]!.scopeReason;
    expect(check(save(bare))[0]?.message).toContain("scopeReason");
  });
  it("lets a late correction follow an early finalization within the cap, and only with its scope reason", () => {
    const r = cleared();
    r.followUps!.shift();
    r.followUps!.push({ reviewerSession: session, commit: r.covered, outcome: "cleared", elapsedMinutes: 2, scopeReason: "Late correction after finalization.", summary: "Verified the correction." });
    expect(check(save(r))).toEqual([]);
    delete r.followUps![1]!.scopeReason;
    expect(check(save(r))[0]?.message).toContain("a turn after a cleared turn is a late correction");
  });
  it("checks the actual predecessor and historical finalization scope after authorized continuation", () => {
    const r = cleared();
    const authorization = { approvedBy: "Chris Heinrich", approvedAt: "2026-09-28T23:09:04Z", reason: "Explicitly authorized additional review rounds to complete the PR." };
    r.followUps!.push({ reviewerSession: session, commit: r.covered, outcome: "cleared", elapsedMinutes: 2, scopeReason: "Late correction after finalization.", summary: "Verified the correction.", humanAuthorization: authorization });
    r.followUps![0]!.outcome = "blocked";
    expect(check(save(r))[0]?.message).toContain("only follows a cleared turn");
    r.followUps![0]!.outcome = "cleared";
    r.followUps![1]!.finalization!.paths = ["AGENTS.md"];
    expect(check(save(r))[0]?.message).toContain("normative policy");
    r.followUps![1]!.finalization!.paths = ["docs/runbooks/guide.md"];
    writeFileSync(join(root, "code.ts"), "unreviewed code riding in finalization");
    r.covered = commit();
    r.followUps![1]!.commit = r.covered;
    r.followUps![2]!.commit = r.covered;
    expect(check(save(r))[0]?.message).toContain("may cover only the review record");
  });
  it("keeps finalization outside the count when an ordinary correction follows it", () => {
    const r = cleared();
    const turn = { reviewerSession: session, commit: r.covered, outcome: "cleared" as const, elapsedMinutes: 2, scopeReason: "Late correction after finalization.", summary: "Verified the correction." };
    // Initial, one cleared turn, finalization (uncounted), then ordinary turns three to eight.
    r.followUps!.push(...Array.from({ length: 6 }, () => ({ ...turn })));
    expect(check(save(r))).toEqual([]);
    r.followUps!.push({ ...turn });
    expect(check(save(r))[0]?.message).toContain("review turn 9 is beyond the 8 automatic turns");
    r.followUps![8]!.humanAuthorization = { approvedBy: "Chris Heinrich", approvedAt: "2026-09-28T23:09:04Z", reason: "Explicitly authorized the ninth ordinary review turn for this PR." };
    expect(check(save(r))).toEqual([]);
  });
  it("cannot resolve substantive findings by itself", () => {
    const substantive = { id: "TE-11", severity: "substantive" as const, description: "The operator path still bypasses the guard", paths: ["code.ts"], disposition: "fixed" as const, response: "Routed it through the guard." };
    const covered = docCommit("Explains the behaviour.");
    const r: LocalReviewRecord = { ...record(), covered, findings: [substantive], followUps: [finalize(["docs/runbooks/guide.md"], { commit: covered })] };
    expect(check(save(r))[0]?.message).toContain("cannot resolve substantive findings");
  });
  it("refuses normative policy paths however they are attested", () => {
    for (const path of ["AGENTS.md", "docs/nested/CLAUDE.md", "morpheus.json", ".github/workflows/ci.yml", ".ci/known-skips.json", ".morpheus/credentials.json"]) {
      const r = cleared();
      r.followUps![1]!.finalization!.paths = [path];
      const message = check(save(r))[0]?.message ?? "";
      expect(message).toContain("out of scope");
      expect(message).toContain("normative policy");
    }
  });
  it("refuses source files it merely attested, and admits a conditioned one", () => {
    const r = cleared();
    writeFileSync(join(root, "code.ts"), "an implementation change nobody reviewed");
    const covered = commit();
    r.covered = covered;
    r.followUps![1]!.commit = covered;
    r.followUps![1]!.finalization!.paths = ["code.ts", "docs/runbooks/guide.md"];
    expect(check(save(r))[0]?.message).toContain("neither a conditioned path nor explanatory documentation");
    r.findings = [{ id: "TE-12", severity: "substantive", description: "The operator path still bypasses the guard", paths: ["code.ts"], disposition: "fixed", response: "Routed it through the guard.", condition: { paths: ["code.ts"], evidence: "Run the focused guard test at the fix commit." }, conditionMet: "Ran it at the covered commit: 12 passed." }];
    expect(check(save(r))).toEqual([]);
  });
  it("checks the attestation against the diff it claims to cover", () => {
    const r = cleared();
    // Attesting documentation does not silently clear an implementation change in the same commit.
    writeFileSync(join(root, "code.ts"), "an implementation change riding along");
    const covered = docCommit("Explains the behaviour, alongside unreviewed code.");
    r.covered = covered;
    r.followUps![1]!.commit = covered;
    expect(check(save(r))[0]?.message).toContain("may cover only the review record");
  });
});

describe("what a finalization turn must not be able to clear", () => {
  const session = "a1b2c3d4e5f6a7b8c";
  const attestation = { evidence: "Re-read the paragraph against the cleared diff; it adds no requirement.", attestation: "Finalization only: explanatory prose for work already cleared." };
  const substantive = { id: "TE-20", severity: "substantive" as const, description: "The operator path still bypasses the guard", paths: ["code.ts"], disposition: "fixed" as const, response: "Routed it through the guard." };
  function docCommit(text: string) {
    mkdirSync(join(root, "docs/runbooks"), { recursive: true });
    writeFileSync(join(root, "docs/runbooks/guide.md"), text);
    return commit();
  }
  // FIN-1: the guard required only that a non-finalization turn existed, not that one cleared, so
  // the five-minute automatic turn could flip a review blocked on a substantive finding into a merge.
  it("does not let it follow a blocked or incomplete turn", () => {
    const covered = docCommit("Explains the behaviour.");
    const fin = { reviewerSession: session, commit: covered, outcome: "cleared" as const, elapsedMinutes: 1, scopeReason: "Finalize the explanatory paragraph.", summary: "Cleared the paragraph.", finalization: { paths: ["docs/runbooks/guide.md"], ...attestation } };
    for (const outcome of ["blocked", "incomplete"] as const) {
      const r: LocalReviewRecord = { ...record(), covered, findings: [substantive], followUps: [{ reviewerSession: session, commit: reviewed, outcome, elapsedMinutes: 2, summary: `The operator path finding is ${outcome}.` }, fin] };
      expect(check(save(r))[0]?.message).toContain("only follows a cleared turn");
    }
    // A finalization turn alone still cannot stand in for the turn a substantive finding needs.
    expect(check(save({ ...record(), covered, findings: [substantive], followUps: [fin] }))[0]?.message).toContain("ordinary turn must clear them first");
  });
  // FIN-2: the scope used every condition, while the rest of the checker uses only satisfied ones,
  // so a condition the author never discharged still widened it to an implementation file.
  it("does not treat an unsatisfied condition's paths as cleared", () => {
    writeFileSync(join(root, "code.ts"), "an implementation change the condition never discharged");
    const covered = commit();
    const condition = { paths: ["code.ts"], evidence: "Run the focused guard test at the fix commit." };
    const disputed = { ...substantive, id: "TE-21", disposition: "disputed" as const, response: "The operator path is unreachable in production.", condition };
    const minorUnmet = { id: "TE-22", severity: "minor" as const, description: "Missing helpful error context on the guard", paths: ["code.ts"], disposition: "disputed" as const, response: "The context is already in the wrapping error.", condition };
    for (const finding of [disputed, minorUnmet]) {
      const r: LocalReviewRecord = {
        ...record(), covered, findings: [finding],
        followUps: [
          { reviewerSession: session, commit: reviewed, outcome: "cleared", elapsedMinutes: 2, scopeReason: "Late correction after the initial review.", summary: "Cleared the implementation after the fix follow-up." },
          { reviewerSession: session, commit: covered, outcome: "cleared", elapsedMinutes: 1, scopeReason: "Finalize the conditioned fix.", summary: "Cleared it.", finalization: { paths: ["code.ts"], ...attestation } },
        ],
      };
      expect(check(save(r))[0]?.message).toContain("neither a conditioned path nor explanatory documentation");
    }
    // The same path is admitted once the condition is actually satisfied.
    const met = { ...substantive, id: "TE-23", condition, conditionMet: "Ran the named guard test at the covered commit: 12 passed." };
    const ok: LocalReviewRecord = {
      ...record(), covered, findings: [met],
      followUps: [
        { reviewerSession: session, commit: reviewed, outcome: "cleared", elapsedMinutes: 2, summary: "Cleared the implementation after the fix follow-up." },
        { reviewerSession: session, commit: covered, outcome: "cleared", elapsedMinutes: 1, scopeReason: "Finalize the conditioned fix.", summary: "Cleared it.", finalization: { paths: ["code.ts"], ...attestation } },
      ],
    };
    expect(check(save(ok))).toEqual([]);
  });
  // FIN-3: the normative set was case-sensitive and anchored its directories at the repo root.
  it("refuses normative policy under any spelling or depth", () => {
    const covered = docCommit("Explains the behaviour.");
    for (const path of ["agents.md", "docs/Claude.md", "docs/claude.md", "apps/web/.github/workflows/ci.md", "packages/shared/.ci/skips.json", "apps/web/morpheus.json"]) {
      const r: LocalReviewRecord = { ...record(), covered, followUps: [
        { reviewerSession: session, commit: reviewed, outcome: "cleared", elapsedMinutes: 2, scopeReason: "Late correction after the clean initial review.", summary: "Cleared the implementation and its tests." },
        { reviewerSession: session, commit: covered, outcome: "cleared", elapsedMinutes: 1, scopeReason: "Finalize the paragraph.", summary: "Cleared it.", finalization: { paths: [path], ...attestation } },
      ] };
      expect(check(save(r))[0]?.message).toContain("normative policy");
    }
  });
});

describe("the shape Evo #291 needs", () => {
  // Four substantive turns, the last explicitly authorized, a conditional clearance the author
  // fixed, and one commit that also carried the runbook paragraph explaining that fix. Before the
  // finalization turn this was blocked with no honest way forward: the author could not widen the
  // reviewer's condition, the fix commit was pushed so it could not be split, and after `covered`
  // only the worklog may change.
  const session = "/root/ios_recovery_review";
  const author = "01a0ded27ceb77439092";
  it("clears the conditioned fix and its explanatory runbook paragraph, and still refuses new source", () => {
    writeFileSync(join(root, "controller.ts"), "ordering by start time");
    mkdirSync(join(root, "docs/runbooks"), { recursive: true });
    writeFileSync(join(root, "docs/runbooks/recovery.md"), "Explains that duplicates are judged by start time.");
    const covered = commit();
    const turn = (commit: string, over: Record<string, unknown> = {}) => ({ reviewerSession: session, commit, outcome: "cleared" as const, elapsedMinutes: 1, summary: "Reviewed the change and its regression tests.", ...over });
    const r: LocalReviewRecord = {
      ...record(), authorSession: author, reviewerSession: session, risk: "high", elapsedMinutes: 2.2, covered,
      findings: [{
        id: "REC-006", severity: "substantive", description: "Duplicate check contexts were ordered by completion time, so an unfinished rerun lost to an older success",
        paths: ["controller.ts"], disposition: "fixed", response: "Ordered by start time, with ambiguous duplicates pending.",
        condition: { paths: ["controller.ts"], evidence: "Run the focused recovery tests; sentinel, overlapping and ambiguous duplicates must be covered." },
        conditionMet: "Ran them at the fix commit: 50 passed, no skips, and web / web is green on Linux.",
      }],
      followUps: [
        turn(reviewed, { outcome: "blocked", summary: "Two findings need correction before this can clear." }),
        turn(reviewed, { scopeReason: "Resolve what the previous turn blocked." }),
        turn(reviewed, { scopeReason: "Trunk integration added source changes after the previous clearance.", humanAuthorization: { approvedBy: "Chris Heinrich", approvedAt: "2026-09-27T07:20:00Z", reason: "Explicitly authorized one additional review after trunk integration added source changes." } }),
        turn(covered, {
          scopeReason: "Finalize the runbook paragraph documenting the conditioned fix.",
          elapsedMinutes: 1.2,
          finalization: {
            paths: ["controller.ts", "docs/runbooks/recovery.md"],
            evidence: "Compared the paragraph with the diff I cleared; it restates the ordering rule and adds no requirement.",
            attestation: "Finalization only: the conditioned fix plus the explanatory runbook paragraph for it. No new implementation was reviewed.",
          },
        }),
      ],
    };
    expect(check(save(r))).toEqual([]);
    // The same turn cannot carry a source file it never conditioned.
    writeFileSync(join(root, "other.ts"), "new implementation");
    const wider = commit();
    r.covered = wider;
    r.followUps![3]!.commit = wider;
    r.followUps![3]!.finalization!.paths = [...r.followUps![3]!.finalization!.paths, "other.ts"];
    expect(check(save(r))[0]?.message).toContain("neither a conditioned path nor explanatory documentation");
  });
});


describe("continuation after missing review evidence", () => {
  const authorization = { approvedBy: "Chris Heinrich", approvedAt: "2026-09-28T23:09:04Z", reason: "Explicitly authorized another same-reviewer turn after obtaining the missing evidence." };
  function pendingEvidence(): LocalReviewRecord {
    const r = record();
    r.version = 2;
    r.timing = { source: "runner", durationMs: 180000, evidence: "Initial runner duration: 180000 ms." };
    r.followUps = [
      { reviewerSession: r.reviewerSession, commit: reviewed, outcome: "incomplete", elapsedMinutes: 151444 / 60000, timing: { source: "runner", durationMs: 151444, evidence: "Missing-evidence review runner duration: 151444 ms." }, scopeReason: "Late correction requires diagnostic evidence.", summary: "Incomplete: diagnostic evidence is missing; no clearance was given." },
      { reviewerSession: r.reviewerSession, commit: reviewed, outcome: "cleared", elapsedMinutes: 2, timing: { source: "runner", durationMs: 120000, evidence: "Authorized follow-up runner duration: 120000 ms." }, humanAuthorization: authorization, scopeReason: "Review the missing evidence and resulting correction.", summary: "The original reviewer inspected the evidence and cleared the correction." },
    ];
    return r;
  }
  it("preserves an incomplete verdict when the same reviewer clears the next turn", () => {
    const r = pendingEvidence();
    expect(check(save(r))).toEqual([]);
    expect(r.followUps![0]!.outcome).toBe("incomplete");
  });
  it("continues after the incomplete turn with no authorization at all", () => {
    const r = pendingEvidence();
    delete r.followUps![1]!.humanAuthorization;
    expect(check(save(r))).toEqual([]);
  });
  it("still enforces the budget of the turn that clears", () => {
    const r = pendingEvidence();
    r.followUps![1]!.elapsedMinutes = 450001 / 60000;
    r.followUps![1]!.timing!.durationMs = 450001;
    expect(check(save(r))[0]?.message).toContain("follow-up exceeded its budget");
  });
  it("lets the incomplete turn record the overrun that made it incomplete", () => {
    // A timed-out reviewer clears nothing; refusing the record for its honest duration would
    // leave the review blocked for good. The turn that clears is still held to its ceiling.
    const r = pendingEvidence();
    r.followUps![0]!.elapsedMinutes = 1200000 / 60000;
    r.followUps![0]!.timing!.durationMs = 1200000;
    delete r.followUps![1]!.humanAuthorization;
    expect(check(save(r))).toEqual([]);
    r.followUps![0]!.outcome = "blocked";
    expect(check(save(r))[0]?.message).toContain("follow-up exceeded its budget");
  });
  it("rejects an unmeasured intermediate incomplete turn before clearance", () => {
    const r = pendingEvidence();
    r.followUps![0]!.elapsedMinutes = 0;
    r.followUps![0]!.timing!.durationMs = 0;
    delete r.followUps![1]!.humanAuthorization;
    expect(check(save(r))[0]?.message).toContain("positive measured duration");
  });
  it("accepts a fresh reviewer after the incomplete turn, and still requires final clearance", () => {
    const r = pendingEvidence();
    r.followUps![1]!.reviewerSession = "b2c3d4e5f6a7b8c9d";
    delete r.followUps![1]!.humanAuthorization;
    expect(check(save(r))[0]?.message).toContain("fresh reviewer session; record handoff");
    r.followUps![1]!.handoff = { reason: "The reviewer session that went incomplete could not be recovered.", findings: [] };
    expect(check(save(r))).toEqual([]);
    r.followUps![1]!.outcome = "incomplete";
    expect(check(save(r))[0]?.message).toContain("final follow-up must clear");
  });
});

describe("a later turn rescues an initial review under the floor", () => {
  const authorization = { approvedBy: "cpheinrich", approvedAt: "2026-10-08T11:06:12Z", reason: "Authorized one extra same-reviewer turn after a clean initial review fell under the floor." };
  const timing = (durationMs: number) => ({ source: "runner" as const, durationMs, evidence: `Runner total_duration_ms for this turn: ${durationMs}.` });
  // Shaped like kairos#70: a clean 22 s initial pass recorded incomplete, then one same-reviewer turn.
  function rescued(followUpMs = 30000): LocalReviewRecord {
    const r = record();
    return {
      ...r, version: 2, elapsedMinutes: 22000 / 60000, timing: timing(22000), initialOutcome: "incomplete",
      followUps: [{ reviewerSession: r.reviewerSession, commit: reviewed, outcome: "cleared", elapsedMinutes: followUpMs / 60000, timing: timing(followUpMs), humanAuthorization: authorization, summary: "Re-read the change in full and cleared it." }],
    };
  }
  it("accepts a clearing follow-up of exactly 30 seconds, and preserves the initial verdict", () => {
    const r = rescued(30000);
    expect(check(save(r))).toEqual([]);
    const written = readFileSync(join(root, path), "utf8");
    expect(parseReviewRecord(written).initialOutcome).toBe("incomplete");
  });
  // Under the floor the rescue predicate refuses first; over it, the finalization predecessor check does.
  it.each([
    [22000, "a later turn of at least 30 seconds that clears"],
    [180000, "the incomplete turn before it"],
  ])("refuses a finalization turn as the only follow-up to a %i ms incomplete initial review", (initialMs, message) => {
    const r = rescued(30000);
    r.elapsedMinutes = initialMs / 60000; r.timing = timing(initialMs);
    r.followUps![0] = { ...r.followUps![0]!, scopeReason: "Finalize the documentation.", finalization: { paths: ["README.md"], evidence: "Re-read README.md.", attestation: "Restates already-reviewed behaviour." } };
    expect(check(save(r))[0]?.message).toContain(message);
  });
  it("does not count a finalization turn as the review that meets the floor", () => {
    const r = rescued(30000);
    const authorized = r.followUps![0]!;
    r.followUps = [
      { ...authorized, elapsedMinutes: 20000 / 60000, timing: timing(20000) },
      { ...authorized, commit: r.covered, scopeReason: "Finalize the documentation.", finalization: { paths: [path], evidence: "Re-read the worklog.", attestation: "Closes out the record only." } },
    ];
    expect(check(save(r))[0]?.message).toContain("a later turn of at least 30 seconds that clears");
  });
  it("refuses an authorized follow-up one millisecond under the floor", () => {
    expect(check(save(rescued(29999)))[0]?.message).toContain("a later turn of at least 30 seconds that clears");
  });
  it("refuses an under-floor initial review recorded as cleared rather than incomplete", () => {
    const r = rescued(); delete r.initialOutcome;
    expect(check(save(r))[0]?.message).toContain("under 30 seconds at normal or high risk is not a review");
    // A scope reason does not turn it into one either.
    r.followUps![0]!.scopeReason = "Late correction after an under-floor initial review.";
    expect(check(save(r))[0]?.message).toContain("under 30 seconds at normal or high risk is not a review");
  });
  it("accepts the clearing follow-up without any authorization", () => {
    const r = rescued(); delete r.followUps![0]!.humanAuthorization;
    expect(check(save(r))).toEqual([]);
  });
  it("rejects a zero-duration initial placeholder even when a later turn clears", () => {
    const r = rescued();
    r.elapsedMinutes = 0;
    r.timing = timing(0);
    delete r.followUps![0]!.humanAuthorization;
    expect(check(save(r))[0]?.message).toContain("positive measured duration");
  });
  it("rejects a zero-duration incomplete follow-up before a later clearance", () => {
    const r = rescued();
    const clearance = { ...r.followUps![0]!, humanAuthorization: undefined };
    r.followUps = [
      { ...clearance, outcome: "incomplete", elapsedMinutes: 0, timing: timing(0) },
      clearance,
    ];
    expect(check(save(r))[0]?.message).toContain("positive measured duration");
  });
  it("lets a timed-out initial review stand as incomplete and a fresh reviewer clear", () => {
    const r = rescued();
    r.elapsedMinutes = 1200000 / 60000; r.timing = timing(1200000);
    r.followUps![0] = { ...r.followUps![0]!, reviewerSession: "b2c3d4e5f6a7b8c9d", humanAuthorization: undefined, handoff: { reason: "The initial reviewer ran past its 15-minute ceiling and was stopped.", findings: [] }, elapsedMinutes: 600000 / 60000, timing: timing(600000) };
    expect(check(save(r))).toEqual([]);
    // Claimed as a completed initial review, the same overrun is still refused.
    delete r.initialOutcome;
    r.followUps![0]!.scopeReason = "Late correction after the initial review.";
    expect(check(save(r))[0]?.message).toContain("review exceeded its budget");
  });
  it("refuses a malformed authorization", () => {
    const r = rescued(); r.followUps![0]!.humanAuthorization = { ...authorization, approvedAt: "yesterday" };
    expect(check(save(r))[0]?.message).toMatch(/approvedAt|datetime/i);
  });
  it("accepts a fresh reviewer for the follow-up once its handoff is recorded", () => {
    const r = rescued(); r.followUps![0]!.reviewerSession = "b2c3d4e5f6a7b8c9d";
    expect(check(save(r))[0]?.message).toContain("fresh reviewer session; record handoff");
    r.followUps![0]!.handoff = { reason: "The 22-second initial session ended and cannot be resumed.", findings: [] };
    expect(check(save(r))).toEqual([]);
  });
  it("refuses an incomplete initial review with no follow-up at all", () => {
    const r = rescued(); delete r.followUps;
    expect(check(save(r))[0]?.message).toContain("an incomplete initial review needs a later turn that clears");
  });
  it("refuses an authorized follow-up that does not clear", () => {
    const r = rescued(); r.followUps![0]!.outcome = "blocked";
    expect(check(save(r))[0]?.message).toContain("that clears");
  });
  it("keeps the 30-second initial boundary when nothing is resumed", () => {
    const r = rescued(); delete r.initialOutcome; delete r.followUps;
    r.elapsedMinutes = 30000 / 60000; r.timing = timing(30000);
    expect(check(save(r))).toEqual([]);
  });
  it("resumes an incomplete initial review that met the floor without authorization", () => {
    const r = rescued(); r.elapsedMinutes = 180000 / 60000; r.timing = timing(180000);
    expect(check(save(r))).toEqual([]);
    delete r.followUps![0]!.humanAuthorization;
    expect(check(save(r))).toEqual([]);
  });
});

describe("the floor is waived for a trivially small change, measured from Git", () => {
  const lines = (n: number, prefix = "line") => Array.from({ length: n }, (_, i) => `${prefix} ${i}`).join("\n") + "\n";
  /** A reviewed commit straight off base that changes exactly these files. */
  function change(files: Record<string, string | Buffer>) {
    git(root, ["reset", "-q", "--hard", base]);
    mkdirSync(join(root, ".agent/worklog"), { recursive: true });
    for (const [file, text] of Object.entries(files)) {
      mkdirSync(join(root, file, ".."), { recursive: true });
      writeFileSync(join(root, file), text);
    }
    reviewed = commit();
  }
  const quick = (over: Partial<LocalReviewRecord> = {}): LocalReviewRecord => ({ ...record(), elapsedMinutes: 22000 / 60000, ...over });
  const waived = (nonTest: number, test: number) => [{ level: "waived", rule: REVIEW_FLOOR_RULE, message: `waived: review floor (trivial diff: ${nonTest} non-test, ${test} test lines)` }];

  it("waives at exactly the line limit and refuses one line over it", () => {
    change({ ".github/workflows/ci.yml": lines(20) });
    expect(trivialDiff(root, base, reviewed)).toEqual({ trivial: true, reason: "20 changed non-test lines (max 20), 0 test lines (max 40)", nonTestLines: 20, testLines: 0 });
    expect(check(save(quick()))).toEqual(waived(20, 0));
    change({ ".github/workflows/ci.yml": lines(21) });
    expect(trivialDiff(root, base, reviewed).trivial).toBe(false);
    expect(check(save(quick()))[0]?.message).toBe("an initial review under 30 seconds at normal or high risk is not a review; record it as initialOutcome incomplete, or record what was actually done (not a trivial change: 21 changed non-test lines (max 20), 0 test lines (max 40))");
  });
  it("counts added and removed lines together", () => {
    change({ "docs/a.md": lines(10) });
    // Rewriting ten lines is ten removed and ten added.
    writeFileSync(join(root, "docs/a.md"), lines(10, "other")); const rewritten = commit();
    expect(trivialDiff(root, reviewed, rewritten).reason).toMatch(/^20 changed non-test lines/);
    writeFileSync(join(root, "docs/a.md"), lines(10, "other") + "one more\n"); const over = commit();
    expect(trivialDiff(root, reviewed, over)).toMatchObject({ trivial: false, reason: expect.stringMatching(/^21 changed non-test lines/) });
  });
  it("counts tests against their own limit of 40 lines", () => {
    change({ ".github/workflows/ci.yml": lines(5), "qa/ci.test.mjs": lines(40) });
    expect(trivialDiff(root, base, reviewed)).toEqual({ trivial: true, reason: "5 changed non-test lines (max 20), 40 test lines (max 40)", nonTestLines: 5, testLines: 40 });
    expect(check(save(quick()))).toEqual(waived(5, 40));
    change({ ".github/workflows/ci.yml": lines(5), "tests/ci.test.ts": lines(41) });
    expect(trivialDiff(root, base, reviewed)).toEqual({ trivial: false, reason: "5 changed non-test lines (max 20), 41 test lines (max 40)", nonTestLines: 5, testLines: 41 });
    expect(check(save(quick()))[0]?.message).toContain("41 test lines (max 40)");
  });
  it("does not count the task's worklogs and roadmap records, but counts other records and generated output", () => {
    change({ ".github/workflows/ci.yml": lines(5), ".agent/worklog/other.md": lines(200), "hq/product/roadmap/MO-1.md": lines(200), "hq/product/roadmap/README.md": lines(50) });
    expect(trivialDiff(root, base, reviewed).reason).toBe("5 changed non-test lines (max 20), 0 test lines (max 40)");
    expect(check(save(quick()))).toEqual(waived(5, 0));
    change({ ".github/workflows/ci.yml": lines(5), ".agent/decisions.md": lines(16) });
    expect(trivialDiff(root, base, reviewed).reason).toMatch(/^21 changed non-test lines/);
    change({ "dist/config.json": lines(21) });
    expect(trivialDiff(root, base, reviewed).trivial).toBe(false);
  });
  it("keeps the floor for any source logic, however few lines change", () => {
    change({ "src/a.ts": "export const a = 1;\n" });
    expect(trivialDiff(root, base, reviewed)).toEqual({ trivial: false, reason: "1 changed non-test lines (max 20), 0 test lines (max 40), source outside configuration and docs: src/a.ts", nonTestLines: 1, testLines: 0 });
    expect(check(save(quick()))[0]?.message).toContain("source outside configuration and docs: src/a.ts");
    change({ "scripts/release": "#!/bin/sh\n" });
    expect(trivialDiff(root, base, reviewed).trivial).toBe(false);
  });
  it("recognises a test by its file name, so helpers and actions under a test directory count as logic", () => {
    for (const file of ["qa/a.test.mjs", "src/a.spec.ts", "py/test_a.py", "py/a_test.py", "go/a_test.go", "AppTests/LoginTests.swift", "app/src/test/LoginTest.kt"]) {
      change({ [file]: lines(3) });
      expect(trivialDiff(root, base, reviewed).reason).toBe("0 changed non-test lines (max 20), 3 test lines (max 40)");
    }
    change({ ".github/workflows/ci.yml": "uses: ./tests/ci/deploy\n", "tests/ci/deploy/action.yml": lines(3), "tests/helpers.ts": lines(3) });
    expect(trivialDiff(root, base, reviewed)).toEqual({ trivial: false, reason: "7 changed non-test lines (max 20), 0 test lines (max 40), source outside configuration and docs: tests/helpers.ts", nonTestLines: 7, testLines: 0 });
  });
  it("never waives a turn with no measurement: zero is the template's placeholder", () => {
    change({ ".github/workflows/ci.yml": lines(5) });
    expect(check(save(quick({ elapsedMinutes: 0 })))[0]?.message).toBe("an initial review under 30 seconds at normal or high risk is not a review; record it as initialOutcome incomplete, or record what was actually done");
    expect(check(save(quick({ elapsedMinutes: 1 / 60000 })))).toEqual(waived(5, 0));
    const turn = { reviewerSession: record().reviewerSession, commit: reviewed, outcome: "cleared" as const, scopeReason: "Late correction for a CI failure.", summary: "Cleared the late correction." };
    expect(check(save(quick({ followUps: [{ ...turn, elapsedMinutes: 0 }] })))[0]?.message).toContain("under 30 seconds");
    expect(check(save(quick({ followUps: [{ ...turn, elapsedMinutes: 1 / 60000 }] })))).toEqual(waived(5, 0));
  });
  it("never treats a binary change as trivial", () => {
    change({ "assets/icon.png": Buffer.from([0, 1, 2, 0, 255]) });
    expect(trivialDiff(root, base, reviewed)).toEqual({ trivial: false, reason: "assets/icon.png is binary and cannot be measured", nonTestLines: 0, testLines: 0 });
  });
  it("measures the whole range to covered, not only what the initial turn saw", () => {
    change({ ".github/workflows/ci.yml": lines(5) });
    writeFileSync(join(root, "src.ts"), "export const late = 1;\n"); const covered = commit();
    const turn = { reviewerSession: record().reviewerSession, commit: covered, outcome: "cleared" as const, elapsedMinutes: 1, scopeReason: "Late correction for a CI failure.", summary: "Cleared the late correction." };
    expect(check(save(quick({ covered, followUps: [turn] })))[0]?.message).toContain("source outside configuration and docs: src.ts");
  });
  it("leaves the floor in force above the limit at its 30-second boundary", () => {
    change({ ".github/workflows/ci.yml": lines(21) });
    expect(check(save(quick({ elapsedMinutes: 29999 / 60000 })))[0]?.message).toContain("under 30 seconds");
    expect(check(save(quick({ elapsedMinutes: 30000 / 60000 })))).toEqual([]);
  });
  it("leaves small risk unaffected: no floor whatever the size", () => {
    change({ "src/a.ts": lines(300) });
    expect(check(save(quick({ risk: "small", elapsedMinutes: 0.1 })))).toEqual([]);
  });
  // Shaped like evo#412 and kairos#70: an under-floor initial turn honestly recorded incomplete,
  // then a same-reviewer turn that cleared, also under 30 seconds.
  it("accepts the incomplete-then-cleared shape on a trivial change and refuses it otherwise", () => {
    const timing = (durationMs: number) => ({ source: "runner" as const, durationMs, evidence: `Runner total_duration_ms for this turn: ${durationMs}.` });
    const shaped = (): LocalReviewRecord => ({
      ...record(), version: 2, covered: reviewed, elapsedMinutes: 22100 / 60000, timing: timing(22100), initialOutcome: "incomplete",
      followUps: [{ reviewerSession: record().reviewerSession, commit: reviewed, outcome: "cleared", elapsedMinutes: 24492 / 60000, timing: timing(24492), humanAuthorization: { approvedBy: "cpheinrich", approvedAt: "2026-10-08T11:06:12Z", reason: "Authorized one extra same-reviewer turn after the clean initial review." }, summary: "Re-read the workflow change and its test; cleared." }],
    });
    change({ ".github/workflows/pr-check.yml": lines(5), "docs/runbook.md": lines(2), "qa/ci-scoping.test.mjs": lines(19) });
    expect(check(save(shaped()))).toEqual(waived(7, 19));
    change({ ".github/workflows/pr-check.yml": lines(5), "src/gate.ts": lines(2) });
    expect(check(save(shaped()))[0]?.message).toContain("needs a later turn of at least 30 seconds that clears (not a trivial change");
    // Resuming an incomplete turn needs no authorization, so the same shape without one is waived alike.
    change({ ".github/workflows/pr-check.yml": lines(5) });
    const unauthorized = shaped(); delete unauthorized.followUps![0]!.humanAuthorization;
    expect(check(save(unauthorized))).toEqual(waived(5, 0));
  });
  it("prints the waiver in check pr at exactly 20 non-test and 40 test lines, and not one line over either", () => {
    const line = "~ [review-floor] waived: review floor (trivial diff: 20 non-test, 40 test lines)";
    change({ ".github/workflows/ci.yml": lines(20), "qa/ci.test.mjs": lines(40) });
    const atLimit = check(save(quick()));
    expect(formatFindings(atLimit)).toBe(`✓ PR conventions satisfied — 1 waived.\n${line}`);
    change({ ".github/workflows/ci.yml": lines(21), "qa/ci.test.mjs": lines(40) });
    const overLines = check(save(quick()));
    expect(overLines.map(f => f.level)).toEqual(["error"]);
    expect(formatFindings(overLines)).not.toContain("waived: review floor");
    change({ ".github/workflows/ci.yml": lines(20), "qa/ci.test.mjs": lines(41) });
    const overTests = check(save(quick()));
    expect(overTests.map(f => f.level)).toEqual(["error"]);
    expect(formatFindings(overTests)).not.toContain("waived: review floor");
  });
  it("prints nothing when the floor was met, and nothing at small risk, which has no floor", () => {
    change({ ".github/workflows/ci.yml": lines(5) });
    expect(check(save(quick({ elapsedMinutes: 30000 / 60000 })))).toEqual([]);
    expect(check(save(quick({ risk: "small" })))).toEqual([]);
  });
  it("keeps a validated waiver distinct from a project opt-out for the GitHub Manager's recovery check", () => {
    change({ ".github/workflows/ci.yml": lines(5) });
    const head = save(quick());
    expect(check(head)).toEqual(waived(5, 0));
    expect(authorRecordProblem(root, `review-record: ${path}`, head, base)).toBeUndefined();
  });
});

describe("the gate itself never waives the label", () => {
  it("fails a PR without agent-reviewed whatever else the caller passes", () => {
    const head = save(record());
    const loose = { root, body: `review-record: ${path}`, labels: [], head, base, draft: true } as Parameters<typeof checkLocalReview>[0];
    expect(checkLocalReview(loose)).toEqual([{ level: "error", rule: "agent-review", message: MISSING_LABEL }]);
  });
});

describe("reading committed review policy", () => {
  it("treats a manifest absent at a present commit as defaults, so review stays required", () => {
    git(root, ["rm", "-q", "morpheus.json"]);
    const head = commit();
    expect(committedConfig(root, head)).toEqual({});
    expect(check(head, `review-record: ${path}`, [])).toEqual([{ level: "error", rule: "agent-review", message: MISSING_LABEL }]);
  });
  it("names a head the checkout does not hold instead of surfacing a raw git failure", () => {
    const missing = "f".repeat(40);
    expect(() => committedConfig(root, missing)).toThrow(`commit ${missing} is not in this checkout`);
    expect(check(missing)[0]?.message).toContain(`git fetch origin ${missing}`);
    expect(check(missing)[0]?.message).not.toContain("Command failed");
  });
  it("refuses an unavailable target rather than applying a candidate waiver", () => {
    writeFileSync(join(root, "morpheus.json"), '{"review":{"required":false}}');
    const head = commit();
    base = "f".repeat(40);
    expect(check(head, "", [])).toEqual([{
      level: "error",
      rule: "agent-review",
      message: expect.stringContaining(`commit ${base} is not in this checkout`),
    }]);
  });
  it("fails check pr when a tag shadows a missing trusted ref", async () => {
    writeFileSync(join(root, "morpheus.json"), '{"review":{"required":false}}');
    commit();
    const trustedRef = "refs/remotes/origin/main";
    git(root, ["tag", trustedRef]);
    const previous = process.cwd();
    const errors = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.stubEnv("GITHUB_EVENT_PATH", undefined);
    vi.stubEnv("GITHUB_HEAD_REF", undefined);
    vi.stubEnv("MORPHEUS_BRANCH", "fixture");
    vi.stubEnv("MORPHEUS_PR_BODY", "## Test plan\nReviewed fixture.\n\n## Open questions\nNone.");
    process.chdir(root);
    try {
      expect(await checkPrCommand("hq/product", trustedRef)).toBe(1);
      expect(errors.mock.calls).toEqual([[
        `commit ${trustedRef} is not in this checkout. Fetch the trusted target branch and re-run.`,
      ]]);
    } finally {
      process.chdir(previous);
      vi.unstubAllEnvs();
      errors.mockRestore();
    }
  });
  it("reports an unparseable manifest as such", () => {
    writeFileSync(join(root, "morpheus.json"), "{ not json");
    const head = commit();
    expect(check(head)[0]?.message).toContain(`morpheus.json at ${head.slice(0, 12)} is not valid JSON`);
  });
});

describe("review validate runs CI's record check before a push", () => {
  let log: string[];
  let errors: string[];
  let cwd: string;
  beforeEach(() => {
    log = []; errors = [];
    vi.spyOn(console, "log").mockImplementation((...args: unknown[]) => { log.push(args.join(" ")); });
    vi.spyOn(console, "error").mockImplementation((...args: unknown[]) => { errors.push(args.join(" ")); });
    cwd = process.cwd();
  });
  afterEach(() => { vi.restoreAllMocks(); process.chdir(cwd); });
  it("finds the branch's committed record without being told, and passes it", () => {
    const head = save(record());
    expect(validateReview(root, base)).toBe(0);
    expect(log[0]).toBe(`✓ ${path} validates at ${head.slice(0, 12)} against ${base}.`);
  });
  it("refuses exactly what CI refuses, with CI's message", () => {
    // The commonest format failure in the field: the summary only inside the JSON block.
    const r = record();
    writeFileSync(join(root, path), `Some other prose.\n\n\`\`\`morpheus-review\n${JSON.stringify(r)}\n\`\`\`\n`);
    const head = commit();
    const ci = check(head)[0]!.message;
    expect(ci).toBe("repeat the review summary as a visible paragraph outside the JSON block");
    expect(validateReview(root, base, path)).toBe(1);
    expect(errors).toEqual([`✗ [agent-review] ${ci}`]);
  });
  it("refuses code committed after the covered commit, as CI does", () => {
    save(record()); writeFileSync(join(root, "code.ts"), "unreviewed change"); commit();
    expect(validateReview(root, base, path)).toBe(1);
    expect(errors[0]).toBe("✗ [agent-review] changes after covered commit invalidate review (only its worklog and trunk merges may follow)");
  });
  it("checks the PR body's review-record line and that it names the same file", () => {
    save(record());
    const body = join(root, "body.md");
    writeFileSync(body, "## Test plan\nno pointer here\n");
    expect(validateReview(root, base, undefined, body)).toBe(1);
    expect(errors[0]).toBe("✗ [agent-review] PR body needs one visible review-record: .agent/worklog/<task>.md line");
    writeFileSync(body, `review-record: ${path}\n`);
    expect(validateReview(root, base, ".agent/worklog/2026-09-10-other.md", body)).toBe(1);
    expect(errors[1]).toBe(`✗ [agent-review] the PR body names ${path}, not .agent/worklog/2026-09-10-other.md`);
    expect(validateReview(root, base, undefined, body)).toBe(0);
  });
  it("validates review on a proposed opt-out under the current base policy", () => {
    writeFileSync(join(root, "morpheus.json"), '{"review":{"required":false}}');
    reviewed = commit();
    expect(validateReview(root, base)).toBe(1);
    expect(errors[0]).toContain("no committed worklog");
    save(record());
    expect(validateReview(root, base, path)).toBe(0);
  });
  it("refuses to guess between records, or when none is committed", () => {
    expect(validateReview(root, base)).toBe(1);
    expect(errors[0]).toBe(`✗ [agent-review] no committed worklog changed since ${base} carries a morpheus-review block; commit the record, or name its path`);
    save(record());
    writeFileSync(join(root, ".agent/worklog/2026-09-10-second.md"), `x\n\n\`\`\`morpheus-review\n{}\n\`\`\`\n`); commit();
    expect(validateReview(root, base)).toBe(1);
    expect(errors[1]).toContain("several worklogs on this branch carry a review record");
  });
  it("warns that uncommitted edits to the record were not validated", () => {
    save(record());
    writeFileSync(join(root, path), "edited but not committed");
    expect(validateReview(root, base, path)).toBe(0);
    expect(log[1]).toBe(`! ${path} has uncommitted changes; they were not validated and CI will not see them until committed.`);
  });
  it("does not require the label it exists to justify applying", () => {
    save(record());
    expect(validateReview(root, base, path)).toBe(0);
    expect(errors).toEqual([]);
  });
  it("prints the review-floor waiver when a trivial change relied on it, and only then", () => {
    const configBase = reviewed;
    writeFileSync(join(root, "ci.yml"), "on: push\n"); reviewed = commit();
    const head = save({ ...record(), base: configBase, elapsedMinutes: 22000 / 60000 });
    expect(validateReview(root, configBase, path)).toBe(0);
    expect(log.slice(0, 2)).toEqual([
      `✓ ${path} validates at ${head.slice(0, 12)} against ${configBase}.`,
      "~ waived: review floor (trivial diff: 1 non-test, 0 test lines)",
    ]);
    log.length = 0;
    // The same change reviewed for three minutes met the floor, so nothing was waived.
    save({ ...record(), base: configBase });
    expect(validateReview(root, configBase, path)).toBe(0);
    expect(log.some(l => l.includes("waived"))).toBe(false);
    expect(errors).toEqual([]);
  });
});

describe("incomplete turns and fresh reviewers", () => {
  const original = "a1b2c3d4e5f6a7b8c";
  const fresh = "b2c3d4e5f6a7b8c9d";
  const handoff = (findings: string[]) => ({ reason: "The earlier reviewer session timed out and cannot be resumed.", findings });
  type Finding = LocalReviewRecord["findings"][number];
  type Turn = NonNullable<LocalReviewRecord["followUps"]>[number];
  const finding = (id: string, severity: Finding["severity"] = "substantive", turn?: number): Finding => ({
    id, severity, description: `Finding ${id} with a concrete failure scenario.`, paths: ["code.ts"], disposition: "fixed", response: `Fixed ${id} and reran its focused test.`, ...(turn ? { turn } : {}),
  });
  const follow = (outcome: Turn["outcome"], over: Partial<Turn> = {}): Turn => ({ reviewerSession: original, commit: reviewed, outcome, elapsedMinutes: 2, summary: `The turn returned ${outcome}.`, ...over });

  it("counts an incomplete initial review and incomplete follow-ups toward the eight", () => {
    const followUps = [...Array.from({ length: 6 }, () => follow("incomplete")), follow("cleared")];
    const r: LocalReviewRecord = { ...record(), initialOutcome: "incomplete", followUps };
    expect(check(save(r))).toEqual([]);
    expect(check(save({ ...r, followUps: [follow("incomplete"), ...followUps] }))[0]?.message).toContain("review turn 9 is beyond the 8 automatic turns");
  });
  it("lets a fresh reviewer take over an incomplete initial review with no humanAuthorization", () => {
    // Shaped like darwin-health/evo#665: the initial reviewer returned incomplete with one finding,
    // the author corrected it, and the original session could not be recovered.
    const r: LocalReviewRecord = { ...record(), initialOutcome: "incomplete", findings: [finding("EV665-R1")], followUps: [follow("cleared", { reviewerSession: fresh, elapsedMinutes: 12, handoff: handoff(["EV665-R1"]) })] };
    expect(check(save(r))).toEqual([]);
    expect(r.followUps![0]!.humanAuthorization).toBeUndefined();
  });
  it("gives a fresh reviewer's ordinary turn the initial ceiling, at its boundary", () => {
    const turn = follow("cleared", { reviewerSession: fresh, scopeReason: "Late correction after the clean initial review.", handoff: handoff([]), elapsedMinutes: 15 });
    expect(check(save({ ...record(), followUps: [turn] }))).toEqual([]);
    expect(check(save({ ...record(), followUps: [{ ...turn, elapsedMinutes: 15 + 1 / 60000 }] }))[0]?.message).toContain("a fresh reviewer's turn exceeded the initial-review budget");
    // A resumed reviewer already holds the context and keeps the follow-up ceiling.
    const { handoff: _, ...resumed } = turn;
    expect(check(save({ ...record(), followUps: [{ ...resumed, reviewerSession: original, elapsedMinutes: 7.5 }] }))).toEqual([]);
    expect(check(save({ ...record(), followUps: [{ ...resumed, reviewerSession: original, elapsedMinutes: 7.5 + 1 / 60000 }] }))[0]?.message).toContain("follow-up exceeded its budget");
  });
  it("hands every earlier finding to the fresh reviewer, and refuses one dropped from the handoff or the record", () => {
    const r: LocalReviewRecord = { ...record(), findings: [finding("F01"), finding("N01", "minor")], followUps: [follow("cleared", { reviewerSession: fresh, handoff: handoff(["F01", "N01"]) })] };
    expect(check(save(r))).toEqual([]);
    r.followUps![0]!.handoff = handoff(["F01"]);
    expect(check(save(r))[0]?.message).toContain("was not given earlier finding N01");
    r.followUps![0]!.handoff = handoff(["F01", "N01"]);
    expect(check(save({ ...r, findings: [finding("F01")] }))[0]?.message).toContain("names N01, which is not an earlier finding in this record");
  });
  it("does not ask a handoff for findings raised at or after its own turn", () => {
    const r: LocalReviewRecord = { ...record(), findings: [finding("F01"), finding("F03", "minor", 3)], followUps: [follow("blocked", { blockedOn: ["F01"] }), follow("cleared", { reviewerSession: fresh, handoff: handoff(["F01"]) })] };
    expect(check(save(r))).toEqual([]);
    expect(check(save({ ...r, findings: [finding("F01"), finding("F03", "minor", 4)] }))[0]?.message).toContain("finding F03 names turn 4, but the record has 3 turns");
  });
  it("keeps what a replaced blocked turn found", () => {
    const blocked = follow("blocked", { blockedOn: ["F02"] });
    const takeover = follow("cleared", { reviewerSession: fresh, handoff: handoff(["F01", "F02"]) });
    const r: LocalReviewRecord = { ...record(), findings: [finding("F01"), finding("F02", "substantive", 2)], followUps: [blocked, takeover] };
    expect(check(save(r))).toEqual([]);
    // A blocked verdict handed over must name what it blocked on, so those findings cannot vanish with the session.
    expect(check(save({ ...r, followUps: [follow("blocked"), takeover] }))[0]?.message).toContain("must name its substantive findings in blockedOn");
    // Dropped from the record...
    expect(check(save({ ...r, findings: [finding("F01")], followUps: [blocked, { ...takeover, handoff: handoff(["F01"]) }] }))[0]?.message).toContain("blocked on finding F02, which is not in the record");
    // ...or left out of the handoff.
    expect(check(save({ ...r, followUps: [blocked, { ...takeover, handoff: handoff(["F01"]) }] }))[0]?.message).toContain("was not given earlier finding F02");
    // Only a substantive finding can be what a turn blocked on.
    expect(check(save({ ...r, findings: [finding("F01"), finding("F02", "minor", 2)] }))[0]?.message).toContain("only substantive findings block");
    // The same reviewer resuming its own blocked turn needs none of this.
    expect(check(save({ ...r, followUps: [follow("blocked"), follow("cleared")] }))).toEqual([]);
    // A resumed turn that timed out in between does not let the blocked turn go unnamed (review R1).
    const later = { ...takeover, handoff: handoff(["F01"]) };
    const unnamed: LocalReviewRecord = { ...r, findings: [finding("F01")], followUps: [follow("blocked"), follow("incomplete"), later] };
    expect(check(save(unnamed))[0]?.message).toContain("the blocked turn 2 must name its substantive findings in blockedOn when a fresh reviewer takes over at turn 4");
    expect(check(save({ ...unnamed, followUps: [follow("blocked", { blockedOn: ["F01"] }), follow("incomplete"), later] }))).toEqual([]);
  });
  it("refuses a handoff on a turn the same reviewer took", () => {
    const r: LocalReviewRecord = { ...record(), followUps: [follow("cleared", { scopeReason: "Late correction after the clean initial review.", handoff: handoff([]) })] };
    expect(check(save(r))[0]?.message).toContain("records a handoff but uses the same reviewer session");
  });
  it("holds a fresh reviewer session to the one-task rule, including sessions an earlier record used for follow-ups", () => {
    const used = "c3d4e5f6a7b8c9d0e";
    writeFileSync(join(root, ".agent/worklog/2026-09-09-earlier.md"), `Earlier review.\n\n\`\`\`morpheus-review\n${JSON.stringify({ ...record(), reviewerSession: "d4e5f6a7b8c9d0e1f", summary: "Earlier review.", followUps: [{ ...follow("cleared"), reviewerSession: used }] })}\n\`\`\`\n`);
    reviewed = commit();
    const r: LocalReviewRecord = { ...record(), followUps: [follow("cleared", { reviewerSession: fresh, scopeReason: "Late correction after the clean initial review.", handoff: handoff([]) })] };
    expect(check(save(r))).toEqual([]);
    r.followUps![0]!.reviewerSession = used;
    expect(check(save(r))[0]?.message).toBe(`reviewer session ${used} already appears in .agent/worklog/2026-09-09-earlier.md; every review needs a fresh reviewer session`);
  });
  it("scopes task-path follow-up reuse to the parent session", () => {
    const earlier = { ...record(), reviewerSession: "/root/first", summary: "Earlier review.", followUps: [{ ...follow("cleared"), reviewerSession: "/root/fresh" }] };
    writeFileSync(join(root, ".agent/worklog/earlier.md"), `Earlier review.\n\n\`\`\`morpheus-review\n${JSON.stringify(earlier)}\n\`\`\`\n`);
    reviewed = commit();
    const r: LocalReviewRecord = { ...record(), reviewerSession: "/root/review", followUps: [follow("cleared", { reviewerSession: "/root/fresh", scopeReason: "Late correction after the clean initial review.", handoff: handoff([]) })] };
    expect(check(save(r))[0]?.message).toContain("reviewer session /root/fresh already appears in .agent/worklog/earlier.md");
    expect(check(save({ ...r, authorSession: "1b1c2d3e-4f50-4a6b-8c7d-9e0f1a2b3c4d" }))).toEqual([]);
  });
});
