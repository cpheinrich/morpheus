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

Independent review cleared 98214fa57cc35dd265c9c270eed60442a5d58334 with no findings. The reviewer checked the retry scenario, test and records. The author ran the emulator and the mutation check.

```morpheus-review
{
  "version": 2,
  "base": "518ecae210373659554e5608c3e088f76e8d021b",
  "reviewed": "98214fa57cc35dd265c9c270eed60442a5d58334",
  "covered": "98214fa57cc35dd265c9c270eed60442a5d58334",
  "authorSession": "01a2ba4e-092d-7381-84c3-543fbba5a6fe",
  "reviewerSession": "01a2bac1-dd3c-7701-9b70-32d4b891eab1",
  "risk": "normal",
  "elapsedMinutes": 1.2666666666666666,
  "timing": {
    "source": "clock",
    "durationMs": 76000,
    "evidence": "Controller UTC clock from Factory delegation 0d445be6-d542-4950-b04f-8932a5ebad96 at 2026-12-28 03:46:36 UTC to completion observed 2026-12-28 03:47:52 UTC."
  },
  "outcome": "complete",
  "summary": "Independent review cleared 98214fa57cc35dd265c9c270eed60442a5d58334 with no findings. The reviewer checked the retry scenario, test and records. The author ran the emulator and the mutation check.",
  "contextRead": [
    "AGENTS.md",
    ".agent/context-core.md",
    "hq/product/roadmap/MO-26-12-27-19.42.33-verify-legacy-question-retries.md",
    "work-station/README.md",
    ".agent/worklog/MO-26-12-23-17.58.20.md",
    ".agent/worklog/2026-12-16-share-work-station.md",
    ".agent/worklog/2026-12-27-verify-legacy-question-retries.md",
    "docs/runbooks/test-quality.md",
    "docs/runbooks/independent-review.md",
    ".github/agent-review-prompt.md"
  ],
  "findings": []
}
```
