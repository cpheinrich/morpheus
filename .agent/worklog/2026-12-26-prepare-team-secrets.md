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
  "covered": "57583df49d54ee474e108419c55a33104f9ff837",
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
    "docs/runbooks/independent-review.md",
    ".agent/worklog/2026-09-26-portable-credentials.md"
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
    },
    {
      "id": "T04",
      "description": "Broken symlinks could select a different provider.",
      "response": "Use lstat for enrollment presence. Test both broken paths and explicit fallback.",
      "severity": "substantive",
      "paths": [
        "src/credentials/index.ts"
      ],
      "disposition": "fixed",
      "condition": {
        "paths": [
          "src/credentials/index.ts",
          "dist/credentials/index.js",
          "dist/credentials/index.js.map",
          "tests/credentials.test.ts",
          ".agent/worklog/2026-12-26-prepare-team-secrets.md"
        ],
        "evidence": "Regression tests for broken private and shared paths, explicit fallback and child arguments. Typecheck, compile and complexity."
      },
      "conditionMet": "45 focused tests passed including dangling symlinks, recovery, --create forwarding and denial on setup. Typecheck, compile and complexity passed with the existing cognitive advisory."
    },
    {
      "id": "T05",
      "description": "Child arguments containing --create were rejected.",
      "response": "Restrict the flag check to setup. Test both operations.",
      "severity": "minor",
      "paths": [
        "src/credentials/index.ts"
      ],
      "disposition": "fixed",
      "condition": {
        "paths": [
          "src/credentials/index.ts",
          "dist/credentials/index.js",
          "dist/credentials/index.js.map",
          "tests/credentials.test.ts",
          ".agent/worklog/2026-12-26-prepare-team-secrets.md"
        ],
        "evidence": "Regression tests for broken private and shared paths, explicit fallback and child arguments. Typecheck, compile and complexity."
      },
      "conditionMet": "45 focused tests passed including dangling symlinks, recovery, --create forwarding and denial on setup. Typecheck, compile and complexity passed with the existing cognitive advisory."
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
    },
    {
      "reviewerSession": "/root/team_review",
      "commit": "a06dccdb5424eaa98d873553abe3de14363ecd20",
      "scopeReason": "Rollout approved with additional requirements for team enrollment and explicit legacy recovery.",
      "outcome": "cleared",
      "summary": "Conditional clearance for dangling enrollments and forwarding child arguments. Both fixed within the permitted scope.",
      "elapsedMinutes": 0.5,
      "timing": {
        "source": "clock",
        "durationMs": 30000,
        "evidence": "UTC 2026-12-27 03:28:45 through 03:29:15"
      }
    }
  ]
}
```
