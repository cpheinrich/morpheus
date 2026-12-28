---
owner: cpheinrich
date: 2026-12-28
agents:
  - codex
previous: .agent/inbox-archive/2026-12-28-1739-cpheinrich.md
---
# Inbox — 2026-12-28

The issue automation verified **106 of 112 tracked issues closed**. It reconciled owner-delivered
#888, #900 and #902 through merged PRs [#889](https://github.com/cpheinrich/morpheus/pull/889),
[#901](https://github.com/cpheinrich/morpheus/pull/901) and [#903](https://github.com/cpheinrich/morpheus/pull/903),
including current-main ancestry, source and deleted branches.

[PR #920](https://github.com/cpheinrich/morpheus/pull/920) fixed OpenCode session-ID compatibility
in independent-review records and closed #891. It preserves case-sensitive identity, self-review
refusal and historical reuse checks. Independent review cleared with no findings; 193 focused
author tests, 16 reviewer tests and the full 5,077-test suite passed (one skip). Required checks
passed on the final head; the PR merged and its remote branch is deleted.
The previous inbox is archived and both unanswered items below are preserved.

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

Source work remains for active Factory cache preservation (#481) and physical-phone leases
across Fleet slots (#808). #791 needs a failing rollup/REST discrepancy; this run's required-check
waiter returned green. #707 needs separately authorized live qualification on each host from both
controllers. #451 remains the intentional Manager log. Unrelated claims and PRs were preserved.
Operational evidence remains in local/issue-triage/progress.json and progress.md. No production,
credential, enrollment or schedule changes were made.
