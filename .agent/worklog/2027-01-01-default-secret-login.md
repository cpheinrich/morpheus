---
roadmap: MO-27-01-01-13.02.06
tags: [engineering]
---

# Default new secrets to Login

Opening and reselecting Login use the same Username and Password definition. Saved fields are unchanged. Verified on Chromium and WebKit, including a new form after editing and switching back from Password.

## Independent review

Independent review verified the Login default and preset switching, saved-field preservation, generated files and desktop and phone captures. No findings.

```morpheus-review
{
  "version": 2,
  "base": "ee9e7c8d7cd2bde35e4552fb93abf11c44e52858",
  "reviewed": "5ca1e13a782253323d47b8f05e43de24870c2cc1",
  "authorSession": "01a2cea2-07de-74d3-b04f-12f7c9c25860",
  "risk": "normal",
  "reviewerSession": "/root/molreview",
  "elapsedMinutes": 0.9833333333333333,
  "timing": {
    "source": "clock",
    "durationMs": 59000,
    "evidence": "Host Unix clock seconds 1798837419 through 1798837478 bracketing reviewer turn."
  },
  "outcome": "complete",
  "contextRead": [
    "AGENTS.md",
    "hq/product/roadmap/MO-27-01-01-13.02.06-default-secret-login.md",
    ".agent/worklog/2027-01-01-default-secret-login.md",
    "docs/runbooks/local-credentials.md",
    "docs/runbooks/hq-product-design.md",
    "docs/runbooks/test-quality.md",
    "docs/runbooks/independent-review.md"
  ],
  "findings": [],
  "covered": "5ca1e13a782253323d47b8f05e43de24870c2cc1",
  "summary": "Independent review verified the Login default and preset switching, saved-field preservation, generated files and desktop and phone captures. No findings."
}
```
