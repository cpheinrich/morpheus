# Technical health audit — 2026-11-30

Exact baseline: `4ba5e42416e271cfc685edc6c6ebe7855169a08a` (`origin/main`). Scope:
3,157 tracked files; the root, Factory, and Factory-host package graphs; TypeScript, JavaScript,
Python, Swift, YAML, source, and tests; tracked assets; repository records; live GitHub checks and
protection.

## Executive summary

Morpheus is healthy on the measured baseline. All six production and complete dependency audits
are clean, exact-main CI is green, strict branch protection requires four checks, and no tracked
cache or recovery artifact was found. Complexity enforcement still passes with zero blocking CCN
violation and the same 113 cognitive warnings as last week, although those warnings remain
concentrated in stateful orchestration and authority paths.

Duplication grew from 0.93% to 1.36%, led by workflow YAML and repeated test fixtures. That is a
drift signal, not a safe extraction target: the clones currently cross reusable workflows,
fixtures, and independently owned entrypoints. Vulture found eight 100%-confidence unused callback
parameters, all in three Python test files. This audit renames them with underscore prefixes so the
intentional non-use is explicit without changing behavior. No urgent security finding or bounded
disruptive remediation was found, so no separate draft PR was created.

## Ranked findings

| Rank | Finding | Specific evidence | Confidence | Impact | Next action |
|---:|---|---|---|---|---|
| 1 | **Installed dependency graphs are clean** | Root, `plugins/factory`, and `plugins/factory/src/host` each pass production and complete `pnpm audit`. Production Knip reports no unused or unlisted dependency. | High for the three frozen graphs; bounded for dynamic consumers | Low current known supply-chain exposure | Re-audit on lockfile changes; keep upgrades focused and independently reviewed. |
| 2 | **Complexity is stable but concentrated in orchestration** | Pinned Lizard 1.25.0 measured 718 files / 17,841 functions, with zero blocking CCN violation and 113 cognitive warnings, unchanged from last week's count. Examples include session certification, credential location, trunk rescue, PM blocking, and Factory placement. | Certain for measured languages; medium for refactor value | Medium review and regression cost in authority-bearing paths | Refactor only beside a focused acceptance case with boundary tests; no audit-wide extraction. |
| 3 | **Exact duplication increased, especially in workflow YAML** | `jscpd@5.4.3` measured 655 files / 158,328 lines: 229 clones and 2,154 duplicated lines (1.36%). YAML is 514 / 7,126 lines (7.21%); TypeScript is 1.05%, JavaScript 1.69%, and Python 0.45%. | Certain for the explicit TS/JS/Python/Swift/YAML scope | Medium drift risk where workflow fragments evolve separately | Use the inventory when a shared contract changes; do not extract test fixtures or workflow fragments solely by syntax. |
| 4 | **Eight intentionally unused test callback parameters were implicit** | Vulture at 100% flagged one named argument and seven variadic or lambda arguments across three Factory-host test files. Direct source shows they are mock callback signatures whose values are deliberately ignored. | High | Low; implicit non-use creates analyzer noise and weakens future dead-code signal | Rename them with `_` prefixes in this PR and retain all 187 direct tests. |
| 5 | **Tracked artifacts show no safe deletion** | The baseline has seven tracked binary/image assets: two closeout blobs with record references, four review-evidence PNGs under shipped roadmap IDs, and one security badge with live references. No tracked cache, backup, swap, bytecode, coverage, or OS-metadata pattern exists. | High for tracked inventory; bounded for semantic reachability | Low repository-noise risk | Preserve evidence and generated records; repeat the inventory after material tree growth. |
| 6 | **Exact-main CI and protection are healthy** | Main CI run [46354432027](https://github.com/cpheinrich/morpheus/actions/runs/46354432027) passed at the exact baseline. Main requires four strict checks, forbids force pushes and deletion, and `deleteBranchOnMerge` is enabled. | High | Low immediate delivery risk | Keep this audit PR open for human review; do not merge or enable auto-merge in this automation. |

## Coverage and limitations

The exact task worktree was indexed as `morpheus-audit-20261130`: 14,009 nodes, 72,304 edges,
zero skipped files, and 15 parse-partial files. Every reported range was read directly. The gaps
are Vitest dynamic-import syntax and string-template boundaries; they do not change the findings
above. `.agent`, `dist`, `.claude`, and `local` are deliberately outside graph coverage, so record,
generated-output, and asset conclusions use direct source and Git evidence.

Knip's unused-file and export inventory is not treated as a deletion list because this repository
ships dynamic CLI, workflow, plugin, template, public-package, and test-seam entrypoints. Negative
dead-code and unused-dependency conclusions remain bounded by analyzer entrypoints, dynamic
loading, generated code, and public consumers.

## Low-risk fixes in the audit PR

- Rename eight required but unused Python mock-callback parameters with `_` prefixes across the
  Factory-host fleet, installer, and update-controller tests; no behavior changes.

## Separate remediation vehicles

None. The complexity and duplication findings are cross-cutting inventories without a currently
bounded shared contract; extracting them in this audit would be judgment-heavy and disruptive.
