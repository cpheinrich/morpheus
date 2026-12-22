# Technical health audit — 2026-12-21

Exact baseline: `9a0ae69d21b578553c41dfa1a272ba45e467d723` (`origin/main`). Scope:
3,379 tracked files; root, Factory, and Factory-host dependency graphs; TypeScript, JavaScript,
Python, Swift, and YAML; tests, assets, governance records, and live GitHub CI/protection state.

## Executive summary

Morpheus remains healthy. All six frozen dependency audits are advisory-clean, production Knip
and 100%-confidence Vulture return no finding, the exact-worktree structural graph exposes no
degree-zero production symbol, and tracked inventory contains no cache, backup, recovery, or
build artifact. No new source cleanup met the direct-consumer evidence bar. This audit therefore
retains the prior branch's behavior-preserving underscore renames rather than manufacturing a
change from analyzer noise.

Complexity remains broad but non-blocking: 790 measured files produce 122 advisory findings, zero
blocking findings, and a maximum cognitive score of 40. Duplication is still low overall at 1.93%
but workflow YAML is the highest-density language at 12.93%; the repeated fragments span distinct
permission and entrypoint contracts, so a generic audit-day extraction is not safe.

The artifact upload/catalog consistency race remains the one bounded remediation. Seven recent
main runs passed `artifact-abi`, including exact baseline run
[50715620152](https://github.com/cpheinrich/morpheus/actions/runs/50715620152), but run
[49876026361](https://github.com/cpheinrich/morpheus/actions/runs/49876026361) reproduced the same
post-upload `Artifact not found` failure. Existing [draft #868](https://github.com/cpheinrich/morpheus/pull/868)
is refreshed onto current main and keeps the official downloader behind a bounded visibility
barrier. There is no urgent security or production-risk finding.

## Ranked findings

| Rank | Finding | Specific evidence | Confidence | Impact | Next action |
|---:|---|---|---|---|---|
| 1 | **All frozen dependency graphs are advisory-clean** | Root, `plugins/factory`, and `plugins/factory/src/host` each pass production and complete `pnpm audit`; production Knip reports no issue. | High for the three frozen graphs; bounded for dynamic consumers | Low current known supply-chain exposure | Re-audit every lock after changes; keep upgrades focused and independently reviewed. |
| 2 | **The artifact catalog race remains intermittent, not disproven** | Seven recent main runs pass, but run 49876026361 finalized its exact ABI fixture and the immediate official downloader still returned `Artifact not found`. | High | Medium auxiliary-CI reliability; no production effect | Review refreshed draft #868; it preserves one upload/download and fails closed after twelve visibility observations. |
| 3 | **Complexity remains concentrated in orchestration** | `morpheus complexity check --all --json` measured 790 files, 122 advisory findings, zero blocking findings, and maximum cognitive complexity 40. | Certain for measured languages | Medium review and regression cost | Split only beside behavior-specific acceptance cases; do not create one cross-domain rewrite. |
| 4 | **Duplication is low overall but high in workflow YAML** | `jscpd@5.4.3` measured 788 sources / 193,046 lines, 334 clones and 3,733 duplicated lines (1.93%); YAML is 12.93%, TypeScript 1.01%, JavaScript 1.43%, Swift 0.92%, and Python 0.44%. | Certain for the explicit language/threshold scope | Medium workflow-drift risk | Consolidate only when entrypoints share permissions, inputs, and release ownership. |
| 5 | **No additional certain dead code or obsolete asset is established** | Production graph search finds zero non-entrypoint degree-zero symbols; production Knip, Vulture, tracked-junk inventory, and seven direct asset references expose no safe deletion. | High for analyzer candidates; bounded for reflection/generated/public consumers | Low immediate cleanup value | Preserve candidates until direct caller/runtime proof makes deletion reversible and safe. |
| 6 | **Current CI and protection are healthy** | Exact-baseline CI passes; main requires Node, PM, PR-convention, and review delivery checks; `deleteBranchOnMerge` is enabled. | High | Low protected-delivery risk | Preserve current gates; keep both audit and remediation PRs open with auto-merge disabled. |

## Coverage and limitations

The exact audit worktree graph is current. It contains no skipped file; fifteen files are
parse-partial, mainly tests. The only recorded production-scope gaps are four small ranges in
`src/web/consumer-auth/templates-tests.ts`; direct reads show embedded template strings rather
than a missed dead-code candidate. A clean graph result remains best-effort, not proof of
completeness, so negative findings also use source analyzers, package metadata, Git inventory, and
hosted evidence.

## Low-risk fixes in the audit PR

- Retain the previously reviewed, behavior-preserving underscore prefixes on eight required but
  intentionally unused Factory-host test callback parameters.
- No new source cleanup was safe enough to implement on this baseline.

## Separate remediation vehicles

- [Draft #868 — stabilize artifact ABI readback](https://github.com/cpheinrich/morpheus/pull/868)
  is refreshed onto current main. Its implementation is unchanged; the focused current-tree suite
  passes 283/283 tests.

## Validation inventory

- production and complete `pnpm audit` in all three package roots
- production Knip; Vulture 2.14 at 100% confidence
- `jscpd@5.4.3` explicit TS/JS/Python/Swift/YAML inventory
- whole-repository complexity inventory
- exact-worktree graph search plus scoped coverage check and direct fallback reads
- tracked file/asset/junk inventories and live GitHub CI/protection inspection
- repository validation and independent-review evidence are recorded in the linked worklog
