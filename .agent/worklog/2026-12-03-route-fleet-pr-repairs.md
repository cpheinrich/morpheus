---
date: 2026-12-03
roadmap: MO-26-12-02-22.17.46
tags: [engineering, devops, factory]
---

# Prepare verification for scheduled Fleet PR repairs

The first candidate reconstructs a repair from verified private patch bytes and checks a distinct
independent review invocation for the same candidate. It reuses the existing Manager policy and
leaves scheduled dispatch and apply disabled. The protected integration still needs trusted
repair-specific receipts, immutable review input and an expected-head update before any real
repair is applied.

Earlier Fleet attempts ended on deadlines or after the runner lease expired. A fresh Standard
Codex Fleet attempt finished the retained draft against the current claimed source, rebuilt
distribution files and returned a private patch. The controller authenticated the receipt,
recomputed the patch digest and reproduced the exact worker tree. The final source also checks
native session UUID identity without regard to letter case.

The controller passed 182 focused tests across four GitHub Manager suites, typecheck, lint,
compile and complexity. The compile reproduced the authenticated tree. The scheduled route
remains held for protected integration and a genuine first repair.

## Protected admission candidate

Factory implemented the dormant service boundary and refined it so the protected scheduler can supply
the run ID and UTC time when GitHub actually starts the run. Static enrollment pins the approved target,
paths and distinct worker roles. The service pins the accepted request, replays identical submissions
and denies changing the run for the same original PR head. Review consumes the original authenticated
patch generation through immutable private input. The worker runtimes and apply step still require
protected integration before this route can be enabled.

Controller validation passed 79 focused plugin tests with one optional installed-provider skip, plugin
checks, typecheck, compile and PM index. Enforced complexity passed. Two functions report advisory
cognitive complexity. The earlier review below covers the original dormant candidate only.


## Protected implementation runtime candidate

A Standard Codex Fleet worker built the dormant implementation runtime. The controller authenticated
its private patch and reproduced tree `3529f64b44d04dc3f63a15153e7c1ea0df6248dd` on the exact
claimed base. The runtime pins GitHub source and a protected Claude profile, validates a bounded
patch in a private index and requires verified invocation cleanup. Independent reviewer reconstruction,
guarded apply and live rollout remain open.

The controller integrated protected main at `d6abe83a`, preserving both the repair and warm-source
imports. The merged candidate passed 139 focused Factory tests with one optional installed-provider
skip, plugin checks, typecheck, compile, the PM index and enforced complexity. Five functions report
advisory cognitive complexity. The reviews below cover the preceding candidates.

## Independent review

A separate Claude Fleet worker independently reviewed the exact draft and cleared on a condition requiring coverage of four safety holds. A Codex Fleet worker added five cases within the permitted test file. The controller verified the patch scope and reran the required checks. The dormant implementation is cleared. Protected integration and live scheduled qualification remain open.

The dormant candidate passed independent Fleet review in two phases. The first review cleared candidate preparation after its test condition. A fresh Claude worker reviewed exact protected admission, run binding, immutable patch transfer and settlement as high risk and cleared with three minor notes. The current draft remains dormant pending worker runtime, guarded apply and live qualification.

