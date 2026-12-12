---
date: 2026-12-11
roadmap: MO-26-12-11-16.59.48
tags: [engineering, ios, qa]
---

Screen QA's idle launcher and active toolbar now share the window's bottom band. The launcher
occupies the right corner. The toolbar gives each control its own padded surface and replaces
the launcher while QA is active. Placement captures taps without dimming the app.
The shared package removes the old tab anchor and keeps the public modifier as a no-op for
consumers on the old integration. A docked keyboard lifts the overlay clear of a typical
keyboard accessory row, and compact windows can wrap controls.

The iPhone 17 Pro package suite recorded 100 passes and two skips for tests that need an
app scene. The focused layout and appearance tests were repeated after adjusting the control
spacing. A separate app-hosted fixture exercised actual taps and frames on the simulator with
eligible and denied accounts, a sheet, and a keyboard. The fixture uses synthetic data.

Type checking, the 25 focused manifest and pin tests, compile, roadmap index and the
changed-function complexity check passed. Evo owns the release adoption and physical proof.

The first review caught unreachable upper pixels on the painted controls and a collision with
tab hit targets on short insets. The overlay now trims only the transparent upper margin.
A layout with no usable bottom strip, or a toolbar that wraps, floats higher to keep the
bottom app actions reachable. The focused hosted regression taps the visible top of the
launcher on an iPhone 17e and exercises the idle and active tab route on an iPhone SE.

## Independent review

The reviewer initially blocked the change for two touch-routing regressions. The follow-up cleared the corrected overlay after checking exact layout assertions, both hosted simulator runs, and seven final screenshots.

```morpheus-review
{
  "version": 2,
  "base": "ce9154e3fe6c94b95eede96005ed65f6d48b83cd",
  "reviewed": "0b6cde1d40171d1c820724d6194feb4b5f64c596",
  "covered": "44a072e79b3be8c7be1995a52b691fc8d7d12889",
  "authorSession": "01a267be-15b6-7022-a193-0468d0f7ed74",
  "reviewerSession": "/root/morpheus_screenqa_review",
  "risk": "normal",
  "elapsedMinutes": 2.5618666666666665,
  "timing": {
    "source": "clock",
    "durationMs": 153712,
    "evidence": "Controller observed invocation boundaries 2026-12-12T01:09:48.767Z to 2026-12-12T01:12:22.479Z."
  },
  "outcome": "complete",
  "summary": "The reviewer initially blocked the change for two touch-routing regressions. The follow-up cleared the corrected overlay after checking exact layout assertions, both hosted simulator runs, and seven final screenshots.",
  "contextRead": [
    "AGENTS.md",
    "docs/swift-packages.md",
    "docs/runbooks/test-quality.md",
    ".agent/worklog/2026-12-11-place-screen-qa-safe-area.md",
    ".agent/worklog/2026-12-09-anchor-screen-qa-bottom.md",
    ".agent/worklog/2026-11-22-publish-swift-packages.md",
    "hq/product/roadmap/MO-26-12-11-16.59.48-place-screen-qa-safe-area.md",
    "hq/product/roadmap/MO-26-12-11-06.02.03-wait-testflight-beta-readiness.md",
    "hq/product/roadmap/MO-26-12-09-08.50.15-anchor-screen-qa-bottom.md",
    "hq/product/roadmap/MO-26-12-08-22.47.16-simplify-screen-qa-overlay.md"
  ],
  "findings": [
    {
      "id": "R-01",
      "severity": "substantive",
      "description": "The touch region excluded part of the visible launcher and toolbar buttons.",
      "paths": [
        "packages/swift/ScreenQA/Sources/MorpheusScreenQA/ScreenCommentGesture.swift"
      ],
      "disposition": "fixed",
      "response": "The overlay trims the transparent margin using the painted dimensions. An exact boundary test and a hosted tap near the launcher's upper edge passed."
    },
    {
      "id": "R-02",
      "severity": "substantive",
      "description": "The zero-inset and wrapped layouts could cover navigation hit targets.",
      "paths": [
        "packages/swift/ScreenQA/Sources/MorpheusScreenQA/ScreenCommentGesture.swift"
      ],
      "disposition": "fixed",
      "response": "The overlay floats higher when the bottom strip is unavailable or the toolbar wraps. The SE captures and exact bounds verify separation, while the hosted test exercises navigation and exit."
    }
  ],
  "followUps": [
    {
      "reviewerSession": "/root/morpheus_screenqa_review",
      "commit": "44a072e79b3be8c7be1995a52b691fc8d7d12889",
      "outcome": "cleared",
      "elapsedMinutes": 1.3896333333333333,
      "timing": {
        "source": "clock",
        "durationMs": 83378,
        "evidence": "Controller observed invocation boundaries 2026-12-12T01:14:51.949Z to 2026-12-12T01:16:15.327Z."
      },
      "summary": "The same reviewer inspected the fixes, exact geometry, both hosted runs and seven final captures and cleared both substantive findings. The SE fixture's first active assertion started on the same tab, so the reviewer relied on frame checks and screenshots for active separation."
    }
  ]
}
```
