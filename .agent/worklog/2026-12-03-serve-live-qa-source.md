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
