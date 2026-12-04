---
date: 2026-12-03
roadmap: MO-26-12-03-19.25.59
tags: [engineering, devops, factory]
---

# Prepare the protected scheduled repair caller

The dormant Manager adapter binds an authenticated GitHub scheduled run to an exact configured
owner PR and verifies current eligibility. It submits both Factory roles using canonical briefs,
verifies the immutable implementation patch and checks the independent review receipt and
sealed descriptor. It returns private evidence for a later protected apply stage.

The controller authenticated the Factory implementation receipt and private patch and reproduced
the exact candidate tree on the published claim. The controller passed all 261 focused Manager
tests on the final tree, typecheck, compile, PM index and enforcing complexity. The author also
passed three focused Factory suites and checked that the service accepts both canonical briefs.

Independent review cleared the adapter after the focused guard tests below. The reusable workflow binding remains open.
The existing schedule remains in place. Protected role qualification, private caller activation
and the first genuine scheduled repair remain open.

[Claim](../../hq/product/roadmap/MO-26-12-03-19.25.59-wire-fleet-repair-caller.md)

## Independent review

The independent Fleet reviewer cleared the dormant adapter after a test-only condition covering six existing identity, approval, policy and cancellation guards. The controller passed all 109 Manager repair tests and independently confirmed that deleting each of the six guards caused an assertion failure in a disposable checkout. The reusable workflow and first live repair remain open.

The reviewer used the supplied review contract and cited checkout records. The condition covered test and worklog paths only.

```morpheus-review
{
  "version": 2,
  "base": "196f37b5aac16c27c70ac8196910c1e019780475",
  "reviewed": "74ddde0a91e68f63e2953aa1315eafc5805c6f5d",
  "covered": "78de3dfb9ff78010413083874e93edb4b3fd853c",
  "authorSession": "01a23f19-6ac4-72a1-ba3c-c81956eb0744",
  "reviewerSession": "51b39329-10bc-40d6-8729-5f74e4ffd44c",
  "risk": "high",
  "elapsedMinutes": 9.9022,
  "timing": {
    "source": "runner",
    "durationMs": 594132,
    "evidence": "Authenticated independent Factory runner receipt with verified owned cleanup."
  },
  "outcome": "complete",
  "summary": "The independent Fleet reviewer cleared the dormant adapter after a test-only condition covering six existing identity, approval, policy and cancellation guards. The controller passed all 109 Manager repair tests and independently confirmed that deleting each of the six guards caused an assertion failure in a disposable checkout. The reusable workflow and first live repair remain open.",
  "contextRead": [
    "hq/product/roadmap/MO-26-12-03-19.25.59-wire-fleet-repair-caller.md",
    ".agent/worklog/2026-12-03-wire-fleet-repair-caller.md",
    ".agent/worklog/2026-12-03-route-fleet-pr-repairs.md",
    ".agent/worklog/MO-26-12-01-15.02.05.md",
    "docs/runbooks/gh-manager.md",
    "architecture.md",
    "plugins/factory/src/host/docs/fleet-task-contract.md"
  ],
  "findings": [
    {
      "id": "R01",
      "severity": "substantive",
      "description": "The adapter tests did not prove six exact caller, separate identity, policy and immutable-input guards.",
      "paths": [
        "tests/gh-manager-repair.test.ts",
        "src/gh-manager/fleet-repair-controller.ts"
      ],
      "disposition": "fixed",
      "response": "Added ten cases through requestScheduledFleetRepair. They assert precise hold outcomes and the relevant absence of new reads, submissions, waits or verification.",
      "condition": {
        "paths": [
          "tests/gh-manager-repair.test.ts",
          ".agent/worklog/2026-12-03-wire-fleet-repair-caller.md"
        ],
        "evidence": "Test shared controller or role UID and role slot, wrong caller and non-schedule event, reused implementation task ID, wrong sealed object name, policy drift and a cancelled submit acknowledgement. Verify the expected hold and that work does not proceed. Run the Manager repair suite and demonstrate M1, M2, M6, M8, M9 and M11 each fail their focused test."
      },
      "conditionMet": "All 109 Manager repair tests passed. Separate temporary controller mutation runs produced expected assertion failures for M1, M2, M6, M8, M9 and M11. The authenticated condition patch changed only tests/gh-manager-repair.test.ts and the record adds the approved worklog."
    },
    {
      "id": "R02",
      "severity": "minor",
      "description": "The live eligibility helper accepts an optional base policy despite both callers having an exact policy.",
      "paths": [
        "src/gh-manager/fleet-repair.ts"
      ],
      "disposition": "deferred",
      "roadmap": "MO-26-12-03-19.25.59",
      "response": "Keep source outside the reviewer condition unchanged. Track the helper contract in the next reviewed workflow slice."
    },
    {
      "id": "R03",
      "severity": "minor",
      "description": "A test labeled verdict checks unverified termination rather than a non-clear review artifact.",
      "paths": [
        "tests/gh-manager-repair.test.ts"
      ],
      "disposition": "deferred",
      "roadmap": "MO-26-12-03-19.25.59",
      "response": "The conditioned patch remains scoped to R01. Track the direct non-clear evidence case with workflow tests."
    },
    {
      "id": "R04",
      "severity": "minor",
      "description": "Several protected hold cases share a generic source-unavailable summary.",
      "paths": [
        "src/gh-manager/fleet-repair-controller.ts"
      ],
      "disposition": "deferred",
      "roadmap": "MO-26-12-03-19.25.59",
      "response": "Keep existing safe holds. Consider distinct sanitized evidence for caller refusal and outage during protected workflow wiring."
    },
    {
      "id": "R05",
      "severity": "minor",
      "description": "Claim reconciliation updates three already merged roadmap items outside the caller scope.",
      "paths": [
        "hq/product/roadmap/MO-26-12-02-22.51.49-warm-live-qa-source.md",
        "hq/product/roadmap/MO-26-12-03-00.54.40-extend-sentry-skill.md",
        "hq/product/roadmap/MO-26-12-03-01.40.10-refine-apptweak-skill.md"
      ],
      "disposition": "disputed",
      "response": "Keep the verified shipped status reconciled by the normal claim command and identify this housekeeping in the PR body."
    }
  ]
}
```

