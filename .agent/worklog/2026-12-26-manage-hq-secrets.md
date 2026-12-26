---
roadmap: MO-26-12-26-12.41.34
tags: [engineering, devops]
---

# Single-owner HQ secrets

Added an optional shared catalog, server handler and React editor. Agent commands
use the signed-in operator's Google identity. Catalog revision checks and pinned
versions keep partially staged fields out of commands. Private enrollments are
shared by linked worktrees. Existing Git and static Google pointers still work.

Used synthetic browser inputs through the compiled handler against a separate
Google test catalog and invoked the CLI in a disposable Git checkout. Verified
exact text and file bytes, file mode, cleanup, project filtering, rotation, deletion
and restoration. This test used a local host adapter. Deployed authentication
and private migration belong to the consuming host. The initial complexity check
flagged the editor. Split form, fields, rows and catalog operations before review.

## Independent review

Independent review found two recovery problems and clipped search text. The fixes reserve catalog capacity for deletion, resolve expired pending operations after confirmation, and shorten the placeholder. The reviewer cleared the follow-up after checking all 87 entries at capacity, retry behavior and the new screenshots. Deployment remains a host-level check.

```morpheus-review
{
  "version": 2,
  "base": "2b1deb18b7c9ae6a46c1a04416630ab4b97bdfc2",
  "reviewed": "01334325a7a327eb4fbcf88e370efa55572b0390",
  "covered": "17d4e34309862d696576880b87ddd960473e2247",
  "authorSession": "01a2b409-1238-7b13-a237-6e14c94a7280",
  "reviewerSession": "/root/secrets_review",
  "risk": "high",
  "elapsedMinutes": 1.4166666666666667,
  "timing": {
    "source": "clock",
    "durationMs": 85000,
    "evidence": "UTC clock 2026-12-26 20:49:56 through 20:51:21 bracketing reviewer turn"
  },
  "outcome": "complete",
  "summary": "Independent review found two recovery problems and clipped search text. The fixes reserve catalog capacity for deletion, resolve expired pending operations after confirmation, and shorten the placeholder. The reviewer cleared the follow-up after checking all 87 entries at capacity, retry behavior and the new screenshots. Deployment remains a host-level check.",
  "contextRead": [
    "hq/product/roadmap/MO-26-12-26-12.41.34-manage-hq-secrets.md",
    "docs/runbooks/local-credentials.md",
    ".agent/decisions.md",
    ".agent/worklog/2026-09-26-portable-credentials.md",
    "docs/runbooks/test-quality.md",
    "docs/runbooks/independent-review.md"
  ],
  "findings": [
    {
      "id": "R01",
      "severity": "substantive",
      "description": "Retry after resource expiry can leave the catalog locked.",
      "paths": [
        "src/credentials/server.ts",
        "src/credentials/catalog.ts",
        "tests/hq-secrets.test.ts"
      ],
      "disposition": "fixed",
      "response": "Confirm absence only after expiry, retain state on transient failure and schedule valid late expiry."
    },
    {
      "id": "R02",
      "severity": "substantive",
      "description": "Deletion markers could exceed metadata capacity.",
      "paths": [
        "src/credentials/server.ts",
        "tests/hq-secrets.test.ts"
      ],
      "disposition": "fixed",
      "response": "Reserve enough bytes for every tombstone and a pending marker. Test deletion and restoration at capacity."
    },
    {
      "id": "R03",
      "severity": "minor",
      "description": "Search placeholder clipped in browser.",
      "paths": [
        "src/credentials/react.tsx"
      ],
      "disposition": "fixed",
      "response": "Shortened the placeholder and recaptured the UI."
    }
  ],
  "followUps": [
    {
      "reviewerSession": "/root/secrets_review",
      "commit": "17d4e34309862d696576880b87ddd960473e2247",
      "outcome": "cleared",
      "summary": "The reviewer confirmed all three fixes against compiled synthetic fixtures and updated captures.",
      "elapsedMinutes": 0.35,
      "timing": {
        "source": "clock",
        "durationMs": 21000,
        "evidence": "UTC clock 2026-12-26 20:52:19 through 20:52:40 bracketing reviewer turn"
      }
    }
  ]
}
```
