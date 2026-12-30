---
date: 2026-12-29
agent: codex
roadmap: MO-26-12-29-18.08.52
tags: [engineering, devops]
outcome: review
summary: Use the hosted preflight in new project instructions and Firebase examples.
---

Generated agent instructions and both Firebase example callers now use the hosted source check from morpheus-enterprises/morpheus-workflows. Release jobs still depend on the verified main SHA. The Firebase release action remains a separate core dependency. No live workflow, release control, permission or existing project file changes.

## Test plan
- New assertions failed on the old path. Ran pnpm exec vitest run tests/init.test.ts tests/firebase-release.test.ts (108 passed) for the generated instructions and both example callers.
- Compared parsed core and standalone preflight at 7c98cba after resolving the core-only Apple runner selector to its hosted default. Verified both examples byte-for-byte except the workflow reference. Ran ruby test.rb in the standalone library and actionlint -shellcheck= -pyflakes= on both examples.
- Ran pnpm typecheck, pnpm compile, pnpm morpheus pm index, morpheus pm validate, morpheus complexity check (5 functions passed) and git diff --check. No release dispatched.

## Independent review

Independent review cleared 5e3e48cb. The hosted verifier preserves the SHA handoff, test gates and permissions. The runbook identifies the separate core action dependency. No findings.

CI found the longer workflow path pushed generated instructions to 16,019 characters. Shortened the surrounding paragraph without changing the limit. Ran pnpm exec vitest run tests/init.test.ts tests/firebase-release.test.ts tests/agent-instructions.test.ts successfully. The reviewer cleared the follow-up.

```morpheus-review
{
  "version": 2,
  "base": "397437e4edd229fae40b5dc6b1fc3c436b603d96",
  "reviewed": "5e3e48cb8c3884bd8e866f099eda24d5f098e6b2",
  "covered": "a2c366a0a9499a06b4d79d02269bfe6adc91437b",
  "authorSession": "01a2ba4e-092d-7381-84c3-543fbba5a6fe",
  "reviewerSession": "01a2c4b7-2c02-7eb1-a8ee-98bc1fe393f8",
  "risk": "normal",
  "elapsedMinutes": 1.5833333333333333,
  "timing": {
    "source": "clock",
    "durationMs": 95000,
    "evidence": "Factory 8543dd96-88d5-4178-a155-0b3109c077de controller 2026-12-30 02:11:07 UTC through 2026-12-30 02:12:42 UTC"
  },
  "outcome": "complete",
  "summary": "Independent review cleared 5e3e48cb. The hosted verifier preserves the SHA handoff, test gates and permissions. The runbook identifies the separate core action dependency. No findings.",
  "contextRead": [
    "AGENTS.md",
    ".agent/context-core.md",
    ".agent/decisions.md",
    ".agent/worklog/2026-12-29-document-hosted-preflight.md",
    ".agent/worklog/MO-26-11-04-00.19.43.md",
    "hq/product/roadmap/MO-26-12-29-18.08.52-document-hosted-preflight.md",
    "hq/product/roadmap/MO-26-09-10-21.58.31-share-firebase-release.md",
    "architecture.md",
    "docs/examples/firebase-release/README.md",
    "docs/runbooks/firebase-releases.md",
    "docs/runbooks/independent-review.md",
    "docs/runbooks/test-quality.md",
    "docs/runbooks/context-freshness.md"
  ],
  "findings": [],
  "followUps": [
    {
      "reviewerSession": "01a2c4b7-2c02-7eb1-a8ee-98bc1fe393f8",
      "commit": "a2c366a0a9499a06b4d79d02269bfe6adc91437b",
      "outcome": "cleared",
      "elapsedMinutes": 0.8833333333333333,
      "timing": {
        "source": "clock",
        "durationMs": 53000,
        "evidence": "Factory f5422745-bf7b-4ab3-8c94-7724dcc115d5 controller 2026-12-30 02:18:20 UTC through 2026-12-30 02:19:13 UTC"
      },
      "scopeReason": "CI identified a generated instruction length regression after the original review.",
      "summary": "Cleared the shorter external-action guidance and regenerated output. Required verification and the preflight SHA handoff are preserved."
    }
  ]
}
```
