---
date: 2026-12-22
roadmap: MO-26-12-22-13.39.52
tags: [engineering, web]
---

# Restore right-click web QA

Both the mounted production panel and local preview now let the site handle ordinary
clicks. Only right-click places a pin. Shift+right-click keeps the browser menu.
Page scope is selected in the composer. Removed the mode switches, page Enter
interception, crosshair, preview hover highlight and separate page-pin button.

Ran pnpm typecheck, pnpm compile, pnpm morpheus pm index, morpheus complexity check,
and pnpm exec vitest run tests/qa-web*.test.ts tests/qa-preview.test.ts tests/qa-comments.test.ts
for the shared panels, launch messaging and transport. All 226 passed. Complexity passed.
The first browser run exposed an incorrect selector in the over-budget fixture.
Corrected it and ran pnpm exec playwright test tests/browser/qa-web-production.spec.ts
--workers=1 in Chromium and WebKit (8 passed). Inspected both short viewport sizes
and the local preview column. Hosted consumers must update their pinned revision.

## Independent review

The independent reviewer cleared both panels without findings. They inspected the tests and four screenshots, including readable right-click instructions and the short scrolling composer. They did not rerun the suites.

```morpheus-review
{
  "version": 2,
  "base": "3936aa90f045a280da968e8ba337eaa6f3361ca0",
  "reviewed": "d1e4f62abead695d1dcc7edf5c042591d2755c9d",
  "covered": "d1e4f62abead695d1dcc7edf5c042591d2755c9d",
  "authorSession": "01a29fb2-00cc-7651-b6d4-bba2cb6e8dae",
  "reviewerSession": "/root/shared_qa/review",
  "risk": "normal",
  "elapsedMinutes": 1.3670833333333334,
  "timing": {
    "source": "clock",
    "durationMs": 82025,
    "evidence": "Controller Date.now() around /root/shared_qa/review from 1797975852768 to 1797975934793 milliseconds UTC."
  },
  "outcome": "complete",
  "summary": "The independent reviewer cleared both panels without findings. They inspected the tests and four screenshots, including readable right-click instructions and the short scrolling composer. They did not rerun the suites.",
  "contextRead": [
    "hq/product/roadmap/MO-26-12-22-13.39.52-restore-qa-right-click.md",
    "docs/runbooks/qa-comments.md",
    ".agent/worklog/2026-11-15-ship-web-qa-comments.md",
    ".agent/worklog/2026-12-22-restore-qa-right-click.md"
  ],
  "findings": []
}
```
