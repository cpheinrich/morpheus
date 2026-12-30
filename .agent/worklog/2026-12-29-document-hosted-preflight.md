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
