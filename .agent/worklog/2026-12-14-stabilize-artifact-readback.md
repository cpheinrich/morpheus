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
- Hosted `artifact-abi` passed at implementation candidate `6d6f41b0` in run 49409828597, with
  the catalog entry appearing on attempt 2 before the unchanged downloader and byte verification.

## Independent review

Fresh normal-risk review conditionally cleared the exact candidate after AR-001 identified that the fake gh did not prove the exact catalog predicate. The conditioned test-only fix asserts the expanded fixture name and non-expired filter, and all 276 required focused tests pass. No other issue was found; hosted CI and claim reconciliation were verified, and no diagram was needed.

## 2026-12-21 refresh

- Merged exact `origin/main` `9a0ae69d21b578553c41dfa1a272ba45e467d723`; the remediation
  diff remains the bounded workflow barrier plus its tests and records.
- Seven recent main runs passed `artifact-abi`, but run 49876026361 reproduced the same exact
  post-upload `Artifact not found` boundary, so intermittent success does not retire the finding.
- `pnpm exec vitest run tests/artifact-workflows.test.ts tests/workflows.test.ts
  tests/ci-scope.test.ts` passes 283/283 on the current tree; `pnpm typecheck` passes.
- Fresh exact-head review cleared the bounded barrier with no finding. The PR remains draft with
  auto-merge disabled.

## 2026-12-21 independent review

Fresh normal-risk review cleared the exact remediation head with no findings. The reviewer verified the exact catalog predicate, twelve-observation and eleven-sleep boundary, fail-before-download behavior, unchanged transport permissions, and no upload/download retry. Focused reviewer tests passed 8/8; no diagram was needed.

```morpheus-review
{
  "version": 2,
  "base": "0a63e57b6f8e6d2eda4e043073c8030e9b73dbc0",
  "reviewed": "4989e130eae30632be06f97b35917776833cdbf6",
  "covered": "4989e130eae30632be06f97b35917776833cdbf6",
  "authorSession": "01a2998a-80d3-70f0-a6eb-b13b87da9e08",
  "reviewerSession": "/root/morpheus_remediation_review",
  "risk": "normal",
  "elapsedMinutes": 6.7618833333333335,
  "timing": {
    "source": "clock",
    "durationMs": 405713,
    "evidence": "Reviewer invocation observed from 2026-12-22T02:01:25.900Z to 2026-12-22T02:08:11.613Z."
  },
  "outcome": "complete",
  "summary": "Fresh normal-risk review cleared the exact remediation head with no findings. The reviewer verified the exact catalog predicate, twelve-observation and eleven-sleep boundary, fail-before-download behavior, unchanged transport permissions, and no upload/download retry. Focused reviewer tests passed 8/8; no diagram was needed.",
  "contextRead": [
    "AGENTS.md",
    "docs/runbooks/independent-review.md",
    "docs/runbooks/test-quality.md",
    "docs/artifact-snapshots.md",
    ".github/agent-review-prompt.md",
    ".agent/decisions.md",
    ".agent/worklog/2026-09-02-dependabot-inspection-artifact.md",
    ".agent/worklog/2026-10-23-bound-artifact-snapshots.md",
    ".agent/worklog/2026-12-14-stabilize-artifact-readback.md",
    "hq/product/roadmap/MO-26-10-23-20.03.11-bound-artifact-snapshots.md",
    "hq/product/roadmap/MO-26-12-14-13.23.16-report-graph-bootstrap-failures.md",
    "hq/product/roadmap/MO-26-12-14-13.50.43-stabilize-artifact-readback.md"
  ],
  "findings": [],
  "trunkIntegrations": [
    {
      "commit": "29c1ff23f3b80f474161607dc964e6a09bf75bd1",
      "reason": "Merged current main and preserved both independently added decision entries. The workflow and test integrations were automatic."
    }
  ]
}
```

## 2026-12-28 refresh

Integrated main at `38e97257eff3`. The only conflict was additive decision text. Preserved both entries. The three focused workflow suites passed 284 tests on the integrated tree.
