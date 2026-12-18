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
