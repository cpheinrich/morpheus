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

## Independent review

Cleared PR #828 for the eight-turn policy. The validator accepts eight ordinary turns, counts incomplete turns, requires a separate authorization entry for every later ordinary turn, and keeps one bounded finalization turn outside the count. Legacy fourth-turn verification and historical authorization fixtures pass. The protected CI caller, compiled CLI, reviewer prompts, scaffold, and doctor agree on the change. The only finding is a non-blocking stale source comment. No substantive findings or open questions.

Implementation: Factory run `27b06a1b-036c-4070-aa8e-2d8eeeb4382d`, codex via studio-codex on `macbook-pro`. Exact candidate review: `ab4e4740-f4ab-4269-8341-919185ea696c`, codex via studio-codex on `macbook-pro`. Initial implementation: Factory run `fb9872a4-86e1-47ba-a3e5-8a37331a5e6d`, Codex via studio-codex on `macbook-pro`.

```morpheus-review
{
  "version": 2,
  "base": "98fc14a29bee7d91a6ef24dbdf6d81119f8b7b07",
  "reviewed": "8979e743f727d544ba9ae6db88787c36141ff030",
  "covered": "059ed1c512949db67a4ae42a5aeacf049dca2b97",
  "authorSession": "01a25202-e27d-7203-9a03-aab67cee3ecc",
  "reviewerSession": "01a25208-613b-7b61-8e0b-099710307909",
  "risk": "high",
  "elapsedMinutes": 3.118916666666667,
  "timing": {
    "source": "runner",
    "durationMs": 187135,
    "evidence": "Guardian process.json for admission 29db2e13-eb8f-4b52-9c79-b260c7999633; monotonic duration includes owned cleanup."
  },
  "outcome": "complete",
  "summary": "Cleared PR #828 for the eight-turn policy. The validator accepts eight ordinary turns, counts incomplete turns, requires a separate authorization entry for every later ordinary turn, and keeps one bounded finalization turn outside the count. Legacy fourth-turn verification and historical authorization fixtures pass. The protected CI caller, compiled CLI, reviewer prompts, scaffold, and doctor agree on the change. The only finding is a non-blocking stale source comment. No substantive findings or open questions.",
  "contextRead": [
    "AGENTS.md",
    ".agent/context-core.md",
    ".agent/decisions.md",
    "architecture.md",
    "docs/runbooks/independent-review.md",
    "docs/runbooks/test-quality.md",
    "docs/runbooks/device-bootstrap.md",
    "docs/runbooks/pm-workflow.md",
    "hq/product/roadmap/MO-26-12-07-09.22.50-raise-review-limit.md",
    "qa/acceptance/MO-26-12-07-09.22.50.md",
    ".agent/worklog/2026-12-07-raise-review-limit.md",
    ".agent/worklog/2026-10-30-unblock-review-turns.md",
    "hq/product/roadmap/MO-26-10-30-14.56.24-unblock-review-turns.md",
    ".agent/worklog/2026-10-23-bound-review-verification.md",
    ".agent/worklog/2026-09-18-raise-review-turns.md",
    "hq/product/roadmap/MO-26-09-18-07.36.00-raise-review-turns.md"
  ],
  "findings": [
    {
      "id": "REV-1",
      "severity": "minor",
      "description": "src/review/local.ts:33 and dist/review/local.js:31 still say authorization starts after five automatic turns. A maintainer reading the FollowUp schema could infer that turns six through eight require approval. Refer to the automatic limit without repeating its value, then regenerate the compiled comment.",
      "paths": [
        "src/review/local.ts",
        "dist/review/local.js"
      ],
      "disposition": "fixed",
      "response": "The schema comment now refers to the automatic cap without a numeric value. Recompiled the emitted JavaScript and verified the diff only changes the reviewed source and generated comment."
    }
  ]
}
```
