---
roadmap: MO-26-12-03-23.07.38
tags: [engineering, devops, ios]
agents: [codex]
---

# Restore Sentry symbol tooling in TestFlight upload

The Homebrew tap resolves the legacy Sentry CLI alias to a different formula. A clean runner failed its release tooling step before archive or upload. App Store Connect showed no new build for that attempt.

The composite and nightly workflow now obtain the original Sentry CLI from its versioned macOS universal release. Both check its SHA-256 before execution. The pinned asset supports the existing debug-file upload command. The MacBook Pro Factory worker supplied the implementation and regression tests. The controller verified the artifact checksum and the original release binary.

Independent review cleared the verified installer and regression tests in both iOS release entry points. The reviewer independently checked the publisher digest, reran 241 tests, and proved four mutations fail. The controller linked the open PR on the roadmap item.

```morpheus-review
{
  "version": 2,
  "base": "d65205662b8e01fca0ae64b73ad65af2306fe71d",
  "reviewed": "c81d64184248207402d284ad63482b8d131a9f61",
  "covered": "03d158deabf4102f9ff87610ef30add40319d9f7",
  "authorSession": "01a23887-00e4-7e42-a53c-0c546a6c42b7",
  "reviewerSession": "fc87f12a-32ce-4629-abe9-d419c2624ea5",
  "risk": "normal",
  "elapsedMinutes": 2.236483333333333,
  "timing": {
    "source": "runner",
    "durationMs": 134189,
    "evidence": "Guardian process.json for admission 5d5aa57b-c8a5-4afd-99e3-03cf04842c72; monotonic duration includes owned cleanup."
  },
  "outcome": "complete",
  "summary": "Independent review cleared the verified installer and regression tests in both iOS release entry points. The reviewer independently checked the publisher digest, reran 241 tests, and proved four mutations fail. The controller linked the open PR on the roadmap item.",
  "contextRead": [
    "hq/product/roadmap/MO-26-12-03-23.07.38-restore-testflight-sentry.md",
    ".agent/worklog/2026-12-03-restore-testflight-sentry.md",
    "hq/product/roadmap/MO-26-09-02-20.56.17-share-ios-testflight-upload.md",
    ".agent/worklog/2026-10-12-preserve-upload-receipts.md",
    "architecture.md"
  ],
  "findings": [
    {
      "id": "N01",
      "severity": "minor",
      "description": "The roadmap item still lists no pull requests.",
      "paths": [
        "hq/product/roadmap/MO-26-12-03-23.07.38-restore-testflight-sentry.md"
      ],
      "disposition": "fixed",
      "response": "Recorded Morpheus pull request 817 as the task's review candidate."
    }
  ]
}
```
