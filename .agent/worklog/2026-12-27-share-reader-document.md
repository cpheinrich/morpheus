---
roadmap: MO-26-12-27-18.57.50
date: 2026-12-27
agent: codex
tags: [engineering, devops]
---

# Share library reader document preparation

## Summary

- Expose `prepareBookReaderHtml` beside the existing research library verifier. Two hosts already use this exact DOM transformation. Native browser APIs cover it without another package.
- Correct the runbook to use a sandboxed srcdoc and a no-referrer policy. The host still verifies the asset and owns the iframe. No sanitizer, viewer, access or storage change.
- Run Playwright's configured browser directory and include library changes in browser CI. Check browser imports against CI scope.

## Test plan

- `pnpm exec vitest run tests/ci-scope.test.ts tests/research-library-reader.test.ts tests/research-library.test.ts` passed 50 tests. The reader tests first failed without the export.
- `pnpm test:qa-browser` passed all 68 browser tests including isolated chapter navigation. A synthetic document also produced byte-identical output to both existing hosts in Chromium and WebKit.
- `pnpm typecheck`, `pnpm compile`, `pnpm morpheus pm index`, `morpheus pm validate`, `morpheus complexity check`, `git diff --check` passed.

## Open questions

None. Host imports will follow independently.

## Independent review
