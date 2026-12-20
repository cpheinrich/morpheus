---
date: 2026-12-20
agent: codex
roadmap: MO-26-12-20-05.19.00
tags: [engineering, devops]
outcome: research
summary: Qualified platform selection and private runner routing for Apple clients.
---

The shared action preserves iOS defaults and carries tvOS through archive, upload and processing. Workflow tests, receipt tests and both local device metadata checks passed. The CI processing fixture now locates its shell fragments by content. Live signing and private runner placement require adopter qualification.

## Independent review

Independent review cleared the release controls subject to platform lookup and group validation tests. Both cases passed. Live signing and runner qualification remain unverified.

Confirmed APPLE-01 resolved and late fixture correction covered default and explicit iOS and tvOS destinations in all Xcode calls. No new findings.

```morpheus-review
{
  "version": 2,
  "base": "c5d8f54829e1a9fdcfeda447e74f9857b98e3a2d",
  "reviewed": "a0c561621249dcb5db43aef097f402dc277b7fdf",
  "covered": "da66c80410d8fd0d6aad9ffb177295d22e748168",
  "authorSession": "01a29397-03b7-7212-90d1-b2a1da757fb1",
  "reviewerSession": "/root/apple_review",
  "risk": "high",
  "elapsedMinutes": 2.101766666666667,
  "timing": {
    "source": "clock",
    "durationMs": 126106,
    "evidence": "Codex /root/apple_review observed from 2026-12-20T13:29:01.599Z to 2026-12-20T13:31:07.705Z"
  },
  "outcome": "complete",
  "summary": "Independent review cleared the release controls subject to platform lookup and group validation tests. Both cases passed. Live signing and runner qualification remain unverified.",
  "contextRead": [
    "AGENTS.md",
    "architecture.md",
    "docs/runbooks/independent-review.md",
    "docs/runbooks/test-quality.md",
    "hq/product/roadmap/MO-26-12-20-05.19.00-support-self-hosted-tvos.md",
    "hq/product/roadmap/MO-26-09-04-20.12.30-self-host-ios-ci.md",
    ".agent/worklog/2026-09-04-self-host-ios-ci.md"
  ],
  "findings": [
    {
      "id": "APPLE-01",
      "severity": "substantive",
      "description": "The tests did not exercise platform-specific processing lookup or rejection of external groups with review disabled.",
      "paths": [
        "tests/upload-receipt.test.py",
        "tests/workflows.test.ts"
      ],
      "disposition": "fixed",
      "response": "Exercised the actual processing command and group validation block with fake service responses.",
      "condition": {
        "paths": [
          "tests/upload-receipt.test.py",
          "tests/workflows.test.ts"
        ],
        "evidence": "Verify tvOS and default iOS builds list arguments and internal acceptance and external rejection with review disabled. Pass the Python receipt suite and any modified Vitest suite."
      },
      "conditionMet": "Only tests/upload-receipt.test.py changed after review. python3 tests/upload-receipt.test.py passed all 34 tests at 7a55d684."
    }
  ],
  "followUps": [
    {
      "reviewerSession": "/root/apple_review",
      "commit": "da66c80410d8fd0d6aad9ffb177295d22e748168",
      "scopeReason": "Full CI exercised a separate configuration harness that omitted platform initialization and the action path. Review covers the corrected test setup and additional Xcode destination assertions.",
      "outcome": "cleared",
      "elapsedMinutes": 0.7534333333333333,
      "timing": {
        "source": "clock",
        "durationMs": 45206,
        "evidence": "Codex /root/apple_review follow-up observed from 2026-12-20T13:35:59.192Z to 2026-12-20T13:36:44.398Z"
      },
      "summary": "Confirmed APPLE-01 resolved and late fixture correction covered default and explicit iOS and tvOS destinations in all Xcode calls. No new findings."
    }
  ]
}
```
