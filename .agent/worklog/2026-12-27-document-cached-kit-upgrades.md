---
roadmap: MO-26-12-27-19.26.32
date: 2026-12-27
agent: codex
tags: [engineering, devops]
---

# Document cached npm kit upgrades on Vercel

## Summary

Document how to upgrade a Git-pinned Morpheus kit in an existing standalone npm website. Keep the pnpm scaffold and custom host install steps intact. No runtime or deployment changes.

## Test plan

- Replayed a pinned Git update with two existing npm lockfiles. With the previous install present, `npm install --ignore-scripts --no-audit --no-fund --prefer-offline` reported up to date and the new reader export was missing. With the new lockfile, `npm ci --no-audit --no-fund --prefer-offline` installed the expected function in both cases. Compared the installed file with the merged artifact.
- Confirmed a Vercel preview could reuse the same build cache and build successfully with the clean install.
- `pnpm typecheck`, `pnpm compile`, `pnpm morpheus pm index`, `morpheus pm validate`, `git diff --check` and `pnpm exec vitest run tests/web-scaffold.test.ts` for the unchanged scaffold defaults.

## Open questions

None.

## Independent review
