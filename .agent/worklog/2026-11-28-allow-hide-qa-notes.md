---
date: 2026-11-28
agent: codex
roadmap: MO-26-11-28-20.25.10
tags: [engineering, ios]
outcome: review
---

# Let Screen QA hosts hide batch notes

The Review sheet includes batch notes by default. Hosts that store individual
comments can set `showsBatchNotes: false` to omit the field. The Send All action,
editor, saved draft format and default sender behavior retain their existing contract.

The package's existing Xcode scheme passed all 39 tests on a disposable iPhone 17 Pro
simulator with Xcode 27.2 and iOS 26.5. The new parameterized test mounts Review
with and without notes, verifies its note accessory is requested only in the
enabled state, and attaches both synthetic renderings. The first capture used
UIKit hierarchy drawing and exported blank images. Rendering the hosted view
layer produced readable evidence in both states.

The 11 Swift-package contract tests, typecheck, compile, project index, complexity
and whitespace checks passed.

An isolated mutation forced the Notes field on. The opt-out parameter failed its
mounted-view assertion while the default parameter passed.
