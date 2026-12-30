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
