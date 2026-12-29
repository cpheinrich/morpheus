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
