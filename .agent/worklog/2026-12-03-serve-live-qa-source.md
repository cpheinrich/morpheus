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
