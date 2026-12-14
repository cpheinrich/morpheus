---
date: 2026-12-09
agent: codex
roadmap: MO-26-12-09-15.29.07
tags: [ios, engineering]
---

# Screen QA draft recovery

The package writes the original pinned screenshot and unsaved editor text to the current account’s protected draft folder. A host can checkpoint its recording in the scoped accessory directory. It can apply a completed transcript once and recover after interruption. Save commits locally and Send uploads. The configured text limits keep overflow editable.

## Implementation and verification

Claude Opus 5.5 ran on the MacBook Pro in Factory runs `acbaec56-5722-4b04-a0c5-ea0b7189267a`, `80e34fd3-856e-47d9-b09e-c6190db40530`, `0abfe199-4b77-4e8f-b1b4-e38706afcb16`, and `20af6c5b-587b-4073-974a-0899c818bf5b`. The controller verified the patch receipts and published bases before application.

The initial full package suite passed 81 tests with two pre-existing skips. The final exact revision `2287a2208a9644eb6ae1b43b590fab9590d8c590` passed 51 focused tests in `ScreenQADraftRecoveryTests`, `ScreenQADraftLifecycleTests`, `ScreenQADraftBoundaryTests`, and `ScreenQASessionTests` on an iPhone 17 Pro simulator with iOS 26.5. The focused failed-Remove test reproduced the data loss against the previous production code. Complexity passed at CCN 15 across 129 changed functions.

A separate synthetic iOS host built at the same revision verified original JPEG and typed text after process termination, an opaque speech checkpoint after a simulated failed request, an ordered retry, idempotent replay after another relaunch, cleanup on Save, retention of the saved JPEG and text after discarding an edit, and explicit Send of the full text to the test transport with JPEG cleanup. The physical microphone, real transcription delivery, and device data-protection behavior remain consuming-app acceptance.

## Independent review

Independent Fleet review cleared all six findings on the corrected Screen QA recovery candidate. The final reviewer passed 51 native simulator tests and verified all seven visual captures.

