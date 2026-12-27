---
roadmap: MO-26-12-26-19.36.27
tags: [engineering, devops]
---

# Share team secrets with the whole primary roster

Removed the per-entry selector. A project owner already has Google access.
Display the actual team and reject subsets, including attempts to widen an
older restricted entry. Keep project delivery filters. Ran focused tests,
typecheck, compile and Chromium checks at three widths. Complexity passed
with an existing cognitive advisory for secretsResponse.

## Independent review

The reviewer confirmed the roster and project filters across twelve captures. A separate synthetic check verified restricted legacy entries cannot be changed through the team handler. No findings.

```morpheus-review
{
  "version": 2,
  "base": "a84c4b3cbd90f96c12214474b10930da25ef525e",
  "reviewed": "654bf8f2cd0a57abb27d409aede1ee59964b6503",
  "covered": "654bf8f2cd0a57abb27d409aede1ee59964b6503",
  "authorSession": "01a2b409-1238-7b13-a237-6e14c94a7280",
  "reviewerSession": "/root/global_review",
  "risk": "high",
  "elapsedMinutes": 1.05,
  "timing": {
    "source": "clock",
    "durationMs": 63000,
    "evidence": "UTC clock 2026-12-27 03:38:31 through 03:39:34 bracketing reviewer turn"
  },
  "outcome": "complete",
  "summary": "The reviewer confirmed the roster and project filters across twelve captures. A separate synthetic check verified restricted legacy entries cannot be changed through the team handler. No findings.",
  "contextRead": [
    "AGENTS.md",
    ".agent/worklog/2026-12-26-simplify-team-secrets.md",
    "hq/product/roadmap/MO-26-12-26-19.36.27-adopt-hq-secrets.md",
    "docs/runbooks/local-credentials.md",
    "hq/product/roadmap/MO-26-12-26-13.06.08-prepare-team-secrets.md"
  ],
  "findings": []
}
```
