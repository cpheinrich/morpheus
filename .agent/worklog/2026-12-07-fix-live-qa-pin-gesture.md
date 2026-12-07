---
date: 2026-12-07
agent: codex
roadmap: MO-26-12-07-13.25.11
outcome: review
tags: [engineering, ios, qa]
---

# Make Live QA long presses take effect on iPhone controls

A signed Evo Staging build with MorpheusScreenQA v0.3.0 opened Log exercise when the controller held the Track Exercise button for one second on a leased iPhone 15 Pro. The isolated session recorded ordinary frames, transcript turns and diagnostics and saved zero pins.

Factory run `8e00de33-fb94-4c9c-bb85-fc7f2433df44` used Codex GPT‑6.2 Sol on MacBook Pro. It reproduced the failure with a synthetic SwiftUI host and confirmed that button activation took precedence over the eligible Live QA hold. A dynamic UIKit failure requirement lets the button receive short taps and gives a stationary hold to the pin recognizer. The delegate preserves pan, scroll view and long-press recognizers and limits the priority to controls with the button accessibility trait. The package still uses the existing eligibility, screenshot, marker and haptic path. The imported patch matched its SHA-256 receipt.

The worker’s two simulator UI cases passed, covering one decodable pinned screenshot, the numbered badge, ordinary tap and scrolling, text editing and selection, and an excluded route. The controller passed all 62 ScreenQA tests on Xcode 27.2 and iOS 26.5. Package and Swift pin Node tests passed 25 of 25. Typecheck, compile and enforced complexity passed. Evo adoption owns exact released-package hardware and TestFlight verification.

Evo item EV-26-12-07-12.11.15 owns the physical repeat, open-call audio lookup and delivery. The controller's additional simulator case recorded the badge scaling up and expiring on the original screen after about 20 seconds. It checked the screenshot remained retained after the marker disappeared.

## Independent review

Cleared the exact gesture fix with four minor findings. Verified UIKit priority, capture guards, separate QA controls and actual simulator pixels.

```morpheus-review
{
  "version": 2,
  "base": "ce0eab4fb2e0c7f1615658b5b1f8c4e320f0f419",
  "reviewed": "39e58f6eaafd31859cb9ccc9da23c5104365d841",
  "covered": "39e58f6eaafd31859cb9ccc9da23c5104365d841",
  "authorSession": "01a23887-00e4-7e42-a53c-0c546a6c42b7",
  "reviewerSession": "26eb71db-3570-4a48-b01d-70ad7ae4b458",
  "risk": "normal",
  "elapsedMinutes": 3.44335,
  "timing": {
    "source": "runner",
    "durationMs": 206601,
    "evidence": "Factory 48051996-8d99-445c-83f8-ef3cbb456af2, admission cf601083-7dcf-43fa-bf29-2f2ab56a85cf. Guardian recorded duration and verified cleanup on MacBook Pro."
  },
  "outcome": "complete",
  "summary": "Cleared the exact gesture fix with four minor findings. Verified UIKit priority, capture guards, separate QA controls and actual simulator pixels.",
  "contextRead": [
    "hq/product/roadmap/MO-26-12-07-13.25.11-fix-live-qa-pin-gesture.md",
    "hq/product/roadmap/MO-26-12-07-12.10.55-add-live-qa-pins.md",
    ".agent/worklog/2026-12-07-fix-live-qa-pin-gesture.md",
    ".agent/worklog/2026-12-07-add-live-qa-pins.md",
    "docs/swift-packages.md",
    "docs/runbooks/independent-review.md",
    "AGENTS.md"
  ],
  "findings": [
    {
      "id": "R-01",
      "severity": "minor",
      "paths": [".agent/worklog/2026-12-07-fix-live-qa-pin-gesture.md"],
      "description": "The hardware adoption handoff should name the Evo work item.",
      "disposition": "fixed",
      "response": "Named EV-26-12-07-12.11.15 and its required acceptance above."
    },
    {
      "id": "R-02",
      "severity": "minor",
      "paths": ["packages/swift/ScreenQA/Sources/MorpheusScreenQA/ScreenCommentGesture.swift"],
      "description": "The accessibility hit test may run once per eligible recognizer.",
      "disposition": "disputed",
      "response": "This keeps the result specific to the touch location. Additional cache state has no demonstrated benefit on the tested gesture path."
    },
    {
      "id": "R-03",
      "severity": "minor",
      "paths": ["packages/swift/ScreenQA/Sources/MorpheusScreenQA/ScreenCommentGesture.swift"],
      "description": "The scheduling change may defer a button's visual response before the press is released.",
      "disposition": "disputed",
      "response": "The two test hosts confirmed short-tap activation. Pressed-state animation timing was outside the measured scenario."
    },
    {
      "id": "R-04",
      "severity": "minor",
      "paths": ["packages/swift/ScreenQA/Sources/MorpheusScreenQA/ScreenCommentGesture.swift"],
      "description": "The screen coordinate conversion was verified on full-screen iPhone windows.",
      "disposition": "disputed",
      "response": "This repair and its visual evidence cover Evo's full-screen iPhone path."
    }
  ]
}
```
