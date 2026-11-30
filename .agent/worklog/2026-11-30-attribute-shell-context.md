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
- Full suite is running with the pinned actionlint 1.7.12 on PATH; final result follows.

Graph evidence used the current primary generation 2026-11-30T16:55:53Z, recordRead snippet,
its callers/callees and exact coverage checks for the hook, observer, MCP scope and three test
files. No recorded gaps; source read corroborated the task checkout. This is task-directed
evidence, not a claim of graph completeness. The unrelated context audit remains untouched.
