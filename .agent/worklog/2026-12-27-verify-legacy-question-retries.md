---
roadmap: MO-26-12-27-19.42.33
date: 2026-12-27
agent: codex
tags: [engineering]
---

# Verify Work Station retries across brief upgrades

## Summary

Cover the Work Station upgrade promise for a previously accepted plain question. Seed the message and pending request using the current API, then restore the earlier work metadata in the loopback emulator. Two concurrent exact retries must return the original ID and metadata. A changed retry and a new question without a brief must fail. Check the message count and both persisted records. No runtime changes.

## Test plan

- `pnpm exec vitest run tests/work-station*.test.*` passed 12 tests. The local emulator test skips in this mode.
- Used `firebase emulators:exec --only firestore --project demo-inbox-upgrade 'node_modules/.bin/vitest run tests/work-station-api.test.ts'` with the Firestore emulator bound to 127.0.0.1 port 18186 and singleProjectMode disabled for the synthetic station. Five passed. The test refuses another database endpoint.
- In a disposable copy, rejected unstructured questions before checking the existing payload. The retry assertion failed as expected and the other four API cases passed.
- `morpheus complexity check`, `pnpm typecheck`, `pnpm compile`, `pnpm morpheus pm index`, `morpheus pm validate`, `git diff --check` passed.

## Open questions

None. The emulator case requires the explicit local run. No credential, enrollment or production data needed.

## Independent review
