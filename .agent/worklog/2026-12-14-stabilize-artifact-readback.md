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

```morpheus-review
{
  "version": 2,
  "base": "59042c7d6aefa053d82cd341eb7f1c780e05e9aa",
  "reviewed": "6d6f41b022cc3fc839c3ffd03ef0de82ef6b05b3",
  "covered": "7bf865ca9700a815d30c919fc6ef98f7189f1cc3",
  "authorSession": "01a27687-e8a0-77e2-be4a-263b9114df7f",
  "reviewerSession": "/root/morpheus_artifact_remediation/artifact_readback_review",
  "risk": "normal",
  "elapsedMinutes": 6.22805,
  "timing": {
    "source": "clock",
    "durationMs": 373683,
    "evidence": "Reviewer invocation observed from 2026-12-14T22:36:50.092Z to 2026-12-14T22:43:03.775Z."
  },
  "outcome": "complete",
  "summary": "Fresh normal-risk review conditionally cleared the exact candidate after AR-001 identified that the fake gh did not prove the exact catalog predicate. The conditioned test-only fix asserts the expanded fixture name and non-expired filter, and all 276 required focused tests pass. No other issue was found; hosted CI and claim reconciliation were verified, and no diagram was needed.",
  "contextRead": [
    "AGENTS.md",
    "docs/runbooks/independent-review.md",
    "docs/runbooks/test-quality.md",
    "docs/artifact-snapshots.md",
    ".agent/decisions.md",
    ".agent/worklog/2026-10-23-bound-artifact-snapshots.md",
    ".agent/worklog/2026-12-14-stabilize-artifact-readback.md",
    "hq/product/roadmap/MO-26-12-14-13.23.16-report-graph-bootstrap-failures.md",
    "hq/product/roadmap/MO-26-12-14-13.50.43-stabilize-artifact-readback.md"
  ],
  "findings": [
    {
      "id": "AR-001",
      "severity": "substantive",
      "description": "The fake gh ignored the supplied --jq predicate, so the test could pass if the barrier accepted any non-expired run artifact and the exact-name downloader could fail again.",
      "paths": [
        "tests/artifact-workflows.test.ts"
      ],
      "disposition": "fixed",
      "response": "Asserted that every recorded gh call carries the fully expanded exact fixture-name and non-expired predicate.",
      "condition": {
        "paths": [
          "tests/artifact-workflows.test.ts"
        ],
        "evidence": "pnpm exec vitest run tests/artifact-workflows.test.ts tests/workflows.test.ts tests/ci-scope.test.ts"
      },
      "conditionMet": "Commit 7bf865ca touches only the conditioned test path and the required focused command passed 276/276 tests."
    }
  ]
}
```

## 2026-12-21 refresh

- Merged exact `origin/main` `9a0ae69d21b578553c41dfa1a272ba45e467d723`; the remediation
  diff remains the bounded workflow barrier plus its tests and records.
- Seven recent main runs passed `artifact-abi`, but run 49876026361 reproduced the same exact
  post-upload `Artifact not found` boundary, so intermittent success does not retire the finding.
- `pnpm exec vitest run tests/artifact-workflows.test.ts tests/workflows.test.ts
  tests/ci-scope.test.ts` passes 283/283 on the current tree; `pnpm typecheck` passes.
- Fresh exact-head review and hosted validation are pending below. The PR remains draft with
  auto-merge disabled.
