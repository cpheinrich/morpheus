---
date: 2026-12-09
agent: codex
roadmap: MO-26-12-09-21.12.29
outcome: review
tags: [engineering, ios]
---

# Validate pinned Screen QA scalar limits

The SDK can enforce a host's optional Unicode scalar count before a draft can become a saved
comment and before Send marks an existing comment as started. Oversized text and the original
screenshot stay available to edit. The existing initializer and the opt-in byte policies remain
available. A legacy record with fewer than 5,000 graphemes can still exceed a scalar limit,
so the preflight applies to saved, unsent records as well as new drafts.

The targeted `ScreenQADraftRecoveryTests` suite on an iPhone 17 Pro iOS 26.5 simulator passed
14 tests, including new ASCII overflow recovery, 100,000 four-byte scalars, a legacy combining
sequence and a successful corrected Send. The tests use synthetic screenshots and a local
transport spy. A legacy normalization-only correction persists across dismissal and relaunch and sends the
corrected UTF-8 bytes. Complexity enforcement passed across 15 changed functions in four Swift files.
Native UI feedback is exercised through the consuming app's simulator editor.

## Independent review

The initial review found that Swift canonical equality could discard an edit which reduced the stored scalar count. The fix compares exact UTF-8 and proves a normalization-only correction survives dismissal and relaunch and reaches the sender with the original image. The same reviewer verified the fix and cleared it.

```morpheus-review
{
  "version": 2,
  "base": "2a4bd8ee9cd3010ab8dae24c718bc7ad8553de26",
  "reviewed": "38baeef9210274de3d9aa15f51972bd0b3c5415c",
  "covered": "77c0b1032236a83d7d1b1089098a626898da485d",
  "authorSession": "01a25d22-a005-7711-ae54-8568a9ae4376",
  "reviewerSession": "/root/screen_qa_scalar_review",
  "risk": "high",
  "elapsedMinutes": 0.7014,
  "timing": {
    "source": "clock",
    "durationMs": 42084,
    "evidence": "Author recorded before the collaboration invocation at 2026-12-10T05:14:47.451Z and on receipt of its final at 2026-12-10T05:15:29.535Z."
  },
  "outcome": "complete",
  "summary": "The initial review found that Swift canonical equality could discard an edit which reduced the stored scalar count. The fix compares exact UTF-8 and proves a normalization-only correction survives dismissal and relaunch and reaches the sender with the original image. The same reviewer verified the fix and cleared it.",
  "contextRead": [
    "AGENTS.md",
    ".agent/context-core.md",
    "docs/swift-packages.md",
    "docs/runbooks/test-quality.md",
    "hq/product/roadmap/MO-26-12-09-21.12.29-validate-screen-qa-text.md",
    "hq/product/roadmap/MO-26-12-09-15.29.07-configure-screen-qa-text-limits.md",
    ".agent/worklog/2026-12-09-validate-screen-qa-text.md",
    ".agent/worklog/2026-12-09-screen-qa-draft-recovery.md"
  ],
  "findings": [
    {
      "id": "SQA-SCALAR-01",
      "severity": "substantive",
      "description": "Canonical equivalence could hide a correction that changed the Unicode scalar count, leaving a saved comment above the valid limit.",
      "paths": [
        "packages/swift/ScreenQA/Sources/MorpheusScreenQA/ScreenQADraftRecovery.swift",
        "packages/swift/ScreenQA/Sources/MorpheusScreenQA/ScreenCommentSession.swift"
      ],
      "disposition": "fixed",
      "response": "Compare exact UTF-8 when persisting text, checking dismissal, or updating the saved record. The synthetic legacy regression lowers an equivalent string from 104,000 to 100,000 scalars and proves exact delivery after relaunch."
    }
  ],
  "followUps": [
    {
      "reviewerSession": "/root/screen_qa_scalar_review",
      "commit": "77c0b1032236a83d7d1b1089098a626898da485d",
      "outcome": "cleared",
      "elapsedMinutes": 0.26665,
      "timing": {
        "source": "clock",
        "durationMs": 15999,
        "evidence": "Author recorded before the collaboration invocation at 2026-12-10T05:15:50.022Z and on receipt of its final at 2026-12-10T05:16:06.021Z."
      },
      "summary": "Verified the exact follow-up diff and passing 14-case result. The edited text survives dismissal and relaunch, and the transport receives the exact bytes, stable ID, and original JPEG."
    }
  ]
}
```
