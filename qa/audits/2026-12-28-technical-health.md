# Morpheus technical health audit — 2026-12-28

## Executive summary

Factory CI on main failed in one xcodes SMS fixture. The audit makes the fixture follow the pinned xcodes 2.1.0 transcript and isolates its phone index from the host environment. The next most actionable CI finding is the intermittent artifact download failure. Its existing draft integrates current main. No high or critical dependency advisory surfaced in the audited locks.

Exact default branch: `38e97257eff3d94994b125d88bfffe1bd32b8e98`. The Git inventory contains 3,501 tracked files, 5 common media, font or archive files, 285 test-named files, and 22 workflow paths. jscpd scanned TypeScript, JavaScript, Python, Swift and YAML under project source, test and workflow directories. Its denominator is independent of the Git inventory.

## Ranked findings

| Rank | Finding | Evidence | Confidence | Impact | Next action |
|---:|---|---|---|---|---|
| 1 | Factory fixture caused a current-main CI failure | [Main CI 52220012989](https://github.com/cpheinrich/morpheus/actions/runs/52220012989) had one error in 283 Factory host tests. The fixture printed the selection prompt before its option. [Pinned xcodes 2.1.0](https://github.com/XcodesOrg/xcodes/blob/2.1.0/Sources/XcodesKit/TwoFactorAuthentication.swift) lists options first. Prior [run 52219349207](https://github.com/cpheinrich/morpheus/actions/runs/52219349207) and current main's artifact ABI job passed. | High | Intermittent CI failure under PTY output chunking | Correct the fixture in this PR. Verify the naturally triggered Factory check. |
| 2 | Artifact readback can race the catalog | Run [49876026361](https://github.com/cpheinrich/morpheus/actions/runs/49876026361) failed after successful upload. The current ABI job passed. [Draft #868](https://github.com/cpheinrich/morpheus/pull/868) retains the exact-name, bounded catalog wait and passes 284 focused tests after integration. | High for the prior failure and draft tests | Intermittent auxiliary CI failure | Review #868 as the separate workflow change. |
| 3 | Three frozen dependency graphs are advisory-clean | Root, Factory and Factory host each pass production and full `pnpm audit`. The Work Station package marker declares no packages and uses the root toolchain. GitHub returned zero open Dependabot alerts. | High for the scanned locks | Low known dependency exposure | Keep checking both lock scopes after dependency changes. |
| 4 | Orchestration and workflow fragments dominate maintainability | Lizard measured 817 files and 20,151 targets with 123 warnings and one note. jscpd found 26 clones across 112,327 lines (0.38%). The largest hits are inside `gh-manager.yml` and `pr-check.yml`. | High for measured scope | Medium review burden | Consolidate only where jobs share inputs, identity and permissions. The scanner alone does not establish that contract. |
| 5 | Candidate dead code has tool and workflow consumers | The scoped Function query with zero degree and entry points excluded returned 95 candidates in `src/*`, six in `plugins/factory/src/*`, and zero in `work-station/*`. Positive controls matched 3,090, 1,100 and 78 functions without the degree filter. Source confirms consumers for the sampled `kebab`, `isoMillis` and exported `prefixOf` helpers. Vulture returned no 100%-confidence Factory Python hit. Knip flagged runners including `fleet-controller.mjs`, called from `gh-manager.yml`. The tracked inventory found no cache, bytecode, or backup paths. | High for sampled paths | Low immediate cleanup value | Use workflow and library entry points as deletion evidence. Retain candidates with a confirmed consumer. |

| 6 | Live governance holds are in effect | Main requires `node / check`, `pm / pm`, `pr / conventions`, and `agent-review / delivery`. Automatic merged-branch deletion is enabled. #782 is open and non-draft. #868 is open and draft. Both display the WIP hold and have auto-merge disabled. | High for the inspected GitHub state | Low protected-delivery risk | Preserve the explicit holds and validate the new checks triggered by each push. |

## Low-risk fixes

- Emit the synthetic trusted-phone list before the selection prompt and set the test's phone index to the single-phone default explicitly. The child still exercises the same SMS and code input path.
- Retain the eight underscore prefixes for required but unused mock callback arguments.

## Separate remediation

- [Draft #868](https://github.com/cpheinrich/morpheus/pull/868) was refreshed onto the exact baseline. Its only manual merge resolution preserved the independently added decision sections. The workflow, focused tests, and review record validate.

## Coverage and limitations

The full worktree graph reported 15 partial files and zero skipped. The scoped production gap in `src/web/consumer-auth/templates-tests.ts` contains embedded source templates. The Work Station README is excluded by design. Knip without a repository-wide entrypoint manifest over-reports workflow scripts, fixtures, and public exports. Scanned media includes five tracked common image, archive, or font files. Graph and analyzer results are candidate evidence. They do not establish the absence of dead code or unused assets in dynamic consumers.

## Validation

- `pnpm typecheck` and `pnpm compile`
- `pnpm exec vitest run tests/artifact-workflows.test.ts tests/workflows.test.ts tests/ci-scope.test.ts` (283 tests on the audit tree)
- `python3 -m unittest discover -s tests -p 'test_*.py'` in `plugins/factory/src/host` (283 passed after the fixture change)
- Six pnpm security audits, production Knip, Vulture 2.14, jscpd 5.4.3 (8 lines, 80 tokens), and repository-wide and changed-scope complexity
- PM index, PM, team and inbox validation and range-level whitespace checks.
