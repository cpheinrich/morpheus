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
  "covered": "aa92e910bd04449c4ac4c635c644350a1c5ac13d",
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
  "summary": "The first independent Fleet review cleared the controller adapter after six regression guards were verified. A fresh independent Fleet reviewer cleared the complete scheduled workflow at the protected candidate with no substantive findings or conditions. The reviewer passed 416 focused tests and production-only import checks on Node 26. The controller verified the exact draft metadata and archived artifact shape. The private caller, dedicated roles and first genuine scheduled repair remain pending.",
  "contextRead": [
    "hq/product/roadmap/MO-26-12-03-19.25.59-wire-fleet-repair-caller.md",
    ".agent/worklog/2026-12-03-wire-fleet-repair-caller.md",
    ".agent/worklog/2026-12-03-route-fleet-pr-repairs.md",
    ".agent/worklog/MO-26-12-01-15.02.05.md",
    "docs/runbooks/gh-manager.md",
    "architecture.md",
    "plugins/factory/src/host/docs/fleet-task-contract.md",
    ".agent/worklog/2026-12-03-harden-fleet-repair-workers.md",
    "AGENTS.md"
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
      "disposition": "fixed",
      "response": "The complete workflow slice requires a concrete base policy in both callers. The independent workflow reviewer inspected and cleared the required parameter."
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
    },
    {
      "id": "W01",
      "turn": 2,
      "severity": "minor",
      "description": "The Actions artifact reader uses a separate read credential. The caller's ephemeral token could supply Actions read access if authorized by that caller.",
      "paths": [
        ".github/workflows/gh-manager.yml",
        ".github/actions/gh-manager/fleet-repair.mjs",
        "docs/runbooks/gh-manager.md"
      ],
      "disposition": "disputed",
      "response": "Keep the explicit read-only credential contract for this reusable workflow. The protected operating caller will verify its exact credential and permission envelope before activation."
    },
    {
      "id": "W02",
      "turn": 2,
      "severity": "minor",
      "description": "Tooling pin drift fails the job while caller drift holds it. Invalid approved-route configuration fails the sweep and the runbook does not name the difference.",
      "paths": [
        ".github/workflows/gh-manager.yml",
        "src/cli/gh-manager.ts",
        "docs/runbooks/gh-manager.md"
      ],
      "disposition": "disputed",
      "response": "Retain the visible failure when protected tooling or approval cannot be established. The verified routing hold prevents native fallback for a valid exact scope on caller or tooling drift. Check the expected dispositions when qualifying the private caller."
    },
    {
      "id": "W03",
      "turn": 2,
      "severity": "minor",
      "description": "Several early runner guards lack a dedicated process-level test harness.",
      "paths": [
        ".github/actions/gh-manager/fleet-repair.mjs"
      ],
      "disposition": "disputed",
      "response": "Keep the focused proof, artifact and routing tests on the enforcing owners. The independent reviewer also observed the disabled, invalid-approval and missing-write-credential CLI dispositions in a fresh production-only checkout."
    }
  ],
  "followUps": [
    {
      "reviewerSession": "f4edb002-d791-4710-b89c-b9c47960029e",
      "commit": "aa92e910bd04449c4ac4c635c644350a1c5ac13d",
      "base": "4698bcd0a15fe1e6613b727b0144869126d91885",
      "scopeReason": "The adapter clearance preceded completion of the same PR's required protected workflow binding. This fresh review covered the full integration, pin-drift correction and current protected base before any release.",
      "handoff": {
        "reason": "The earlier reviewer cleared the dormant adapter and condition. The complete caller required a fresh independent Fleet turn with the prior findings and the new exact GitHub workflow candidate.",
        "findings": [
          "R01",
          "R02",
          "R03",
          "R04",
          "R05"
        ]
      },
      "outcome": "cleared",
      "elapsedMinutes": 7.53465,
      "timing": {
        "source": "runner",
        "durationMs": 452079,
        "evidence": "Authenticated Factory runner receipt for admission 51dc87a5-ef50-4963-bc16-0185628017b3 and Claude session f4edb002-d791-4710-b89c-b9c47960029e, including verified owned cleanup."
      },
      "summary": "The independent reviewer inspected all non-generated changes, reproduced the built output and cleared the exact workflow for protected scheduling, private artifact verification, independent roles and guarded application. Three minor notes were reviewed and resolved in the record; no activation was performed."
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

### Complete workflow review

The first independent Fleet review cleared the controller adapter after six regression guards were verified. A fresh independent Fleet reviewer cleared the complete scheduled workflow at the protected candidate with no substantive findings or conditions. The reviewer passed 416 focused tests and production-only import checks on Node 26. The controller verified the exact draft metadata and archived artifact shape. The private caller, dedicated roles and first genuine scheduled repair remain pending.

The controller supplemented the independent Node 26 probe with the exact pinned Node 22.22.0 release. It verified the official archive digest, installed locked production dependencies for the root package and Factory plugin in a disposable archive of the reviewed head, loaded the new runner and observed the disabled route hold with exit zero. This smoke test used macOS arm64. The scheduled jobs use Linux and still require operating qualification.
