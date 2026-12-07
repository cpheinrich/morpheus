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
lint/compile/diff checks passed. No enforced complexity finding; inventory cognitive16 advisory
unchanged. Follow-up review pending.

Initial hosted artifact ABI download failed immediately after a successful upload; the artifact was
visible later and the unchanged workflow passed on base main. Final-head CI will be verified.
