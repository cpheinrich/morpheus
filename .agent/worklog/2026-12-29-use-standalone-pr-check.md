---
date: 2026-12-29
agent: codex
roadmap: MO-26-12-29-10.38.29
tags: [engineering, devops]
outcome: review
summary: Pin both conventions callers to the reviewed standalone workflow.
---

CI and review metadata now call the same reviewed standalone PR workflow commit c2059b357b50065730acad22d5180f7ca301e005. It rebuilds the allowed checker subset from the exact Morpheus event base for main targets. Other targets use the published checker. Existing callers can still use the original reusable workflow. Job names, permissions, draft handling and Security proof input are unchanged.

## Test plan
- The new caller assertion failed against both old references. An initial floating reference failed the immutable action rule. Pinned the reviewed commit in both jobs and kept the rule intact.
- pnpm exec vitest run tests/workflows.test.ts passed all 236 checks. Ran actionlint -shellcheck= -pyflakes= on both workflows, pnpm typecheck, pnpm compile, pnpm morpheus pm index, morpheus pm validate, morpheus complexity check (3 functions passed) and git diff --check.
- Verified standalone generation against two exact core revisions and replayed an accepted PR and rejected missing label while preparing the library. Confirm the exact base receipt in CI and review metadata on this PR before merge.
- Roll back both references together while the original workflow remains available.
