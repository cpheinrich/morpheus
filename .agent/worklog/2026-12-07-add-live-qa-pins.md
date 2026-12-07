---
date: 2026-12-07
agent: codex
roadmap: MO-26-12-07-12.10.55
outcome: review
tags: [engineering, ios, qa]
---

# Add numbered pins to Live Screen QA

An enabled host can use the existing app window and manual QA badge for a deliberate long press during a Live QA call. Each accepted pin freezes one masked JPEG and its point and event. The numbered badge expires on the original screen after 20 seconds or disappears when that screen changes. The existing serial uploader prioritizes pinned frames and gives them up to one second to finish on normal hang-up.

Factory implementation run `834c0360-a772-4ed3-9099-ffd5f0b5c5f0` and hang-up follow-up run `b95371c4-2582-48c6-b953-6665bbb48a9c` used Codex GPT-6.2 Sol on the MacBook Pro. Both private patch digests matched their receipts. The controller ran all 61 package tests on isolated iOS 26.5 with Xcode 27.2 and all 25 package/pin Node tests. Typecheck, compile, package complexity and diff validation passed. Evo's adoption owns hardware placement, spoken pin lookup and App Store Connect evidence.

Pin uploads keep historical evidence separate from the current screen. A successful pin therefore leaves the ordinary frame comparison unchanged. The controller regression test sends a changed pinned image and verifies the same pixels can still become the current frame.

## Independent review

The independent reviewer cleared the placement, capture, frame ordering and teardown paths and found that ending a call from an excluded screen could drop a pin from an eligible screen. Removing the current-screen check and passing the route-specific regression and full simulator suite satisfied the reviewer’s condition. The review left two minor notes on conservative shutdown behavior and marker policy polling.

```morpheus-review
{
  "version": 2,
  "base": "c9950c134d604ebfafa73c37d8cbe155198b1bb6",
  "reviewed": "7eb06ecfacd23a8bbbaeb4b110ff39d988fd2e81",
  "covered": "e4d6032d91dfdc4bd234b3f140b00c85b1c4e420",
  "authorSession": "01a23887-00e4-7e42-a53c-0c546a6c42b7",
  "reviewerSession": "efaa049a-64fe-4415-a78f-d1f1972eb4e8",
  "risk": "normal",
  "elapsedMinutes": 2.5572166666666667,
  "timing": {
    "source": "runner",
    "durationMs": 153433,
    "evidence": "Factory run 7e6f5116-ccc2-4762-bcb2-d00326da9c02, admission e86d8353-5528-48e8-8bc1-31dcde642b0b, verified worker cleanup on MacBook Pro."
  },
  "outcome": "complete",
  "summary": "The independent reviewer cleared the placement, capture, frame ordering and teardown paths and found that ending a call from an excluded screen could drop a pin from an eligible screen. Removing the current-screen check and passing the route-specific regression and full simulator suite satisfied the reviewer’s condition. The review left two minor notes on conservative shutdown behavior and marker policy polling.",
  "contextRead": [
    "hq/product/roadmap/MO-26-12-07-12.10.55-add-live-qa-pins.md",
    "docs/swift-packages.md",
    ".agent/worklog/2026-12-07-add-live-qa-pins.md",
    ".agent/worklog/2026-12-02-add-live-screen-qa.md",
    ".agent/worklog/2026-12-04-keep-live-qa-connected.md",
    "docs/runbooks/independent-review.md"
  ],
  "findings": [
    {
      "id": "LQP-01",
      "severity": "substantive",
      "paths": [
        "packages/swift/ScreenQA/Sources/MorpheusScreenQA/ScreenQALiveSession.swift",
        "packages/swift/ScreenQA/Tests/MorpheusScreenQATests/ScreenQALiveTests.swift"
      ],
      "description": "Hang-up from an excluded current route drops a queued pin whose original screen still allows capture.",
      "disposition": "fixed",
      "response": "Removed the current route's capture-context requirement from checkHangUp. Added a held-send regression that switches to an excluded current route and delivers the pin from Projects before end.",
      "condition": {
        "paths": [
          "packages/swift/ScreenQA/Sources/MorpheusScreenQA/ScreenQALiveSession.swift",
          "packages/swift/ScreenQA/Tests/MorpheusScreenQATests/ScreenQALiveTests.swift",
          ".agent/worklog/2026-12-07-add-live-qa-pins.md"
        ],
        "evidence": "Remove only context?() != nil from checkHangUp. Add one route-specific regression where the current route becomes excluded after a pin is queued behind a held send and hangUp delivers the pin before end (pinsAtEnd == [[1]]). Run the complete MorpheusScreenQATests suite in an iOS simulator under Xcode 27.2 and package complexity."
      },
      "conditionMet": "The conditional range contains only the two requested Swift files. Xcode 27.2 on iOS 26.5 passed all 61 tests, including hangUpKeepsAcceptedPinsWhenTheCurrentRouteIsExcluded. Enforced complexity and git diff --check passed."
    },
    {
      "id": "LQP-02",
      "severity": "minor",
      "paths": [
        "packages/swift/ScreenQA/Sources/MorpheusScreenQA/ScreenQALiveSession.swift"
      ],
      "description": "Hang-up ends when a queued pin loses capture eligibility, which can also drop another still-eligible pin.",
      "disposition": "disputed",
      "response": "The one-second shutdown ends promptly when any pending evidence loses eligibility. This is the documented conservative interruption rule and keeps the close path bounded."
    },
    {
      "id": "LQP-03",
      "severity": "minor",
      "paths": [
        "packages/swift/ScreenQA/Sources/MorpheusScreenQA/ScreenQALiveSession.swift"
      ],
      "description": "A visible marker checks hit view and capture policy about 30 times per second.",
      "disposition": "disputed",
      "response": "Retain the small foreground-only loop while markers exist to keep detection of host hierarchy changes immediate. Evo's capture callback is bounded and this patch introduces no background marker polling."
    }
  ]
}
```
