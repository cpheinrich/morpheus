---
date: 2026-12-07
agent: codex
roadmap: MO-26-12-07-09.22.50
tags: [engineering, devops, review]
---

# Raise the automatic PR review limit to eight turns

Raised the validator's ordinary-turn cap and aligned the author instructions, scaffold, doctor,
reviewer prompts, and CTO provenance. Chris chose eight to bound review churn while leaving room
for genuine ongoing iterations in long sessions. The first eight ordinary turns include the
initial review and all incomplete turns. The ninth and every later ordinary turn require individual
authorization. The one finalization-only turn still has its own scope, clearance, and timing rules.
Kept the legacy fourth-turn verification and historical authorizations readable.

The [December decision](../decisions.md#eight-automatic-ordinary-review-turns--2026-12-07) supersedes
only the cap in the [October decision](../decisions.md#reviews-never-wait-on-approval-inside-five-turns-and-any-fresh-reviewer-may-continue).
See the [October implementation](2026-10-30-unblock-review-turns.md) and this item's
[acceptance criteria](../../qa/acceptance/MO-26-12-07-09.22.50.md).

The scaffold first exceeded its 16 KB budget, so the review paragraph was tightened within the
existing budget. Morpheus Context MCP served the admitted checkout. Codebase Memory MCP was absent
on the worker and its CLI repair did not reach operational mode. The author checked live source
and literals against the controller's graph handoff.

## Verification

All 553 tests passed across the six focused suites. They cover the validator and its directly affected
instructions, doctor, mirrored skills, scaffold, and workflow contracts.

```sh
pnpm exec vitest run tests/local-review.test.ts tests/agent-instructions.test.ts tests/doctor-instructions.test.ts tests/agentic-cto-skill.test.ts tests/init.test.ts tests/workflows.test.ts
```

The boundary fixtures cover the automatic eighth turn, independent authorization for the ninth
and tenth, incomplete turns, historical authorization and verification, and finalization before
and after the ordinary cap.

`pnpm typecheck`, `pnpm compile`, `pnpm morpheus pm index` and `morpheus complexity check`
passed. All three PM indexes stayed unchanged. The complexity check measured 40 changed-scope
functions against the enforced CCN limit of 15.

The shared workflow reads the checker from protected Morpheus main for consumers. Existing
project instructions are project-owned. The controller owns that rollout and independent review
of the exact revision it publishes.
