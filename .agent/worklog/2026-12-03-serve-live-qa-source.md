---
tags: [engineering, devops, qa]
---

# Serve Live QA source from warm mirrors

Roadmap: MO-26-12-02-22.51.49

Factory Codex on the MacBook Pro returned the warm reader in run
`120439db-ba87-4953-a47b-57934f7d9fda`, with verified cleanup. The main path
uses exact Git objects. Branch reads use private detached worktree metadata.
The restricted HTTP role has no general Factory, Firestore or Storage
operations.

The focused warm-source, existing source and inspection-profile tests passed
nine checks locally. The Factory worker also ran the wider 68-test selection.
The Factory package check, root typecheck, compile, roadmap index and focused
complexity check passed. Hosted staging and caller-side qualification are
tracked as separate evidence.

The Factory follow-up at `1431ea19-d106-4bc3-86fb-fe5a7161a83f` replaced the
host's Admin credential dependency with a source-role sign-in verification and
an Identity Platform lookup for the same Firebase user. Google project policy
refused a service-account key. The focused tests passed 18 checks with two
optional graph integration cases skipped. A real staging identity lookup
confirmed the UID, active account flag and token revocation boundary.

The requested branch workflow uses a private detached worktree for the pinned
off-main revision. The proof on the authorized Studio mirror host measured
516 ms for Evo main, 190 ms for Morpheus main and 451 ms for the approved Evo
branch, each including status, a literal search and a line read.

Independent Claude reviews on the MacBook Pro examined the exact published commits. The first review questioned the use of a temporary branch worktree and identified the keyless deployment limitation. The second review confirmed the user's separate branch workflow, retracted that finding, and cleared the Identity Platform revocation checks. The controller separately verified the real staging HTTPS route. The per-mirror busy response remains a documented overload behavior.

```morpheus-review
{
  "version": 2,
  "base": "b3485b1909ec686762d2bafad6f226f839e3285d",
  "reviewed": "10139fba73dc134832601bce07e56edb9727a824",
  "covered": "30e973f2d2aead71ffc5ffe5ef2a2c674ae336af",
  "authorSession": "01a23887-00e4-7e42-a53c-0c546a6c42b7",
  "reviewerSession": "7c144a44-bc51-4c43-88c4-15c1a1884ae9",
  "risk": "high",
  "elapsedMinutes": 2.9025666666666665,
  "timing": {
    "source": "runner",
    "durationMs": 174154,
    "evidence": "Guardian process.json for admission e234aa26-6021-42df-b36c-3259f0a72b6c; monotonic duration includes owned cleanup."
  },
  "outcome": "complete",
  "summary": "Independent Claude reviews on the MacBook Pro examined the exact published commits. The first review questioned the use of a temporary branch worktree and identified the keyless deployment limitation. The second review confirmed the user's separate branch workflow, retracted that finding, and cleared the Identity Platform revocation checks. The controller separately verified the real staging HTTPS route. The per-mirror busy response remains a documented overload behavior.",
  "contextRead": [
    "hq/product/roadmap/MO-26-12-02-22.51.49-warm-live-qa-source.md",
    ".agent/worklog/2026-12-03-serve-live-qa-source.md",
    ".agent/worklog/2026-12-02-scope-live-qa-graph.md",
    "docs/runbooks/independent-review.md",
    "docs/runbooks/consumer-auth.md",
    ".agent/learned.md",
    ".agent/decisions.md",
    "architecture.md",
    "plugins/factory/README.md"
  ],
  "findings": [
    {
      "id": "F-1",
      "severity": "substantive",
      "description": "The initial reviewer questioned the private metadata-only branch worktree after Git pin admission.",
      "paths": [
        "plugins/factory/src/fleet-warm-source.mjs",
        "plugins/factory/README.md",
        "architecture.md",
        "hq/product/roadmap/MO-26-12-02-22.51.49-warm-live-qa-source.md"
      ],
      "disposition": "disputed",
      "response": "The user expressly requested an isolated worktree for a non-main pin. The independent follow-up verified the implementation and retracted its finding on that basis."
    },
    {
      "id": "F-2",
      "severity": "minor",
      "description": "Concurrent requests against one mirror can receive a preparing response.",
      "paths": [
        "plugins/factory/src/fleet-warm-source.mjs"
      ],
      "disposition": "disputed",
      "response": "Keep the documented per-mirror bound so requests do not queue Git readers on the host. The independent follow-up kept this advisory."
    },
    {
      "id": "C-1",
      "severity": "incidental",
      "description": "ADC-dependent revocation checks could not authenticate on the keyless mirror host.",
      "paths": [
        "plugins/factory/scripts/fleet-source-service.mjs",
        "plugins/factory/README.md"
      ],
      "disposition": "fixed",
      "response": "Verify signed tokens for the configured project and verify enrolled users against Identity Platform with the same ID token and project Web API key. The follow-up reviewed this path and staging HTTPS verified it."
    }
  ],
  "followUps": [
    {
      "reviewerSession": "c893e5e6-c64a-426e-bb21-d5fc29714f08",
      "commit": "30e973f2d2aead71ffc5ffe5ef2a2c674ae336af",
      "outcome": "cleared",
      "elapsedMinutes": 2.7607833333333334,
      "timing": {
        "source": "runner",
        "durationMs": 165647,
        "evidence": "Guardian process.json for admission b016e4e3-4e73-41b0-a1a4-e99e9c4ff66a; monotonic duration includes owned cleanup."
      },
      "handoff": {
        "reason": "The initial Fleet session completed and the keyless auth change required a fresh exact-revision session. The reviewer received the original receipt, all findings, and governing branch-worktree instruction.",
        "findings": [
          "F-1",
          "F-2",
          "C-1"
        ]
      },
      "scopeReason": "Verify the keyless authentication change and reassess the branch worktree against the explicit user workflow.",
      "summary": "The follow-up retracted the branch worktree finding, verified the revoked/disabled-account path, kept the concurrency note advisory, and cleared the exact candidate."
    }
  ]
}
```
