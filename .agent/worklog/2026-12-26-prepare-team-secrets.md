---
roadmap: MO-26-12-26-13.06.08
tags: [engineering, devops]
---

# Team catalog support

Hold for operator testing of the personal release. No team deployment or live
grants. The team-aware API and UI use one reviewed roster and one authenticated
actor, pin Google CLI accounts and manage per-resource reader policies.
Focused synthetic tests cover access narrowing, hidden rows, recovery, roster
reconciliation and the original single-owner and Git modes.

The operator authorized rollout. Added shared checkout enrollment, active Google account selection, and an explicit recovery command. Existing Git repositories remain unchanged.

## Independent review

The reviewer identified abandoned versions exposed by later grants, missing CLI coverage and unrealistic edit fixtures. The follow-up confirmed cleanup before grants, operator isolation and replacement controls at all three widths. Live team delivery remains on hold.

```morpheus-review
{
  "version": 2,
  "base": "eeba5263ed76b654c37c807e8047614d5d73589b",
  "reviewed": "a344c934b1464348402f05563af4101ba275be77",
  "covered": "e45166236141876c9203e94c3efdb978070b7887",
  "authorSession": "01a2b409-1238-7b13-a237-6e14c94a7280",
  "reviewerSession": "/root/team_review",
  "risk": "high",
  "elapsedMinutes": 1.3,
  "timing": {
    "source": "clock",
    "durationMs": 78000,
    "evidence": "UTC clock 2026-12-26 21:11:50 through 21:13:08 bracketing reviewer turn"
  },
  "outcome": "complete",
  "summary": "The reviewer identified abandoned versions exposed by later grants, missing CLI coverage and unrealistic edit fixtures. The follow-up confirmed cleanup before grants, operator isolation and replacement controls at all three widths. Live team delivery remains on hold.",
  "contextRead": [
    "hq/product/roadmap/MO-26-12-26-13.06.08-prepare-team-secrets.md",
    "docs/runbooks/local-credentials.md",
    ".agent/worklog/2026-12-26-prepare-team-secrets.md",
    ".agent/worklog/2026-12-26-manage-hq-secrets.md",
    "AGENTS.md",
    "docs/runbooks/test-quality.md",
    "docs/runbooks/hq-product-design.md",
    "docs/runbooks/independent-review.md"
  ],
  "findings": [
    {
      "id": "T01",
      "severity": "substantive",
      "description": "Abandoned versions could be shared by later grants.",
      "paths": [
        "src/credentials/team.ts"
      ],
      "disposition": "fixed",
      "response": "Retire unpinned versions before grants, including reconciliation. Test failure and recovery."
    },
    {
      "id": "T02",
      "severity": "substantive",
      "description": "Missing CLI tests for operator isolation.",
      "paths": [
        "tests/hq-secrets.test.ts"
      ],
      "disposition": "fixed",
      "response": "Check exact Google account and payload requests."
    },
    {
      "id": "T03",
      "severity": "minor",
      "description": "Edit capture showed a new value field and clipped controls.",
      "paths": [
        "src/credentials/styles.css"
      ],
      "disposition": "fixed",
      "response": "Use versioned synthetic data, compact spacing and recapture."
    }
  ],
  "followUps": [
    {
      "reviewerSession": "/root/team_review",
      "commit": "e45166236141876c9203e94c3efdb978070b7887",
      "outcome": "cleared",
      "summary": "Confirmed both cleanup paths, account checks, generated output and all twelve corrected captures.",
      "elapsedMinutes": 0.23333333333333334,
      "timing": {
        "source": "clock",
        "durationMs": 14000,
        "evidence": "UTC clock 2026-12-26 21:14:01 through 21:14:15 bracketing reviewer turn"
      }
    }
  ]
}
```
