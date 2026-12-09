---
date: 2026-12-09
roadmap: MO-26-12-09-00.48.34
tags: [engineering, ios, qa]
---

The manual Screen QA draft already had one UUID shared by every uploaded report. Review and the completion alert now show its first two UUID groups as a copyable Batch ID. This covers record-only and handoff submissions, keeps the reference across retries, and leaves the full report and handoff identifiers available to the host. The Evo follow-up uses the displayed prefix to find the batch within the reporter's Firestore account.

The Codex Standard Factory author ran on MacBook Pro slot 2. Run `704f8228-21c3-45aa-9581-6f261183787b` produced a verified private patch against `049278287a4e` and settled with termination verified. The worker ran 23 focused Swift test cases and five synthetic UI cases and captured Review, upload, record-only and handoff receipts. The worker reproduced clipped native alert content on iOS 26.5 and excluded centered alerts from the QA toolbar's inset reservation. The controller reproduced the missing ID on the old package with a separate simulator harness and inspected the four candidate captures.

The controller replayed the Evo owner's Firestore REST query on a synthetic local emulator. It retrieved all matching pinned reports, included older reports, preserved the full UUID, and handled collisions and missing matches. No schema migration is needed.

## Independent review

The independent review cleared the batch ID on the exact candidate and inspected all four simulator captures. It noted that some UI cases ran in the synthetic harness and that the receipt checks its batch before copying. The controller kept the guard and verified the retained state tests, the synthetic UI flow and the Evo integration. The later toolbar merge already removed modal insets, so the redundant alert-specific inset change was dropped.

```morpheus-review
{
  "version": 2,
  "base": "fdaeb6ae4673a888526b746921a79540fc883329",
  "reviewed": "45e6261d5ac861435c9de2c20abbc0708159e654",
  "covered": "45e6261d5ac861435c9de2c20abbc0708159e654",
  "authorSession": "01a23887-00e4-7e42-a53c-0c546a6c42b7",
  "reviewerSession": "e8022756-2ae3-4499-9294-547bdf203c30",
  "risk": "normal",
  "elapsedMinutes": 2.9563166666666665,
  "timing": {
    "source": "runner",
    "durationMs": 177379,
    "evidence": "Factory f5f388b7-e019-4d46-8d6b-adfc878ad080, admission 77612f11-c4f1-414e-92eb-bb0dc3e995d6. Guardian measured the turn and verified cleanup on MacBook Pro slot 2."
  },
  "outcome": "complete",
  "summary": "The independent review cleared the batch ID on the exact candidate and inspected all four simulator captures. It noted that some UI cases ran in the synthetic harness and that the receipt checks its batch before copying. The controller kept the guard and verified the retained state tests, the synthetic UI flow and the Evo integration. The later toolbar merge already removed modal insets, so the redundant alert-specific inset change was dropped.",
  "contextRead": [
    "hq/product/roadmap/MO-26-12-09-00.48.34-show-qa-batch-id.md",
    ".agent/worklog/2026-12-09-show-qa-batch-id.md",
    ".agent/worklog/2026-11-28-allow-hide-qa-notes.md",
    ".agent/worklog/2026-11-20-add-qa-batch-notes.md",
    "docs/runbooks/test-quality.md",
    "docs/swift-packages.md",
    "AGENTS.md"
  ],
  "findings": [
    {
      "id": "R-01",
      "severity": "minor",
      "description": "No retained Review view assertion checks ID visibility in both nonempty and empty states.",
      "paths": [
        "packages/swift/ScreenQA/Sources/MorpheusScreenQA/ScreenCommentView.swift"
      ],
      "disposition": "disputed",
      "response": "The persistent session tests cover the empty and nonempty ID state. Synthetic UI tests exercise the top-level footer in Review during send, and the Evo integration carries a retained UI assertion."
    },
    {
      "id": "R-02",
      "severity": "minor",
      "description": "Copy, alert inset and conversation navigation were verified using the disposable UI fixture.",
      "paths": [
        "packages/swift/ScreenQA/Sources/MorpheusScreenQA/ScreenQAHost.swift",
        "packages/swift/ScreenQA/Sources/MorpheusScreenQA/ScreenCommentGesture.swift",
        "packages/swift/ScreenQA/Sources/MorpheusScreenQA/ScreenCommentView.swift"
      ],
      "disposition": "disputed",
      "response": "The disposable UI fixture checked copied contents and conversation send. The Evo regression asserts the receipt copy control, and the current trunk removed the obsolete modal inset mechanism. The PR describes these checks."
    },
    {
      "id": "R-03",
      "severity": "minor",
      "description": "Copy checks the current batch reference despite account and draft resets dismissing the alert.",
      "paths": [
        "packages/swift/ScreenQA/Sources/MorpheusScreenQA/ScreenQAHost.swift"
      ],
      "disposition": "disputed",
      "response": "Keep the comparison so the closure also handles a tap racing with dismissal after a batch or account change."
    }
  ],
  "trunkIntegrations": [
    {
      "commit": "5fc10ea80c9a68864fad8934f90db599f5c6d56e",
      "reason": "Morpheus #840 removed the full modal safe-area reservation. Preserved the current gesture file because the alert-only exception has no remaining caller, and retained all batch ID changes."
    }
  ]
}
```
