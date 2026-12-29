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
