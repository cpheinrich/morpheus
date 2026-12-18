---
date: 2026-12-17
roadmap: MO-26-12-17-17.11.43
tags: [engineering, ios, qa]
---

Review counts successful sender returns and identifies the failed record by ID.
The bottom safe area keeps the error and remaining count next to Retry. A stalled
send can still be checked and a pending handoff keeps its own retry action. Once
reports are saved, the progress bar gives way to a spinner until confirmation.

The synthetic sender failed on comment two of three. Retry attempted only two
and three and handed off all three original IDs. The initial window draw produced
blank images, so the test now uses the package's renderWindow helper. Inspected
the partial, retry and confirming attachments on iPhone 17e with iOS 26.5.

`xcodebuild test -scheme MorpheusScreenQA` passed 109 tests. After the capture
change, `-only-testing:MorpheusScreenQATests/ScreenQASessionTests` passed 23.
`pnpm typecheck`, `pnpm compile` and `pnpm morpheus pm index` passed.
Extracting the footer count condition resolved the blocking complexity finding.

## Independent review

Review found stale failure attribution on retry and instructions referring to Send after the action changed. The implementation now identifies the current failed comment and names Check progress. The reviewer cleared both changes after inspecting five refreshed captures and the 110-test result.

All 110 tests passed in 11 suites on the iPhone 17e simulator with iOS 26.5. The author inspected the partial, retry, confirming, stalled and preflight captures. Complexity passed with advisories, 35 functions in six measured files.

```morpheus-review
{
  "version": 2,
  "base": "90fee3562a6f9ad520fc8799933737d612de7d82",
  "reviewed": "a294cc853ccfec5fe467760800123497908defe8",
  "covered": "d00957a7556e5474172c6100be3154e528f3add5",
  "authorSession": "01a286b5-7b07-7711-9238-25e511bfdb2f",
  "reviewerSession": "01a286ba-cffe-7b70-a7b6-8be46eaa4b37",
  "risk": "normal",
  "elapsedMinutes": 1.2415333333333334,
  "timing": {
    "source": "clock",
    "durationMs": 74492,
    "evidence": "Factory 71d69bea-106b-4e8b-b59f-77db69d6cfab from launch 2026-12-18T01:18:39.508Z through observed completion 2026-12-18T01:19:54Z."
  },
  "outcome": "complete",
  "summary": "Review found stale failure attribution on retry and instructions referring to Send after the action changed. The implementation now identifies the current failed comment and names Check progress. The reviewer cleared both changes after inspecting five refreshed captures and the 110-test result.",
  "contextRead": [
    "AGENTS.md",
    ".agent/context-core.md",
    "hq/product/roadmap/MO-26-12-17-17.11.43-show-partial-screen-qa.md",
    "docs/swift-packages.md",
    ".agent/worklog/2026-12-17-show-partial-screen-qa.md",
    "docs/runbooks/independent-review.md",
    "docs/runbooks/test-quality.md"
  ],
  "findings": [
    {
      "id": "R1-attribution",
      "severity": "substantive",
      "description": "A retry rejected during validation could attribute the new failure to the previous comment.",
      "paths": [
        "packages/swift/ScreenQA/Sources/MorpheusScreenQA/ScreenCommentSession.swift",
        "packages/swift/ScreenQA/Sources/MorpheusScreenQA/ScreenCommentView.swift"
      ],
      "disposition": "fixed",
      "response": "Clear the previous failure at submission start and attribute record validation errors to the current record. A regression test changes the failing comment and then triggers a batch error."
    },
    {
      "id": "R2-stalled",
      "severity": "minor",
      "description": "The stalled upload told testers to tap Send although the action now says Check progress.",
      "paths": [
        "packages/swift/ScreenQA/Sources/MorpheusScreenQA/ScreenCommentSession.swift",
        "packages/swift/ScreenQA/Sources/MorpheusScreenQA/ScreenCommentView.swift"
      ],
      "disposition": "fixed",
      "response": "Match the stalled message to Check progress and verify the visible instruction."
    }
  ],
  "followUps": [
    {
      "reviewerSession": "01a286ba-cffe-7b70-a7b6-8be46eaa4b37",
      "commit": "d00957a7556e5474172c6100be3154e528f3add5",
      "outcome": "cleared",
      "elapsedMinutes": 0.6225166666666667,
      "timing": {
        "source": "clock",
        "durationMs": 37351,
        "evidence": "Factory b85de4cf-00e4-43de-94de-61a861bce7b5 from launch 2026-12-18T01:22:57.649Z through observed completion 2026-12-18T01:23:35Z."
      },
      "summary": "Consecutive errors show the new failing comment and clear stale attribution on a batch error. The stalled instruction matches its action. No new findings."
    }
  ]
}
```
