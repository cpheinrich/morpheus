---
date: 2026-12-07
agent: codex
roadmap: MO-26-12-07-17.49.54
outcome: review
tags: [engineering, ios, qa]
---

# Let hosts choose the Screen QA launcher edge

The idle launcher, its hit target, and the space it reserves now follow the configured edge. Hosts can choose the leading or trailing edge. The default retains the physical right placement. The active toolbar and existing configuration initializer keep their behavior.

Factory run `df452b31-bb43-4946-9246-9220149cabd2` used Codex GPT‑6.2 Sol via `studio-codex` on the MacBook Pro. The controller verified the patch SHA-256 `da87386d654cd1b26d9a59dfa88bd5b518db49a222ce98db92e290c6465dcd30` and its cleanup receipt. The worker’s focused iOS 26.5 simulator run passed 15 tests. The controller inspected the default, left-to-right leading, and right-to-left leading renderings. These use a synthetic window, so scene-level overlay behavior is an app acceptance scenario.

The controller independently ran TypeScript type checking and compilation, regenerated the roadmap indexes, and ran the Swift complexity check. The check measured 20 changed functions with no findings.

The controller reran `ScreenQALauncherTests`, `ScreenQATargetTests`, and `ScreenCommentToolbarAppearanceTests` under the `MorpheusScreenQA` scheme using Xcode 27.2 and an isolated iOS 26.5 simulator. The combined result contained 15 passes, zero failures, and zero skips. The Swift-package manifest tests passed 11 checks.
