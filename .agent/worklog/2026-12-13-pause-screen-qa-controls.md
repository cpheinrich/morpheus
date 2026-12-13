---
date: 2026-12-13
roadmap: MO-26-12-13-12.10.18
tags: [engineering, ios, qa]
---

Add a disabled presentation for an available batch handoff and omit empty explanatory text.
The pause suppresses new queue requests while the existing persisted handoff retry path remains
available. Hosts can use the existing optional Live QA and reviewer adapters independently.

The package suite passed 103 tests with two scene-dependent skips. An app-hosted simulator test verified the disabled switch and ordinary send. All 22 focused session tests passed after extending the persisted handoff retry test.

## Independent review

The reviewer inspected the final simulator capture and cleared the package after the focused regression proved that pausing new handoffs still lets a previously selected batch retry without reuploading reports.

```morpheus-review
{
  "version": 2,
  "base": "ce73bb0ac03102cabeec1f7d92b39c46e5661204",
  "reviewed": "5805d287ce27702f8f3f7904b353c3109706140a",
  "covered": "13ddc87c4393f4019710669180e4fb6fa0ce048d",
  "authorSession": "01a267be-15b6-7022-a193-0468d0f7ed74",
  "reviewerSession": "/root/pause_package_review",
  "risk": "normal",
  "elapsedMinutes": 1.85,
  "timing": {
    "source": "clock",
    "durationMs": 111000,
    "evidence": "Initial review from 2026-12-13 20:16:02 UTC to 2026-12-13 20:17:53 UTC observed by controller."
  },
  "outcome": "complete",
  "summary": "The reviewer inspected the final simulator capture and cleared the package after the focused regression proved that pausing new handoffs still lets a previously selected batch retry without reuploading reports.",
  "contextRead": [
    "AGENTS.md",
    "docs/runbooks/independent-review.md",
    "docs/runbooks/test-quality.md",
    "docs/swift-packages.md",
    ".agent/worklog/2026-12-13-pause-screen-qa-controls.md",
    ".agent/worklog/2026-11-22-publish-swift-packages.md",
    ".agent/worklog/2026-11-28-allow-hide-qa-notes.md",
    "hq/product/roadmap/MO-26-12-13-12.10.18-pause-screen-qa-controls.md",
    "hq/product/roadmap/MO-26-12-13-00.22.58-refine-floating-screen-qa.md"
  ],
  "findings": [
    {
      "id": "QA-PAUSE-1",
      "severity": "substantive",
      "description": "The original retry test bypassed the configuration that pauses new handoffs.",
      "paths": [
        "packages/swift/ScreenQA/Tests/MorpheusScreenQATests/ScreenQASessionTests.swift",
        "packages/swift/ScreenQA/Sources/MorpheusScreenQA/ScreenQAHost.swift"
      ],
      "disposition": "fixed",
      "response": "Route the existing relaunched draft retry through a paused configuration while retaining the original queue and no-resend assertions.",
      "condition": {
        "paths": [
          "packages/swift/ScreenQA/Tests/MorpheusScreenQATests/ScreenQASessionTests.swift"
        ],
        "evidence": "Exercise the restored retry through the paused configuration and pass both it and the paused fresh-send regression."
      },
      "conditionMet": "Only ScreenQASessionTests.swift changed after the initial review. All 22 selected ScreenQASessionTests passed on iOS 27.2, including aFailedHandoffRetriesAfterRelaunchWhileNewHandoffsArePaused and pausedHandoffStillSendsCommentsWithoutQueueing."
    }
  ]
}
```
