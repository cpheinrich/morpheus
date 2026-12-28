---
agent: codex
date: 2026-12-28
roadmap: MO-26-11-30-08.59.17
outcome: review
tags: [engineering, devops]
---

# Weekly code-health audit refresh

Refreshed existing audit PR #782 against exact `origin/main` `38e97257eff3d94994b125d88bfffe1bd32b8e98`. The [dated audit](../../qa/audits/2026-12-28-technical-health.md) contains the ranked findings, scope, confidence, and validation boundaries.

Factory CI on main failed in one xcodes SMS fixture. The audit makes the fixture follow the pinned xcodes 2.1.0 transcript and isolates its phone index from the host environment. The next most actionable CI finding is the intermittent artifact download failure. Its existing draft integrates current main. No high or critical dependency advisory surfaced in the audited locks.

## Changes

- Emit the synthetic trusted-phone list before the selection prompt and set the test's phone index to the single-phone default explicitly. The child still exercises the same SMS and code input path.
- Retain the eight underscore prefixes for required but unused mock callback arguments.

## Validation

- `pnpm typecheck` and `pnpm compile`
- `pnpm exec vitest run tests/artifact-workflows.test.ts tests/workflows.test.ts tests/ci-scope.test.ts` (283 tests on the audit tree)
- `python3 -m unittest discover -s tests -p 'test_*.py'` in `plugins/factory/src/host` (283 passed after the fixture change)
- Six pnpm security audits, production Knip, Vulture 2.14, jscpd 5.4.3 (8 lines, 80 tokens), and repository-wide and changed-scope complexity
- PM index, PM, team and inbox validation and range-level whitespace checks.

## Remediation and open questions

- [Draft #868](https://github.com/cpheinrich/morpheus/pull/868) was refreshed onto the exact baseline. Its only manual merge resolution preserved the independently added decision sections. The workflow, focused tests, and review record validate.

The audit PR stays open and non-draft under its existing WIP hold.

The reused roadmap remains the historical recurring claim. Its December 21 title and baseline identify that earlier cycle. The dated report above records the current baseline and scope.
