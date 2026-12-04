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
assertions. The separate serial check isolates that runtime from parallel
rendering before the consumer's physical acceptance.
