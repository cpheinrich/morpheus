---
date: 2026-12-13
roadmap: MO-26-12-13-18.53.54
tags: [engineering, ios, qa]
---

The system photo picker is opt-in through the host sender. Comment and batch fields keep up to
three protected context JPEGs apiece. The primary screenshot keeps its existing storage.
Batch photos go with the first report once. Stable IDs travel unchanged across send retries.

Initial review found that local file errors could freeze a report before its first transport call
and that a cancelled multi-selection could replay on return. The sender now checks files before
persisting a handoff or a report send marker. The picker clears its selection when it disappears.

## Independent review

The independent reviewer cleared preflight before send locks and cancellation of picker selections. The missing-file regressions preserve the original screenshot and report ID, and the hosted picker test sends one photo in each field after reopening Review.

```morpheus-review
{
  "version": 2,
  "base": "5605ca7b1591496d38178ea0be1b14fc3d6f9373",
  "reviewed": "d7f77632bdbfec5131d5172be29a785c5bd937d4",
  "covered": "bed253ca47e04e5842a2ed6dc9452fe6b4da412f",
  "authorSession": "01a267be-15b6-7022-a193-0468d0f7ed74",
  "reviewerSession": "/root/screen_qa_photos_package_review",
  "risk": "normal",
  "outcome": "complete",
  "summary": "The independent reviewer cleared preflight before send locks and cancellation of picker selections. The missing-file regressions preserve the original screenshot and report ID, and the hosted picker test sends one photo in each field after reopening Review.",
  "elapsedMinutes": 4.55,
  "timing": {
    "source": "clock",
    "durationMs": 273000,
    "evidence": "Controller observation window from 2026-12-14 03:04:27 UTC to 2026-12-14 03:09:00 UTC."
  },
  "contextRead": [
    "AGENTS.md",
    "docs/swift-packages.md",
    "docs/runbooks/test-quality.md",
    "docs/runbooks/independent-review.md",
    ".agent/decisions.md",
    ".agent/worklog/2026-11-22-publish-swift-packages.md",
    ".agent/worklog/2026-12-09-screen-qa-draft-recovery.md",
    ".agent/worklog/2026-12-13-attach-screen-qa-photos.md",
    "hq/product/roadmap/MO-26-12-13-18.53.54-attach-screen-qa-photos.md"
  ],
  "findings": [
    {
      "id": "SQA-PHOTO-01",
      "severity": "substantive",
      "description": "A missing photo can prevent retry after locking the draft.",
      "paths": [
        "packages/swift/ScreenQA/Sources/MorpheusScreenQA/ScreenCommentSession.swift",
        "packages/swift/ScreenQA/Tests/MorpheusScreenQATests/ScreenQAPhotoTests.swift"
      ],
      "disposition": "fixed",
      "response": "Validate local photos before selecting a handoff and load each report photo before its send marker. Test missing comment and batch photos followed by removal and retry."
    },
    {
      "id": "SQA-PHOTO-02",
      "severity": "substantive",
      "description": "An interrupted picker selection can replay when Review reappears.",
      "paths": [
        "packages/swift/ScreenQA/Sources/MorpheusScreenQA/ScreenQAPhotoField.swift"
      ],
      "disposition": "fixed",
      "response": "Clear the selection and busy flag on disappearance, and check cancellation before saving any loaded image. Verify a reopened Review keeps one thumbnail and sends one photo per field."
    }
  ],
  "followUps": [
    {
      "reviewerSession": "/root/screen_qa_photos_package_review",
      "commit": "bed253ca47e04e5842a2ed6dc9452fe6b4da412f",
      "outcome": "cleared",
      "summary": "The independent reviewer cleared preflight before send locks and cancellation of picker selections. The missing-file regressions preserve the original screenshot and report ID, and the hosted picker test sends one photo in each field after reopening Review.",
      "elapsedMinutes": 1.1333333333333333,
      "timing": {
        "source": "clock",
        "durationMs": 68000,
        "evidence": "Controller observation window from 2026-12-14 03:09:28 UTC to 2026-12-14 03:10:36 UTC."
      }
    }
  ]
}
```
