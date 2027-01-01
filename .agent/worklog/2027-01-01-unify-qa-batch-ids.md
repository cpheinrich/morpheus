---
date: 2027-01-01
roadmap: MO-27-01-01-02.28.34
tags: [engineering, qa]
---

# Short QA receipts

A separate registry is unnecessary for the UUID-based receipt. The live request and response must still match in full, even when their prefixes agree. The guide explains unique lookup and ambiguous results. Local web previews have no remote UUID to resolve, so they use the short ID directly. Their creation timestamps now order the queue alongside old IDs.

Compilation and all 233 focused tests passed. The synthetic Chromium host showed the short receipt with clipboard access disabled. Complexity passed. The local graph refused to start alongside an unverified generation, so I checked callers and storage in source.

## Independent review

The fresh reviewer verified the synthetic receipt and full UUID matching, and conditionally cleared one substantive queue ordering finding. An offset timestamp reproduced the incorrect first claim. The numeric comparison passed the regression and all required checks within the allowed paths.

```morpheus-review
{
  "version": 2,
  "base": "f28563a9ffbe9d3aac60866d3f322cc7e0371378",
  "reviewed": "d8f0fb906e3d41552b97cd52d72e069089fdeaf0",
  "covered": "5833825f4cea8aae19fea8912891344ac0677efe",
  "authorSession": "01a2cef3-7f51-7bf2-a968-c42cc0b60504",
  "reviewerSession": "/root/webqa_review",
  "risk": "normal",
  "elapsedMinutes": 1.1666666666666667,
  "timing": {
    "source": "clock",
    "durationMs": 70000,
    "evidence": "UTC clock from review launch 2027-01-01T10:32:06Z to receipt of verdict 2027-01-01T10:33:16Z."
  },
  "outcome": "complete",
  "summary": "The fresh reviewer verified the synthetic receipt and full UUID matching, and conditionally cleared one substantive queue ordering finding. An offset timestamp reproduced the incorrect first claim. The numeric comparison passed the regression and all required checks within the allowed paths.",
  "contextRead": [
    "AGENTS.md",
    ".agent/context-core.md",
    "hq/product/roadmap/MO-27-01-01-02.28.34-unify-qa-batch-ids.md",
    "docs/runbooks/qa-comments.md",
    "docs/runbooks/independent-review.md",
    "docs/runbooks/test-quality.md",
    ".agent/worklog/2026-11-20-add-qa-batch-notes.md",
    ".agent/worklog/2026-12-09-show-qa-batch-id.md"
  ],
  "findings": [
    {
      "id": "R-01",
      "severity": "substantive",
      "description": "Lexical ordering of timestamp strings can reverse local queue order across offsets.",
      "paths": [
        "src/qa/store.ts"
      ],
      "disposition": "fixed",
      "response": "Compare parsed times numerically, with zero for invalid dates and deterministic ID order for ties. Assert which batch is claimed first.",
      "condition": {
        "paths": [
          "src/qa/store.ts",
          "dist/qa/store.js",
          "dist/qa/store.js.map",
          "dist/qa/store.d.ts",
          "tests/qa-comments.test.ts",
          ".agent/worklog/2027-01-01-unify-qa-batch-ids.md"
        ],
        "evidence": "Show the offset reversal failing on the old comparator and passing after numeric ordering. Rerun pnpm compile, all QA web, comments and preview suites and complexity."
      },
      "conditionMet": "The new test claimed the later timestamp ID before the fix. After the fix the oldest short ID was claimed first, compile passed, all 233 focused tests passed and complexity passed for 20 functions. Only the permitted files changed."
    }
  ],
  "followUps": [
    {
      "reviewerSession": "/root/webqa_review",
      "commit": "5833825f4cea8aae19fea8912891344ac0677efe",
      "outcome": "cleared",
      "elapsedMinutes": 0.48333333333333334,
      "timing": {
        "source": "clock",
        "durationMs": 29000,
        "evidence": "UTC clock from follow-up launch 2027-01-01T10:37:04Z to result 2027-01-01T10:37:33Z."
      },
      "scopeReason": "The browser suite still asserted the full UUID in the clipboard and manual message. Update both expectations while retaining the full UUID transport assertion.",
      "summary": "The same reviewer cleared R1 and the separate browser test correction after checking both clipboard paths in Chromium and WebKit at 375 and 1280 pixels. All four affected Playwright cases passed."
    }
  ]
}
```

The same reviewer cleared R1 and the separate browser test correction after checking both clipboard paths in Chromium and WebKit at 375 and 1280 pixels. All four affected Playwright cases passed.
