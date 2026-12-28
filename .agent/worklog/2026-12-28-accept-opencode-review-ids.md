---
date: 2026-12-28
agent: codex
roadmap: MO-26-12-28-09.21.02
tags: [engineering]
---
# Accept OpenCode review identity

[#891](https://github.com/cpheinrich/morpheus/issues/891) reports real runner-issued IDs
rejected by the shared review validator. The existing UUID/hex recognizer cannot represent
OpenCode's format, and its lowercase normalization would conflate distinct base62 suffixes.
Accept the exact issued format in initial/follow-up identity and parent provenance, preserving
case in independence, continuation and historical-reuse checks. Keep the existing lifecycle,
UUID/hex handling, provider-prefix aliases and task-path ownership rules.

The [decision](../decisions.md#opencode-review-identity-keeps-base62-case--2026-12-28) links
the upstream generator. The [prior task-path change](2026-09-26-accept-review-task-paths.md)
governs parent scoping. The change is local to this validator; no generic dependency or
new configuration is needed, and a diagram would add no useful structure.

Frozen install, typecheck, compile, PM index, Oxlint and diff checks passed. All 193 local-review
tests passed, including seven new cases that produced six failures and one expected malformed-ID
pass against unchanged source. Complexity measured 14 touched functions with no code findings;
Markdown is outside the analyzer. The full suite is running once because this changes shared review
core; hosted CI remains required before merge. Operational logs are in ignored `local/issue-triage` in the primary
checkout. Tier 2 parent graph generation 2026-12-28T13:58:03Z covered the validator and tests
without recorded gaps; direct source confirms the paths. The isolated checkout was indexed
successfully, then changed-source reads supplement its earlier graph generation.
