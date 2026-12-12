---
date: 2026-12-11
roadmap: MO-26-12-11-17.38.02
tags: [engineering, ios, qa]
---

The tester asked for the bottom controls to be about a fifth shorter and for a wider
rounded rectangular launcher inset from the right edge. The launcher has a 40 × 22-point
visible surface in a 52 × 44-point control frame. Its trailing control inset is 20 points.
Manual toolbar pills are 22 points tall, with the taller two-line Live capsule at
27 points. All visible surfaces keep their touch routing and the app tab row stays fixed.

Focused native layout and light/dark appearance tests run on iOS 27.2. The hosted iPhone
17e fixture taps the painted launcher edge, switches tabs in QA, opens a host keyboard,
and exits back to the launcher. Evo will verify the exact patch tag on a wired iPhone.

## Independent review

The independent reviewer cleared the shorter controls and wider inset launcher. They inspected all five hosted captures and all six Live toolbar captures. The two-line Live status stayed readable with room around adjacent controls.

The additional focused Live suite passed all 22 tests on iOS 27.2.

```morpheus-review
{
  "version": 2,
  "base": "1fcf0b8ffba7afdcccd8e63defbcdb1894c3ca13",
  "reviewed": "43aeec7f099a41fbeae3b95ec0c0e83046c49af0",
  "covered": "43aeec7f099a41fbeae3b95ec0c0e83046c49af0",
  "authorSession": "01a267be-15b6-7022-a193-0468d0f7ed74",
  "reviewerSession": "/root/compact_screenqa_review",
  "risk": "normal",
  "elapsedMinutes": 2.7613166666666666,
  "timing": {
    "source": "clock",
    "durationMs": 165679,
    "evidence": "Controller observed invocation boundaries 2026-12-12T01:42:15.103Z to 2026-12-12T01:45:00.782Z."
  },
  "outcome": "complete",
  "summary": "The independent reviewer cleared the shorter controls and wider inset launcher. They inspected all five hosted captures and all six Live toolbar captures. The two-line Live status stayed readable with room around adjacent controls.",
  "contextRead": [
    "AGENTS.md",
    "docs/runbooks/independent-review.md",
    "docs/runbooks/test-quality.md",
    "docs/swift-packages.md",
    ".agent/decisions.md",
    ".agent/worklog/2026-12-11-place-screen-qa-safe-area.md",
    ".agent/worklog/2026-12-11-compact-screen-qa-controls.md",
    ".agent/worklog/2026-11-22-improve-screen-qa-contrast.md",
    ".agent/worklog/2026-11-22-publish-swift-packages.md",
    ".agent/worklog/2026-12-02-add-live-screen-qa.md",
    "hq/product/roadmap/MO-26-12-11-16.59.48-place-screen-qa-safe-area.md",
    "hq/product/roadmap/MO-26-12-11-17.38.02-compact-screen-qa-controls.md"
  ],
  "findings": []
}
```
