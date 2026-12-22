---
date: 2026-12-21
agent: codex
roadmap: MO-26-12-21-17.15.17
tags: [engineering]
---

# Recover incomplete legacy reviews

Issue #628 needs a truthful record when original provenance is lost. The change preserves a
Git-pinned chronological archive, carries findings forward without relabelling, counts historical
turns toward the existing limit, and requires measured fresh independent whole-change clearance.
No existing historical record is migrated automatically.

Validation: frozen install, typecheck, compile, PM index, focused Oxlint and diff check passed.
The focused legacy/recovery selection passed 23 cases (162 skipped by the name filter).
The full suite is running. Complexity passed 25 touched functions with one cognitive advisory
(17) in the existing validation orchestrator; extracted archival-turn provenance checks from
the finding-preservation loop after its first CCN result of 17. Independent review pending.
