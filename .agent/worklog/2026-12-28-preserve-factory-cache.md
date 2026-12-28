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

## Independent review

Pending a fresh author-managed review of the committed candidate.
