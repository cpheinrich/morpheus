# Morpheus — agent instructions

Read first; `CLAUDE.md` symlinks here. Open runbooks only for their **Read when** triggers.

## What this repo is

Morpheus scaffolds repositories and maintains their shared packages. Read the specification,
[`architecture.md`](./architecture.md), before structural changes. This `kind: internal` repo
has only `product/`, `team/` and `onboarding.md` under `hq/`.

## Layout

Only what the tree does not show; `src/` and `tests/` (Vitest, mirroring `src/`) read as named.

| Path | What |
|---|---|
| `architecture.md` | The specification. Update it when a decision changes. |
| `src/project-skills.ts` | Reusable project-skill registry consumed by scaffold, discovery and sync |
| `src/init/templates.ts` | What every scaffolded project's `AGENTS.md` and files say — keep aligned with this file |
| `.github/workflows/` | Reusable workflows every project calls at `@main` — a merge here ships to all of them |
| `Package.swift`, `packages/swift/` | Opt-in Swift packages apps pin by release tag — [`swift-packages.md`](docs/swift-packages.md) |
| `.github/agent-review-prompt.md` | The rung-2 reviewer persona — versioned, so it is reviewable |
| `.claude/skills/` | Canonical Claude procedures, classified in `src/project-skills.ts` |
| `.agents/skills/` | Canonical Codex/Grok procedures, classified in `src/project-skills.ts` |
| `local/handoffs/` | Handoff docs, both directions. Gitignored, never committed |
| `qa/acceptance/` | Acceptance criteria per item, named by `RoadmapItem.acceptance` |
| `hq/team/members.md` | The roster — handles, names, and how to work with each person |
| `hq/team/meeting-notes/` | Distilled meeting summaries, never transcripts |
| `plugins/factory/` | Optional Factory delegation plugin, never scaffolded |

### Runbooks — read when

| Read | When |
|---|---|
| [`pm-workflow.md`](docs/runbooks/pm-workflow.md) | Filing or claiming an item, linking records, roadmap ids and slugs, blocking/resuming, records-only or meeting-note PRs, waivers, closing issues, visual evidence, or `check pr` refuses |
| [`independent-review.md`](docs/runbooks/independent-review.md) | Before spawning a reviewer, and before writing the review record — budgets, turns, finalization, conditions, record fields |
| [`context-freshness.md`](docs/runbooks/context-freshness.md) | A gated command refuses; offline; on a fork; hooks not firing; `context install` |
| [`device-bootstrap.md`](docs/runbooks/device-bootstrap.md) | Startup reports Morpheus stale or bootstrap required; installing codebase-memory |
| [`test-quality.md`](docs/runbooks/test-quality.md) | Writing or reviewing tests; before calling anything "tested" |
| [`inbox-cycle.md`](docs/runbooks/inbox-cycle.md) | Writing, answering or archiving an inbox |
| [`website.md`](docs/runbooks/website.md) | Any website, waitlist, signup/contact form, `/hq`, consumer auth or new Firebase project — run `morpheus web init` before writing any of it by hand |
| [`hq-product-design.md`](docs/runbooks/hq-product-design.md) | Changing an HQ page, its information hierarchy, or a component that renders HQ content |
| [`infra-dashboard-design.md`](docs/runbooks/infra-dashboard-design.md) | Building or changing an HQ infrastructure desk |
| [`gh-manager.md`](docs/runbooks/gh-manager.md) | A PR may sit unattended, or the manager has touched yours |
| [`folder-readmes.md`](docs/runbooks/folder-readmes.md) | Creating a directory — a README only where an agent could otherwise do the wrong thing |
| [`scheduler.md`](docs/runbooks/scheduler.md) | Adding, enrolling or debugging a recurring scheduled run |
| [`gstack-lifecycle.md`](docs/runbooks/gstack-lifecycle.md) | Asked to use gstack in this session |
| [`cli-commands.md`](docs/runbooks/cli-commands.md) | You need a command not listed below |

