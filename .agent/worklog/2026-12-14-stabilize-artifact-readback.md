---
agent: codex
date: 2026-12-14
roadmap: MO-26-12-14-13.50.43
outcome: review
tags: [engineering, devops]
---

# Stabilize artifact ABI readback

## Mandate

- Outcome: remove the recurring artifact-catalog consistency race without replacing or retrying
  the pinned Actions transport.
- Acceptance: exact catalog visibility proceeds to download; twelve absent observations fail
  closed; focused boundary tests and repository validation pass; one isolated draft PR remains
  open with auto-merge disabled.
- Out of scope: workflow dispatch or rerun, production delivery, permission expansion, uploader or
  downloader replacement, credentials, merge, and auto-merge.

## Evidence and implementation

Runs 46473107857 and 49399839514 both completed the pinned upload step, then the immediately
following pinned download action returned `Artifact not found` for its exact run/attempt name.
The latter artifact is now visible as ID 16811918747. The workflow now waits for that exact
non-expired catalog entry using the existing `actions: read` permission, five seconds apart, for
at most twelve observations. API failure or an absent twelfth result fails before the downloader;
upload and download themselves each still run at most once.

The focused Vitest executes the actual shell with fake `gh` and `sleep` binaries. It proves
success on the third catalog observation, exactly two waits before success, failure on the twelfth
absence, exactly eleven waits before failure, exact run-scoped API targeting, and placement
between the pinned uploader and downloader.

Build versus borrow: considered maintained `p-retry` 9.0.0 (one dependency). The domain-specific
barrier is materially smaller and keeps its authority and bound visible, so no package was added.

## Validation

- `pnpm exec vitest run` for `tests/artifact-workflows.test.ts`, `tests/workflows.test.ts`, and
  `tests/ci-scope.test.ts` — 276/276 pass. This covers the changed workflow contract and its direct
  workflow/scope dependents; the full local suite was not run because shared core was unchanged.
- `morpheus complexity check` — pass; 9 changed test functions measured with no finding. YAML and
  Markdown are not measured by Lizard.
- `pnpm typecheck`, `pnpm compile`, and `pnpm morpheus pm index` — pass/unchanged.
- `pnpm morpheus pm validate`, `pnpm morpheus team validate`, `pnpm morpheus inbox validate`, and
  `git diff --check` — pass.
- Exact-checkout graph metadata records no gap for the workflow or focused test. Documentation and
  `.agent` records are excluded by design and were read directly.

## Independent review

Pending fresh review.