Codex GPT-6.2 Sol ran independent review turns on the MacBook Pro through Factory runs `a8cb9e9c-8e0e-49c4-aee8-32d8f34c6038`, `d0112a50-4bd5-450b-bc30-23378a9f33d4`, and `625f546d-5ead-4907-aa8b-577cf2602417`. The initial review raised four substantive findings and a copy correction. Its first follow-up verified those changes and reproduced a separate data-loss sequence after a failed Remove. The last turn cleared that sequence after independently rerunning the real permission-denial regression. [Morpheus PR #847](https://github.com/cpheinrich/morpheus/pull/847)

```morpheus-review
{
  "version": 2,
  "base": "b5e5b48382b7584c79cb533b35fac60cba8528e8",
  "reviewed": "1ce66eee866a0851a3b20e0fa7c802947bf1fef0",
  "covered": "2287a2208a9644eb6ae1b43b590fab9590d8c590",
  "authorSession": "01a25d22-a005-7711-ae54-8568a9ae4376",
  "reviewerSession": "01a25d9b-1807-7f11-bf05-4579e0744b05",
  "risk": "high",
  "elapsedMinutes": 9.4843,
  "timing": {
    "source": "runner",
    "durationMs": 569058,
    "evidence": "Factory a8cb9e9c-8e0e-49c4-aee8-32d8f34c6038, macbook-pro/macbook-pro-2. Guardian process.json for admission a8b2ca5f-8721-483f-88f6-609f22a00252; monotonic duration includes owned cleanup. Cleanup was proven later by a fresh owned-process census (reconciliation.json)."
  },
  "outcome": "complete",
  "summary": "Independent Fleet review cleared all six findings on the corrected Screen QA recovery candidate. The final reviewer passed 51 native simulator tests and verified all seven visual captures.",
  "contextRead": [
    "AGENTS.md",
    ".agent/context-core.md",
    "hq/product/roadmap/MO-26-12-09-15.29.07-configure-screen-qa-text-limits.md",
    "docs/swift-packages.md",
    "docs/runbooks/independent-review.md",
    "docs/runbooks/test-quality.md",
    "docs/runbooks/ios-simulator-cleanup.md",
    "docs/runbooks/device-bootstrap.md",
    ".github/agent-review-prompt.md",
    ".agent/decisions.md",
    ".agent/worklog/2026-12-09-screen-qa-draft-recovery.md",
    ".agent/worklog/2026-11-22-improve-screen-qa-contrast.md",
    ".agent/worklog/2026-12-02-add-live-screen-qa.md"
  ],
  "findings": [
    {
      "id": "SQA-01",
      "turn": 1,
      "severity": "substantive",
      "description": "A retained accessory text binding could read and overwrite a different account or draft revision.",
      "paths": [
        "packages/swift/ScreenQA/Sources/MorpheusScreenQA/ScreenQADraftRecovery.swift",
        "packages/swift/ScreenQA/Tests/MorpheusScreenQATests/ScreenQADraftBoundaryTests.swift"
      ],
      "disposition": "fixed",
      "response": "The editor and accessory bindings share the operation scope guard. Retained bindings became inert across an account switch and a reopened edit."
    },
    {
      "id": "SQA-02",
      "turn": 1,
      "severity": "substantive",
      "description": "A denied read could look like a missing manifest and a later write could replace the stored draft.",
      "paths": [
        "packages/swift/ScreenQA/Sources/MorpheusScreenQA/ScreenCommentSession.swift",
        "packages/swift/ScreenQA/Tests/MorpheusScreenQATests/ScreenQADraftBoundaryTests.swift"
      ],
      "disposition": "fixed",
      "response": "Only an explicit missing-file error starts an empty account. Read-denial tests cover inaccessible metadata and file access, then recover the same draft before later writes."
    },
    {
      "id": "SQA-03",
      "turn": 1,
      "severity": "substantive",
      "description": "A host could replay begin after cancellation and append the cancelled transcript after relaunch.",
      "paths": [
        "packages/swift/ScreenQA/Sources/MorpheusScreenQA/ScreenQADraftRecovery.swift",
        "packages/swift/ScreenQA/Tests/MorpheusScreenQATests/ScreenQADraftBoundaryTests.swift"
      ],
      "disposition": "fixed",
      "response": "The manifest retains cancelled operation IDs for the draft revision. The test restarts and rejects begin and commit for the cancelled ID while accepting a different one."
    },
    {
      "id": "SQA-04",
      "turn": 1,
      "severity": "substantive",
      "description": "After interrupted cleanup, a new unsaved edit could inherit the previous edit’s private artifacts.",
      "paths": [
        "packages/swift/ScreenQA/Sources/MorpheusScreenQA/ScreenQADraftRecovery.swift",
        "packages/swift/ScreenQA/Tests/MorpheusScreenQATests/ScreenQADraftBoundaryTests.swift"
      ],
      "disposition": "fixed",
      "response": "The current draft revision owns its accessory directory. Startup prunes discarded revisions and retains the exact saved JPEG."
    },
    {
      "id": "SQA-05",
      "turn": 1,
      "severity": "minor",
      "description": "Both Review edit routes used the confirmation for discarding a whole comment.",
      "paths": [
        "packages/swift/ScreenQA/Sources/MorpheusScreenQA/ScreenCommentView.swift",
        "packages/swift/ScreenQA/Tests/MorpheusScreenQATests/ScreenQADraftBoundaryTests.swift"
      ],
      "disposition": "fixed",
      "response": "Both routes now describe discarding the current edit and keeping the saved text. The native Review flow verified the previous text and JPEG remain."
    },
    {
      "id": "SQA-06",
      "turn": 2,
      "severity": "substantive",
      "description": "A failed Remove dropped the saved comment and unsaved edit from memory. A later Notes write committed their removal and relaunch pruned both the JPEG and private checkpoint.",
      "paths": [
        "packages/swift/ScreenQA/Sources/MorpheusScreenQA/ScreenCommentSession.swift",
        "packages/swift/ScreenQA/Sources/MorpheusScreenQA/ScreenCommentView.swift",
        "packages/swift/ScreenQA/Tests/MorpheusScreenQATests/ScreenQADraftBoundaryTests.swift"
      ],
      "disposition": "fixed",
      "response": "A failed manifest write restores the record order, pending revision and live target. Review cancellation and file deletion occur after commit. The regression denies Remove, persists Notes after access returns, reopens the exact original, and verifies successful Remove cleanup."
    }
  ],
  "followUps": [
    {
      "reviewerSession": "01a25dad-2c38-7f52-af5b-f44525d04f73",
      "commit": "d4f6bdb0897eeea3d8fce178c2f7b34c4125670a",
      "elapsedMinutes": 7.97375,
      "timing": {
        "source": "runner",
        "durationMs": 478425,
        "evidence": "Factory d0112a50-4bd5-450b-bc30-23378a9f33d4, macbook-pro/macbook-pro-2. Guardian process.json for admission 5faa2781-3a16-48ef-a88d-7629c0f147e2; monotonic duration includes owned cleanup. Cleanup was proven later by a fresh owned-process census (reconciliation.json)."
      },
      "outcome": "blocked",
      "summary": "Cleared the original five findings, passed 50 focused tests and native visual acceptance, and reproduced data loss when a failed Remove was followed by a Notes write and relaunch.",
      "blockedOn": [
        "SQA-06"
      ],
      "handoff": {
        "reason": "The initial Fleet reviewer had terminated in a checkout pinned to the earlier candidate.",
        "findings": [
          "SQA-01",
          "SQA-02",
          "SQA-03",
          "SQA-04",
          "SQA-05"
        ]
      }
    },
    {
      "reviewerSession": "01a25db8-eb58-7730-9d42-2e8cf109a740",
      "commit": "2287a2208a9644eb6ae1b43b590fab9590d8c590",
      "outcome": "cleared",
      "elapsedMinutes": 3.9690833333333333,
      "timing": {
        "source": "runner",
        "durationMs": 238145,
        "evidence": "Factory 625f546d-5ead-4907-aa8b-577cf2602417, macbook-pro/macbook-pro. Guardian process.json for admission aaa9b7ea-421d-48fb-b681-faa3e9338080; monotonic duration includes owned cleanup. Cleanup was proven later by a fresh owned-process census (reconciliation.json)."
      },
      "summary": "Verified transactional Remove under denied storage and after a later Notes write and relaunch. All six findings are cleared, all 51 focused tests pass, and all seven visual captures match the reviewed behavior.",
      "handoff": {
        "reason": "The preceding reviewer had terminated in a checkout pinned to the prior candidate.",
        "findings": [
          "SQA-01",
          "SQA-02",
          "SQA-03",
          "SQA-04",
          "SQA-05",
          "SQA-06"
        ]
      }
    }
  ]
}
```
