---
date: 2026-12-09
roadmap: MO-26-12-09-08.50.15
tags: [engineering, ios, qa]
---

The user confirmed one round button to the left of the tabs and a compact bar directly above
that row while QA is active. The shared package extends the existing overlay windows with an
anchor from the host's bottom navigation. It removes the Move button, position persistence,
and the old access prompt. App UI stays available through the existing touch routing.

Factory run `7da548bc-8e9b-474e-84d7-65cf54020756` returned the verified private patch using
Codex Standard on MacBook Pro slot 2. The worker verified package and host scene behavior in
an iPhone 17e simulator, including keyboard, sheets, a camera fixture, and accessibility size.
The controller integrated the previously merged manual Batch ID, then reduced the visible
bar from 52 to 42 points with the 44-point action hit areas intact. The 46-point toolbar
layout stops 6 points above the app's row. Native tests and visual proof cover the integrated
candidate before review.

Evo's downstream change owns the single signed iPhone safe-area check using an offline QA
fixture. The rollout starts with Evo, then applies to the other current package consumers.

## Independent review

The independent review cleared the fixed bottom layout and inspected all eight simulator captures. I corrected the right-to-left keyboard and tabless fallback so the launcher stays on the same side as its navigation slot. The compatibility configuration field remains available for existing consumers.

```morpheus-review
{
  "version": 2,
  "base": "945d2ac9a815084a8c447a9d56c010df40be42de",
  "reviewed": "6207cce5d3a2b17239e686d8f23aaba987b897dd",
  "covered": "c4554ab0b2272e7e71991f4aecad05ecb21f3310",
  "authorSession": "01a23887-00e4-7e42-a53c-0c546a6c42b7",
  "reviewerSession": "7a8c9086-27d1-4ffa-9d2c-89c43370c164",
  "risk": "normal",
  "elapsedMinutes": 3.3638666666666666,
  "timing": {
    "source": "runner",
    "durationMs": 201832,
    "evidence": "Factory af6a2416-64e1-43e2-a7b1-cecd271d93af, admission 27c237d9-cf4e-407f-8313-9e8878a0642f. Guardian measured the invocation and verified cleanup on MacBook Pro."
  },
  "outcome": "complete",
  "summary": "The independent review cleared the fixed bottom layout and inspected all eight simulator captures. I corrected the right-to-left keyboard and tabless fallback so the launcher stays on the same side as its navigation slot. The compatibility configuration field remains available for existing consumers.",
  "contextRead": [
    "hq/product/roadmap/MO-26-12-09-08.50.15-anchor-screen-qa-bottom.md",
    ".agent/worklog/2026-12-09-anchor-screen-qa-bottom.md",
    ".agent/worklog/MO-26-12-08-22.47.16.md",
    "docs/runbooks/test-quality.md",
    "docs/swift-packages.md",
    "hq/product/roadmap/MO-26-12-08-22.47.16-simplify-screen-qa-overlay.md",
    ".agent/worklog/2026-12-02-add-live-screen-qa.md",
    ".agent/worklog/2026-11-22-improve-screen-qa-contrast.md"
  ],
  "findings": [
    {
      "id": "R-01",
      "severity": "minor",
      "description": "An RTL launcher moved to the opposite side when the navigation row could not anchor it.",
      "paths": [
        "packages/swift/ScreenQA/Sources/MorpheusScreenQA/ScreenCommentGesture.swift",
        "packages/swift/ScreenQA/Sources/MorpheusScreenQA/ScreenQAHost.swift",
        "packages/swift/ScreenQA/Tests/MorpheusScreenQATests/ScreenQAHostLayoutTests.swift"
      ],
      "disposition": "fixed",
      "response": "Forward the host layout direction to the fallback geometry, and verify the exact launcher slot with an RTL row covered by the keyboard. The LTR frames used in the reviewed captures are unchanged."
    },
    {
      "id": "R-02",
      "severity": "minor",
      "description": "The previous access explanation is still accepted and does not carry a compiler deprecation marker.",
      "paths": [
        "packages/swift/ScreenQA/Sources/MorpheusScreenQA/ScreenQAHost.swift"
      ],
      "disposition": "disputed",
      "response": "Keep the existing source-compatible configuration field during rollout. The Swift package guide documents that this UI no longer uses the explanation."
    }
  ]
}
```
