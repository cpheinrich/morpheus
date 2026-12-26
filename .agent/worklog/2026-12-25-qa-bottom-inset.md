# MO-26-12-25-20.33.04 — Bottom alignment for Screen QA

At a 19-point inset the 76-point navigation reserve puts the launcher center
117 points from the bottom. Hosts with no tab row can now opt out of that
reserve. Keep the default and docked keyboard handling. Tested 0, 19, 20,
33 and 34 point insets across three widths and the wrapped toolbar.
The graph covered the coordinator and layout. Context MCP was bound to a
different repository, so I searched this checkout with the CLI.

## Independent review

The initial review was incomplete. BAR-01 identified lost touches on the upper row of a wrapped toolbar. I retained the full wrapped hit area and added tests and active captures. The reviewer cleared the fix after inspecting all three captures and the successful 120-test run with two scene-dependent skips.

```morpheus-review
{
  "version": 2,
  "base": "aa82ff03f98f2b21b115343975ce7c48b57ce296",
  "reviewed": "de919237eba37d3644219f4978d54ec6dde36ff4",
  "covered": "602c933d9e92ab69878ddef809b50d4ad428c27d",
  "authorSession": "01a2ab06-ce6a-7d71-8d87-841f97c0bde1",
  "reviewerSession": "/root/bar_review",
  "risk": "high",
  "elapsedMinutes": 1.0166666666666666,
  "timing": {
    "source": "clock",
    "durationMs": 61000,
    "evidence": "Controller UTC clock 2026-12-26 04:37:16 UTC through 2026-12-26 04:38:17 UTC for /root/bar_review"
  },
  "outcome": "complete",
  "summary": "The initial review was incomplete. BAR-01 identified lost touches on the upper row of a wrapped toolbar. I retained the full wrapped hit area and added tests and active captures. The reviewer cleared the fix after inspecting all three captures and the successful 120-test run with two scene-dependent skips.",
  "contextRead": [
    "AGENTS.md",
    "docs/runbooks/independent-review.md",
    "docs/runbooks/test-quality.md",
    "docs/swift-packages.md",
    "hq/product/roadmap/MO-26-12-25-20.33.04-qa-bottom-inset.md",
    "hq/product/roadmap/MO-26-12-11-16.59.48-place-screen-qa-safe-area.md",
    ".agent/worklog/2026-12-11-place-screen-qa-safe-area.md"
  ],
  "findings": [
    {
      "id": "BAR-01",
      "severity": "substantive",
      "description": "Trimming wrapped controls excludes the first row center from the touch region.",
      "paths": [
        "packages/swift/ScreenQA/Sources/MorpheusScreenQA/ScreenCommentGesture.swift",
        "packages/swift/ScreenQA/Tests/MorpheusScreenQATests/ScreenQAHostLayoutTests.swift"
      ],
      "disposition": "fixed",
      "response": "Trim only single-row controls and assert full wrapped hit area across all five insets."
    }
  ],
  "initialOutcome": "incomplete",
  "followUps": [
    {
      "reviewerSession": "/root/bar_review",
      "commit": "602c933d9e92ab69878ddef809b50d4ad428c27d",
      "outcome": "cleared",
      "summary": "BAR-01 resolved. Both rows remain tappable and all three captures show unclipped controls.",
      "elapsedMinutes": 0.43333333333333335,
      "timing": {
        "source": "clock",
        "durationMs": 26000,
        "evidence": "Controller UTC clock 2026-12-26 04:39:08 UTC through 2026-12-26 04:39:34 UTC for /root/bar_review"
      }
    }
  ]
}
```