## Commands

```sh
pnpm install
pnpm typecheck                     # tsc --noEmit
pnpm exec vitest run tests/<file>.test.ts   # focused tests — see "Testing" below
pnpm test                          # full vitest run — at most once per PR, see below
pnpm compile                       # tsc -p tsconfig.build.json; refreshes committed dist/
pnpm morpheus pm index             # refresh goal/request indexes
pnpm morpheus pm new roadmap "Title" --slug verb-noun --priority P1 [--issue 123]
pnpm morpheus pm claim <ID>        # stake the branch; prints WORK IN for a fresh worktree
pnpm morpheus pm resume <ID>       # continue a claimed or blocked task
pnpm morpheus pm cleanup <ID>      # after merge, remove the clean task worktree
pnpm morpheus pm worktrees         # inventory linked checkouts
pnpm morpheus pm block <ID> --needs "what would unblock this"
pnpm morpheus review prepare --base origin/main   # the reviewer packet
pnpm morpheus review validate      # CI's review-record check, run before pushing
pnpm morpheus inbox validate       # before finishing an inbox
pnpm morpheus context refresh      # once, after reading the records — see below
pnpm morpheus wait-ci <pr> --required-only   # wait for required CI and report failures
```

## Device bootstrap

Startup's `.morpheus/session-start.sh` diagnoses the CLI. Only when no device preference is saved
and startup reports automatic updates unconfigured, ask exactly: **"Morpheus is stale. Enable
automatic updates after pulls on this device?"** Do not infer consent; an existing choice is
honoured, never re-asked. Before structural code discovery or a code change, run
`morpheus codebase-memory install --check` and `morpheus complexity install --check`; install
whichever is not operational. **Read [`device-bootstrap.md`](docs/runbooks/device-bootstrap.md)** for what yes and no
run and for anything the shim reports.

## Morpheus context tools

