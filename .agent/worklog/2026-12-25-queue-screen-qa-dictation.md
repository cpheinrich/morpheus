---
roadmap: MO-26-12-25-18.48.54
tags: [engineering]
---

# Save recorded pins and send a single batch

The session owns each transferred recording. Kept native Swift tasks and the existing iOS
background runtime. Audio permission and backend requests stay with the host. Unfinished
markers survive process death, while closures remain in memory. The graph runner could not
coordinate with the active generation. Read session, recovery, view, host and app sources.
A scripted XCUITest exercised empty Save, recording, dismissal, pending upload, placement
lock and successful transcription. The original small spinner needed more contrast.

## Independent review

Independent review found four issues with pending accessory work, replacement recordings, recovery scope and stalled upload controls. Fixed each and added recovery tests. The same reviewer cleared all four. Improved progress contrast under the local UI condition and verified the refreshed captures and placement lock in the scripted simulator. All 117 package tests passed before the final visual adjustment. Real audio is host-specific.

```morpheus-review
{
  "version": 2,
  "base": "8b5297ae5d446ae6dcc43093186de018a6c4ef48",
  "reviewed": "29263bc5def60c115da2464cf03ac1fe6cd1e07a",
  "covered": "d1d505cb2e2ad997d6e7af4c843e6375168e3e96",
  "authorSession": "01a2b02b-bae8-7601-b3be-a0f12a2651e4",
  "reviewerSession": "/root/review_queue",
  "risk": "high",
  "elapsedMinutes": 1.45,
  "timing": {
    "source": "clock",
    "durationMs": 87000,
    "evidence": "Codex collaboration /root/review_queue, Unix clock 1798254016 to 1798254103 seconds."
  },
  "outcome": "complete",
  "summary": "Independent review found four issues with pending accessory work, replacement recordings, recovery scope and stalled upload controls. Fixed each and added recovery tests. The same reviewer cleared all four. Improved progress contrast under the local UI condition and verified the refreshed captures and placement lock in the scripted simulator. All 117 package tests passed before the final visual adjustment. Real audio is host-specific.",
  "contextRead": [
    "AGENTS.md",
    "hq/product/roadmap/MO-26-12-25-18.48.54-queue-screen-qa-dictation.md",
    ".agent/worklog/2026-12-25-queue-screen-qa-dictation.md",
    "docs/runbooks/independent-review.md",
    "docs/swift-packages.md",
    ".agent/worklog/2026-12-25-screen-qa-editor-actions.md"
  ],
  "findings": [
    {
      "id": "QA1",
      "severity": "substantive",
      "description": "A clip could consume other unresolved accessory work.",
      "paths": [
        "packages/swift/ScreenQA/Sources/MorpheusScreenQA/ScreenQATranscription.swift"
      ],
      "disposition": "fixed",
      "response": "Require the exact single registered operation before persisting the transfer. Document the protected file lifetime."
    },
    {
      "id": "QA2",
      "severity": "substantive",
      "description": "A failed replacement could retain a previous clip and stale review.",
      "paths": [
        "packages/swift/ScreenQA/Sources/MorpheusScreenQA/ScreenQATranscription.swift"
      ],
      "disposition": "fixed",
      "response": "Invalidate retry work and reviewer state on replacement. Added regression coverage."
    },
    {
      "id": "QA3",
      "severity": "substantive",
      "description": "A stalled upload hid Check progress.",
      "paths": [
        "packages/swift/ScreenQA/Sources/MorpheusScreenQA/ScreenCommentView.swift"
      ],
      "disposition": "fixed",
      "response": "Show the stalled error and allow rejoining the same upload. Continue to block placement."
    },
    {
      "id": "QA4",
      "severity": "substantive",
      "description": "Reopening a failed clip revived old editor bindings.",
      "paths": [
        "packages/swift/ScreenQA/Sources/MorpheusScreenQA/ScreenQADraftRecovery.swift"
      ],
      "disposition": "fixed",
      "response": "Issue a fresh recovery token while retaining the protected directory. Test callbacks after Save and Discard."
    },
    {
      "id": "QA5",
      "severity": "minor",
      "description": "Faint progress and compressed Review count.",
      "paths": [
        "packages/swift/ScreenQA/Sources/MorpheusScreenQA/ScreenCommentView.swift"
      ],
      "disposition": "fixed",
      "response": "Use an inline rotating label-colored symbol with the count visible.",
      "condition": {
        "paths": [
          "packages/swift/ScreenQA/Sources/MorpheusScreenQA/ScreenCommentView.swift"
        ],
        "evidence": "Improve spinner contrast and preserve Review count. Verify the focused UI probe and inspect transcription, queued and sending screens."
      },
      "conditionMet": "Only ScreenCommentView.swift changed. The simulator probe passed including the placement lock. Inspected all three refreshed captures."
    }
  ],
  "followUps": [
    {
      "reviewerSession": "/root/review_queue",
      "commit": "992d8bd79cfeae4093997f10eef521fc1d4cddec",
      "outcome": "cleared",
      "elapsedMinutes": 0.48333333333333334,
      "timing": {
        "source": "clock",
        "durationMs": 29000,
        "evidence": "Same reviewer follow-up, Unix clock 1798254389 to 1798254418."
      },
      "summary": "Q1 through Q4 cleared. Reviewer inspected all seven simulator captures and conditionally cleared the local contrast adjustment."
    }
  ]
}
```
