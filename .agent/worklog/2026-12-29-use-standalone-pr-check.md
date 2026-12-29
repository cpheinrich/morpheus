---
date: 2026-12-29
agent: codex
roadmap: MO-26-12-29-10.38.29
tags: [engineering, devops]
outcome: review
summary: Pin both conventions callers to the reviewed standalone workflow.
---

CI and review metadata now call the same reviewed standalone PR workflow commit c2059b357b50065730acad22d5180f7ca301e005. It rebuilds the allowed checker subset from the exact Morpheus event base for main targets. Other targets use the published checker. Existing callers can still use the original reusable workflow. Job names, permissions, draft handling and Security proof input are unchanged.

## Test plan
- The new caller assertion failed against both old references. An initial floating reference failed the immutable action rule. Pinned the reviewed commit in both jobs and kept the rule intact.
- pnpm exec vitest run tests/workflows.test.ts passed all 236 checks. Ran actionlint -shellcheck= -pyflakes= on both workflows, pnpm typecheck, pnpm compile, pnpm morpheus pm index, morpheus pm validate, morpheus complexity check (3 functions passed) and git diff --check.
- Verified standalone generation against two exact core revisions and replayed an accepted PR and rejected missing label while preparing the library. Confirm the exact base receipt in CI and review metadata on this PR before merge.
- Roll back both references together while the original workflow remains available.

## Independent review

The independent reviewer found no trust regression and conditionally cleared the change subject to correcting the review runbook. R1 is addressed in the covered documentation commit.

```morpheus-review
{
  "version": 2,
  "base": "e4d13ace3dab5f7b0d5fc828ca6139f2ee6d0c0c",
  "reviewed": "0da29a9f90d10124ac154b4580924da4883ff9b2",
  "covered": "3fc985e588c7be58e2c5489d65aafa4a1b31328d",
  "authorSession": "01a2ba4e-092d-7381-84c3-543fbba5a6fe",
  "reviewerSession": "01a2c31b-04f3-7de3-8f19-00da0fcb4064",
  "risk": "high",
  "elapsedMinutes": 1.5,
  "timing": {
    "source": "clock",
    "durationMs": 90000,
    "evidence": "Factory 1ff490d7-a879-43b9-9b9c-67559db1ce51 controller 2026-12-29 18:40:55 UTC through 2026-12-29 18:42:25 UTC"
  },
  "outcome": "complete",
  "summary": "The independent reviewer found no trust regression and conditionally cleared the change subject to correcting the review runbook. R1 is addressed in the covered documentation commit.",
  "contextRead": [
    "AGENTS.md",
    ".agent/context-core.md",
    "architecture.md",
    "docs/runbooks/independent-review.md",
    "docs/runbooks/test-quality.md",
    "docs/runbooks/context-freshness.md",
    "hq/product/roadmap/MO-26-12-29-10.38.29-use-standalone-pr-check.md",
    ".agent/worklog/2026-12-29-use-standalone-pr-check.md",
    "hq/product/roadmap/MO-26-11-17-21.42.37-trust-review-base.md",
    ".agent/worklog/2026-11-17-trust-review-base.md"
  ],
  "findings": [
    {
      "id": "R-1",
      "severity": "substantive",
      "description": "The independent review runbook still directed reviewers to a floating workflow and an event-base executable on every target, which would misidentify the checker on non-main PRs.",
      "paths": [
        "docs/runbooks/independent-review.md"
      ],
      "disposition": "fixed",
      "response": "Documented the pinned workflow, protected generator, exact event base for main targets and published checks elsewhere, retaining original consumer and tag guidance.",
      "condition": {
        "paths": [
          "docs/runbooks/independent-review.md",
          ".agent/worklog/2026-12-29-use-standalone-pr-check.md"
        ],
        "evidence": "Compare the corrected paragraph with both caller pins and checkout and install conditions, run git diff --check and morpheus review validate."
      },
      "conditionMet": "Both callers pin c2059b3. Verified the public workflow uses protected main for the generator, checks repository ID and main target before building the exact event base, and otherwise installs published checks. git diff --check passed. morpheus review validate initially rejected the two-character finding ID R1. Recorded the same finding as R-1 and repeated validation."
    }
  ]
}
```
