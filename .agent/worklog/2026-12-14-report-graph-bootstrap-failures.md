---
date: 2026-12-14
roadmap: MO-26-12-14-13.23.16
tags: [engineering, devops]
---
# Exact-checkout graph bootstrap diagnostics

Issue #809: the bootstrap discarded config/index command results and reactivated the device
for a missing worktree index. Keep the existing installer and final exact-HEAD proof, skip
unneeded activation/settings, announce stages, and retain subprocess and MCP-envelope errors.
Project-list failure is now distinguished from an absent index. Process termination without
stderr retains the subprocess error message. No new dependency or generic module; a diagram
adds no useful relationship to this sequential command correction.

The baseline live installer exited 1 without an exact index after reporting agent configuration
ownership conflicts. A separate exact-worktree index succeeded. The existing graph MCP then
reported Transport closed; this is an observed sequence, not proof of the upstream failure cause.
The new-worktree path avoids that device activation. It does not repair an already closed client
transport; reload the client for that. No claim is made that every upstream indexing error is fixed.

Graph: Tier 2 primary generation 2026-12-14T17:03:47Z; exact snippets, caller install, and coverage
for src/codebase-memory.ts, src/cli/codebase-memory.ts and tests/codebase-memory.test.ts reported
no recorded gap. A heuristic unrelated fleet-placement callee was ignored after source inspection.
Task coverage call hit Transport closed after baseline activation; current source reads are the
fallback, with no graph completeness claim. Context MCP successfully searched the actual checkout.

## Validation

- Frozen-lockfile install passed.
- Twelve focused codebase-memory tests passed; four initial regressions fail on original source.
- Typecheck, lint, compile, PM index and git diff --check passed.
- Complexity passed: 24 touched functions, 56 total in three measured files, no finding.
- Full pnpm test and a live independent stdio MCP bootstrap smoke are running; results follow.

## Independent review

Pending fresh review of the committed implementation. No clearance is asserted.
