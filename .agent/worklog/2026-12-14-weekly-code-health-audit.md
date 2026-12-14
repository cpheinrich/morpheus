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

Audited exact `origin/main` `59042c7d6aef` after merging it into the claimed isolated worktree.

- Root, Factory, and Factory-host production and complete dependency audits report zero
  vulnerabilities. Production Knip reports no unused or unlisted dependency.
- `jscpd@5.4.3`: 714 files / 177,942 lines, 199 clones, 2,106 duplicated lines (1.18%).
- Complexity: 770 measured files, zero blocking or branch-delta finding, and 120 advisory
  cognitive warnings. The highest production warning is session certification at 40.
- Vulture reports no remaining 100%-confidence candidate after the eight intentional callback
  parameters retained from the prior audit were made explicit with underscore names.
- The baseline has 3,331 tracked files, seven evidence/security assets, and no tracked cache,
  recovery, bytecode, swap, backup, or OS-metadata pattern.
- Main requires four strict checks and repository branch deletion on merge remains enabled.
  Exact-main CI run 49400269315 passes Node, Factory, browser QA, and PM, but its non-required
  `artifact-abi` job repeats the immediate post-upload artifact-not-found failure.
- The exact worktree index is current, but the active codebase-memory MCP transport closed before
  graph queries or coverage checks could return. Structural conclusions are therefore bounded to
  direct analyzers, source, Git, and hosted evidence.
- The repeated artifact catalog race is now isolated in governed draft PR #868, which adds a
  bounded visibility barrier before the pinned downloader. No urgent security finding exists.
  Complexity and workflow-duplication inventories still cross independent behavior contracts;
  safely changing them requires per-owner acceptance cases rather than one audit-wide patch.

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
- Hosted audit-head run 49399839514 passes Node, browser QA, and PM; `artifact-abi` reproduces the
  tracked catalog race. Factory is inconclusive because npm briefly returned 404 for newly
  published `google-auth-library@11.4.1`; the package and tarball metadata now resolve normally.
- Review validation and final hosted exact-head checks are recorded below after they complete.
- Full local suite not run: the audit's behavior-preserving test-signature cleanup is covered by
  the 187 direct Python tests; hosted CI owns the complete suite.

## Remediation links

- [Draft PR #868](https://github.com/cpheinrich/morpheus/pull/868) — wait for an exact uploaded ABI
  fixture to become catalog-visible before the pinned official downloader; 12 attempts at five
  seconds, then fail closed.

## Independent review

Fresh normal-risk review initially blocked on one substantive omission, one minor count error, and one incidental hosted limitation. The audit now ranks the recurring artifact-catalog race and links reviewed draft #868, corrects the current baseline to 3,331 tracked paths, and records the transient Factory registry 404. The same reviewer verified the clean trunk merge and cleared exact commit 6723d0b7 in a 2.14-minute follow-up with no new findings.

```morpheus-review
{
  "version": 2,
  "base": "3231d8fb7c57a0100059132f26b9ca4132b4378b",
  "reviewed": "d895bd958f44d340f89b5fd4f23b0ccabba2c97d",
  "covered": "6723d0b781a1b8965896fdc0ebf8be2bdab888bb",
  "authorSession": "01a2757f-03bd-7bc2-a829-5ed0a886bfef",
  "reviewerSession": "/root/morpheus_audit_review",
  "risk": "normal",
  "elapsedMinutes": 7.345866666666667,
  "timing": {
    "source": "clock",
    "durationMs": 440752,
    "evidence": "Author clock measured reviewer turn from epoch 1797284483.869655 to 1797284924.621977."
  },
  "outcome": "complete",
  "summary": "Fresh normal-risk review initially blocked on one substantive omission, one minor count error, and one incidental hosted limitation. The audit now ranks the recurring artifact-catalog race and links reviewed draft #868, corrects the current baseline to 3,331 tracked paths, and records the transient Factory registry 404. The same reviewer verified the clean trunk merge and cleared exact commit 6723d0b7 in a 2.14-minute follow-up with no new findings.",
  "contextRead": [
    "AGENTS.md",
    "docs/runbooks/independent-review.md",
    "docs/runbooks/simplification-audit.md",
    "docs/runbooks/test-quality.md",
    "hq/product/roadmap/MO-26-11-30-08.59.17-audit-code-health.md",
    ".agent/worklog/2026-11-30-weekly-code-health-audit.md",
    ".agent/worklog/2026-12-14-weekly-code-health-audit.md",
    ".agent/worklog/2026-11-04-migrate-factory-host.md",
    ".agent/worklog/2026-12-14-stabilize-artifact-readback.md",
    "qa/audits/2026-11-30-technical-health.md",
    "qa/audits/2026-12-14-technical-health.md"
  ],
  "findings": [
    {
      "id": "AUD-CI-REPEAT",
      "severity": "substantive",
      "description": "The audit said no bounded remediation existed even though artifact-abi had twice uploaded its fixture and then failed immediate download with Artifact not found.",
      "paths": [
        "qa/audits/2026-12-14-technical-health.md",
        ".agent/worklog/2026-12-14-weekly-code-health-audit.md"
      ],
      "disposition": "fixed",
      "response": "Ranked all three reproduced runs, linked governed reviewed draft #868, and recorded its bounded 12-attempt visibility barrier before the pinned official downloader."
    },
    {
      "id": "AUD-COUNT",
      "severity": "minor",
      "description": "The initial audit reported 3,330 tracked paths for a baseline that contained 3,327.",
      "paths": [
        "qa/audits/2026-12-14-technical-health.md",
        ".agent/worklog/2026-12-14-weekly-code-health-audit.md"
      ],
      "disposition": "fixed",
      "response": "After cleanly merging current origin/main 59042c7d, recomputed the exact baseline with git ls-tree and corrected both records to 3,331 tracked paths."
    },
    {
      "id": "AUD-FACTORY-NPM",
      "severity": "incidental",
      "description": "Audit-head Factory validation failed while npm briefly returned 404 for the newly published google-auth-library 11.4.1 tarball.",
      "paths": [
        ".agent/worklog/2026-12-14-weekly-code-health-audit.md"
      ],
      "disposition": "fixed",
      "response": "Recorded the hosted limitation; registry metadata now resolves and subsequent exact-main and audit-head Factory jobs pass."
    }
  ],
  "followUps": [
    {
      "reviewerSession": "/root/morpheus_audit_review",
      "commit": "6723d0b781a1b8965896fdc0ebf8be2bdab888bb",
      "base": "59042c7d6aefa053d82cd341eb7f1c780e05e9aa",
      "scopeReason": "Trunk advanced after the initial blocked turn; the reviewer inspected the clean merge plus corrections for every initial finding and the linked remediation draft.",
      "outcome": "cleared",
      "elapsedMinutes": 2.1435,
      "timing": {
        "source": "clock",
        "durationMs": 128610,
        "evidence": "Author clock measured resumed reviewer turn from epoch 1797288504.940388 to 1797288633.550503."
      },
      "summary": "Cleared exact commit 6723d0b7 with no new findings. The reviewer verified the clean trunk merge, all three corrected findings, the current tracked-path count, and reviewed draft #868's passing artifact qualification."
    }
  ]
}
```
