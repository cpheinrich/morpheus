---
roadmap: MO-26-12-31-16.47.50
tags: [engineering, devops]
---

# Named HQ credentials

Keep the strict catalog wire format for existing agents and add presentation metadata
under the same revision. Validate reserved space for recovery before staging. The
editor uses the host palette, scrollable presets, automatic IDs and the enrolled roster.
The browser exercise uses synthetic data, the real editor and handler, a simulated
Google store and the CLI reader. Splitting script details resolved an Editor complexity finding.

## Independent review

Initial review found unstable IDs for same-title legacy entries and incomplete list evidence. Follow-up verified the fix with the compiled handler and inspected all twelve final browser captures.

```morpheus-review
{
  "version": 2,
  "base": "2f77b6206c68218f86d185e67f8ad374e3a08e5d",
  "reviewed": "2b67ec48775a4d823c0e55c2c685ab7ceb24997d",
  "covered": "94962b1f8b59416c19996c5ff1a2777da334623c",
  "authorSession": "01a2cea2-07de-74d3-b04f-12f7c9c25860",
  "reviewerSession": "/root/review",
  "risk": "high",
  "elapsedMinutes": 1.0333333333333334,
  "timing": {
    "source": "clock",
    "durationMs": 62000,
    "evidence": "Host Unix clock seconds 1798764712 through 1798764774 bracketing reviewer turn."
  },
  "outcome": "complete",
  "summary": "Initial review found unstable IDs for same-title legacy entries and incomplete list evidence. Follow-up verified the fix with the compiled handler and inspected all twelve final browser captures.",
  "contextRead": [
    "AGENTS.md",
    "hq/product/roadmap/MO-26-12-31-16.47.50-simplify-hq-secrets.md",
    "docs/runbooks/local-credentials.md",
    ".agent/worklog/2026-12-26-prepare-team-secrets.md",
    ".agent/worklog/2026-12-26-simplify-team-secrets.md",
    "docs/runbooks/test-quality.md",
    "docs/runbooks/hq-product-design.md",
    "docs/runbooks/independent-review.md",
    ".agent/decisions.md",
    "architecture.md",
    ".agent/worklog/2026-12-31-simplify-hq-secrets.md"
  ],
  "findings": [
    {
      "id": "R01",
      "severity": "substantive",
      "description": "Catalog reorder could exchange legacy IDs before first save.",
      "paths": [
        "src/credentials/catalog.ts",
        "src/credentials/server.ts"
      ],
      "disposition": "fixed",
      "response": "Pin IDs before any reorder. Regression covers delete, retry, restore, expiry."
    }
  ],
  "followUps": [
    {
      "reviewerSession": "/root/review",
      "commit": "4b817e43cd04af9ea405226452a591672d72e70c",
      "outcome": "cleared",
      "summary": "Confirmed stable IDs and inspected list, copied state and mobile evidence in both engines.",
      "elapsedMinutes": 0.31666666666666665,
      "timing": {
        "source": "clock",
        "durationMs": 19000,
        "evidence": "Host Unix clock seconds 1798764824 through 1798764843 bracketing reviewer turn."
      }
    },
    {
      "reviewerSession": "/root/review",
      "commit": "94962b1f8b59416c19996c5ff1a2777da334623c",
      "outcome": "cleared",
      "scopeReason": "Late CI correction to include credential dependencies in browser job selection.",
      "summary": "Verified both source and generated paths and the negative sibling case. No runtime changes.",
      "elapsedMinutes": 0.3333333333333333,
      "timing": {
        "source": "clock",
        "durationMs": 20000,
        "evidence": "Host Unix clock seconds 1798765122 through 1798765142 bracketing reviewer turn."
      }
    }
  ]
}
```
