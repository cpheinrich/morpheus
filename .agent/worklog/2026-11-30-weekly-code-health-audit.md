---
agent: codex
date: 2026-11-30
roadmap: MO-26-11-30-08.59.17
outcome: review
tags: [engineering, devops, security]
---

# Weekly code-health audit

## Mandate

- Outcome: one current Morpheus audit package plus coherent safe cleanup.
- Acceptance: ranked current evidence across dependencies, dead code and assets, obsolete files,
  duplication, complexity, tests/CI, and governance; safe cleanup implemented; proportional
  validation and independent review; one open non-draft audit PR with auto-merge disabled.
- Out of scope: merging, closing, dispatching or scheduling workflows, deployments, external
  settings, credentials, spend, and architectural cleanup without a bounded contract.
- Authority: reversible repository and PR mutations on the governed audit branch only; no waiver
  of review, CI, or protected-branch controls.
- Approver: Chris for actions outside that authority.
- Budget: no new spend; ordinary included local tooling and hosted CI only.
- Delegation: one fresh independent reviewer after implementation validation.
- Reporting and stop: milestones, decisions, and completion; stop with the PR open after review
  and hosted-check evidence.

## Evidence and decisions

Audited exact `origin/main` `4ba5e42416e2` in the claimed isolated worktree.

- Root, Factory, and Factory-host production and complete dependency audits are clean. Production
  Knip reports no unused or unlisted dependency; its broad unused-file/export list includes dynamic
  and public entrypoints and is not safe deletion evidence.
- `jscpd@5.4.3`: 655 files / 158,328 lines, 229 clones, 2,154 duplicated lines (1.36%); YAML is
  highest at 7.21%.
- Complexity: 718 files / 17,841 functions, zero blocking CCN violation, 113 cognitive warnings.
- Vulture's eight 100%-confidence findings are ignored mock callback parameters in three Python
  test files. Underscore-prefixed renames make intentional non-use explicit without changing the
  mock contracts.
- Exact baseline has 3,157 tracked files, seven evidence/security assets, and no tracked junk or
  recovery pattern. The assets have record, shipped-review, or live documentation roles.
- Exact-main CI run 46354432027 is green. Main requires four strict checks, forbids force pushes
  and branch deletion, and repository branch deletion on merge remains enabled.
- Exact graph coverage has 14,009 nodes / 72,304 edges, no skipped file, and 15 parse-partial
  files. Every reported range was read directly; `.agent`, generated output, and local-only paths
  use direct source and Git evidence.
- No urgent security finding or sufficiently bounded disruptive remediation exists. No separate
  remediation branch or draft PR was created.

## Validation

- `uvx vulture plugins/factory/src scripts src/context-search --min-confidence 100` — pass; no
  remaining 100%-confidence finding.
- `python3 -m unittest discover -s tests -p 'test_fleet_controller.py'` — 73/73 pass.
- `python3 -m unittest discover -s tests -p 'test_install_updates.py'` — 15/15 pass.
- `python3 -m unittest discover -s tests -p 'test_update_controller.py'` — 99/99 pass.
- The first direct-path `unittest` invocation failed because it did not add the tests directory to
  `sys.path`; discovery is the package's supported invocation and passed all three suites.
- `morpheus complexity check` — pass; 5 changed functions in 3 measured files, no finding.
- `pnpm typecheck`, `pnpm compile`, and `pnpm morpheus pm index` — pass/unchanged.
- `pnpm morpheus pm validate`, `pnpm morpheus team validate`, `pnpm morpheus inbox validate`, and
  `git diff --check` — pass.
- Full local suite not run: the behavior-preserving test-parameter renames are covered by the 187
  direct Python tests; hosted CI owns the complete suite.
- Independent review evidence will be appended before the PR is made review-ready.

## Remediation links

None.
