---
agent: codex
date: 2026-11-30
roadmap: MO-26-11-30-12.18.18
tags: [engineering]
outcome: review
---

# Attribute cross-repository Claude task-context reads

Issue [#687](https://github.com/cpheinrich/morpheus/issues/687) left the target task gate
unsatisfied: Claude reports its parent cwd while the command changes into another repository.
The existing observer already verifies citations against current source. The hook now selects
the explicit literal cd target for a single context lookup, preserving native workdir behavior
and Factory checkout pins. No shell execution, new dependency or MCP scope expansion.

The supported command is a literal absolute cd (including quoted spaces and cd --), followed
by one morpheus context search or task-read, optionally through pnpm. Ambiguous shell syntax,
non-project directories and pinned escapes earn no credit. The target must ignore local/.
The runbook and architecture explain the bounded fallback and its limits. Considered
shell-quote 1.12.0; retained a small domain-specific recognizer rather than a general parser.

Validation:

- Frozen install passed; dependencies unchanged.
- Focused gate, read-evidence and MCP suites: 71 tests passed.
- All four new regression cases fail against the original source; restored implementation.
- Typecheck, compile, lint, PM index and diff check passed.
- Complexity passed: ten touched functions, CCN limit 15, no findings; manually inspected
  target selection, literal matching, existing source verifier and gate assertions.
- Full suite: 165 files and 4,723 tests passed, with pinned actionlint 1.7.12 on PATH.

Graph evidence used the current primary generation 2026-11-30T16:55:53Z, recordRead snippet,
its callers/callees and exact coverage checks for the hook, observer, MCP scope and three test
files. No recorded gaps; source read corroborated the task checkout. This is task-directed
evidence, not a claim of graph completeness. The unrelated context audit remains untouched.

## Independent review

Independent reviewer /root/review_context687 cleared the exact implementation head with no findings. The reviewer independently passed all 71 focused tests, verified the 4723-test full-suite result, and matched generated JavaScript, source map and declarations to the source.

```morpheus-review
{
  "version": 2,
  "base": "4ba5e42416e271cfc685edc6c6ebe7855169a08a",
  "reviewed": "4af95a8e9fb4ab94f748deafc441fc9263d472c0",
  "covered": "4af95a8e9fb4ab94f748deafc441fc9263d472c0",
  "authorSession": "01a22e0d-395e-7df2-8468-274b578155d0",
  "reviewerSession": "/root/review_context687",
  "risk": "high",
  "elapsedMinutes": 4.3,
  "timing": {
    "source": "wall-clock",
    "durationMs": 258000,
    "evidence": "UTC clock readings surrounding reviewer invocation: 2026-11-30T20:24:34Z to 2026-11-30T20:28:52Z."
  },
  "outcome": "complete",
  "summary": "Independent reviewer /root/review_context687 cleared the exact implementation head with no findings. The reviewer independently passed all 71 focused tests, verified the 4723-test full-suite result, and matched generated JavaScript, source map and declarations to the source.",
  "contextRead": [
    "AGENTS.md",
    "docs/runbooks/independent-review.md",
    "docs/runbooks/test-quality.md",
    "hq/product/roadmap/MO-26-11-30-12.18.18-attribute-shell-context.md",
    ".agent/decisions.md",
    "architecture.md",
    "docs/runbooks/context-search.md",
    "docs/runbooks/context-freshness.md",
    ".agent/worklog/2026-11-30-attribute-shell-context.md",
    ".agent/worklog/2026-11-23-target-context-worktree.md"
  ],
  "findings": []
}
```
