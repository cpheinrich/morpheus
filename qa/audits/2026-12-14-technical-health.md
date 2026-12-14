# Technical health audit — 2026-12-14

Exact baseline: `59042c7d6aefa053d82cd341eb7f1c780e05e9aa` (`origin/main`). Scope:
3,331 tracked files; the root, Factory, and Factory-host package graphs; TypeScript, JavaScript,
Python, Swift, YAML, source, and tests; tracked assets; repository records; live GitHub checks and
protection.

## Executive summary

Morpheus remains healthy on the measured baseline. All six production and complete dependency
audits are clean, production Knip finds no unused or unlisted dependency, protected-main checks are
healthy apart from the isolated non-required artifact transport qualification,
and no tracked cache or recovery artifact was found. The prior audit's eight unused mock callback
parameters remain the only coherent low-risk cleanup in this PR; 187 direct tests pass after the
branch was brought current.

Overall duplication improved from 1.36% to 1.18% as the measured tree grew, although workflow YAML
rose from 7.21% to 8.53%. Complexity enforcement passes with no branch-delta finding; 120 advisory
cognitive warnings remain concentrated in stateful orchestration and authority paths. Neither
inventory exposes one cross-domain defect that can be safely remediated as a unit. The repeated
artifact upload/catalog race does: it is isolated in [draft PR #868](https://github.com/cpheinrich/morpheus/pull/868).
There is no urgent security or production-risk finding.

## Ranked findings

| Rank | Finding | Specific evidence | Confidence | Impact | Next action |
|---:|---|---|---|---|---|
| 1 | **Installed dependency graphs are clean** | Root, `plugins/factory`, and `plugins/factory/src/host` each pass production and complete `pnpm audit`; production Knip reports no unused or unlisted dependency. | High for the three frozen graphs; bounded for dynamic consumers | Low current known supply-chain exposure | Re-audit on lockfile changes; keep routine upgrades focused and independently reviewed. |
| 2 | **The artifact catalog race is reproducible and bounded** | Runs [46473107857](https://github.com/cpheinrich/morpheus/actions/runs/46473107857) and [49399839514](https://github.com/cpheinrich/morpheus/actions/runs/49399839514) both uploaded the ABI fixture, then the immediate pinned downloader reported `Artifact not found`. Exact-main run [49400269315](https://github.com/cpheinrich/morpheus/actions/runs/49400269315) repeats it. | High | Medium CI reliability and signal quality; non-production | Review [draft #868](https://github.com/cpheinrich/morpheus/pull/868), which inserts a bounded catalog-visibility barrier and preserves the official downloader. |
| 3 | **Complexity remains concentrated in authority-bearing orchestration** | Pinned complexity analysis measured 770 files with zero blocking or branch-delta finding and 120 advisory cognitive warnings. `src/session/certify.ts` peaks at 40; Factory worker dispatch peaks at 38. | Certain for measured languages; medium for refactor value | Medium review and regression cost | Split only beside a behavior-specific acceptance case. One audit-wide remediation is blocked by independent session, Factory, PM, and credential contracts. |
| 4 | **Overall duplication improved while workflow YAML drifted upward** | `jscpd@5.4.3` measured 714 files / 177,942 lines: 199 clones and 2,106 duplicated lines (1.18%). YAML is 638 / 7,476 lines (8.53%); TypeScript is 0.82%, JavaScript 1.33%, Python 0.36%, and Swift 0.84%. | Certain for the explicit TS/JS/Python/Swift/YAML scope | Medium drift risk in repeated workflow fragments | Use this inventory when a shared workflow contract changes. A generic extraction is blocked by reusable workflows and independently owned entrypoints with different permissions. |
| 5 | **Intentional callback non-use is explicit and remains validated** | Vulture at 100% returns no finding after eight required mock-callback parameters in three Factory-host test files were underscore-prefixed; the branch still changes names only. | High | Low; cleaner dead-code signal without runtime change | Keep the cleanup in this PR and retain all 187 direct tests. |
| 6 | **Tracked artifacts show no safe deletion** | Seven binary/image assets remain: two closeout blobs with record references, four shipped review-evidence PNGs, and one security badge with live references. No tracked cache, backup, swap, bytecode, coverage, or OS-metadata pattern exists. | High for tracked inventory; bounded for semantic reachability | Low repository-noise risk | Preserve evidence and generated records; repeat after material tree growth. |
| 7 | **Protection remains strict despite the isolated CI fault** | Main requires `node / check`, `pm / pm`, `pr / conventions`, and `agent-review / delivery`; `deleteBranchOnMerge` is enabled. Exact-main run 49400269315 passes Node, Factory, browser QA, and PM while the non-required artifact qualification fails as ranked above. | High | Low protected-delivery risk; medium auxiliary-signal noise | Keep this audit PR open for review; do not merge or enable auto-merge in this automation. |

## Coverage and limitations

The exact task worktree is indexed at its current head, but the active codebase-memory MCP
transport closed before `list_projects`, structural graph queries, or `check_index_coverage` could
return. This audit therefore makes no graph-completeness claim. Source structure, dead-code,
dependency, artifact, duplication, complexity, CI, and governance conclusions use direct analyzers,
source, Git, and hosted evidence. Negative dead-code and unused-dependency conclusions remain
bounded by analyzer entrypoints, dynamic loading, generated code, and public consumers.

## Low-risk fixes in the audit PR

- Retain the behavior-preserving rename of eight required but unused Python mock-callback
  parameters with `_` prefixes across the Factory-host fleet, installer, and update-controller
  tests; no behavior changes.

## Separate remediation vehicles

- [Draft PR #868](https://github.com/cpheinrich/morpheus/pull/868) addresses the repeated artifact
  catalog-visibility race with a bounded fail-closed barrier before the pinned downloader.

The complexity and workflow-duplication inventories cross multiple behavior and permission
contracts, so they do not support one safe, independently testable audit remediation. No other
larger or urgent finding was discovered.
