---
roadmap: MO-26-12-27-19.34.15
date: 2026-12-27
agent: codex
tags: [engineering]
---

# Share subscription ledger period selection

## Summary

Add a server-only period selector to `morpheus-kit/subscriptions`. Device sync and notifications can apply one ordering rule before evaluating access. Older signatures lose first. For distinct IDs, purchase time takes precedence over expiry. A refund reversal can clear the current revocation.

Keep verification, identity, subscription grouping, provider overrides, deduplication and atomic writes with the host. No Swift product, provider integration or database change. Considered Apple's server library (4.0.0, registry metadata modified December 18, six direct dependencies). The host already handles verification. The comparison is specific to our ledger and needs no new dependency.

## Test plan

- `pnpm exec vitest run tests/subscription-period.test.ts` failed all 13 new tests for the missing selector before implementation. `pnpm exec vitest run tests/subscriptions.test.ts tests/subscription-period.test.ts` passed all 37 afterward.
- Compared the built export against the earlier host logic on 6,912 synthetic combinations of dates, signatures, IDs and revocations. Every period and flag matched.
- A temporary Node import hook substituted only the previous selection function in a consumer test process. 108 handler, route and subscription tests passed with 121 selector calls. Seven loopback Firestore and Auth emulator tests passed with 12 calls. These are local integration results. No live purchases, deployment or durable host switch.
- `pnpm typecheck`, `pnpm compile`, `morpheus complexity check` (13 functions), `pnpm morpheus pm index`, `morpheus pm validate`, `git diff --check` passed.

## Open questions

None. Consumers can adopt this additive export separately.

## Independent review

Independent high-risk review cleared d24fc8f767ecfa6dbf517f69a427074fb119d75d without findings. The reviewer exercised 3,888 combinations through the public export, reproduced the generated files and inspected the changed source directly after a graph diagnostic timeout. The author ran the consumer and emulator checks separately.

```morpheus-review
{
  "version": 2,
  "base": "518ecae210373659554e5608c3e088f76e8d021b",
  "reviewed": "d24fc8f767ecfa6dbf517f69a427074fb119d75d",
  "covered": "d24fc8f767ecfa6dbf517f69a427074fb119d75d",
  "authorSession": "01a2ba4e-092d-7381-84c3-543fbba5a6fe",
  "reviewerSession": "01a2bab9-70c4-7971-99e2-3f7758e39fb9",
  "risk": "high",
  "elapsedMinutes": 1.65,
  "timing": {
    "source": "clock",
    "durationMs": 99000,
    "evidence": "Controller UTC clock from Factory delegation fd38c72f-b990-4288-b639-37f4ed0f8d73 at 2026-12-28 03:37:24 UTC to completion observed 2026-12-28 03:39:03 UTC."
  },
  "outcome": "complete",
  "summary": "Independent high-risk review cleared d24fc8f767ecfa6dbf517f69a427074fb119d75d without findings. The reviewer exercised 3,888 combinations through the public export, reproduced the generated files and inspected the changed source directly after a graph diagnostic timeout. The author ran the consumer and emulator checks separately.",
  "contextRead": [
    "AGENTS.md",
    ".agent/context-core.md",
    "architecture.md",
    "docs/swift-packages.md",
    ".agent/decisions.md",
    ".agent/worklog/2026-12-26-share-subscription-status.md",
    ".agent/worklog/2026-12-27-select-subscription-period.md",
    "hq/product/roadmap/MO-26-12-27-19.34.15-select-subscription-period.md",
    "docs/runbooks/test-quality.md",
    "docs/runbooks/independent-review.md",
    "docs/runbooks/context-freshness.md"
  ],
  "findings": []
}
```
