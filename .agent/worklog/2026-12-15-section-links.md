---
date: 2026-12-15
roadmap: MO-26-12-14-23.55.59
tags: [web, engineering]
---

# Keyboard and touch section links

[Roadmap](../../hq/product/roadmap/MO-26-12-14-23.55.59-enable-section-link-access.md) · [Issue 771](https://github.com/cpheinrich/morpheus/issues/771)

The previous hover-only portal did not exist before a mouse move. Native links now follow
the page controls in heading order. Focus reveals each link and scrolls its heading into view.
A tap reveals the link without copying. A second tap on the link copies the URL. The portal
key tracks the heading node so a generated fragment update preserves focus. The first test
run caught a stale link when keyed by fragment.

- Ran both section link suites with `pnpm exec vitest run tests/section-links*.test.*`.
  All 31 checks passed across the React surface and its ID and fragment helpers.
- Ran `pnpm typecheck`, `pnpm compile`, focused oxlint and `morpheus complexity check --base origin/main`.
  Complexity passed across 52 changed functions including tests.
- Inspected the compiled component with a synthetic local Playwright page in Chromium and
  WebKit at 1440 px (hover), 1024 px (keyboard, Option-Tab in WebKit) and 390 px (touch).
  All six paths revealed an in-bounds icon, set the exact address with query and fragment,
  wrote that same URL to a clipboard spy and showed the confirmation.
- Independent review uncovered incorrect link ordering after unfolding, a possible missing
  iOS tap event, and missing feedback on activation without focus. Reproduced three failures
  in regression tests and switched to one ordered portal and touch pointer release.
- Verified the final build in iPhone 16 Simulator Safari on iOS 26.5. The first XCUITest missed
  the short-lived announcement despite the visible check mark. The final synthetic fixture
  retained the first live status and fragment in a separate output. XCUITest tapped the heading,
  then the revealed link, and found “Link copied #overview” with the native clipboard API.

## Independent review

Two Factory attempts ended before review with gateway errors. A fresh Claude Code reviewer blocked on dynamic Tab order and Safari touch verification, then cleared all seven findings after the changes and inspection of the new screenshots. I declined speculative suppression of first taps in a zero-width gutter without a reproduction. I ran the tests. The reviewer examined source and pixels.

```morpheus-review
{
  "version": 2,
  "base": "c30ebe0213217850df63b87ef7cb838c4a62c74e",
  "reviewed": "29cdcd3e53a189082d7aab39c845dbb1bfd7f8a4",
  "covered": "edfe7c1bd02885757c0c6550a1d5b4ed2f8bdc55",
  "authorSession": "01a278b2-e8b8-7391-8590-2d9a52957de1",
  "reviewerSession": "01a278b7-ebdb-79b2-b981-513e6cee8d36",
  "risk": "normal",
  "elapsedMinutes": 2.15415,
  "timing": {
    "source": "clock",
    "durationMs": 129249,
    "evidence": "Runner turn 01a278b7-edc0-7891-b9ad-e8ea9c81d937 task_started 2026-12-15T08:00:49.676Z, task_complete 2026-12-15T08:02:58.925Z. Gateway returned 502."
  },
  "outcome": "complete",
  "summary": "Two Factory attempts ended before review with gateway errors. A fresh Claude Code reviewer blocked on dynamic Tab order and Safari touch verification, then cleared all seven findings after the changes and inspection of the new screenshots. I declined speculative suppression of first taps in a zero-width gutter without a reproduction. I ran the tests. The reviewer examined source and pixels.",
  "contextRead": [
    "AGENTS.md",
    "hq/product/roadmap/MO-26-12-14-23.55.59-enable-section-link-access.md",
    ".agent/worklog/2026-12-15-section-links.md",
    ".agent/worklog/MO-26-10-28-23.32.51.md",
    ".agent/decisions.md",
    "architecture.md",
    "docs/runbooks/hq-product-design.md",
    "src/section-links/README.md",
    "README.md"
  ],
  "findings": [
    {
      "id": "SL-R1",
      "turn": 3,
      "severity": "substantive",
      "description": "Newly revealed headings were appended outside section order.",
      "paths": [
        "src/section-links/react.tsx"
      ],
      "disposition": "fixed",
      "response": "Reproduced with a folded section, placed all ordered links in a single portal and verified exact href order."
    },
    {
      "id": "SL-R2",
      "turn": 3,
      "severity": "substantive",
      "description": "Touch reveal relied on delegated click events that Safari might omit.",
      "paths": [
        "src/section-links/react.tsx"
      ],
      "disposition": "fixed",
      "response": "Handle completed touch pointer releases directly. Tested without a synthesized click and verified two taps in Simulator Safari."
    },
    {
      "id": "SL-R3",
      "turn": 3,
      "severity": "minor",
      "description": "Unrelated style mutations could rerender all links.",
      "paths": [
        "src/section-links/react.tsx"
      ],
      "disposition": "fixed",
      "response": "Retain the prior list when heading identity, order, text and IDs match."
    },
    {
      "id": "SL-R4",
      "turn": 3,
      "severity": "minor",
      "description": "The compact position could sit under a classic scrollbar.",
      "paths": [
        "src/section-links/react.tsx"
      ],
      "disposition": "fixed",
      "response": "Calculate the right edge using the document layout viewport."
    },
    {
      "id": "SL-R5",
      "turn": 3,
      "severity": "minor",
      "description": "Direct activation without focus could lose the announcement.",
      "paths": [
        "src/section-links/react.tsx"
      ],
      "disposition": "fixed",
      "response": "Reveal the activated target before copy and verify feedback for activation without focus."
    },
    {
      "id": "SL-R6",
      "turn": 3,
      "severity": "minor",
      "description": "Public documentation and the earlier decision still described the hover-only implementation.",
      "paths": [
        "README.md",
        ".agent/decisions.md"
      ],
      "disposition": "fixed",
      "response": "Updated the top-level README and recorded the change to the earlier decision."
    },
    {
      "id": "SL-R7",
      "turn": 3,
      "severity": "minor",
      "description": "The expanded hit area reached over the first letter of narrow headings.",
      "paths": [
        "src/section-links/react.tsx"
      ],
      "disposition": "fixed",
      "response": "Anchor the expanded area to the right edge of the icon to keep the text clear."
    },
    {
      "id": "SL-R8",
      "turn": 4,
      "severity": "minor",
      "description": "In a layout without a gutter Safari could theoretically retarget a tap at the revealed right edge.",
      "paths": [
        "src/section-links/react.tsx"
      ],
      "disposition": "disputed",
      "response": "No retargeted click was observed. Adding a tap suppression rule without a reproduction risks dropping intentional activations."
    }
  ],
  "initialOutcome": "incomplete",
  "followUps": [
    {
      "reviewerSession": "01a278b7-ebdb-79b2-b981-513e6cee8d36",
      "commit": "29cdcd3e53a189082d7aab39c845dbb1bfd7f8a4",
      "outcome": "incomplete",
      "summary": "The resumed reviewer encountered the same 502 gateway failure before returning findings.",
      "elapsedMinutes": 2.2894833333333335,
      "timing": {
        "source": "clock",
        "durationMs": 137369,
        "evidence": "Runner turn 01a278ba-3c49-7991-8fe6-7f7c1be02466 task_started 2026-12-15T08:03:20.786Z, task_complete 2026-12-15T08:05:38.155Z. Gateway returned 502."
      }
    },
    {
      "reviewerSession": "1ac8d785-e8ab-4d19-9716-c972cc33cedc",
      "commit": "29cdcd3e53a189082d7aab39c845dbb1bfd7f8a4",
      "outcome": "blocked",
      "summary": "The reviewer found incorrect order after expanding a section and required Simulator Safari evidence of touch activation.",
      "elapsedMinutes": 2.8264666666666667,
      "timing": {
        "source": "runner",
        "durationMs": 169588,
        "evidence": "Claude Code session 1ac8d785-e8ab-4d19-9716-c972cc33cedc returned duration_ms=169588."
      },
      "handoff": {
        "reason": "Both Factory gateway attempts ended in HTTP 502 before returning findings. A fresh independent Claude Code session reviewed the entire candidate.",
        "findings": []
      },
      "blockedOn": [
        "SL-R1",
        "SL-R2"
      ]
    },
    {
      "reviewerSession": "1ac8d785-e8ab-4d19-9716-c972cc33cedc",
      "commit": "edfe7c1bd02885757c0c6550a1d5b4ed2f8bdc55",
      "outcome": "cleared",
      "summary": "The reviewer verified the single ordered portal, direct pointer handling, seven resolved findings, updated browser grid and Simulator Safari reveal and native copy confirmation.",
      "elapsedMinutes": 0.8584166666666667,
      "timing": {
        "source": "runner",
        "durationMs": 51505,
        "evidence": "Claude Code session 1ac8d785-e8ab-4d19-9716-c972cc33cedc returned duration_ms=51505."
      }
    }
  ]
}
```
