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
- Full `pnpm test` started once because shared session/PM behavior changed; result pending.
- Complexity: no enforced finding, worktreeStatus CCN 14, cognitive 16 (advisory 15).
  Inspected the full allocator/inventory family and removed an unnecessary equality branch.
  Retained the direct warning beside the existing status formatter rather than adding an
  abstraction solely for the advisory score. No cleanup behavior changed.

Independent review pending.
