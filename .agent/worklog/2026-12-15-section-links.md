---
date: 2026-12-15
roadmap: MO-26-12-14-23.55.59
tags: [web, engineering]
---

# Keyboard and touch section links

[Roadmap](../../hq/product/roadmap/MO-26-12-14-23.55.59-enable-section-link-access.md) · [Issue 771](https://github.com/cpheinrich/morpheus/issues/771)

The previous hover-only portal did not exist before a mouse move. Native links now follow
the page controls in heading order. Focus reveals each link and scrolls its heading into view.
A tap reveals the link without copying. A second tap on the link copies the URL. The portal
key tracks the heading node so a generated fragment update preserves focus. The first test
run caught a stale link when keyed by fragment.

- Ran both section link suites with `pnpm exec vitest run tests/section-links*.test.*`.
  All 31 checks passed across the React surface and its ID and fragment helpers.
- Ran `pnpm typecheck`, `pnpm compile`, focused oxlint and `morpheus complexity check --base origin/main`.
  Complexity passed across 52 changed functions including tests.
- Inspected the compiled component with a synthetic local Playwright page in Chromium and
  WebKit at 1440 px (hover), 1024 px (keyboard, Option-Tab in WebKit) and 390 px (touch).
  All six paths revealed an in-bounds icon, set the exact address with query and fragment,
  wrote that same URL to a clipboard spy and showed the confirmation.
- Independent review uncovered incorrect link ordering after unfolding, a possible missing
  iOS tap event, and missing feedback on activation without focus. Reproduced three failures
  in regression tests and switched to one ordered portal and touch pointer release.
- Verified the final build in iPhone 16 Simulator Safari on iOS 26.5. The first XCUITest missed
  the short-lived announcement despite the visible check mark. The final synthetic fixture
  retained the first live status and fragment in a separate output. XCUITest tapped the heading,
  then the revealed link, and found “Link copied #overview” with the native clipboard API.
