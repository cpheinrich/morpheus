---
date: 2026-12-04
agent: codex
roadmap: MO-26-12-04-20.08.46
outcome: review
tags: [engineering, qa]
---

# Keep Live Screen QA connected through foreground interruptions

Foreground deactivation now cancels screenshot work and holds the established transport. Foreground ownership is checked against the original scene and normal app window. The original capture eligibility resumes on an active scene with a fresh frame. Connection attempts, true backgrounding, disconnection and account or window invalidation retain terminal behavior.

Factory implementation run `7fcea97e-b161-403f-93f8-3751fdbe9409` used Codex GPT-6.2 Sol on the MacBook Pro. The controller verified the private patch digest and checked it on Xcode 27.2 and an isolated iOS 26.5 simulator. The baseline Live suite passed 10 tests. The complete candidate package passed 52 tests, including uninterrupted live transport, an inactive capture window, pending upload cancellation, resumed capture and terminal invalidation. The package contract suite passed 11 tests. Typecheck, compile and enforced complexity passed. The consuming app will validate the physical OS permission flow separately.

## Independent review

Claude on the MacBook Pro cleared the exact candidate. It verified terminal teardown, call continuity, screenshot upload cancellation, and foreground ownership. Two minor findings and the controller's responses are recorded below.

Cleared the shared foreground interruption fix. The same authorized transport resumes fresh screenshot capture and terminal invalidation still closes it.

```morpheus-review
{
  "version": 2,
  "base": "52529ae13c33fba36972bccc7e63935ec1a560c9",
  "reviewed": "a38e8d227c88de97dc8abf9143d7e7f44ad9e3e2",
  "covered": "a38e8d227c88de97dc8abf9143d7e7f44ad9e3e2",
  "authorSession": "01a23887-00e4-7e42-a53c-0c546a6c42b7",
  "reviewerSession": "072f10cf-a8ec-47eb-9c15-89a1afc62540",
  "risk": "normal",
  "elapsedMinutes": 3.725983333333333,
  "timing": {
    "source": "runner",
    "durationMs": 223559,
    "evidence": "Factory run e6b4d4ef-5cfe-446e-bea0-24890c736057, Guardian process for admission 06adf9ea-cb97-456e-8848-22030fa9e7a1."
  },
  "outcome": "complete",
  "contextRead": [
    "hq/product/roadmap/MO-26-12-04-20.08.46-keep-live-qa-connected.md",
    ".agent/worklog/2026-12-04-keep-live-qa-connected.md",
    ".agent/worklog/2026-12-02-add-live-screen-qa.md",
    "hq/product/roadmap/MO-26-12-02-13.05.42-add-live-screen-qa.md",
    "docs/swift-packages.md"
  ],
  "findings": [
    {
      "id": "R01",
      "severity": "minor",
      "description": "Reviewer R1. The sampling and upload paths repeat activity or cancellation checks around callbacks.",
      "paths": [
        "packages/swift/ScreenQA/Sources/MorpheusScreenQA/ScreenQALiveSession.swift"
      ],
      "disposition": "disputed",
      "response": "Retained the checks across synchronous host policy and capture callbacks because they can update host state or trigger UIKit notifications before returning."
    },
    {
      "id": "R02",
      "severity": "minor",
      "description": "Reviewer R2. The updated documentation leaves a few short lines.",
      "paths": [
        "docs/swift-packages.md"
      ],
      "disposition": "disputed",
      "response": "Kept the reviewed text and its wrapping because the wording and documented behavior are clear."
    }
  ],
  "summary": "Cleared the shared foreground interruption fix. The same authorized transport resumes fresh screenshot capture and terminal invalidation still closes it."
}
```