```morpheus-review
{
  "version": 2,
  "base": "b3485b1909ec686762d2bafad6f226f839e3285d",
  "reviewed": "a249c8ba826dbb63dff48800e3319fa57c96186b",
  "covered": "e4dd6b5914fc3e897bd3ddc21305181c0df50585",
  "authorSession": "01a23e60-77e8-7cf0-97a9-26f03d4f1896",
  "reviewerSession": "e60ce11a-65d8-4499-a3f2-0dcde391ee84",
  "risk": "high",
  "elapsedMinutes": 3.5263666666666666,
  "timing": {
    "source": "runner",
    "durationMs": 211582,
    "evidence": "Authenticated Factory runner receipt for the independent Claude session. The Guardian measured the invocation and verified owned cleanup."
  },
  "outcome": "complete",
  "summary": "The dormant candidate passed independent Fleet review in two phases. The first review cleared candidate preparation after its test condition. A fresh Claude worker reviewed exact protected admission, run binding, immutable patch transfer and settlement as high risk and cleared with three minor notes. The current draft remains dormant pending worker runtime, guarded apply and live qualification.",
  "contextRead": [
    "hq/product/roadmap/MO-26-12-02-22.17.46-route-fleet-pr-repairs.md",
    ".agent/worklog/2026-12-03-route-fleet-pr-repairs.md",
    "architecture.md",
    "docs/runbooks/gh-manager.md",
    "docs/runbooks/independent-review.md",
    "src/gh-manager/policy.ts",
    "src/gh-manager/github.ts",
    "src/gh-manager/fleet-pilot.ts",
    ".agent/worklog/MO-26-12-01-15.02.05.md",
    "plugins/factory/src/host/docs/fleet-task-contract.md"
  ],
  "findings": [
    {
      "id": "R01",
      "severity": "substantive",
      "description": "The documented holds for a repair symlink, a repair gitlink, a disabled Manager policy and a base outside the PR ancestry lacked regression tests.",
      "paths": [
        "tests/gh-manager-repair.test.ts"
      ],
      "disposition": "fixed",
      "response": "Added five exact-outcome tests covering the two file modes, each disabled Manager action and the unrelated base.",
      "condition": {
        "paths": [
          "tests/gh-manager-repair.test.ts",
          ".agent/worklog/2026-12-03-route-fleet-pr-repairs.md"
        ],
        "evidence": "Assert the exact unsupported-file-mode, policy-disabled and unsupported-base holds. Run pnpm exec vitest run tests/gh-manager-repair.test.ts, pnpm typecheck and pnpm lint. Keep runtime source and generated files unchanged."
      },
      "conditionMet": "All 25 focused tests passed. Typecheck, lint and complexity passed. Only the authorized test path changed before the worklog."
    },
    {
      "id": "R02",
      "severity": "minor",
      "description": "The review artifact digest echoes the authenticated candidate brief and supplies no additional independent attestation.",
      "paths": [
        "src/gh-manager/fleet-repair.ts"
      ],
      "disposition": "disputed",
      "response": "Keep the digest as an explicit echo in this candidate format. The trusted reviewer must additionally prove its reconstructed commit and tree before live integration."
    },
    {
      "id": "R03",
      "severity": "minor",
      "description": "The invocation-independence check does not require separate Fleet context IDs.",
      "paths": [
        "src/gh-manager/fleet-repair.ts"
      ],
      "disposition": "disputed",
      "response": "The context ID scopes controller access to tasks. The initial runner launch has no resume admission, and only a reply can resume that task's session. Author and reviewer used separate new tasks and verified distinct sessions."
    },
    {
      "id": "R04",
      "severity": "minor",
      "description": "Invalid base policy configuration returns a generic git-unavailable hold reason.",
      "paths": [
        "src/gh-manager/fleet-repair-git.ts"
      ],
      "disposition": "deferred",
      "roadmap": "MO-26-12-02-22.17.46",
      "response": "The hold is safe and dormant. Track clearer protected integration diagnostics on the active repair roadmap item."
    },
    {
      "id": "F01",
      "turn": 2,
      "severity": "minor",
      "description": "A failed, canceled or mistaken role request holds that PR head without a documented recovery path.",
      "paths": [
        "plugins/factory/src/fleet-mailbox.mjs",
        "docs/runbooks/gh-manager.md"
      ],
      "disposition": "deferred",
      "roadmap": "MO-26-12-02-22.17.46",
      "response": "Keep the one-attempt hold in the dormant slice. Document safe recovery and operator visibility before enabling the service."
    },
    {
      "id": "F02",
      "turn": 2,
      "severity": "minor",
      "description": "The runbook and task contract do not document the new protected enrollment or submission operation.",
      "paths": [
        "docs/runbooks/gh-manager.md",
        "plugins/factory/src/host/docs/fleet-task-contract.md"
      ],
      "disposition": "deferred",
      "roadmap": "MO-26-12-02-22.17.46",
      "response": "Document the service, worker and apply boundaries together as the active integration proceeds. The route is still dormant."
    },
    {
      "id": "F03",
      "turn": 2,
      "severity": "minor",
      "description": "Tooling and service differ on run ID shape, and neither caps the head ref length explicitly.",
      "paths": [
        "src/gh-manager/fleet-repair.ts",
        "plugins/factory/src/fleet-manager-repair.mjs"
      ],
      "disposition": "deferred",
      "roadmap": "MO-26-12-02-22.17.46",
      "response": "Align bounds at the trusted runtime and caller boundary before activation. The protected service already rejects invalid scheduled run IDs."
    }
  ],
  "followUps": [
    {
      "reviewerSession": "76fec9de-7ddb-4b47-900f-2241f014d7dd",
      "commit": "e4dd6b5914fc3e897bd3ddc21305181c0df50585",
      "scopeReason": "Extend the original dormant verification milestone with the already planned first protected admission and settlement slice. A fresh reviewer reviewed the full exact candidate, including the new service boundary.",
      "handoff": {
        "reason": "The original bounded reviewer completed. The new independent reviewer received the exact prior record and all original finding dispositions.",
        "findings": [
          "R01",
          "R02",
          "R03",
          "R04"
        ]
      },
      "outcome": "cleared",
      "elapsedMinutes": 4.80975,
      "timing": {
        "source": "runner",
        "durationMs": 288585,
        "evidence": "Authenticated exact protected admission review from the Factory runner with verified owned cleanup."
      },
      "summary": "Verified role-specific enrollment and receipts, dynamic canonical run binding, atomic replay protection and reserve-before-seal. Independently passed 79 focused tests with one optional skip and plugin checks. No substantive findings."
    }
  ]
}
```
