---
roadmap: MO-26-12-31-17.09.28
tags: [engineering]
---

# Compact admin roster

Removed the repeated sharing explanation and fieldset. Verified with the browser
save and rename flow and synthetic admin addresses in Chromium and WebKit.

## Independent review

Review found lost drafts on canceling deletion and an incorrect field limit. Keeping inputs mounted and counting active rows fixed both. The reviewer cleared both regression cases and verified fourteen captures.

```morpheus-review
{
  "version": 2,
  "base": "143103bba1eb8109638a36f4166c439ad82cb3e8",
  "reviewed": "1b8eb4788f1b883df5ef39a9f13df86753f560ce",
  "covered": "c1cf9797f27c1c95dfe78df0494cab054d2d5162",
  "authorSession": "01a2cea2-07de-74d3-b04f-12f7c9c25860",
  "reviewerSession": "/root/roster_review",
  "risk": "normal",
  "elapsedMinutes": 0.7166666666666667,
  "timing": {
    "source": "clock",
    "durationMs": 43000,
    "evidence": "Host Unix clock seconds 1798765883 through 1798765926 bracketing reviewer turn."
  },
  "outcome": "complete",
  "summary": "Review found lost drafts on canceling deletion and an incorrect field limit. Keeping inputs mounted and counting active rows fixed both. The reviewer cleared both regression cases and verified fourteen captures.",
  "contextRead": [
    "AGENTS.md",
    "docs/runbooks/independent-review.md",
    "docs/runbooks/test-quality.md",
    "docs/runbooks/hq-product-design.md",
    "docs/runbooks/local-credentials.md",
    "hq/product/roadmap/MO-26-12-31-17.09.28-compact-secret-roster.md",
    ".agent/worklog/2026-12-31-compact-secret-roster.md"
  ],
  "findings": [
    {
      "id": "REV1",
      "severity": "substantive",
      "turn": 2,
      "paths": [
        "src/credentials/editor.tsx"
      ],
      "description": "Canceling deletion lost removed input values.",
      "disposition": "fixed",
      "response": "Kept the form mounted and tested restoration."
    },
    {
      "id": "REV2",
      "severity": "substantive",
      "turn": 2,
      "paths": [
        "src/credentials/editor.tsx"
      ],
      "description": "Removed rows counted toward the limit.",
      "disposition": "fixed",
      "response": "Count active fields and disable Undo at capacity. Tested restoration after making space."
    }
  ],
  "followUps": [
    {
      "reviewerSession": "/root/roster_review",
      "elapsedMinutes": 0.7,
      "timing": {
        "source": "clock",
        "durationMs": 42000,
        "evidence": "Host Unix clock seconds 1798770781 through 1798770823 bracketing reviewer turn."
      },
      "scopeReason": "Chris approved the grouped editor and recovery interaction after the initial roster review.",
      "commit": "634244fb737b7df7cd51e85dc79c7fea755c03be",
      "outcome": "blocked",
      "blockedOn": [
        "REV1",
        "REV2"
      ],
      "summary": "Found two Undo edge cases at the field limit and on canceling deletion."
    },
    {
      "reviewerSession": "/root/roster_review",
      "elapsedMinutes": 0.48333333333333334,
      "timing": {
        "source": "clock",
        "durationMs": 29000,
        "evidence": "Host Unix clock seconds 1798770850 through 1798770879 bracketing reviewer turn."
      },
      "commit": "c1cf9797f27c1c95dfe78df0494cab054d2d5162",
      "outcome": "cleared",
      "summary": "Review found lost drafts on canceling deletion and an incorrect field limit. Keeping inputs mounted and counting active rows fixed both. The reviewer cleared both regression cases and verified fourteen captures."
    }
  ]
}
```
