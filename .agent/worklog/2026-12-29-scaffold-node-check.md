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
