---
date: 2026-12-29
agent: codex
roadmap: MO-26-12-29-16.38.43
tags: [engineering, devops]
outcome: review
summary: Generate standalone Firebase emulator checks for new consumer auth workflows.
---

New consumer auth scaffolds use the hosted Firebase checks from morpheus-enterprises/morpheus-workflows#7. Existing workflow files stay in place, including callers that still use the original workflow. No changes to event filters, permissions, cancellation, deployment or suite selection.

## Test plan
- The new regression failed on the old source and passed after switching it.
- Ran pnpm exec vitest run tests/consumer-auth.test.ts tests/workflows.test.ts -t 'scaffoldConsumerAuth|firebase-tests.yml' (32 passed) for writer behavior and the existing emulator contract.
- Ran actionlint on the compiled caller, pnpm typecheck, pnpm compile, pnpm morpheus pm index, morpheus pm validate, morpheus complexity check (4 functions passed) and git diff --check.
- The standalone hosted Auth emulator smoke passed in run 52643513812. No deployment, live app or Playwright run here.

## Independent review

Independent review cleared 08192960. The generated caller, compiled output, regression test and documentation match the standalone workflow contract and preserve existing callers. No findings.

```morpheus-review
{
  "version": 2,
  "base": "8f0bba4ce5e3ed11de55aaf575a7fab326814fa6",
  "reviewed": "081929608ec7ff5976cca292c29d6122c2c9cb5e",
  "covered": "081929608ec7ff5976cca292c29d6122c2c9cb5e",
  "authorSession": "01a2ba4e-092d-7381-84c3-543fbba5a6fe",
  "reviewerSession": "01a2c464-b5e0-7141-b7ed-f2d5f8d1ec95",
  "risk": "normal",
  "elapsedMinutes": 1.4,
  "timing": {
    "source": "clock",
    "durationMs": 84000,
    "evidence": "Factory addd5098-d483-459c-9e0f-4c034f519d28 controller 2026-12-30 00:41:03 UTC through 2026-12-30 00:42:27 UTC"
  },
  "outcome": "complete",
  "summary": "Independent review cleared 08192960. The generated caller, compiled output, regression test and documentation match the standalone workflow contract and preserve existing callers. No findings.",
  "contextRead": [
    "AGENTS.md",
    ".agent/context-core.md",
    "docs/runbooks/independent-review.md",
    "docs/runbooks/test-quality.md",
    "hq/product/roadmap/MO-26-12-29-16.38.43-scaffold-firebase-checks.md",
    ".agent/worklog/2026-12-29-scaffold-firebase-checks.md",
    ".agent/worklog/2026-08-19-add-consumer-auth.md",
    "docs/runbooks/consumer-auth.md",
    "docs/runbooks/website.md",
    "architecture.md"
  ],
  "findings": []
}
```
