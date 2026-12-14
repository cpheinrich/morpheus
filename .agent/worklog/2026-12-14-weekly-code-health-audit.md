---
agent: codex
date: 2026-12-14
roadmap: MO-26-11-30-08.59.17
outcome: review
tags: [engineering, devops, security]
---

# Weekly code-health audit refresh

## Mandate

- Outcome: refresh PR #782 into one current Morpheus audit package while preserving its coherent
  analyzer cleanup.
- Acceptance: ranked current evidence across dependencies, dead code and assets, obsolete files,
  duplication, complexity, tests/CI, and governance; proportional validation and independent
  review; one marked non-draft audit PR with auto-merge disabled.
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

Audited exact `origin/main` `3231d8fb7c57` after merging it into the claimed isolated worktree.

- Root, Factory, and Factory-host production and complete dependency audits report zero
  vulnerabilities. Production Knip reports no unused or unlisted dependency.
- `jscpd@5.4.3`: 714 files / 177,793 lines, 199 clones, 2,109 duplicated lines (1.19%).
- Complexity: 770 measured files, zero blocking or branch-delta finding, and 120 advisory
  cognitive warnings. The highest production warning is session certification at 40.
- Vulture reports no remaining 100%-confidence candidate after the eight intentional callback
  parameters retained from the prior audit were made explicit with underscore names.
- The baseline has 3,330 tracked files, seven evidence/security assets, and no tracked cache,
  recovery, bytecode, swap, backup, or OS-metadata pattern.
- Exact-main CI run 49204022935 is green. Main requires four strict checks and repository branch
  deletion on merge remains enabled.
- The exact worktree index is current, but the active codebase-memory MCP transport closed before
  graph queries or coverage checks could return. Structural conclusions are therefore bounded to
  direct analyzers, source, Git, and hosted evidence.
- No urgent security finding or sufficiently bounded disruptive remediation exists. The
  complexity and workflow-duplication inventories cross independent behavior contracts; safely
  changing them requires per-owner acceptance cases rather than one audit-wide patch.

## Validation

- `pnpm audit --prod` and `pnpm audit` in the root, `plugins/factory`, and
  `plugins/factory/src/host` — pass; zero vulnerabilities.
- `pnpm dlx knip@6.56.0 --production --dependencies --reporter compact --no-progress` — pass; no
  unused or unlisted production dependency.
- `uvx vulture plugins/factory/src scripts src/context-search --min-confidence 100` — pass; no
  remaining 100%-confidence candidate.
- `python3 -m unittest discover -s plugins/factory/src/host/tests` with
  `-p 'test_fleet_controller.py'` — 73/73 pass.
- `python3 -m unittest discover -s plugins/factory/src/host/tests` with
  `-p 'test_install_updates.py'` — 15/15 pass.
- `python3 -m unittest discover -s plugins/factory/src/host/tests` with
  `-p 'test_update_controller.py'` — 99/99 pass.
- `morpheus complexity check --all --json` — pass; no branch-delta finding.
- `pnpm typecheck`, `pnpm compile`, and `pnpm morpheus pm index` — pass/unchanged.
- `pnpm morpheus pm validate`, `pnpm morpheus team validate`, `pnpm morpheus inbox validate`, and
  `git diff --check` — pass.
- Review validation and hosted exact-head checks are recorded below after they complete.
- Full local suite not run: the audit's behavior-preserving test-signature cleanup is covered by
  the 187 direct Python tests; hosted CI owns the complete suite.

## Remediation links

None. No finding had both a material defect and a bounded, independently testable remediation.

## Independent review

Pending fresh review of the refreshed exact head.
