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
