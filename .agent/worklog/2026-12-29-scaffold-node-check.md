---
date: 2026-12-29
agent: codex
roadmap: MO-26-12-29-17.38.31
tags: [engineering, devops]
outcome: review
summary: Generate hosted Node checks from the standalone workflow library.
---

New pnpm CI callers use the standalone node-ci.yml with contents read. The job still reports node / check. Both pnpm detection paths, required checks, event filters and existing project files stay unchanged. The core Node workflow retains its own runner and advanced options.

## Test plan
- Both new exact-job assertions failed against the old template. Ran pnpm exec vitest run tests/init.test.ts tests/onboarding.test.ts for scaffold and detection coverage. All 115 passed.
- Ran pnpm typecheck, pnpm compile, pnpm morpheus pm index, morpheus pm validate, morpheus complexity check (4 functions passed) and git diff --check.
- Rendered the compiled CI template with and without Node and custom rules paths. All four passed actionlint and referenced only standalone jobs.
- Standalone library #8 passed CI. Its shell steps passed a real project build locally and failed on missing scripts and lock drift. No live hosted project invocation yet.

## Independent review

Independent review cleared 6c91912b with no findings. Both pnpm detection paths generate the hosted node / check job with read-only access. Source, generated files and documentation agree.

```morpheus-review
{
  "version": 2,
  "base": "2b2a7a2234c3d7d18c43e3c4221dc945d955ad64",
  "reviewed": "6c91912bd06699cb02189f9ce2d942b36d221ff8",
  "covered": "6c91912bd06699cb02189f9ce2d942b36d221ff8",
  "authorSession": "01a2ba4e-092d-7381-84c3-543fbba5a6fe",
  "reviewerSession": "01a2c49b-8ef6-7693-935d-e61623805f67",
  "risk": "normal",
  "elapsedMinutes": 1.3666666666666667,
  "timing": {
    "source": "clock",
    "durationMs": 82000,
    "evidence": "Factory 9cbebcaa-14d9-49ea-b9f8-8eed22aab0fb controller 2026-12-30 01:40:58 UTC through 2026-12-30 01:42:20 UTC"
  },
  "outcome": "complete",
  "summary": "Independent review cleared 6c91912b with no findings. Both pnpm detection paths generate the hosted node / check job with read-only access. Source, generated files and documentation agree.",
  "contextRead": [
    "AGENTS.md",
    ".agent/context-core.md",
    "docs/runbooks/independent-review.md",
    "docs/runbooks/test-quality.md",
    "docs/runbooks/context-freshness.md",
    "architecture.md",
    ".agent/decisions.md",
    "hq/product/roadmap/MO-26-12-29-17.38.31-scaffold-node-check.md",
    ".agent/worklog/2026-12-29-scaffold-node-check.md",
    ".agent/worklog/2026-12-29-scaffold-standalone-checks.md"
  ],
  "findings": []
}
```
