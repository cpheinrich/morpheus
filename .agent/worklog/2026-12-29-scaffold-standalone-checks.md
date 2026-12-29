---
date: 2026-12-29
agent: codex
roadmap: MO-26-12-29-11.08.45
tags: [engineering, devops]
outcome: review
summary: Use the standalone PM and PR checks in new projects and recognize them during onboarding.
---

New CI and review metadata templates call the standalone Morpheus PM and PR workflows. Onboarding recognizes projects using either the original or standalone checks and suggests the standalone PM workflow. Existing project files, event filters, grants, HQ rules paths, Node CI and native delivery are unchanged. This handles the convention checks only.

## Test plan
- Saw the new static scaffold and standalone detection cases fail before the change. pnpm exec vitest run tests/init.test.ts tests/onboarding.test.ts tests/workflows.test.ts passed all 350 tests.
- Generated static and pnpm workflows with HQ rules using the compiled templates. Verified both onboarding detections for each, and ran actionlint -shellcheck= -pyflakes= on all four files.
- Ran pnpm typecheck, pnpm compile, pnpm morpheus pm index, morpheus pm validate, morpheus complexity check (11 functions passed) and git diff --check. CI runs the full suites.

## Independent review

Independent review cleared the scaffolds and onboarding with no findings. The reviewer reproduced compiled artifacts, checked static and Node callers with and without HQ rules, and verified compatibility with the released workflow inputs and permissions.

```morpheus-review
{
  "version": 2,
  "base": "65021db7ae0b0d7eb640dbda914bc48a6e8b79ed",
  "reviewed": "49ad253abff8a676fd708bd49ef53571ecbf71fd",
  "covered": "49ad253abff8a676fd708bd49ef53571ecbf71fd",
  "authorSession": "01a2ba4e-092d-7381-84c3-543fbba5a6fe",
  "reviewerSession": "01a2c336-d629-7d90-b568-cce183ab4e22",
  "risk": "normal",
  "elapsedMinutes": 1.6,
  "timing": {
    "source": "clock",
    "durationMs": 96000,
    "evidence": "Factory dc774b13-ef26-444e-98af-8beae9eb32e1 controller 2026-12-29 19:11:19 UTC through 2026-12-29 19:12:55 UTC"
  },
  "outcome": "complete",
  "summary": "Independent review cleared the scaffolds and onboarding with no findings. The reviewer reproduced compiled artifacts, checked static and Node callers with and without HQ rules, and verified compatibility with the released workflow inputs and permissions.",
  "contextRead": [
    "AGENTS.md",
    ".agent/context-core.md",
    "architecture.md",
    ".agent/decisions.md",
    "docs/runbooks/independent-review.md",
    "docs/runbooks/test-quality.md",
    "hq/product/roadmap/MO-26-12-29-11.08.45-scaffold-standalone-checks.md",
    ".agent/worklog/2026-12-29-scaffold-standalone-checks.md",
    "hq/product/roadmap/MO-26-07-29-030-onboarding-checklist-morpheus.md",
    ".agent/worklog/2026-12-29-use-standalone-pr-check.md"
  ],
  "findings": []
}
```
