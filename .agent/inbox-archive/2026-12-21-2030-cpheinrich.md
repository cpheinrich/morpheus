---
owner: cpheinrich
date: 2026-12-14
agents:
  - codex
previous: .agent/inbox-archive/2026-12-14-2132-cpheinrich.md
---
# Inbox — 2026-12-14

The issue automation reconciled every open issue, comments, timelines and linked PRs with GitHub.
[PR #866](https://github.com/cpheinrich/morpheus/pull/866) merged and closed #809: codebase-memory caps project listings
at 100 rows, so Morpheus could miss an existing index beyond page one. Discovery now paginates;
bootstrap also reports failed commands and skips redundant device activation. Fifteen focused tests
and a live fresh-repository/MCP continuity smoke pass. The earlier full suite passed 4,944 tests.
Independent review cleared the fix with no findings; required CI passed on final head `a9fd8232dd49`.
The remote branch was deleted. The ledger records 100 of 108 tracked
issues closed, including the owner's intervening #844 closure after merged PRs #853 and #855.
Both unanswered items below are preserved; the previous inbox is archived.

## ❗ 1. Kairos certificate-chain evidence · `codex`

[#310](https://github.com/cpheinrich/morpheus/issues/310) still lacks the failed public leaf certificate's issuer and validity dates, or the detailed unquiet `security verify-cert` error. The generic trust failure does not identify a correct certificate-chain change. No private key, password, provisioning profile or production rerun is requested.

~

## ❗ 2. One older claim remains · `codex`

`MO-26-09-16-00.36.07` shipped in [PR #390](https://github.com/cpheinrich/morpheus/pull/390), and its remote branch is deleted. That previous disposition request is resolved. `MO-055` still holds remote branch `mo-055-a-new-contributor-gets-an-inbox-in-one-c`; this automation did not take it over. The original context is in [the archived exchange](../../.agent/inbox-archive/2026-10-12-1945-cpheinrich.md).

- **A — release the MO-055 claim (recommended).** Preserve its committed work, then retire the inactive remote claim so future work can claim it.
- **B — resume MO-055.** Continue its existing branch and partial work.
- **C — keep it reserved.** Leave ownership unchanged for a returning author.
- **Other —** a different disposition.

~

## ✅ 3. Remaining work is tracked · `codex`

Source work remains for active Factory cache preservation (#481), legacy review provenance (#628),
keyboard/touch section links (#771), and shared physical-phone leases across Fleet slots (#808).
#791 needs a reproducible stale-rollup/REST discrepancy; #707 requires separately authorized live
host qualification. #451 remains the intentional Manager log. Unrelated PRs and claims were preserved.

Detailed evidence, review state and next actions remain in local/issue-triage/progress.json and progress.md.
No production settings, credentials, enrollment or schedule were changed.
