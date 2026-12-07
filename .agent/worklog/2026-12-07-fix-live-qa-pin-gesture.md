---
date: 2026-12-07
agent: codex
roadmap: MO-26-12-07-13.25.11
outcome: review
tags: [engineering, ios, qa]
---

# Make Live QA long presses take effect on iPhone controls

A signed Evo Staging build with MorpheusScreenQA v0.3.0 opened Log exercise when the controller held the Track Exercise button for one second on a leased iPhone 15 Pro. The isolated session recorded ordinary frames, transcript turns and diagnostics and saved zero pins.

Factory run `8e00de33-fb94-4c9c-bb85-fc7f2433df44` used Codex GPT‑6.2 Sol on MacBook Pro. It reproduced the failure with a synthetic SwiftUI host and confirmed that button activation took precedence over the eligible Live QA hold. A dynamic UIKit failure requirement lets the button receive short taps and gives a stationary hold to the pin recognizer. The delegate preserves pan, scroll view and long-press recognizers and limits the priority to controls with the button accessibility trait. The package still uses the existing eligibility, screenshot, marker and haptic path. The imported patch matched its SHA-256 receipt.

The worker’s two simulator UI cases passed, covering one decodable pinned screenshot, the numbered badge, ordinary tap and scrolling, text editing and selection, and an excluded route. The controller passed all 62 ScreenQA tests on Xcode 27.2 and iOS 26.5. Package and Swift pin Node tests passed 25 of 25. Typecheck, compile and enforced complexity passed. Evo adoption owns exact released-package hardware and TestFlight verification.
