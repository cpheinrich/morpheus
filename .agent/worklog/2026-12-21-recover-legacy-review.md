---
date: 2026-12-21
agent: codex
roadmap: MO-26-12-21-17.15.17
tags: [engineering]
---

# Recover incomplete legacy reviews

Issue #628 needs a truthful record when original provenance is lost. The change preserves a
Git-pinned chronological archive, carries findings forward without relabelling, counts historical
turns toward the existing limit, and requires measured fresh independent whole-change clearance.
No existing historical record is migrated automatically.

Validation: frozen install, typecheck, compile, PM index, focused Oxlint and diff check passed.
The final complete review-validator suite passed186/186 cases. The earlier full suite passed
4985 cases, skipped1, and failed one unchanged context-MCP publication wait at tests/context-mcp.test.ts:141.
Its isolated rerun passed1/1 in5.59s; the exact reviewed candidate hosted Node suite passed4985
with2skips across173files. The full local suite was not rerun. Final-head hosted checks remain required.
Complexity passed27 touched functions with one cognitive advisory17 in the existing validation
orchestrator. The initial finding-loop CCN17 was reduced by separating archival-turn provenance
checks from finding preservation. The independent reviewer also passed22 focused cases and
reconstructed generated JavaScript and mappings against the committed artifacts.

## Independent review

Independent high-risk review found LR-1: retained historical substantive findings suppressed the scope reason required after fresh recovery clearance. The author excluded historical findings from that guard and added regression coverage for missing and present scope reasons and incomplete continuation. All 186 review-validator tests passed, satisfying the reviewer-set clearance condition; no further review turn was required.

```morpheus-review
{
  "version": 2,
  "base": "9a0ae69d21b578553c41dfa1a272ba45e467d723",
  "reviewed": "f4bbe5eadb5a9f396354202882420e1424982647",
  "covered": "11a1f72134d403031c5b2fe93c96a35423206ffb",
  "authorSession": "01a29a62-8578-7d31-b5ca-7b35e67d7c2b",
  "reviewerSession": "/root/review_legacy628",
  "risk": "high",
  "elapsedMinutes": 4.35,
  "timing": {
    "source": "clock",
    "durationMs": 261000,
    "evidence": "Parent clock readings for /root/review_legacy628: invocation 2026-12-22T01:24:05Z, completed response observed 2026-12-22T01:28:26Z; includes reviewer tools and waits."
  },
  "outcome": "complete",
  "summary": "Independent high-risk review found LR-1: retained historical substantive findings suppressed the scope reason required after fresh recovery clearance. The author excluded historical findings from that guard and added regression coverage for missing and present scope reasons and incomplete continuation. All 186 review-validator tests passed, satisfying the reviewer-set clearance condition; no further review turn was required.",
  "contextRead": [
    "hq/product/roadmap/MO-26-12-21-17.15.17-recover-legacy-review.md",
    ".agent/decisions.md",
    "docs/runbooks/independent-review.md",
    ".agent/worklog/2026-10-30-incomplete-review-continuation.md",
    ".agent/worklog/2026-12-21-recover-legacy-review.md",
    ".agent/worklog/2026-12-07-raise-review-limit.md",
    "architecture.md",
    "docs/runbooks/test-quality.md"
  ],
  "findings": [
    {
      "id": "LR-1",
      "severity": "substantive",
      "description": "Archived substantive findings suppress the first late-correction scopeReason requirement after fresh recovery clearance.",
      "paths": [
        "src/review/local.ts",
        "tests/local-review.test.ts"
      ],
      "disposition": "fixed",
      "response": "Excluded retained historical findings from the substantive scope guard, preserving newly raised findings and incomplete continuation. The complete local-review suite passes all186 cases.",
      "condition": {
        "paths": [
          "src/review/local.ts",
          "tests/local-review.test.ts",
          "dist/review/local.js",
          "dist/review/local.js.map",
          "dist/review/local.d.ts",
          "docs/runbooks/independent-review.md",
          ".agent/worklog/2026-12-21-recover-legacy-review.md"
        ],
        "evidence": "Test missing/present scopeReason after recovery clearance and incomplete recovery continuation; run complete local-review suite, typecheck, compile and complexity."
      },
      "conditionMet": "At11a1f72134d403031c5b2fe93c96a35423206ffb, pnpm exec vitest run tests/local-review.test.ts passed186/186, including the requested scope-reason and incomplete-continuation assertions; typecheck, compile, PM index, focused Oxlint, diff check and complexity passed (27 touched functions, existing cognitive advisory17)."
    }
  ]
}
```
