---
date: 2026-12-13
roadmap: MO-26-12-13-00.22.58
tags: [engineering, ios, qa]
---

Remove the shared glass backing while keeping the individual controls in the
existing layout. Widen Exit's glass surface inside its current touch target and
use the word Exit. The existing placement touch surface uses a 10% adaptive tint
while armed. The saved image is captured from the app window.

Chris also removed the transient post-editor tip. Drop its view, published state,
and timer. The editor's existing draft cleanup still runs on dismissal, and
the + button remains available after saving.

The package appearance regression compares the same background in resting and
armed states in light and dark appearances. The hosted iPhone simulator fixture
exercises the rendered controls, navigation, keyboard, Live and placement states,
and saving a synthetic comment before starting the next one.

## Independent review

The independent reviewer cleared the floating glass, adaptive placement tint, Exit label, and removal of the post-save hint. They inspected all eleven final captures and both test bundles.

```morpheus-review
{
  "version": 2,
  "base": "7048c5ff978fc4884b2900b2b9aa9e8c84b860df",
  "reviewed": "eba82e7318361f85ee692b8f881a42b588e4d86b",
  "covered": "eba82e7318361f85ee692b8f881a42b588e4d86b",
  "authorSession": "01a267be-15b6-7022-a193-0468d0f7ed74",
  "reviewerSession": "/root/floating_package_review",
  "risk": "normal",
  "elapsedMinutes": 1.8666666666666667,
  "timing": {
    "source": "clock",
    "durationMs": 112000,
    "evidence": "Controller observed invocation boundaries 2026-12-13T08:31:28Z to 2026-12-13T08:33:20Z."
  },
  "outcome": "complete",
  "summary": "The independent reviewer cleared the floating glass, adaptive placement tint, Exit label, and removal of the post-save hint. They inspected all eleven final captures and both test bundles.",
  "contextRead": [
    "AGENTS.md",
    "docs/swift-packages.md",
    "docs/runbooks/independent-review.md",
    "docs/runbooks/test-quality.md",
    ".agent/worklog/2026-12-12-style-screen-qa-hairline.md",
    ".agent/worklog/2026-12-13-refine-floating-screen-qa.md",
    "hq/product/roadmap/MO-26-12-12-01.42.15-style-screen-qa-hairline.md",
    "hq/product/roadmap/MO-26-12-13-00.22.58-refine-floating-screen-qa.md"
  ],
  "findings": []
}
```
