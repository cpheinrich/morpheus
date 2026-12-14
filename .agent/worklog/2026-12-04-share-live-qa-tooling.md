---
tags: [engineering, ios, qa]
---

# Share QA review notes and pinned source reads

Roadmap: MO-26-12-04-13.18.00

Factory Codex on the MacBook Pro returned the initial package and warm-reader
patch in run `508cbadd-3723-44f8-9988-d2b9f30823d9`. The controller verified the
patch digest, ran the package contract and focused simulator tests, inspected
the synthetic Review captures, and independently ran all 12 warm-reader tests.
An exact-commit mirror of a third enrolled repository also returned its README
and four verified lines without a worktree. The separate package follow-up,
Factory run `46ce63ae-5124-49a3-8a09-f483cf86b7c7`, keeps the original Live tap
pending while an app-supplied permission request resolves. Its simulator result
passed all 10 Live tests. Real permission-sheet and audio acceptance is a
consumer-app check.

The new Swift view reuses the comment editor's existing dictation contract.
Allowed source paths and line ranges extend the existing read-only reader.
The deeper pinned context and graph lookup has a separate roadmap item.

The controller ran the final focused simulator suites on the package CI
runtime, iOS 26.5. All 12 passed and rendered Review and Live toolbar states.
The first parallel iOS 27.2 run timed out waiting for two existing frame
assertions. The separate serial iOS 27.2 run passed all 10 Live QA tests.

Independent Factory Claude review `c254aeaa-53fc-4efe-9819-5688805c6f1b` cleared the exact published implementation with two advisory notes.

Independent Claude ran twelve Swift simulator tests, twelve warm-reader tests and eleven Swift package contract tests against the published candidate, then inspected the synthetic Notes and Live toolbar captures. It cleared the shared view, authorization cancellation and exact-pin reader with two advisory findings.

```morpheus-review
{
  "version": 2,
  "base": "6ae1531a14e270e3eaad04b96908df7e890dc8b4",
  "reviewed": "f7880dc1a3d03550690b4392b1dae94d0844ddcc",
  "covered": "f7880dc1a3d03550690b4392b1dae94d0844ddcc",
  "authorSession": "01a23887-00e4-7e42-a53c-0c546a6c42b7",
  "reviewerSession": "c254aeaa-53fc-4efe-9819-5688805c6f1b",
  "risk": "high",
  "elapsedMinutes": 3.9833333333333334,
  "timing": {
    "source": "clock",
    "durationMs": 239000,
    "evidence": "Independent Factory Claude review artifact review.md gives the measured shell start and end at 1796420401 and 1796420640 UTC epoch seconds, including simulator execution."
  },
  "outcome": "complete",
  "summary": "Independent Claude ran twelve Swift simulator tests, twelve warm-reader tests and eleven Swift package contract tests against the published candidate, then inspected the synthetic Notes and Live toolbar captures. It cleared the shared view, authorization cancellation and exact-pin reader with two advisory findings.",
  "contextRead": [
    "AGENTS.md",
    "docs/runbooks/independent-review.md",
    "hq/product/roadmap/MO-26-12-04-13.18.00-share-live-qa-tooling.md",
    ".agent/worklog/2026-12-03-serve-live-qa-source.md",
    "hq/product/roadmap/MO-26-12-02-22.51.49-warm-live-qa-source.md",
    ".agent/worklog/2026-12-02-add-live-screen-qa.md",
    "docs/swift-packages.md",
    "architecture.md",
    "plugins/factory/README.md"
  ],
  "findings": [
    {
      "id": "N-1",
      "severity": "minor",
      "description": "A pending authorization survives a transient host foreground flag gap while the original scene and account are kept.",
      "paths": [
        "packages/swift/ScreenQA/Sources/MorpheusScreenQA/ScreenQAHost.swift",
        "packages/swift/ScreenQA/Sources/MorpheusScreenQA/ScreenQALiveSession.swift"
      ],
      "disposition": "disputed",
      "response": "Keep the deliberate pending tap during a transient active-app interruption. A background scene, changed account, window loss or mode exit cancels the tap, and connection still requires the original active eligible host."
    },
    {
      "id": "N-2",
      "severity": "minor",
      "description": "A compact pending authorization state diagram could aid future review.",
      "paths": [
        "docs/swift-packages.md"
      ],
      "disposition": "disputed",
      "response": "The short lifecycle description and tested transitions document the behavior for hosts."
    }
  ]
}
```
