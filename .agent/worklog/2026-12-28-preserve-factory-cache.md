---
roadmap: MO-26-12-28-12.06.43
tags: [engineering, devops, factory]
---
# Preserve active Factory installations

[Issue #481](https://github.com/cpheinrich/morpheus/issues/481) was still present after the
plugin rename. The installer replaced the marketplace, standalone copy and plugin cache before
the existing bridge could refuse an upgrade. A worker could then lose a lazily read handoff.

The installer now reserves the existing startup lock before any of those mutations, asks the
bridge for its existing idle-only shutdown, and holds a temporary refusal socket through install,
verification, rollback and default legacy removal. Active work refuses with its files intact;
older clients propagate the temporary error before considering startup-lock expiry. Unknown
startup/worker state remains for its owner. No worker is killed, and no device installation,
activation, credentials or Fleet rollout was performed. No new dependency is needed for this
protocol-specific use of Node filesystem/HTTP primitives.

The first design refused every live bridge. Source inspection showed that would unnecessarily
wait for idle exit, so the final design reuses the bridge's existing guarded shutdown operation.
The [architecture](../../architecture.md#180-optional-personal-agent-plugins) and
[installer instructions](../../plugins/factory/README.md#install) describe the resulting boundary.

## Validation

- Root and Factory `pnpm install --frozen-lockfile` passed, without lockfile changes.
- `TMPDIR=/tmp pnpm -C plugins/factory test`: 394 passed, six existing skips, 65.62 seconds.
  The final four additional stale-socket/unsupported-shutdown cases and fixture cleanup were
  checked afterward in the focused suites.
- `TMPDIR=/tmp node --test tests/install.test.mjs tests/install-guard.test.mjs tests/install-lib.test.mjs tests/client.test.mjs tests/manager.test.mjs`
  from the Factory directory: 44 passed. After the test-helper refactor, the nine installer tests passed again.
- Both active-cache regressions failed against the unmodified trunk installer and passed with
  the fix. They verify zero registration calls, unchanged catalog/source, and a live old service
  reading its original handoff afterward. Other cases cover idle success, old-client concurrency,
  aged startup locks, rollback failure, aliases, orphan/unknown records and stale sockets.
- `pnpm exec vitest run tests/factory-distribution.test.ts`: four passed.
- `pnpm typecheck`, `pnpm lint`, `pnpm compile`, `pnpm morpheus pm index`,
  `pnpm -C plugins/factory check` and `git diff --check` passed. No generated dist change.
- Root full suite is left to CI under the current focused-first rule: no shared core changed.
- Lizard 1.25.0 at b57041bf: changed-function enforcement passed. The fixture helper's cognitive
  warning prompted extracting registration-log reading: runInstall CCN12/cognitive20/NLOC60
  became CCN11/cognitive13/NLOC59 plus registrationCalls CCN4/cognitive4/NLOC9.
  This adds one named call boundary; the family totals are CCN12→15, cognitive20→17, NLOC60→68.
  No policy/exclusion changes or application runtime performance claim.
- Tier2 graph discovery, traces and exact source were used. The task index was installed;
  changed-file metadata later became stale, so final claims use direct source and tests.

## Late CI correction

Hosted macOS run [52376917939](https://github.com/cpheinrich/morpheus/actions/runs/52376917939)
failed eight installer tests because the nested temporary HOME made the Unix socket path too
long. The same eight failures reproduced locally without the earlier TMPDIR override. The
macOS-only installer fixture now uses a unique short `/tmp` directory, retaining spaces in HOME
and all original assertions. Installer/runtime code is unchanged. All 44 focused tests then
passed without any TMPDIR override, as did typecheck, lint, compile, pm index, Factory syntax
checks and changed-function complexity enforcement. This correction spends one remaining
ordinary review turn under the late-CI-correction rule.

## Independent review

Fresh independent high-risk review cleared the exact candidate with no findings. The reviewer verified all ten file diffs and blob IDs, traced reservation ordering, idle-only shutdown, old-client admission and rollback/legacy cleanup, and independently passed all 44 focused tests. No real installation or production operation was performed.

```morpheus-review
{
  "version": 2,
  "base": "cf8d566b6572a58fa227aa7a21aca4a168ba8162",
  "reviewed": "21aba3a4c9f8e1f6011cf4cfb880b8ba25d62d7d",
  "covered": "8a583090e0866f7a16f8ce150241943182571ac1",
  "authorSession": "01a2be40-3ef2-7473-9739-0b0206e04f8a",
  "reviewerSession": "/root/review_factory481",
  "risk": "high",
  "elapsedMinutes": 3.966666666666667,
  "timing": {
    "source": "clock",
    "durationMs": 238000,
    "evidence": "Author observed invocation start 2026-12-28 20:15:45 UTC and completed response receipt 2026-12-28 20:19:43 UTC for /root/review_factory481. Includes tool execution and waits."
  },
  "outcome": "complete",
  "summary": "Fresh independent high-risk review cleared the exact candidate with no findings. The reviewer verified all ten file diffs and blob IDs, traced reservation ordering, idle-only shutdown, old-client admission and rollback/legacy cleanup, and independently passed all 44 focused tests. No real installation or production operation was performed.",
  "contextRead": [
    "AGENTS.md",
    "docs/runbooks/independent-review.md",
    "docs/runbooks/test-quality.md",
    ".agent/decisions.md",
    "architecture.md",
    "plugins/factory/README.md",
    ".agent/worklog/2026-12-28-preserve-factory-cache.md",
    ".agent/worklog/2026-10-25-fix-codex-claude-installer-probe.md",
    "hq/product/roadmap/MO-26-12-28-12.06.43-preserve-factory-cache.md",
    "hq/product/roadmap/MO-26-12-28-09.21.02-accept-opencode-review-ids.md"
  ],
  "findings": [],
  "followUps": [
    {
      "reviewerSession": "/root/review_factory481",
      "commit": "8a583090e0866f7a16f8ce150241943182571ac1",
      "outcome": "cleared",
      "elapsedMinutes": 1.35,
      "timing": {
        "source": "clock",
        "durationMs": 81000,
        "evidence": "Author observed invocation start 2026-12-28 20:25:38 UTC and completed response receipt 2026-12-28 20:26:59 UTC. Includes tool execution and waits."
      },
      "scopeReason": "Late CI correction: the macOS installer fixture nested Unix sockets under the runner temporary HOME beyond the socket path limit. Only the fixture path and worklog changed.",
      "summary": "Cleared with no findings or conditions. Reviewer verified both changed files against the prior clearance, confirmed runtime and assertions unchanged, and independently passed all nine installer tests without a TMPDIR override.",
      "contextRead": [
        ".agent/worklog/2026-12-28-preserve-factory-cache.md",
        "docs/runbooks/independent-review.md",
        "hq/product/roadmap/MO-26-12-28-12.06.43-preserve-factory-cache.md",
        ".agent/worklog/2026-11-04-factory-task-owned-multi.md"
      ]
    }
  ]
}
```
