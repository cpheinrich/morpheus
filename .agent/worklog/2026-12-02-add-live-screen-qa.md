---
date: 2026-12-02
agent: codex
roadmap: MO-26-12-02-13.05.42
tags: [engineering, ios, qa]
outcome: review
---

# Add live sessions to the native screen QA toolbar

The native QA toolbar can start, mute, and end an optional Live QA session. The shared
package handles foreground app-window evidence, throttling, coalescing, and teardown.
The app supplies eligibility, audio, connection state, and storage. The package guide
documents the Swift API and shows a synthetic transport and screen exclusion.

The first simulator build exposed missing explicit Combine and optional closure handling.
An unattached `UIWindow` in the package test runner could not get a UIKit render-server
snapshot, so the mask and JPEG tests exercise the production renderer with synthetic SwiftUI
pixels. The 320-point fixture also exposed a truncated Review label, which was corrected by
changing widths and spacing in the opted-in layout. The legacy contrast tests still exercise
the original toolbar appearance.

All 46 tests across the six Swift suites passed on an iPhone 17 Pro simulator using
iOS 26.5 and Xcode 27.2. The 11 package integration tests, typecheck, compile, roadmap
index check, and enforced complexity check passed. The simulator run includes rendered
synthetic toolbar fixtures for all six states. Actual foreground capture and navigation
across the host's screens require a consuming app to exercise the active scene.

The private patch goes to the delivery owner for downstream app and service verification,
independent review, and release.

The controller independently repeated all 46 simulator tests on Xcode 27.2, the 11 Swift package integration assertions, typecheck, compilation, PM index, and enforced complexity. The simulator recorded a UIKit QoS runtime warning associated with rendering. The consuming-app physical run remains separate.

## Independent review

The independent Fleet reviewer verified the exact Swift diff and the six synthetic simulator captures. The reviewer’s conditional clearance is satisfied by the host preflight documentation. The consuming Evo physical acceptance remains a separate check.

```morpheus-review
{
  "version": 2,
  "base": "c21061eb5627a1f77a78829585ccafce579d7ede",
  "reviewed": "25c34f96a4ba6db6ac2c17af5091a26d79a936a3",
  "covered": "e0e0cdb2d9b6b346bccb7a126f20de713cd04444",
  "authorSession": "01a23887-00e4-7e42-a53c-0c546a6c42b7",
  "reviewerSession": "96f78351-26fc-4414-8218-dd654a5bcb20",
  "risk": "high",
  "elapsedMinutes": 4.737933333333333,
  "timing": {
    "source": "runner",
    "durationMs": 284276,
    "evidence": "Factory run 785fdf9c-963b-4eb7-bcb2-8a36f26ab015, admission afae6c3f-9e48-4cc9-9762-4447a0feec90; terminal owned cleanup verified."
  },
  "outcome": "complete",
  "summary": "The independent Fleet reviewer verified the exact Swift diff and the six synthetic simulator captures. The reviewer’s conditional clearance is satisfied by the host preflight documentation. The consuming Evo physical acceptance remains a separate check.",
  "contextRead": [
    "hq/product/roadmap/MO-26-12-02-13.05.42-add-live-screen-qa.md",
    ".agent/worklog/2026-12-02-add-live-screen-qa.md",
    "docs/swift-packages.md",
    "docs/runbooks/independent-review.md",
    ".agent/decisions.md"
  ],
  "findings": [
    {
      "id": "LQA-01",
      "severity": "substantive",
      "paths": [
        "packages/swift/ScreenQA/Sources/MorpheusScreenQA/ScreenQAHost.swift",
        "packages/swift/ScreenQA/Sources/MorpheusScreenQA/ScreenQALiveSession.swift",
        "docs/swift-packages.md"
      ],
      "description": "An iOS microphone or authentication prompt during start deactivates the scene and cancels the call. A host that prompts there can silently fail on first use.",
      "disposition": "fixed",
      "response": "Documented scene-deactivation cancellation and the host requirement to obtain microphone permission and complete authentication before start. The optional control is available only after preflight.",
      "condition": {
        "paths": [
          "docs/swift-packages.md",
          ".agent/worklog/2026-12-02-add-live-screen-qa.md"
        ],
        "evidence": "Update only the Live Screen QA section and worklog to state scene deactivation cancels or ends the call and require microphone permission and authentication preflight. Run pnpm lint and morpheus review validate."
      },
      "conditionMet": "Only the Live Screen QA prose and this worklog changed after the reviewed SHA. pnpm lint passed on the prose fix and morpheus review validate was run before publication."
    },
    {
      "id": "LQA-02",
      "severity": "minor",
      "paths": [
        "packages/swift/ScreenQA/Sources/MorpheusScreenQA/ScreenQAHost.swift"
      ],
      "description": "Scene phase and UIKit notification signals overlap on deactivation.",
      "disposition": "disputed",
      "response": "Keep the existing redundant stop paths in the approved code so host and UIKit teardown stay explicit. Stop is idempotent."
    },
    {
      "id": "LQA-03",
      "severity": "minor",
      "paths": [
        "packages/swift/ScreenQA/Sources/MorpheusScreenQA/ScreenQAHost.swift"
      ],
      "description": "Live pause and route exclusion are not covered through the actual host container in the package tests.",
      "disposition": "disputed",
      "response": "The signed Evo host scenario exercises the live transport and app window; package fixtures already cover masking and eligibility separately."
    },
    {
      "id": "LQA-04",
      "severity": "minor",
      "paths": [
        "packages/swift/ScreenQA/Sources/MorpheusScreenQA/ScreenCommentView.swift"
      ],
      "description": "The compact 320-point toolbar is readable but cramped and has no two-digit Review-count capture.",
      "disposition": "disputed",
      "response": "The reviewer confirmed readable controls and the controller retained exact captures. Preserve the size and layout in the approved candidate pending Evo device measurements."
    }
  ]
}
```
