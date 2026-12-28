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
Markdown is outside the analyzer. The full suite ran once for this shared review-core change: 179 files and 5,077 tests passed,
one skipped. Hosted Node also passed on the reviewed head; final-head CI remains required. Operational logs are in ignored `local/issue-triage` in the primary
checkout. Tier 2 parent graph generation 2026-12-28T13:58:03Z covered the validator and tests
without recorded gaps; direct source confirms the paths. The isolated checkout was indexed
successfully, then changed-source reads supplement its earlier graph generation.

Independent high-risk review cleared the exact remote candidate with no findings. The reviewer ran 16 focused tests and an identity matrix, checked generated JavaScript and source-map mappings, and verified the pinned upstream format. Self-review, historical reuse, continuation and parent scoping retain their identity rules. All 5,077 full-suite tests passed with one skip; no visual behavior changed.

```morpheus-review
{
  "version": 2,
  "base": "38e97257eff3d94994b125d88bfffe1bd32b8e98",
  "reviewed": "650777b69e762cd543ce0a8123ea3ee4e3df22ff",
  "covered": "650777b69e762cd543ce0a8123ea3ee4e3df22ff",
  "authorSession": "01a2bda1-1f3b-7c01-9efa-0b980ddb9f1a",
  "reviewerSession": "/root/review_opencode891",
  "risk": "high",
  "elapsedMinutes": 4.433333333333334,
  "timing": {
    "source": "clock",
    "durationMs": 266000,
    "evidence": "Parent clock readings bracket /root/review_opencode891: 2026-12-28 17:28:41 UTC before spawn and 17:33:07 UTC immediately after the completed result."
  },
  "outcome": "complete",
  "summary": "Independent high-risk review cleared the exact remote candidate with no findings. The reviewer ran 16 focused tests and an identity matrix, checked generated JavaScript and source-map mappings, and verified the pinned upstream format. Self-review, historical reuse, continuation and parent scoping retain their identity rules. All 5,077 full-suite tests passed with one skip; no visual behavior changed.",
  "contextRead": [
    "AGENTS.md",
    ".agent/decisions.md",
    "architecture.md",
    "docs/runbooks/independent-review.md",
    "docs/runbooks/test-quality.md",
    ".agent/worklog/2026-09-26-accept-review-task-paths.md",
    ".agent/worklog/2026-12-28-accept-opencode-review-ids.md",
    "hq/product/roadmap/MO-26-12-28-09.21.02-accept-opencode-review-ids.md"
  ],
  "findings": []
}
```
