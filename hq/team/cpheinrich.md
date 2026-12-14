---
owner: cpheinrich
date: 2026-12-07
agents:
  - codex
previous: .agent/inbox-archive/2026-12-07-2015-cpheinrich.md
---
# Inbox — 2026-12-07

The issue automation reconciled all open issues, comments and linked PRs with GitHub.
[PR #829](https://github.com/cpheinrich/morpheus/pull/829) merged and closed #423. New task worktrees now use
durable per-user storage, preserving existing worktrees in place.
Independent review caught a cross-filesystem transfer gap; the correction passes 57 focused tests.
Follow-up independent review cleared the correction and required CI passed on final head
`795d605e2f03`. The earlier full suite passed 4,933 tests and hosted Node checks passed.
The ledger records 98 of 107 tracked issues closed. Both unanswered items below
remain unchanged; the prior inbox is [archived](../../.agent/inbox-archive/2026-12-07-2015-cpheinrich.md).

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
keyboard/touch section links (#771), shared physical-phone leases across Fleet slots (#808), and
exact-worktree graph bootstrap diagnostics (#809). #707 still needs separately authorized live
Fleet host qualification. #451 is the intentional Manager audit log.

For new #791, the current waiter returns green for the exact reported Evo head and REST confirms
both reported job completion times. No historical stale response was available; the issue remains
open for a reproducible rollup/REST discrepancy. [Fresh evidence](https://github.com/cpheinrich/morpheus/issues/791#issuecomment-7494738900)
was added without claiming the old timeout is fixed.

Unrelated PRs and claims remain intact. No production settings, credentials, enrollment or schedule
were changed. Detailed evidence and next actions remain in local/issue-triage/progress.json and progress.md.
