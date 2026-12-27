---
date: 2026-12-26
roadmap: MO-26-12-26-14.38.42
tags: [engineering, ios, qa]
---

# Spoken iOS QA references

The full session UUID remains the storage key. A three-character code alone can collide, so the package requests an atomic project-wide binding before sending any pin and shows the issued ID only after reservation. A failure preserves the draft. The host owns authorization and the durable lookup, including recovery of an existing binding after relaunch. Existing hosts retain their legacy receipts until they enroll. No historical records change.

The system alert uses its title for clipboard confirmation. The simulator fixture linked the instrumented package objects with profiling enabled after a first attempt missed the LLVM profile runtime. The ordinary and handoff sends both copied the exact synthetic ID. Review before Send showed no speculative ID. The initial package run on iOS 26.5 passed 122 tests and skipped two that require a host window scene. The final run passed 123 with the same two skips and no failures.

Both skill providers and the installed guide now treat a bare receipt as work through merge. Explicit read-only requests and ongoing local QA sessions keep their scope. The scaffold, guide and package contract suites passed 133 tests. Type checking, compilation, index generation and validation passed. The first complexity check found the upload loop above its limit. Extracting reservation and its stale-account check brought it back within policy.

## Independent review

Independent review found that Swift canonical equality could let the Kelvin sign pass as K. The reviewer cleared the change on condition that the prefix and returned receipt require ASCII and that regression tests and complexity checks pass. The fix met those conditions. The reviewer inspected both success alerts and Review. The two window-scene tests skipped in the package runner, so a disposable app host also verified the alert layouts and clipboard.

```morpheus-review
{
  "version": 2,
  "base": "0ae86e58451451adfcdbea4878d650765cb4da34",
  "reviewed": "87637057c8c884ef91267cf60fdca675366e402b",
  "covered": "0b517dd05d00976a71b38c1b68e935d2283b448d",
  "authorSession": "01a2b482-d750-7cb2-a017-97dfb1c03343",
  "reviewerSession": "/root/morpheus/receipt_review",
  "risk": "high",
  "elapsedMinutes": 1.6666666666666667,
  "timing": {
    "source": "clock",
    "durationMs": 100000,
    "evidence": "UTC clock readings bracketing the initial turn for /root/morpheus/receipt_review on 2026-12-26, 22:45:50 to 22:47:30."
  },
  "outcome": "complete",
  "summary": "Independent review found that Swift canonical equality could let the Kelvin sign pass as K. The reviewer cleared the change on condition that the prefix and returned receipt require ASCII and that regression tests and complexity checks pass. The fix met those conditions. The reviewer inspected both success alerts and Review. The two window-scene tests skipped in the package runner, so a disposable app host also verified the alert layouts and clipboard.",
  "contextRead": [
    "AGENTS.md",
    "docs/runbooks/independent-review.md",
    "hq/product/roadmap/MO-26-12-26-14.38.42-shorten-qa-references.md",
    "docs/swift-packages.md",
    ".agent/worklog/2026-12-09-show-qa-batch-id.md",
    "docs/runbooks/test-quality.md",
    ".agent/worklog/2026-12-26-shorten-qa-references.md",
    "architecture.md"
  ],
  "findings": [
    {
      "id": "R-01",
      "severity": "substantive",
      "description": "Swift character equality accepts the Kelvin sign as K in both the project prefix and registry response.",
      "paths": [
        "packages/swift/ScreenQA/Sources/MorpheusScreenQA/ScreenQABatchReferences.swift"
      ],
      "disposition": "fixed",
      "response": "Require ASCII on the prefix and entire returned reference before accepting a binding. Test non-ASCII stems and codes, wrong prefixes, wrong lengths and rejection before upload.",
      "condition": {
        "paths": [
          "packages/swift/ScreenQA/Sources/MorpheusScreenQA/ScreenQABatchReferences.swift",
          "packages/swift/ScreenQA/Tests/MorpheusScreenQATests/ScreenQABatchReferencesTests.swift",
          ".agent/worklog/2026-12-26-shorten-qa-references.md"
        ],
        "evidence": "Require ASCII throughout the prefix and saved receipt, preserve format and collision checks, cover Kelvin-sign input and verify invalid responses prevent upload. Run xcodebuild test -scheme MorpheusScreenQA and morpheus complexity check. Record pass and skip counts."
      },
      "conditionMet": "Only the allowed Swift source and test changed. xcodebuild test -scheme MorpheusScreenQA on iOS 26.5 passed with 123 passed, 2 existing window-scene skips, 0 failures. Prefix, returned ID and upload rejection regressions passed. morpheus complexity check passed for 23 targeted functions across 7 measured files."
    }
  ]
}
```
