---
date: 2026-11-28
agent: codex
roadmap: MO-26-11-28-20.25.10
tags: [engineering, ios]
outcome: review
---

# Let Screen QA hosts hide batch notes

The Review sheet includes batch notes by default. Hosts that store individual
comments can set `showsBatchNotes: false` to omit the field. The Send All action,
editor, saved draft format and default sender behavior retain their existing contract.

The package's existing Xcode scheme passed all 39 tests on a disposable iPhone 17 Pro
simulator with Xcode 27.2 and iOS 26.5. The new parameterized test mounts Review
with and without notes, verifies its note accessory is requested only in the
enabled state, and attaches both synthetic renderings. The first capture used
UIKit hierarchy drawing and exported blank images. Rendering the hosted view
layer produced readable evidence in both states.

The 11 Swift-package contract tests, typecheck, compile, project index, complexity
and whitespace checks passed.

An isolated mutation forced the Notes field on. The opt-out parameter failed its
mounted-view assertion while the default parameter passed.

## Independent review

The independent reviewer confirmed that both Review states match the configuration and that Send All remains available. The reviewer noted that the opt-out case originally set the property after initialization. The test now passes the flag through the public initializer and separately verifies the default. All 40 local Swift package tests passed and both reviewed images matched the final captures.

```morpheus-review
{
  "version": 2,
  "base": "885f4b00b84e01027c4d71790958c03c259085f1",
  "reviewed": "c8dce827f0510ce17c2e2f2dc31291775f20dd23",
  "covered": "1aa436c04540d2ea1eb0d6565ad75917aa015b60",
  "authorSession": "01a1fb82-04ac-7af0-aa4f-7d383254c3ab",
  "reviewerSession": "/root/kairos_notes_package_review",
  "risk": "normal",
  "elapsedMinutes": 1.8320333333333334,
  "timing": {
    "source": "clock",
    "durationMs": 109922,
    "evidence": "Codex transcript recorded reviewer dispatch at 2026-11-29T04:32:18.522Z and the independent final verdict at 2026-11-29T04:34:08.444Z."
  },
  "outcome": "complete",
  "summary": "The independent reviewer confirmed that both Review states match the configuration and that Send All remains available. The reviewer noted that the opt-out case originally set the property after initialization. The test now passes the flag through the public initializer and separately verifies the default. All 40 local Swift package tests passed and both reviewed images matched the final captures.",
  "contextRead": [
    "AGENTS.md",
    "architecture.md",
    ".agent/decisions.md",
    "docs/swift-packages.md",
    "docs/runbooks/independent-review.md",
    "docs/runbooks/test-quality.md",
    "docs/runbooks/qa-comments.md",
    "docs/runbooks/pm-workflow.md",
    "hq/product/roadmap/MO-26-11-28-20.25.10-allow-hide-qa-notes.md",
    "hq/product/roadmap/MO-26-11-27-15.54.24-enroll-host-tailscale.md",
    ".agent/worklog/2026-11-20-add-qa-batch-notes.md",
    ".agent/worklog/2026-11-22-publish-swift-packages.md",
    ".agent/worklog/2026-11-28-allow-hide-qa-notes.md"
  ],
  "findings": [
    {
      "id": "NOTES-1",
      "severity": "minor",
      "description": "The opt-out test changed the public property after initialization and would pass if the initializer stopped honoring the documented false argument.",
      "paths": [
        "packages/swift/ScreenQA/Tests/MorpheusScreenQATests/ScreenCommentReviewTests.swift"
      ],
      "disposition": "fixed",
      "response": "The mounted cases pass their flag through the public initializer, and a targeted assertion covers the default. The complete package suite passed 40 tests and the two reviewed captures match the final images byte for byte."
    }
  ]
}
```
