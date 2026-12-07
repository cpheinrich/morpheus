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

## Independent review

The independent review cleared the exact commit. It inspected the fixed insertion and expiry frames and checked that navigation, Reduce Motion, hit testing, and accessible badge labels still follow the existing package behavior.

```morpheus-review
{
  "version": 2,
  "base": "3052610613dc74e076e47c253cfb735ff0b19078",
  "reviewed": "a9c1023c10afc0c6212d409ad279d29a80414dc7",
  "covered": "a9c1023c10afc0c6212d409ad279d29a80414dc7",
  "authorSession": "01a23887-00e4-7e42-a53c-0c546a6c42b7",
  "reviewerSession": "f7114d29-8c44-4d7b-a8da-2d92510aa9e4",
  "risk": "normal",
  "elapsedMinutes": 3.0951333333333335,
  "timing": {
    "source": "runner",
    "durationMs": 185708,
    "evidence": "Factory eeee9451-e1b5-49ac-b866-3cd83ad8173f, admission 4cdbba94-0b33-442f-b24f-c5a93fb9c84f. Guardian recorded elapsed time and verified cleanup on MacBook Pro."
  },
  "outcome": "complete",
  "summary": "The independent review cleared the exact commit. It inspected the fixed insertion and expiry frames and checked that navigation, Reduce Motion, hit testing, and accessible badge labels still follow the existing package behavior.",
  "contextRead": [
    "hq/product/roadmap/MO-26-12-07-14.20.50-anchor-live-qa-pin.md",
    "hq/product/roadmap/MO-26-12-07-12.10.55-add-live-qa-pins.md",
    ".agent/worklog/2026-12-07-anchor-live-qa-pin.md",
    ".agent/worklog/2026-12-07-fix-live-qa-pin-gesture.md",
    ".agent/worklog/2026-12-07-add-live-qa-pins.md",
    "docs/swift-packages.md",
    "docs/runbooks/independent-review.md"
  ],
  "findings": []
}
```
