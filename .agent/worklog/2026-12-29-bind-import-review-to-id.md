---
date: 2026-12-29
agent: codex
roadmap: MO-26-12-29-08.39.01
tags: [engineering, devops]
outcome: review
summary: Verify the repository ID before accepting an import review proof.
---

Bind the read-only import verification job and CLI proof gate to the same immutable GitHub repository ID used by the base checker. The verify-pr command reads GitHub's current owner/name only in the original repository. It fails before API access for missing or inconsistent identity. The separate Manager commands retain their existing fixed target.

No trigger, permission, bot, label, exact-head, receipt, policy or review requirement changes. No repository move. Static callers and the producer workflow remain separate follow-ups.

## Test plan
- pnpm exec vitest run tests/security-import-review.test.ts tests/check.test.ts tests/cli-check.test.ts tests/workflows.test.ts (369 passed). Includes a fake gh command for current and changed owners and rejection before any call for missing, mismatched or malformed identity. CLI tests reject a recycled path and unverified inputs.
- pnpm typecheck, pnpm compile, pnpm morpheus pm index, actionlint -shellcheck= -pyflakes= .github/workflows/review-metadata.yml, morpheus complexity check (12 functions passed), git diff --check.
- CI exercises the ordinary PR path. No live bot review or repository transfer was simulated on GitHub.

## Independent review

Independent high-risk review cleared the ID-bound verifier, CLI and metadata job with no findings. The reviewer verified a complete changed-owner proof in memory, rejected stale receipts, markers, mismatched heads and wrong IDs, confirmed the fixed Manager target and matched generated CLI artifacts byte for byte.

```morpheus-review
{
  "version": 2,
  "base": "d4ff682434b0cc3a9e99fe9d5c94bb976da5eda0",
  "reviewed": "447f57ab8665efa18b43ec5a7f132c7ebcf429e3",
  "covered": "447f57ab8665efa18b43ec5a7f132c7ebcf429e3",
  "authorSession": "01a2ba4e-092d-7381-84c3-543fbba5a6fe",
  "reviewerSession": "01a2c2ad-82c9-76d2-a90f-74e94bebbb17",
  "risk": "high",
  "elapsedMinutes": 1.8666666666666667,
  "timing": {
    "source": "clock",
    "durationMs": 112000,
    "evidence": "Factory ce64f657-da4f-4f24-aef8-fbd34e58eadd controller 2026-12-29 16:41:20 UTC through 2026-12-29 16:43:12 UTC"
  },
  "outcome": "complete",
  "summary": "Independent high-risk review cleared the ID-bound verifier, CLI and metadata job with no findings. The reviewer verified a complete changed-owner proof in memory, rejected stale receipts, markers, mismatched heads and wrong IDs, confirmed the fixed Manager target and matched generated CLI artifacts byte for byte.",
  "contextRead": [
    "AGENTS.md",
    ".agent/context-core.md",
    "hq/product/roadmap/MO-26-12-29-08.39.01-bind-import-review-to-id.md",
    ".agent/worklog/2026-12-29-bind-import-review-to-id.md",
    "docs/runbooks/independent-review.md",
    "architecture.md",
    "docs/runbooks/gh-manager.md",
    ".agent/worklog/2026-10-23-review-security-imports.md",
    "docs/runbooks/test-quality.md",
    "docs/runbooks/context-freshness.md"
  ],
  "findings": []
}
```
