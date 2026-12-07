---
date: 2026-12-07
roadmap: MO-26-12-07-12.05.54
tags: [engineering]
---
# Durable task worktrees

Issue #423's collaborator has current write permission; the owner's follow-up explicitly requests
this durable-root correction. New preparation and remote-only recovery use user storage with an
absolute device override. Existing Git registrations remain authoritative, so resumption preserves
uncommitted work in place. Inventory warns about system-temp exposure; cleanup proofs are unchanged.
The October 13 source-directory and verified-cleanup requirements remain intact.

No new generic module or dependency: native Node path/filesystem functions fit the existing allocator.
The task is a location correction with no new lifecycle states; a diagram adds no useful relationship.

Graph evidence: parent Tier 2 generation 2026-12-07T20:03:12Z, destination callers prepareTask and
resumeTask, exact source checked. Coverage flags test mock syntax at session-start:18 and
worktree-cleanup:17; both were read directly. Source is authoritative over unrelated heuristic
callee matches. The task checkout uses source fallback for its new edits.

## Validation

- Frozen install, typecheck, lint, compile, PM index and diff checks passed.
- Final focused run: `pnpm exec vitest run tests/session-start.test.ts tests/worktree-cleanup.test.ts`:
  52 passed, covering allocation, resume, missing-checkout recovery, cleanup and inventory.
- Two new default-root/inventory regressions fail against the original source. Source restored
  before final checks. The root assertion also pins the existing preparation and recovery tests.
- Full `pnpm test`: 169 files, 4,933 tests passed before the R1 cross-volume correction.
  No full local repeat; final focused tests and hosted CI cover the correction.
- Complexity: no enforced finding, worktreeStatus CCN 14, cognitive 16 (advisory 15).
  Inspected the full allocator/inventory family and removed an unnecessary equality branch.
  Retained the direct warning beside the existing status formatter rather than adding an
  abstraction solely for the advisory score. No cleanup behavior changed.

Initial normal-risk review by /root/review_durable423 inspected db9d8fa5bc9c5f13f985283a514cd6ab02b0589c
and blocked on R1: intake and search-state rename fail EXDEV when the root is on another filesystem.
Clock interval20:12:02–20:15:20UTC measured198000ms. No other findings. Four new regression cases
failed on the original candidate; unrelated EACCES propagation already passed. The shared task-data
move now uses exclusive native copying only on EXDEV and removes the source after copy completion.
Integration tests exercise both callers and failed-copy preservation: all57 focused tests passed.
Typecheck/compile/index passed; lint found the now-unused rename import, removed before final
lint/compile/diff checks passed. No enforced complexity finding; inventory cognitive16 and pre-existing prepareTask cognitive25
are advisory; the latter is newly targeted only by the move-helper call replacement. Follow-up review cleared e333fc332414e6cb2d73518dd42daa91b8e55bd3 with no new findings,
independently running7 targeted tests and verifying generated output byte-for-byte.

Initial hosted artifact ABI download failed immediately after a successful upload; the artifact was
visible later and the unchanged workflow passed on base main. Final-head CI will be verified.


Independent normal-risk review found R1: rename-only intake and search archiving failed across filesystems. The author added an EXDEV-only copy-before-remove fallback and regression coverage for both callers, failed-copy preservation and unrelated errors. The same reviewer cleared the correction with no new findings after seven targeted tests and exact generated-output verification. Hosted CI remains a separate delivery check.

```morpheus-review
{
  "version": 2,
  "base": "360c62f639c0cf4c77fb9133349e2602b5b40372",
  "reviewed": "db9d8fa5bc9c5f13f985283a514cd6ab02b0589c",
  "covered": "e333fc332414e6cb2d73518dd42daa91b8e55bd3",
  "authorSession": "01a25219-fb70-78b3-a1e6-a4b2ac3d41ea",
  "reviewerSession": "/root/review_durable423",
  "risk": "normal",
  "elapsedMinutes": 3.3,
  "timing": {
    "source": "clock",
    "durationMs": 198000,
    "evidence": "Clock at invocation 2026-12-07T20:12:02Z and reviewer completion 2026-12-07T20:15:20Z for /root/review_durable423 initial turn."
  },
  "outcome": "complete",
  "summary": "Independent normal-risk review found R1: rename-only intake and search archiving failed across filesystems. The author added an EXDEV-only copy-before-remove fallback and regression coverage for both callers, failed-copy preservation and unrelated errors. The same reviewer cleared the correction with no new findings after seven targeted tests and exact generated-output verification. Hosted CI remains a separate delivery check.",
  "contextRead": [
    "AGENTS.md",
    ".agent/decisions.md",
    "architecture.md",
    "docs/runbooks/pm-workflow.md",
    "docs/runbooks/independent-review.md",
    "docs/runbooks/test-quality.md",
    ".agent/worklog/2026-12-07-preserve-task-worktrees.md",
    "hq/product/roadmap/MO-26-12-07-12.05.54-preserve-task-worktrees.md"
  ],
  "findings": [
    {
      "id": "R01",
      "severity": "substantive",
      "description": "Selecting a root on another filesystem makes rename-only intake transfer and context archiving fail EXDEV. The default home root can also differ from the repository volume.",
      "paths": [
        "src/session/tasks.ts",
        "src/pm/cleanup.ts",
        "tests/session-start.test.ts",
        "tests/worktree-cleanup.test.ts"
      ],
      "disposition": "fixed",
      "response": "Shared EXDEV-only moveTaskData copies exclusively before removing the source. Both caller integrations, failed-copy preservation and unrelated error propagation are covered; four cases fail before the fix and57 focused tests pass. Same reviewer verified R1 resolved."
    }
  ],
  "followUps": [
    {
      "reviewerSession": "/root/review_durable423",
      "commit": "e333fc332414e6cb2d73518dd42daa91b8e55bd3",
      "outcome": "cleared",
      "elapsedMinutes": 1.5166666666666666,
      "timing": {
        "source": "clock",
        "durationMs": 91000,
        "evidence": "Clock at follow-up invocation 2026-12-07T20:17:24Z and reviewer completion 2026-12-07T20:18:55Z for /root/review_durable423."
      },
      "summary": "R1 resolved; no new findings. Seven independently run targeted tests passed. Generated JS, declarations and source maps match an in-memory compile; checkout clean."
    }
  ]
}
```

Record ID R01 denotes reviewer finding R1; padded to satisfy the schema minimum of three characters.
