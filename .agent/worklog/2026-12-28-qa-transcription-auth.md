---
roadmap: MO-26-12-28-15.55.47
tags: [engineering]
---

# Restore QA dictation after a rejected credential

A host can now request one fresh credential for the same owner on explicit rejection.
Review preserves the reason even when Send All waits on the failed clip. A generic
failure message initially overwrote it. No credential, audio or error payload is logged.
Hosts must adopt the helper for their transport. Verified with synthetic clips on iPhone
17 Pro simulator, including manual recovery and cancellation.

## Independent review

Independent review found the retry method exceeded the complexity limit. Extracted failure reporting within the approved file. Complexity passed and all 130 Screen QA simulator tests passed again on the corrected commit.

```morpheus-review
{
  "version": 2,
  "base": "ac0e98d62712a34b024412a7a00293d71a42204a",
  "reviewed": "1f664e70eb7060720958474193999d3443258cd9",
  "covered": "cb90673410e58a5086c70a3c0c0a8f5bf5fcd541",
  "authorSession": "01a2bf0d-820c-7122-bc93-529714914bff",
  "reviewerSession": "/root/review_transcription",
  "risk": "high",
  "elapsedMinutes": 0.9333333333333333,
  "timing": {
    "source": "clock",
    "durationMs": 56000,
    "evidence": "Parent clock bounds for /root/review_transcription in Unix seconds 1798502369 through 1798502425."
  },
  "outcome": "complete",
  "summary": "Independent review found the retry method exceeded the complexity limit. Extracted failure reporting within the approved file. Complexity passed and all 130 Screen QA simulator tests passed again on the corrected commit.",
  "contextRead": [
    "AGENTS.md",
    "morpheus.json",
    "docs/runbooks/independent-review.md",
    "docs/runbooks/complexity.md",
    "docs/swift-packages.md",
    ".agent/decisions.md",
    "hq/product/roadmap/MO-26-12-28-15.55.47-qa-transcription-auth.md"
  ],
  "findings": [
    {
      "id": "R01",
      "severity": "substantive",
      "description": "retryTranscription exceeded CCN 15.",
      "paths": [
        "packages/swift/ScreenQA/Sources/MorpheusScreenQA/ScreenQATranscription.swift"
      ],
      "disposition": "fixed",
      "response": "Extracted failure bookkeeping into recordTranscriptionFailure.",
      "condition": {
        "paths": [
          "packages/swift/ScreenQA/Sources/MorpheusScreenQA/ScreenQATranscription.swift"
        ],
        "evidence": "Run morpheus complexity check against ac0e98d62712 and rerun the Screen QA simulator suite."
      },
      "conditionMet": "Complexity passed on baef5628. All 130 tests passed on iPhone 17 Pro simulator."
    }
  ]
}
```
