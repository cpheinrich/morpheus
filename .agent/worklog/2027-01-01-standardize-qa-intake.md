---
date: 2027-01-01
roadmap: MO-27-01-01-17.08.49
agent: codex
outcome: review
tags: [engineering, qa]
---

# Shared QA evidence and intake

[QA Watch](../../docs/runbooks/qa-watch.md) reserves finalized submissions for an
existing conversation. PM tracks source batches across claims. A paired Work Station
client can alert the chat to overlapping work without consuming the station cursor.
Registration is local to a Firebase project. The watcher uses the existing Firestore
client, Zod and scheduler lock. No additional service or provider is required.

The web collector uses the existing renderer. A compact pass retains visible content
on large pages but can approximate offscreen spacing. The native collector keeps
only five unpinned frames in memory. Pins persist as protected sidecars until cleanup.
A failed finalization retries without resending saved reports. An initial simulator
run exposed a timing assumption in the launcher test. It now awaits UIKit completion
with a bounded deadline and still asserts the final hidden state.

Checked the portable Mac build, iOS simulator suites, both browser engines, PM and
watcher fixtures, skill parity, typecheck and compile. No live accounts or messages
were used in the fixtures. App adoption and signed device and conversation tests
require the released package in the consumer project.

## Independent review

Independent review found retry membership, receipt, window isolation, cleanup and frame validation defects. We fixed all five. Follow-up cleared the changes subject to receipt and first-pin cleanup conditions, both verified locally. Live consumer qualification follows release. A live Auth probe exposed a missing quota project. The reviewer cleared the correction and confirmed both prior conditions.

```morpheus-review
{
  "version": 2,
  "base": "1d2ef5111b4bd9d9e726818edd05e5aa589dcd11",
  "reviewed": "c9e2f6c3a2848e63066d00659abe91955f29c9d3",
  "covered": "342c70d02791833bb8c81f9a44d07cf7a43fc49f",
  "authorSession": "01a2d3bc-f274-71c1-99c9-106f420e41b8",
  "reviewerSession": "/root/review951",
  "risk": "high",
  "elapsedMinutes": 2.3333333333333335,
  "timing": {
    "source": "clock",
    "durationMs": 140000,
    "evidence": "Controller epoch seconds 1798852907 through 1798853047 around /root/review951"
  },
  "outcome": "complete",
  "summary": "Independent review found retry membership, receipt, window isolation, cleanup and frame validation defects. We fixed all five. Follow-up cleared the changes subject to receipt and first-pin cleanup conditions, both verified locally. Live consumer qualification follows release. A live Auth probe exposed a missing quota project. The reviewer cleared the correction and confirmed both prior conditions.",
  "contextRead": [
    "hq/product/roadmap/MO-27-01-01-17.08.49-standardize-qa-intake.md",
    "architecture.md",
    "docs/runbooks/pm-workflow.md",
    "docs/swift-packages.md",
    "docs/runbooks/qa-watch.md",
    "docs/runbooks/web-qa-context.md",
    ".agent/worklog/2026-11-20-find-submitted-qa-feedback.md",
    "AGENTS.md",
    "docs/runbooks/test-quality.md"
  ],
  "findings": [
    {
      "id": "QA1",
      "severity": "substantive",
      "description": "Lost finalization response reopened membership",
      "paths": [
        "packages/swift/ScreenQA/Sources/MorpheusScreenQA/ScreenCommentSession.swift",
        "packages/swift/ScreenQA/Sources/MorpheusScreenQA/ScreenQADraftRecovery.swift"
      ],
      "response": "Persist frozen membership and upload progress for retry through relaunch.",
      "disposition": "fixed"
    },
    {
      "id": "QA2",
      "severity": "substantive",
      "description": "Mixed UUID casing could stall pickup and the QA project prefix looked like a legacy receipt.",
      "paths": [
        "src/qa/watch.ts",
        "src/qa/watch-local.ts",
        "src/qa/evidence.ts"
      ],
      "response": "Normalize and validate identifiers consistently and match the entire legacy receipt shape.",
      "disposition": "fixed",
      "condition": {
        "paths": [
          "src/qa/batch-reference.ts",
          "tests/qa-watch.test.ts",
          "dist/qa/batch-reference.js",
          "dist/qa/batch-reference.js.map",
          "dist/qa/batch-reference.d.ts"
        ],
        "evidence": "Accept QA-QA-ABC, retain mismatched legacy rejection, run watch, evidence and PM batch tests, typecheck and compile."
      },
      "conditionMet": "All 13 tests passed including QA-QA-ABC. Typecheck and compile passed."
    },
    {
      "id": "QA3",
      "severity": "substantive",
      "description": "Foreground window could belong to a different scene.",
      "paths": [
        "packages/swift/ScreenQA/Sources/MorpheusScreenQA/ScreenQAHistory.swift"
      ],
      "response": "Scope capture to the mounted window and validate session identity.",
      "disposition": "fixed"
    },
    {
      "id": "QA4",
      "severity": "substantive",
      "description": "Failed manifest writes or interrupted first pin left orphan history.",
      "paths": [
        "packages/swift/ScreenQA/Sources/MorpheusScreenQA/ScreenQADraftRecovery.swift"
      ],
      "response": "Rollback and prune unowned artifacts on recovery, including confirmed absence of a manifest.",
      "disposition": "fixed",
      "condition": {
        "paths": [
          "packages/swift/ScreenQA/Sources/MorpheusScreenQA/ScreenCommentSession.swift",
          "packages/swift/ScreenQA/Tests/MorpheusScreenQATests/ScreenQADraftLifecycleTests.swift"
        ],
        "evidence": "Add first-pin orphan test and rerun simulator ScreenQA including protected storage."
      },
      "conditionMet": "135 ScreenQA tests and two evidence tests passed including missing manifest and protected storage."
    },
    {
      "id": "QA5",
      "severity": "substantive",
      "description": "A frame could include a JPEG and an unavailable reason together.",
      "paths": [
        "src/qa/web/schema.ts",
        "src/qa/evidence.ts"
      ],
      "response": "Enforce exclusive frame results in both parsers with regression coverage.",
      "disposition": "fixed"
    }
  ],
  "followUps": [
    {
      "reviewerSession": "/root/review951",
      "commit": "3165db178d3bf4be71da78f85d624da2ac25d59c",
      "outcome": "cleared",
      "elapsedMinutes": 1.65,
      "timing": {
        "source": "clock",
        "durationMs": 99000,
        "evidence": "Controller epoch seconds 1798853107 through 1798853206 around /root/review951"
      },
      "summary": "Cleared membership, scene and frame fixes. Conditional clearance for QA project receipts and interrupted initial manifest cleanup."
    },
    {
      "reviewerSession": "/root/review951",
      "commit": "342c70d02791833bb8c81f9a44d07cf7a43fc49f",
      "outcome": "cleared",
      "scopeReason": "Live Firebase Auth registration received SERVICE_DISABLED without an explicit quota project. Review the scoped Identity Toolkit header correction.",
      "elapsedMinutes": 0.45,
      "timing": {
        "source": "clock",
        "durationMs": 27000,
        "evidence": "Controller clock around /root/review951 follow-up, epoch 1798853588 to 1798853615."
      },
      "summary": "Both prior conditions satisfied. Verified account lookup quota project, generated output, tests and unchanged identity checks. No remaining findings."
    }
  ]
}
```
