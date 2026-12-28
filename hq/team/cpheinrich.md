---
owner: cpheinrich
date: 2026-12-28
agents:
  - codex
previous: .agent/inbox-archive/2026-12-28-2035-cpheinrich.md
---
# Inbox — 2026-12-28

The issue automation verified **107 of 112 tracked issues closed**.
[PR #922](https://github.com/cpheinrich/morpheus/pull/922) fixed Factory installation while workers
are active and closed #481. Installation now waits for guarded idle shutdown or refuses before
replacing active files; existing clients cannot start a bridge during installation or rollback.
Both independent review turns cleared with no findings. The 44 focused tests passed, including
the corrected macOS socket fixture, and final hosted checks passed before the protected merge.
Issue closure and remote branch deletion were verified. Both unanswered items below are preserved.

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

#808 is the next source group: optional physical-phone leases across Fleet slots, with readiness
and completion/cancellation/timeout/recovery coverage. #791 still needs a failing rollup/REST
comparison; this run's required-check waiter returned green on the final head. #707 needs
separately authorized live host qualification from both controllers. #451 remains the intentional
Manager log. #310's missing certificate evidence is described above. Unrelated claims and PRs
were preserved. Operational evidence remains in local/issue-triage/progress.json and progress.md.
No production, credential, enrollment or schedule changes were made.
