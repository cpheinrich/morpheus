---
date: 2026-12-12
roadmap: MO-26-12-12-01.42.15
tags: [engineering, ios, qa]
---

Chris selected Hairline. The existing QA windows now display a centered 164 × 12-point
capsule with an 80-point line and a compact glass tray with individual glass controls.
The app host requests hidden persistent overlays for eligible signed-in accounts.
The centered launcher remains tappable along its visible edge. Existing keyboard,
placement, modal and access handling stays with the overlay controller.

On iOS 27.2 the hosted probe supplies synthetic content and an inert Live transport
to capture light and dark appearances, assess label contrast and exercise placement,
Live status, mute, exit, tab navigation, keyboard avoidance and denied access.
The offscreen appearance regression checks Review and Exit glyph contrast against known
light and dark backgrounds with a light host accent. A UIWindow test reads the hosting
controller's Home indicator preference before and after access revocation and sign-out.
Native glass compositing is assessed in hosted app captures.

## Independent review

The follow-up cleared all three findings after checking both final result bundles and all nine replacement native captures.

```morpheus-review
{
  "version": 2,
  "base": "351b8b4122ffb45ed2c28d92e2f01ec7e430ea72",
  "reviewed": "f7eacb946244705e500aafd5f9c61b4902ade80b",
  "covered": "5738a3560d818d002faf23a35b767bc13fab3b97",
  "authorSession": "01a267be-15b6-7022-a193-0468d0f7ed74",
  "reviewerSession": "/root/hairline_package_review",
  "risk": "normal",
  "elapsedMinutes": 3.0381,
  "timing": {
    "source": "clock",
    "durationMs": 182286,
    "evidence": "Controller observed invocation boundaries 2026-12-12T09:50:09.311Z to 2026-12-12T09:53:11.597Z."
  },
  "outcome": "complete",
  "summary": "The follow-up cleared all three findings after checking both final result bundles and all nine replacement native captures.",
  "contextRead": [
    "AGENTS.md",
    "docs/runbooks/independent-review.md",
    "docs/runbooks/test-quality.md",
    "docs/swift-packages.md",
    ".agent/worklog/2026-11-22-improve-screen-qa-contrast.md",
    ".agent/worklog/2026-12-02-add-live-screen-qa.md",
    ".agent/worklog/2026-12-11-place-screen-qa-safe-area.md",
    ".agent/worklog/2026-12-11-compact-screen-qa-controls.md",
    ".agent/worklog/2026-12-12-style-screen-qa-hairline.md",
    "hq/product/roadmap/MO-26-11-22-22.22.12-improve-screen-qa-contrast.md",
    "hq/product/roadmap/MO-26-12-11-16.59.48-place-screen-qa-safe-area.md",
    "hq/product/roadmap/MO-26-12-11-17.38.02-compact-screen-qa-controls.md",
    "hq/product/roadmap/MO-26-12-12-01.42.15-style-screen-qa-hairline.md"
  ],
  "findings": [
    {
      "id": "HAIRLINE-1",
      "severity": "substantive",
      "description": "The scene fixture still expected the old corner frame.",
      "paths": [
        "packages/swift/ScreenQA/Tests/MorpheusScreenQATests/ScreenQAHostLayoutTests.swift"
      ],
      "disposition": "fixed",
      "response": "The fixture now checks the safe window midpoint and the 164 × 44-point launcher. The hosted tap and navigation test passed."
    },
    {
      "id": "HAIRLINE-2",
      "severity": "substantive",
      "description": "There was no test observing the host’s eligibility-scoped Home indicator preference.",
      "paths": [
        "packages/swift/ScreenQA/Sources/MorpheusScreenQA/ScreenQAHost.swift",
        "packages/swift/ScreenQA/Tests/MorpheusScreenQATests/ScreenQAHostLayoutTests.swift"
      ],
      "disposition": "fixed",
      "response": "The test reads UIHostingController before and after access revocation and sign-out. Forced hidden failed both ineligible checks."
    },
    {
      "id": "HAIRLINE-3",
      "severity": "substantive",
      "description": "The change removed the repeatable Review and Exit contrast regression.",
      "paths": [
        "packages/swift/ScreenQA/Tests/MorpheusScreenQATests/ScreenCommentToolbarAppearanceTests.swift"
      ],
      "disposition": "fixed",
      "response": "The restored test checks both glyphs with a light host tint in light and dark appearances. The pale glyph mutant failed the light checks. The final hosted captures verify native compositing."
    }
  ],
  "followUps": [
    {
      "reviewerSession": "/root/hairline_package_review",
      "commit": "5738a3560d818d002faf23a35b767bc13fab3b97",
      "outcome": "cleared",
      "elapsedMinutes": 0.8666666666666667,
      "timing": {
        "source": "clock",
        "durationMs": 52000,
        "evidence": "Controller observed invocation boundaries 2026-12-12T09:57:02Z to 2026-12-12T09:57:54Z."
      },
      "summary": "The follow-up cleared all three findings after checking both final result bundles and all nine replacement native captures."
    }
  ]
}
```
