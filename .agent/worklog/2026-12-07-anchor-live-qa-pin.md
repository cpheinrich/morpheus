---
date: 2026-12-07
agent: codex
roadmap: MO-26-12-07-14.20.50
outcome: review
tags: [engineering, ios, qa]
---

# Keep Live QA pin scaling anchored to the pressed point

The controller reproduced the badge sliding into place on the released v0.3.1 simulator. In the measured footage its tip moved 534 source pixels during entry and 570 at expiry. A stationary target helps the tester see exactly what their pin refers to.

Factory run `2dc8e6f4-9afc-4a85-bd74-7dfcfe139f15` used Codex GPT‑6.2 Sol on MacBook Pro. The patch passed its SHA-256 receipt and applies the scale transition around the touch point expressed in the overlay's coordinate system. The worker checked 27 motion frames at two points and passed 24 focused package tests.

The controller passed all 62 ScreenQA package tests on Xcode 27.2 and iOS 26.5, plus 25 package and Swift pin tests. Typecheck, compile, project index and enforced complexity passed. Evo work item EV-26-12-07-12.11.15 owns the signed iPhone replay and both TestFlight receipts.

The controller's separate simulator harness rechecked a real long press at Exercise, a visible pin before the deadline, and disappearance on the same screen with the original frame retained. Five partial growth frames and three partial expiry frames held the resting tip at pixel row 1211. The worker's second target and route-change capture corroborate the behavior away from Exercise.
