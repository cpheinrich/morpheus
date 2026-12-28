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

Independent review cleared 373878990f43a84e3e658a6fe52ca10c1c1be688 with no findings. The reviewer checked the runbook against the existing scaffold and the supplied install evidence. No runtime changes.

```morpheus-review
{
  "version": 2,
  "base": "a380edce133b12a2139f7580160d34b87f15d4a2",
  "reviewed": "373878990f43a84e3e658a6fe52ca10c1c1be688",
  "covered": "373878990f43a84e3e658a6fe52ca10c1c1be688",
  "authorSession": "01a2ba4e-092d-7381-84c3-543fbba5a6fe",
  "reviewerSession": "01a2bab0-e3c0-7ae3-be67-a9c61295c801",
  "risk": "small",
  "elapsedMinutes": 1.1833333333333333,
  "timing": {
    "source": "clock",
    "durationMs": 71000,
    "evidence": "Controller UTC clock from Factory delegation c6278f50-e1e5-4cb0-a93e-0d1760f074f6 at 2026-12-28 03:28:04 UTC to completion observed 2026-12-28 03:29:15 UTC."
  },
  "outcome": "complete",
  "summary": "Independent review cleared 373878990f43a84e3e658a6fe52ca10c1c1be688 with no findings. The reviewer checked the runbook against the existing scaffold and the supplied install evidence. No runtime changes.",
  "contextRead": [
    "AGENTS.md",
    ".agent/context-core.md",
    "docs/runbooks/independent-review.md",
    "docs/runbooks/website.md",
    "architecture.md",
    "hq/product/roadmap/MO-26-12-27-19.26.32-document-cached-kit-upgrades.md",
    ".agent/worklog/2026-12-27-document-cached-kit-upgrades.md",
    "hq/product/roadmap/MO-26-12-27-18.57.50-share-reader-document.md",
    ".agent/worklog/2026-12-27-share-reader-document.md",
    "hq/product/roadmap/MO-26-07-28-003-consume-kit-git-dependency.md"
  ],
  "findings": []
}
```