Discover live MCP tools at startup, resume and compaction. Use context overview, search,
cited reads and coverage; retain the graph for code structure. If absent, check/repair
`morpheus context install --check` and use CLI search meanwhile. Give every fresh reviewer or subagent the task checkout and
this lookup instruction in its handoff. See
[host and phone boundaries](docs/runbooks/context-search.md#desktop-phone-and-cloud-boundaries).

## Context freshness

Run `morpheus context brief` at session start if the hook did not; follow its `WORK IN` path.
On a dirty trunk it moves tracked edits to a `wip/trunk-*` branch, then fast-forwards; `doctor --all`
lists stuck trunks and unpushed rescues.

**Read the brief's required records once at session start, including `AGENTS.md`
from disk (an injected copy leaves no read evidence). Then run
`morpheus context refresh` once.** Use context search for task records and open the
human inbox when handling replies.
After that, just run the gated command
(`pm claim`, `pm new`, `pm link-issue`, `pm block`, `access sync`, `firebase auth setup`,
`web init` provisioning); past the five-minute term the gate re-certifies when nothing moved.
**Refresh again only when a gated command refuses.** Refresh is idempotent: unchanged state
extends the receipt, otherwise it prints only what moved. **A read hook records what you read**
(Read ranges, shell output that reached you): refresh certifies only what it covers, so a
discarded `cat` counts for nothing. Read what a refusal names, then refresh.
Never pipe `refresh` output through `head`/`tail`. Without the hook, the receipt is your
assertion — never refresh without reading.

Offline: `MORPHEUS_OFFLINE=1`. Forks, hooks, receipts and Codex hook trust: **read
[`context-freshness.md`](docs/runbooks/context-freshness.md)**; why: [`architecture.md` §7.10](./architecture.md).

## Working conventions

**Simplicity first.** Plan the simplest design that meets the requirements, then take one pass
before building to strip what it does not need; for the same result, fewer parts and fewer lines
win. Add a state, option, gate or approval step only when observed behaviour proves the need. Read
a requested safeguard narrowly: only a check that protects users blocks, others warn. Ask before
tightening one; removing one is a recorded decision.
Identify the existing owner of the behavior. Name the supported scenario before adding a layer,
state, or fallback. Consolidate repeated code when the callers share a contract and can evolve
together. For a coordinated cleanup, see [structural simplification audits](docs/runbooks/simplification-audit.md).

**Before rebooting a shared Mac**, confirm authorization, drain active work and verify a
recovery path independent of the Mac’s own Tailscale session. For FileVault, confirm who
is available now to unlock it onsite or over a verified LAN path and sign in if needed.
Without a recovery plan, defer the reboot. Never store an unlock password or disable
FileVault for automation. Afterward verify a new boot, remote access and fresh service
activity from another machine.

**Leave the code you touch better.** Merge repeated logic instead of copying it; fix a clear bug
in or next to your change, with a test, instead of only reporting it. Change a feature's behaviour
only when it is plainly broken and the fix is an unambiguous win; otherwise raise it in Open
questions or a roadmap item. List every behaviour change in the PR body. This holds for every
agent, over any built-in default to only report nearby problems.

**Plan visually early.** Before implementation, show useful architecture, workflow/pipeline, async,
state, ownership or substantial-alternative diagrams with `morpheus skills guide visual-design`.
Skip trivial edits; label current/proposed and assumptions, update retained Mermaid. No approval
pause or merge gate.

**Claim before starting**, with `morpheus pm claim <ID>` — the remote branch **is** the claim.
Never create the branch by hand. Use **one worktree per implementation task**: from a shared
checkout `pm claim` prints a fresh worktree; read its records, refresh there, and claim again
there. Do not run concurrent authors on one task worktree. **Name slugs like branches**
(`--slug update-roadmap-ids`, verb-noun, ≤ 32 characters). After the PR merges, run
`morpheus pm cleanup <ID>` from the primary checkout. Ids, worktrees, resume and cleanup:
[`pm-workflow.md`](docs/runbooks/pm-workflow.md).

**Conversation is intake.** Authorized requests from any channel follow the same lifecycle:
create or link the roadmap item, claim it, work on its branch, test, review and merge a PR.
Never edit or release directly from a transcript.

**Register every reusable skill once.** Classify canonical `.agents/skills/` and `.claude/skills/`
directories in `src/project-skills.ts` as project-facing or Morpheus-only. It drives scaffold,
discovery and sync; descriptions come from rendered frontmatter. No second catalog. Tests check
classification and provider drift.

**An external mutation ships with an exact target and proof.** Prefer a pasted one-shot CLI command
with explicit account, project and resource identifiers (console prose is fallback only), with a
caller-perspective verification probe and expected result beside it. Delivery is not acceptance:
close the item only with evidence of the user-visible result. Release jobs depend on
`cpheinrich/morpheus/.github/workflows/release-preflight.yml@main` and check out its `sha` output.
Do not extract a recurring production probe until a second project needs the same one.

**When you hit real ambiguity, block — do not guess:** `morpheus pm block <ID> --needs "<what would
unblock you>"`. Escalating is cheap; shipping half-baked is expensive. "Blocked on Chris" is not a
`needs`. A blocked item keeps its branch; resume with `pm resume`. Detail:
[`pm-workflow.md`](docs/runbooks/pm-workflow.md#blocking).

**Break loops.** If the same command fails the same way twice or three polls agree,
change approach. Never idle-loop. For one run use `morpheus wait-ci --run <id>`.

**Follow your PR through merge.** Once implementation, required evidence and independent review
are complete, run `gh pr ready <n>` for a draft. Keep it draft while substantive work remains or
when a person explicitly requests a hold. In `## Open questions`, record the blocker or the
requester and what clears the hold. In Manager-managed repos, use a `[WIP]` title for an explicit
hold as described in the [merge runbook](docs/runbooks/pm-workflow.md#merging-the-board-and-the-worklog).
Use `morpheus wait-ci <n> --required-only`, fix or retry
failures, and merge when authorized and green. Verify the merge or record the hard blocker.

**Browser-reachable work is not blocked.** If the only obstacle is a browser step (a console,
dashboard or setting), do it yourself rather than describing the clicks. A gate for human
**judgment** (spending, publishing, sending, granting access) still stands.

**Build vs. borrow — check before writing a generic module.** Before implementing anything not
specific to this domain (parsing, diffing, scheduling, retries, date handling, CLI plumbing), make
one quick registry search for a maintained package; check its last
publish and dependency footprint. **Propose, don't decide silently — in either direction:** an ❗
inbox item when the choice shapes the architecture, a PR-body line ("considered X, built instead
because Y") when small. **Prefer lightweight:** build when the need is under ~100 lines,
domain-specific, or every candidate is unmaintained. Record the outcome in `.agent/decisions.md`.

**The authoring agent owns the entire review loop.** **Read
[`independent-review.md`](docs/runbooks/independent-review.md) before spawning or recording a review.**

- *Before the first turn:* Finish the relevant focused tests, inspect results, and give the
  reviewer the complete packet before its first turn. For UI work, provide final-build simulator
  captures of changed screens and states. Inspect them; so must the reviewer. Replace them after
  visual fixes. If a test cannot run, state why and keep the PR draft until validation finishes; a
  later code fix spends a review turn. Commit implementation and tests. When CI, visual evidence or
  PR metadata matters to review, move the item to `review` and open an unlabelled draft PR first so
  the reviewer sees them.
- *Spawning:* run `morpheus review prepare --base origin/main`, name governing records in
  Suggested context, spawn **one fresh reviewer** with repository access, the packet and no
  inherited history, then handle findings, record, CI and merge yourself. If no independent session
  can start, leave the PR open with auto-merge off — never self-review.
- *Turns:* Aim for an initial review and one focused response. Eight ordinary turns run without
  anyone's approval, including the initial and incomplete turns. A reviewer blocks only on
  substantive problems. Resume the reviewer when possible. If the session cannot resume, start a
  fresh one with the earlier findings.
- *Recording:* Commit the record and run `morpheus review validate` before pushing; open the PR
  with the label already applied (`gh pr create --label agent-reviewed`), or as a draft if it must
  exist earlier — an unlabelled draft waits instead of failing. Merge trunk rather than rebase
  after review.

**Every PR carries** tests for anything testable (or an explicit reason), a documentation update
when behaviour changes, a test plan with the commands actually run, open questions stated plainly,
the roadmap item moved to `review`, `Closes #N` for each issue in the item's `issues:` unless it is
also in `issuesToKeepOpen:` (use `Refs #N` while a later verifier owns closure), and visual
evidence for paths under `review.visualEvidence`. A records-only change (`hq/team/`, `.agent/`)
goes on an `inbox-<YYYY-MM-DD>` branch; meeting notes go in isolated PRs; **never borrow an
unrelated item's branch**. Waivers (`skip-tests:`, `records-only:`) need a real reason. All of it:
[`pm-workflow.md`](docs/runbooks/pm-workflow.md#what-a-pr-carries).

**Append a worklog entry** to `.agent/worklog/YYYY-MM-DD-slug.md` before opening a PR — dead ends
especially. Decisions in `.agent/decisions.md` are settled; if one looks wrong, ask rather than
work around it ([`.agent/README.md`](.agent/README.md) relates the records).

**Tag the subject, not the owner.** Give new roadmap items and their worklogs applicable `tags:`
arrays; CI/CD or infrastructure work includes both `engineering` and `devops`. Use repeated
`pm new --tag` and `pm tagged <tag> [<tag> ...] --json` for context retrieval. See
[`work-tags.md`](docs/work-tags.md).

### Testing: focused first

Run the tests for the files you changed and their direct dependents —
`pnpm exec vitest run tests/<area>.test.ts …` — while iterating. **CI runs the full suite and must
pass before merge.** Run the full `pnpm test` locally **at most once per PR**, and only when you
touched shared core (`src/pm/`, `src/check/`, `src/session/`, `src/review/`,
`src/init/templates.ts`). Never re-run an unchanged suite to see whether it passes this time.
Record the focused commands, and why that scope, in the test plan.

**Complexity:** after each changed function family run `morpheus complexity check` and inspect it
by hand; refactor findings with `morpheus complexity prompt`; report the summary before review
([`complexity.md`](docs/runbooks/complexity.md)).

**Before opening a PR**, run `pnpm typecheck`, the focused tests, `pnpm compile` and
`pnpm morpheus pm index`, and commit any generated changes. CI runs the same checks.

### What makes a test count

"A test exists" is not the bar. **Assert the value, not the sign** — `> 0`, `!= 0`,
`is not None` and "did not raise" deserve a second look. **Test a guard at its boundary** —
`x <= 0` and `x < 0` differ only at zero. **A comment saying "never do X" needs a test that fails
when X is done.** **Coverage is a floor against deletion, not evidence of quality.** To check
rather than assume, mutation-test outside CI and read the survivors. Worked example and the three
reasons a mutant survives: [`test-quality.md`](docs/runbooks/test-quality.md).

## Branch protection

`main` is protected here and on every project repo. **Never push to `main`**; open a PR and merge
it yourself — Chris does not need to merge for you. Finish the independent review and CI first,
then `gh pr merge <n> --squash --auto --delete-branch`. **Never merge with `--admin`**, and never
use a delivery waiver to bypass independent review. Respond to every GitHub review finding;
explain declined ones in their threads before resolving. `pm claim` reconciles merged work to
`shipped`. Detail: [`pm-workflow.md`](docs/runbooks/pm-workflow.md#merging-the-board-and-the-worklog).

## The GitHub Manager

`morpheus-gh-manager[bot]` sweeps open PRs in opted-in repos — Morpheus included — and lands stalled
ones. **It is a backstop, not a plan:** never leave a PR for it to finish. Leave its labels and
`morpheus-manager-review` blocks alone; if it pushed to your branch, pull first; to leave a PR for
Chris, say so under `## Open questions`. Read [`gh-manager.md`](docs/runbooks/gh-manager.md) when it
applies.

## The inbox cycle

`hq/team/<handle>.md` is how a human and their agents exchange state, and the only files a human is
expected to edit. At the end of a session write a prose summary first, then `##` items — `✅`
closed with no reply slot, or `❗` open ending in `~` on its own line; a decision gets three
concrete options (recommended first) plus `Other`. Next session: act on replies, promote durable
ones to `decisions.md`, archive to `.agent/inbox-archive/`, write a fresh inbox. Run
`morpheus inbox validate`. **Read [`inbox-cycle.md`](docs/runbooks/inbox-cycle.md) before writing one.**

## Other rules

- **Google links:** always append `?authuser=<email>` (or `&authuser=`) — the address, not an index.

## Style

Match the surrounding code. This codebase favours:

- Small, single-purpose modules with named exports
- Explicit types at boundaries; inference inside
- Errors surfaced as data (`ParseIssue[]`) rather than thrown, so one bad input cannot abort a
  batch — see `src/pm/parse.ts`
- Comments that explain *why*, not *what*; the YAML-date preprocessing in `src/pm/schema.ts` is
  the model.

## Things that have bitten us

- `isoDate` accepts date strings, legacy YAML Date objects and full ISO timestamps, keeping the day.
- Regenerate marked `hq/product/*/README.md` sections from item files; never edit them by hand.
