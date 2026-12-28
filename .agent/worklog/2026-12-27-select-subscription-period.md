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