## Scheduled workflow integration

The default-off reusable workflow separates the read-only Factory implementation and review controller from the pinned apply job. The second job reads the exact same-run artifact by ID and archive digest, revalidates the completed receipts and sealed patch, and uses the guarded expected-head writer. Each job installs the exact pinned tooling and locked runtimes. The existing GitHub schedule and current triage configuration remain in service.

Reproduced the Factory patch tree at `58f27a2502af54e38f297196d5ea0918e88c66ab` before application. Passed 547 focused tests across eight Manager and workflow suites, `pnpm typecheck`, `pnpm compile`, `pnpm morpheus pm index`, `actionlint -shellcheck= -pyflakes=` (1.7.12), Node syntax checks for both runners and `git diff --check`. Enforced complexity passed with the existing apply-dispatch cognitive advisory. Compared the artifact metadata and ZIP size and digest against an actual completed private schedule on the existing sweep path.

Draft follow-up before independent workflow review: with Fleet scheduled repair enabled, a minimally drifted caller pin currently routes the otherwise exact approved head back into the native session. The existing test explicitly demonstrates that output. Keep the approved head reserved while the untrusted admission waits and preserve the other routes. The dedicated role and caller qualification and the first live repair remain pending.

### Pin drift correction

A second Factory patch separated the configured target used for route reservation from the stricter context check used to submit or apply repair. An exact budgeted owner PR stays reserved during caller SHA, ref or tooling pin drift. The guarded controller still refuses execution, and the other PRs retain their existing routes. Tests check the held target is absent from native sessions, triage and legacy apply even when triage targets the same PR.

The controller reproduced the eight-path patch as tree `c1c641c15bde31d5dda7a5d262cd242baa014aaf`. All 550 focused Manager and workflow tests passed, including the three new pin-drift cases. Typecheck, compile, PM index, actionlint, runner syntax checks, enforcing complexity and whitespace checks passed. The code and workflow integration proceed to a fresh independent review together.
