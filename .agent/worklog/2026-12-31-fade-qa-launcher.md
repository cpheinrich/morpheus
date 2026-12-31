---
roadmap: MO-26-12-31-00.00.04
tags: [engineering]
---

# Fade the idle Screen QA launcher

Full-screen hosts can hide their own controls with an animation, but a separate
launcher window previously vanished at once. Use UIKit's existing opacity animation
and disable hit testing and accessibility immediately. A reveal during the animation
restores alpha so the old completion cannot hide the launcher. Keep the default
immediate and respect Reduce Motion. No new dependencies.

The graph bootstrap found an incompatible running generation. Inspected the
pinned host, gesture coordinator and layout tests directly. Checked typecheck,
compile, pm index and complexity. Focused the simulator run on ScreenQAHostLayoutTests
for overlay visibility, touch routing and presentation geometry.

The package runner has no connected scene. The initial scene requirement failed,
so used a standalone window for the transition test. The focused Swift Testing
run passed on iPhone 17 Pro (26.5), with the two existing scene-only tests skipped.

## Independent review

The reviewer conditionally cleared the change after requiring a check for premature hiding. Added assertions immediately after each fade request and verified the focused simulator suite passed with the two existing scene skips.

```morpheus-review
{
  "version": 2,
  "base": "58731b5451cbe2da62476d76970be013a2448c50",
  "reviewed": "362fa9a9d5e8b1e5c621e5ac266cdd554bfe5824",
  "covered": "14008e7defb3b04c7fecb291113c81af7fa5cc97",
  "authorSession": "01a2cb1a-2c47-7453-bee9-f5912cf38316",
  "reviewerSession": "/root/fade_review",
  "risk": "normal",
  "elapsedMinutes": 0.8666666666666667,
  "timing": {
    "source": "clock",
    "durationMs": 52000,
    "evidence": "UTC clock around /root/fade_review from 2026-12-31T08:02:34Z through 2026-12-31T08:03:26Z."
  },
  "outcome": "complete",
  "summary": "The reviewer conditionally cleared the change after requiring a check for premature hiding. Added assertions immediately after each fade request and verified the focused simulator suite passed with the two existing scene skips.",
  "contextRead": [
    "AGENTS.md",
    "morpheus.json",
    "docs/runbooks/test-quality.md",
    "docs/swift-packages.md",
    ".agent/decisions.md",
    ".agent/worklog/2026-12-31-fade-qa-launcher.md",
    "hq/product/roadmap/MO-26-12-31-00.00.04-fade-qa-launcher.md",
    "hq/product/roadmap/MO-26-12-11-16.59.48-place-screen-qa-safe-area.md"
  ],
  "findings": [
    {
      "id": "F01",
      "severity": "substantive",
      "description": "The test allowed the launcher to hide synchronously instead of fading.",
      "paths": [
        "packages/swift/ScreenQA/Tests/MorpheusScreenQATests/ScreenQAHostLayoutTests.swift"
      ],
      "disposition": "fixed",
      "response": "Assert the window stays unhidden immediately after each fade request.",
      "condition": {
        "paths": [
          "packages/swift/ScreenQA/Tests/MorpheusScreenQATests/ScreenQAHostLayoutTests.swift",
          ".agent/worklog/2026-12-31-fade-qa-launcher.md"
        ],
        "evidence": "Preserve rapid reveal and immediate hide assertions, check repeated hide and run ScreenQAHostLayoutTests on simulator."
      },
      "conditionMet": "The updated fade test and focused suite passed on iPhone 17 Pro, iOS 26.5."
    }
  ]
}
```
