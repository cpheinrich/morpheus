---
roadmap: MO-26-12-01-23.13.48
tags: [engineering]
agents: [codex]
---

# Shared Sentry bug-triage skill

Chris requested a project-wide skill for app bug investigation, important nonfatal iOS errors,
and explicit human prompts when Sentry MCP or SDK integration is missing. The existing project
skill registry and pointer distribution are specified in
[architecture.md](../../architecture.md#71-instruction-layering).

Added the canonical guide for both providers, a centrally maintained CLI guide, all-kind project
pointers, catalog/help entries, and distribution tests. New scaffolds and skills sync both resolve
to the same guide; existing authored skill files remain protected by the sync implementation.

Validation:

- Skill creator quick validation: passed.
- Focused distribution tests: 21 passed.
- Full Vitest run: 4770 passed, 7 failed. One guide-list expectation was updated; six failures
  were due to missing local actionlint 1.7.12. After installing the documented Homebrew package,
  the two affected files passed (18 tests). The full suite was not rerun under the one-run rule.
- Typecheck, compile, lint, complexity check (17 functions, CCN limit 15), skill sync check
  (22 entrypoints), roadmap index and diff check: passed.

Independent review, CI, merge and consumer-project adoption remain.
