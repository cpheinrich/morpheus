# Decisions

## Factory updates reserve local bridge admission before mutation — 2026-12-28

MO-26-12-28-12.06.43, issue #481. The installer owns marketplace, standalone-copy and plugin-cache
replacement, so it must establish quiescence before the first of those mutations. Reuse the
existing startup.lock, idle-only shutdown RPC and bridge socket: active work refuses; a temporary
error responder holds new admissions through registration, verification, rollback and legacy
removal. Older clients already propagate bridge errors before reclaiming an aged startup lock.
Preserve ambiguous startup and worker records; never kill workers or reclaim by age. Default
legacy migration reserves both stores. This is a local bridge contract, not Fleet host rollout.
Native Node filesystem/HTTP primitives implement this protocol-specific interlock; a generic
locking dependency cannot coordinate the already-installed clients and adds no useful contract.

## OpenCode review identity keeps base62 case — 2026-12-28

MO-26-12-28-09.21.02, issue #891. Accept the runner-issued OpenCode format in the existing
review validator: `ses_`, 12 lowercase hex characters, then 14 base62 characters. The
[upstream generator](https://github.com/anomalyco/opencode/blob/71b3473cb3078abb020afa0f247e008ea9ad3034/packages/schema/src/identifier.ts)
and [session prefix](https://github.com/anomalyco/opencode/blob/71b3473cb3078abb020afa0f247e008ea9ad3034/packages/schema/src/session-id.ts)
define that spelling. Preserve its case in self-review, follow-up, reuse and parent-session
comparisons; provider prefixes remain aliases. UUID/hex behavior stays compatible. This is
a narrow runner-format extension using existing regex, Zod and Git handling, with no new
generic dependency or configurable identity policy. Syntax still attests rather than proves provenance.

## Shared subscription timing — 2026-12-26

MO-26-12-26-20.04.52. A device deciding access offline and a server reading a
membership between notifications need the same answer at the same instant.
Use a small Swift product and TypeScript module with one corpus of synthetic
examples. Separate the decision on a transaction from the clock check on a
stored membership. A denial cannot turn into a grant on the strength of a date.

Keep provider verification with the host. The registry lists
`@apple/app-store-server-library` 4.0.0 (2026-12-18, six direct dependencies).
It serves verification and provider integration. These local decisions use
already verified facts, including on devices without a network connection.
Neither module adds an SDK or a package dependency.

## Task worktrees use durable per-user storage — 2026-12-07

MO-26-12-07-12.05.54, issue #423. The maintainer's follow-up asks for a durable root while
preserving active checkouts. New claims and remote-only recovery use `~/.morpheus/worktrees/`,
with an absolute `MORPHEUS_WORKTREE_ROOT` device override. Existing worktrees resume in place.
The inventory warns for linked checkouts under current system temp; cleanup proofs are unchanged.
This supersedes only the storage location in the October 13 system-temp decision. Keeping task
checkouts outside source directories and removing them after verified merge still apply.
Use native Node path/filesystem and the existing Git lifecycle; this small domain-specific location
change needs no generic module or dependency. One device override suffices; no manifest setting.
Intake and idle search-state moves share an EXDEV-only copy fallback, preserving source data until
copy succeeds. Considered fs-extra 11.4.1 (registry modified 2026-09-22, three dependencies);
native Node cp/rename/rm cover these two owned paths without that dependency.

## Eight automatic ordinary review turns — 2026-12-07

[MO-26-12-07-09.22.50](../hq/product/roadmap/MO-26-12-07-09.22.50-raise-review-limit.md)
raises the automatic limit to eight ordinary turns, counting the initial review and all incomplete
turns. Chris chose eight to bound review churn while giving long sessions room for genuine ongoing
iterations. Aim for an initial review and one focused response. Fix substantive findings, avoid
unnecessary changes, and ship promptly once the review clears and required checks pass.
Each ordinary turn after the eighth requires its own explicit `humanAuthorization`. One bounded
finalization-only turn stays outside the count. Historical records keep their existing compatibility.

Supersedes: [Reviews never wait on approval inside five turns, and any fresh reviewer may continue](#reviews-never-wait-on-approval-inside-five-turns-and-any-fresh-reviewer-may-continue)
only for the numerical cap. The fresh-reviewer handoff, substantive blocking, timing, clearance,
and coverage rules still apply.

## Claude CLI context credit follows a literal target checkout — 2026-11-30

MO-26-11-30-12.18.18, issue #687. Recognize only a literal absolute cd plus a
single context lookup; reuse projectRoot and observeTaskContext to validate the
project, visible citation and current text. Preserve Factory pins for shell
workdir overrides too. No shell is executed by the hook and MCP remains scoped
to its launching repository. Considered shell-quote 1.12.0 (registry modified
2026-10-02, no runtime dependencies); a general shell parser would accept more
syntax than this deliberately bounded provenance recognizer needs. Keep the
small recognizer in the existing read hook.

## Context MCP accepts explicit same-repository review worktrees — 2026-11-23

MO-26-11-23-12.02.14, issue #691. All five context tools accept an optional absolute
`worktree`, validated against the launch repository common Git directory and registered
worktrees. It overrides lookup scope without rebinding the session. Factory pins stay confined
to the admitted checkout, and hook credit validates the identical target and current source.
Reuse `checkoutIdentity`, `sessionGit` and native filesystem identity; this is a narrow extension
of Morpheus scope resolution, with no new generic module or dependency. Cross-repository
lookup remains outside this change.

## Unattended Fleet denies native Claude tool requests in the stream — 2026-11-21

[MO-26-11-21-23.37.49](../hq/product/roadmap/MO-26-11-21-23.37.49-refuse-claude-tool-hangs.md).
Reuse the native `control_response` shape from the interactive Claude bridge in the
existing Fleet relay. Send an actionable denial for a valid permission request; stop
on malformed or unsupported native control requests. Fleet's durable question owner
starts only after a verified turn result and is not a live permission channel. Keep the
existing frame reader and guardian; no new protocol framework or dependency.

## Swift palettes are an opt-in primitive binding — 2026-11-16

[MO-26-11-16-13.37.39](../hq/product/roadmap/MO-26-11-16-13.37.39-generate-swift-palettes.md),
[issue #491](https://github.com/cpheinrich/morpheus/issues/491). Extend the existing generator
with `--swift <path>`, following the consumer's `color` / `theme.dark.color` source shape.
Generate adaptive iOS/macOS SwiftUI colors with deterministic names and light fallback; no shared
semantic vocabulary. Unsupported native values fail before writing any requested output, while
web-only invocations preserve existing behavior. `--check` uses the existing read-only comparison.
Considered style-dictionary 5.8.0 (registry modified 2026-11-03, 13 direct dependencies); retained
the existing parser and a narrow literal-color renderer instead of adopting a second token engine.
See [the output contract](../architecture.md#121-token-ownership--one-canonical-owner-per-layer).

## Infrastructure desks share display rules, not sources — 2026-11-13

MO-26-11-13-23.38.17. Chris asked for Lakina's HQ Infra tab on Darwin's Operations Desk
behaviour with common code lifted into Morpheus. Lakina is the second consumer, so the shared
display contract moves to `morpheus-kit/ops-desk`: browser-local compact times, GitHub links from
validated identifiers only, terminal outcomes kept while stale live states become unknown,
newest-attempt ordering and URL-fragment views with a history hook. Readers, wire protocols,
authorization, copy and pipeline topology stay project-owned, because the two desks have
different sources and boundaries; a shared adapter would be a framework with one shape each.
Considered date-fns-tz and dayjs for the time format; `Intl.DateTimeFormat` already gives the
DST-aware short zone name. No dependency.

## Instruction files are sized against what each loader does — 2026-11-12

MO-26-11-12-23.23.28. Chris asked for an audit of the instruction
stack against current Claude Code and Codex guidance. Extends
"AGENTS.md holds per-task invariants" (2026-10-07,
[MO-26-10-07-21.31.01](../hq/product/roadmap/MO-26-10-07-21.31.01-trim-agent-instructions.md)), which stands. Codex's 32 KiB
default budget covers the whole root-to-launch chain, so `doctor` warns when a
project's `AGENTS.md` exceeds it; a warning, because only checks that protect users block. Claude's
200 lines stays advice and gets no check. The `CLAUDE.md` symlink stays, since Claude reads
`AGENTS.md` directly only with no `CLAUDE.md` anywhere above the launch directory. The scaffold
callout says when to open upstream `architecture.md` instead of "before changing anything",
using the project's startup brief for required local records. Considered a path-scoped `.claude/rules/`
split and nested `AGENTS.md` files for conditional detail; kept runbooks, because rules are
Claude-only and Codex loads a nested file only when launched inside its directory. No dependency.

## Reviewers orient with the context MCP on records the author names — 2026-11-10

MO-26-11-10-02.18.11. Chris, after the evo#863 reviewer read only code: reviewers orient with the
context MCP before reviewing, and authors suggest the records to read. The contract makes
orientation the first step and asks for a Context read list; `review prepare` prints a Suggested
context section with the ticket, its acceptance file and an author line to replace, so every
project gets it through the CLI. The record's optional `contextRead` warns when absent and is never
refused, per the rule that only user-protecting checks block; CD repair verification ignores
warnings. Considered requiring a citation in the record; rejected as a gate the requirement does
not need. No dependency.

## Agents leave the code they touch better — 2026-11-10

MO-26-11-10-01.03.46. Anthropic's Fable 5.2 guide reports that, unless told the code is its own,
the model adds parallel copies of existing code and reports nearby problems instead of fixing them.
Codex's built-in prompt asks for the same restraint on purpose ("Do not attempt to fix unrelated
bugs"). Chris wants repeated logic merged and clear nearby bugs fixed, but no unrequested feature
changes. He judged Anthropic's suggested sentence ("what it's for and how it's built are your
call") too permissive. Every agent in use is Opus 5.5, GPT 6.1 or newer. One model-neutral working
convention follows **Simplicity first** in `AGENTS.md` and the scaffold: merge repeated logic, fix
a clear bug in or next to the change with a test, change feature behaviour only when it is plainly
broken and the fix is an unambiguous win, and list every behaviour change in the PR body. It
overrides any built-in default to only report nearby problems. There is no `doctor` anchor yet.
Chris is trying it in Evo before other projects are asked to adopt it. To fit the size budgets
(20 KB here, 16 KB scaffolded), a few repeated or informational sentences were shortened and no
rule was removed. No dependency.

## Context MCP is project-scoped, pre-approved and hinted at search time in Claude — 2026-11-09

MO-26-11-09-23.33.40. Chris: the context MCP is home-grown and trusted, must never need a
person's approval, and is only for Morpheus projects. Each project's committed
`.claude/settings.json` lists it in `enabledMcpjsonServers`; Claude honours that after its own
folder-trust step, verified interactively. Auto-update no longer registers a user-level Claude
entry and removes the one it wrote, because two scopes make Claude warn and a user entry
reaches non-Morpheus sessions; Codex and Cursor user entries stay, since Codex project MCP
needs project trust. A Claude `PreToolUse` search hint on Grep/Bash mirrors codebase-memory's
augmenter for records only, never blocks, and is tagged and announced so people can see it ran;
Codex gets no new hook, because it already uses the MCP and each new Codex hook needs every
user's `/hooks` trust. A generated `.cbmignore` block hands record globs to the context MCP and
code to codebase-memory. No dependency: the existing minimatch, Tantivy and installers.

## Paperclip execution is removed; offline history stays immutable — 2026-11-07

MO-26-11-07-09.06.49. Chris authorized removal of active Paperclip integrations from Morpheus,
Factory and consumers. This supersedes the pilot, explicit execution linkage, remote pool/HQ
transport and the November 3 decision to leave legacy backend modules for separate integrations.
Delete those execution paths; keep direct Factory gateway operations, their permission/quota/
workspace/process ownership, optional read-only host reporting and generic Xcode/CI pools.
Preserve tracked `.agent/paperclip*` evidence and dated history. The closeout exporter/renderer
and append-only history workflow remain offline-only. Keep exact agent-stack manifest inputs,
including worker instructions and the non-launching harness. Workflow-repair loses live collection
while retaining offline grading, frozen-input checks and cached results. Current guides point to
retirement; earlier designs are explicitly archival. No new dependency or generic module is needed:
this is deletion plus existing dispatch and archive regression coverage. Runtime installation,
service shutdown and configuration/credential changes remain outside this source task, pending
controller-coordinated independent review and normal protected delivery.

**CI cache retirement stays with the dispatcher owner and runs offline** — 2026-11-06.
MO-26-11-06-13.51.37. Actual disk use found retired slot and image-pool cache disks as well
as unreferenced images. Keep the development watchdog out of Tart storage: share the
dispatcher's exact cache-path function with its owner's explicit offline pruner, retain
every mountable repo/slot disk, and require unloaded admission, no running VM and closed-file
proof before unlinking generated disks. Unknown state preserves data. Extend only measured
closed-app OS cache roots in the watchdog; retain build guards because their protected
category was empty. No new schedule, generic framework, dependency or host-size default.
Host-specific capacity and simulator lanes remain operator config; source review and actual
runtime qualification precede calling the requested host change complete.

**Visual planning is early, selective and advisory** — 2026-11-06.
MO-26-11-06-13.35.21. Chris approved proactive diagrams before implementation when relationships
help explain architecture, workflows/pipelines, async handoffs, state transitions, ownership or
substantial alternatives; trivial self-contained edits skip them. The small `visual-design` skill
uses the existing canonical/Claude mirror/generated CLI/pointer convention and single project-skill
registry. `morpheus skills guide visual-design` prints it. Scaffold and existing-project instruction
adoption carry the early trigger; doctor warns about the latter's absence. Durable diagrams remain
fenced Mermaid under architecture section 15, and agents update retained diagrams after material
design changes. Review asks about usefulness/accuracy as advice; substantive inaccuracies remain
normal findings. No approval pause, mandatory diagram artifact or new merge gate. Reused the existing
CLI dispatcher, registry and template mechanisms; no generic module or new dependency is needed.

**Findings are refactored with one canonical prompt shipped in the CLI** — 2026-11-05.
MO-26-11-05-23.15.42. Chris's rollout mandate makes the tested refactoring prompt part of every
project's complexity workflow. It is one Markdown asset beside the analyzer runner, copied by
`pnpm compile` and printed by `morpheus complexity prompt`, so a CLI update reaches every project
and no project copy can drift; no skill, catalog or generated module. `check --json` adds every
measured function row with a `targeted` flag, so before/after family metrics come from the same
analyzer run on base and head; no compare command or path option. No dependency.

**Morpheus and Lakina block on CCN > 15; cognitive complexity stays advisory** — 2026-11-06.
MO-26-11-06-22.44.18 (Lakina: LK-26-11-06-22.47.39). After both baseline refactors merged, Chris
authorized switching Morpheus and Lakina to `enforce`, which supersedes "Lakina and Morpheus stay
advisory until theirs merge" in the 2026-11-05 entry below; Evo is unchanged. Each manifest states
`ccn: 15` and `cognitiveWarn: 15` explicitly, and the pin stays b57041bf. Morpheus keeps its one
generated `dist/**` exclude and has no exceptions. Lakina carries exactly the dispositions approved
with its baseline (lakinacapital#630): a semantic exception at 17 for the sealed
`strategy/weighted.py` `__post_init__`, which is never edited or resealed to meet the limit; four
function-specific semantic exceptions for test cases retained out of scope; and exact-path excludes
for two immutable `.agent/artifacts` records. The two artifact excludes depart from the runbook's
"exclude is for generated and vendored code", by Chris's explicit choice for frozen records that
can never change. No directory-wide exclude, raised limit or new waiver. The gate stays the
existing step in the required `pr / conventions` job: no new workflow or required check.

**Function complexity uses one pinned Lizard, checked first by the agent, with CI as backstop** —
2026-11-05. MO-26-11-05-21.48.00. Chris's rollout mandate: a reusable pinned analyzer installed by
Morpheus, targeted checks while the change is small, review integration and a CI backstop; Evo blocks
on CCN > 15 after its baseline refactor, Lakina and Morpheus stay advisory until theirs merge, no
blanket ignores or threshold gaming. Lizard is fetched by commit id (content-addressed, no tarball
digest) and its two runtime imports, `pygments` and `pathspec`, install into a venv by exact wheel
hash; the install directory is keyed on the whole pin and every check runs a canary, so a stale or
broken runtime reads as "not run". Morpheus carries no analyzer supplements: gaps are fixed in the
fork or upstream and listed as coverage limits. Lizard's in-source suppressions are neutralised by
same-length text substitution and reported, never obeyed. CI is a step inside the required
`pr / conventions` job (no new required check, no branch-protection change); advisory never fails it,
even when install fails; enforce measures every in-scope file. A policy change between merge base and
head is shown as a warning, not gated. Exceptions are per function (path plus Lizard long name), carry
the CCN they cover, a reason and a reference. Considered `uv` and installing Lizard with pip (pip does
not hash-check a source build's build dependencies); used the runner's `python3 -m venv` and
`pip --require-hashes --only-binary :all:`. No new Node dependency: Zod, minimatch and native Git.

**Factory host tooling moves into the optional plugin; personal fleet config stays local** —
2026-11-04. MO-26-11-04-21.51.56. Chris authorized moving the reusable `morpheus-factory`
contents into the Factory plugin and sanitizing what is imported. They live in a nested
`plugins/factory/src/host/` package with its own lockfile and workspace file, so neither the
plugin's runtime nor ordinary Morpheus install depends on them; languages and behaviour are
kept, and the TypeScript core is built there rather than committed. Real hosts, paths, runner
labels and devices move out of Git into an owner-only `$FACTORY_HOME/hosts.json`, validated by
one Python boundary that refuses links, other owners, group/other access and credential-shaped
values; Firestore, the future authority, will feed the same validator. Defaults that named a
person or project (GitHub user, consumer repository, checkout paths, simulator and preview
names, reserved runner names) are removed or became operator configuration, and the manifest must
live outside every Git checkout. The hourly tick stops fast-forwarding its own checkout, because an installed copy is
not one; the LaunchAgent installer keeps the previous plist for `--rollback` and refuses while a
tick runs, and an unchanged storage watchdog is no longer restarted on setup reruns. Imported
fixtures and docs are synthetic and a shape-based test (home paths, device UDIDs, tailnet
names, runner labels, personal emails) guards them, deliberately without a list of real values.
No history is imported; the source repository's own history is a separate cleanup. Live hosts
migrate one at a time by the documented steps. No dependency: the source's existing
TypeScript/vitest toolchain and the Python standard library.

**One Factory task conversation spans repositories through task-owned checkouts** — 2026-11-04.
MO-26-11-04-20.01.14. Chris approved one persistent worker conversation per task, writing in several
explicitly named repositories, each through a checkout the task owns; independent tasks get
different checkouts even in the same repositories, and originals are reference only. This removes
the same-repository equality gate in `start`/`codexStart` and supersedes "the primary provider
conversation is scoped to its canonical checkout" in the 2026-11-02 entry below: the conversation
keeps its first working directory (Claude resumes only from it, so the `primary:<cwd>` key and
saved sessions in linked checkouts stand) and adds repositories through a persisted map. Targets
are explicit (`cwd`, `repos`), never inferred from where the root moved. An unowned linked
worktree is adopted; every original checkout, the root's own included, becomes a detached
worktree at its committed HEAD; a directory outside Git is refused. There is no shared-original
exception: two roots starting in one original get separate worktrees, and an idle task's checkout
cannot be taken. A pre-workspace conversation bound to an original or non-Git directory is
refused with the remedy (a new root session), because its native session cannot move and
continuing would keep writing a shared original. One registry with one writer records ownership
at launch, refuses equal, nested, containing and aliased claims across tasks, and releases a
checkout only when its absence is confirmed; a permission or I/O error keeps the owner. One
writer, the edit guard and per-repository `off` cover every checkout; extra checkouts reach Claude
as `--add-dir` and Codex as writable roots under `workspace-write` only, never widening a mode.
Under full access this is an ownership convention enforced at delegation, not an OS sandbox. A
coordinator, worker-per-repository, an auto-cleanup and a release command were not added. Native
Git and Node only; no dependency.

**Factory refreshes Claude quota through the gateway's existing usage read** — 2026-11-04.
MO-26-11-04-18.31.58. The account list's Claude five-hour utilization is a stored snapshot
without a reset bound. Request its active usage endpoint on inspection/start/doctor and
honor returned reset times; failures remain unknown rather than reusing old list counters.
Expose the gateway's reported `updatedAt`, while documenting its short upstream cache.
Retain Codex's canonical stored snapshot, expiry and actual snapshot timestamp: forcing its
usage endpoint may generate a model probe and report the current time on old data. Native
fetch/AbortSignal and the existing parser suffice; no dependency, polling daemon, age gate,
retry mechanism or new setting. Check resets at response time, not before network waits.

**An exited unattended admission's cleanup may be re-proven explicitly, never assumed** — 2026-11-04.
MO-26-11-04-15.07.12. The guardian proves cleanup once, at exit, and a latched census failure or a
slow tool left a real exited admission held for good with no supported recovery. An explicit
`gateway-worker --reconcile` re-runs the existing owned-process tracker read-only, at the guardian's
standard: marker, recorded identities and descendants, plus the recorded guardian identity. It
sends no signals and launches nothing. On positive proof only, it writes one `reconciliation.json`
bound by SHA-256 to that admission's `process.json` and `admission.json`. One Python check serves
the guardian's admission gate and `--status`. Missing, ambiguous, unreadable or stale evidence keeps
the hold, and `process.json` is never rewritten. Start times are compared as the guardian recorded
them (no `TZ`, `LC_ALL=C`); a recorded identity in any other format is refused. A reconcile daemon, an auto-reconciling `--status`
and a flag reset were rejected: the observed defect needs one explicit, evidence-bound recovery.
Standard library and the existing tracker; no dependency.

**Release preflight accepts a pinned reviewed source only for a caller that opts in** — 2026-11-04.
MO-26-11-04-00.19.43. Chris accepted the Evo release-controller design, whose reviewed amendment lets
a pinned release keep its source while `main` advances. Removing current-head equality for every
caller was tried first, and independent review found that three successive guards in
`ios-nightly-build` still left a path for an older source:
- a re-run of an older night;
- that re-run during an Actions API outage;
- "re-run failed jobs" reusing a cached `build=true` decision after the preflight itself failed.

Equality at preflight time is what closes all of them. So `release-preflight.yml` gains one
`workflow_call` boolean, `allow-pinned-source`, defaulting to false. Every existing caller, every
re-run and every manual dispatch keeps the original equality unchanged. A caller that passes `true`
also accepts a reviewed merge that current `main` strictly contains (GitHub compare `ahead`;
anything else, including an unreadable `main`, refuses). That suits a caller whose own controller
pins the source and refuses older ones. Evo's release controller opts in within its own change; no
other caller does. The `refs/heads/main` requirement, the exact clean `github.sha` checkout, the
merged-PR binding and the read-only permissions are unchanged in both modes, and there is no
caller-selected source. The nightly changes were removed rather than layered. Native `gh api` and
Bash; no dependency.

**Factory agent discovery uses gateway workers only** — 2026-11-03.
MO-26-11-03-22.16.36. Chris confirmed Paperclip is unconfigured and unused and requested
removal of its Factory guidance. Remove pool MCP tools, pool CLI commands and operator
setup instructions from the agent-facing plugin. Keep the six `factory_*` tools and
existing gateway behavior. Legacy backend modules remain for separate integrations;
removing the broader Paperclip integration is a separate task. No new dependency.

**Unattended Factory admission retains proven prelaunch failures** — 2026-11-03.
MO-26-11-03-17.34.41. The explicit gateway-worker CLI is separate from desktop/Pool
discovery: trusted service configuration fixes authority and gateway, the caller reserves
an invocation UUID, and the existing guardian owns workspace serialization and cleanup.
A caught preparation failure before spawn or definitive guardian ENOENT refusal records
phase-specific never-launched proof, terminal failure and a null native session. Same-ID
status/replay retain that failure even after setup recovers; a new intended invocation
uses a fresh UUID without resume. Ambiguous launch, missing proof and unknown cleanup
keep their holds; no historical unknown operation is cleared. Reuse existing atomic
admission/result records and Node spawn evidence for this domain-specific lifecycle fix;
no generic module, dependency, ledger, retry option, quota gate or provider fallback.
The same guardian retains UTC invocation bounds and monotonic duration through owned
cleanup, independently of its existing deadline clock. Verified terminal/native-session
results expose optional runner timing for lost-reply review recovery; legacy, unknown
and never-launched cases fabricate no duration. Consumers compute minutes from milliseconds.

**Recurring runs are repository-owned schedules dispatched by one portable tick** — 2026-11-03.
MO-26-11-03-12.57.01. Chris accepted the design: each repository declares `.morpheus/schedules.json`;
a host timer runs `morpheus scheduler tick` every minute and one GitHub-hosted backup runs the same
tick every 15 minutes with a 30-minute grace. The host config lists repository names only. Run
history, keyed by the ` [schedule:<id>:<instant>]` run-name suffix, is the only ledger: no database,
queue, controller, agent or dashboard. Only the latest due slot is ever submitted, never one before
the registry file's commit; any run spends its slot; unreadable history is an error. Receivers run
`scheduler admit` (a step named `Scheduler admission`) under whole-workflow concurrency, and a
successful gated `Scheduler occurrence admitted` marker step is the only thing that consumes an
occurrence. The tick's lock is taken over only from a dead owner PID, never for age alone. The
shared iOS nightly's change baseline becomes the newest successful run with a successful upload job
(`upload`, `Upload TestFlight build`, or `… / Upload TestFlight build`), refining the 2026-09-01
cursor decision: an admission-only duplicate also succeeds, and its head must not stand in for an
upload. This narrows duplicates and claims no exactly-once
effect. Morpheus's hourly heartbeat cron is deliberately removed, per Chris; the workflow stays
manual. Cron/timezone evaluation uses Croner 11.0.0 (registry modified 2026-11-01, no dependencies)
rather than hand-rolled DST handling; GitHub access is Node `fetch` with a timeout and Zod.

**Factory reads Codex ownership per MCP request** — 2026-11-03.
MO-26-11-03-12.41.12. Desktop MCP processes can outlive their launching chat, so use
host-injected `_meta.threadId` before the legacy `CODEX_THREAD_ID` environment fallback.
Never take ownership from model arguments or fall back from malformed supplied metadata
to an old process identity. This preserves the existing provider-neutral ownership contract.
The unloaded-task reader accepts Codex's in-place zstd rollout compression and retains
the active-turn, freshness and permission checks; missing files remain unavailable rather
than triggering another session's settings. Reuse Node's built-in zstd as the profiler
already does; this is a provider-specific correction with no generic module or dependency.

**Factory delegation is a provider-neutral root tool with one sticky primary worker** —
2026-11-02. MO-26-11-02-19.27.44. This supersedes the automatic prompt-hook dispatch decision
immediately below. Neither Codex nor Claude hooks dispatch a user prompt. Both roots discover the
same `factory_inspect`, `factory_delegate`, `factory_status`, `factory_wait`, `factory_answer` and
`factory_stop` contract, with root identity injected by the MCP host and verified on every run
control. An explicit user request to use the Factory binds; an explicit request to stay local
does not; otherwise the root applies its ordinary sub-agent judgment and remains manager and
verifier.

The first successful primary launch pins provider and gateway for that root session. A failed
preflight does not pin. Quota, gateway ordering or availability never silently changes an existing
binding; an unavailable pinned gateway refuses, and changing provider requires a new root session.
The primary provider conversation is scoped to its canonical checkout and never resumes across
worktrees. `fresh:true` creates an isolated conversation on the same binding, may write only in a
different isolated worktree, and never replaces the primary conversation; a clarification resumes
the fresh conversation that asked it. Existing permission, quota, one-writer, concurrency,
recursion and native-edit guards remain. `manual` and the saved `automatic` value are compatibility
labels for the same model-directed behavior; global/project/task `off` remains authoritative. No
new dependency.

**Factory's prompt hook dispatches automatic turns; the coordinator stays the manager** —
2026-11-02. MO-26-11-02-16.48.03. Chris authorized automatic dispatch with whichever agent holds
the conversation remaining the manager, and asked that an activated session's first reply say
Factory is delegating. In `automatic` mode `UserPromptSubmit` launches the routed worker through
the existing start path. This supersedes "automatic dispatch is not part of this change" in the
entry below.

The design is held to these limits:

- **Bounded handoff.** The worker gets the whole prompt (one over 32,000 characters is refused,
  never truncated, since its end can carry the user's restrictions), the previous bridge result for the checkout,
  and its own saved session. It gets no transcript; missing context comes from the clarification
  loop.
- **One launch per turn.** Codex's `turn_id` or Claude's `prompt_id` (transcript metadata only
  as a fallback) identifies the turn, which is reserved durably before launch and run records name their
  turn, so retries and restarts reconcile by run identity or report unknown.
- **The manager first.** Active and waiting runs are returned to the manager before routing.
- **Narrow local fallback.** Only existing routes and a `local:` prefix keep a turn local.
  Errors and missing identity are explicit.

A gateway is a shared credential, so there is no per-credential lock or scheduler. Lease, grace,
`maxConcurrent` and per-checkout ownership are unchanged. The edit guard prevents races and is
not a boundary. The notice is a deterministic `systemMessage`, plus a once-only first-reply
instruction that is model-written and so not guaranteed. No dependency: the existing bridge,
guardian, `ws` and Zod.

**Factory is experimental; a machine opts in only through its saved `mode`** — 2026-11-02.
MO-26-11-02-16.09.00. Chris approved a repository-owned experimental, default-off status with a
private per-machine override. The override is the existing `config.json` `mode`, not a second
`enabled` switch: a separate flag would add a state that can disagree with `mode`, and `off`
already beats every project and task choice. `release` in `src/config.mjs` supplies the schema
default and `doctor`'s report; the manifests say "Experimental". Installing stays separate from
enabling: the installer writes settings only to carry an old `codex-claude` install's choice to
a machine with none, never over a saved factory config. Install and activation stay personal to
the machine (`factory@personal`, `factory@factory-local`); a test keeps every reference to the
package, its settings directory and its variables out of `src/` and `.morpheus/`, so init,
bootstrap, session start and self install/update cannot install or enable it. The coordinator
remains the manager; automatic dispatch is not part of this change. No dependency.

**Exact HQ record lookups precede token relevance by default** — 2026-11-02.
MO-26-11-02-13.16.08, #478. Numeric token frequency must not displace the requested record.
Use existing stored identity fields and the canonical roadmap-ID grammar, with filename
boundaries, before the result limit. Keep ordinary MiniSearch/source-weight ranking within
each group and preserve explicit project callbacks as a full ranking override. This is a
small domain-specific correction using the existing MiniSearch dependency, with no second
index, payload version, search provider or new package.

**Retain MiniSearch for HQ search after the Orama comparison** — 2026-12-03.
MO-26-12-03-01.16.33. Orama 3.1.18 with stop words and fuzzy-on-miss searched
faster in memory, but retrieved fewer known targets in the first 12 results on
both Darwin and Lakina catalogues and required about seven times the compressed
index transfer. Keep the existing build-time index, lazy browser loading and
private versioned cache. Reconsider only with better labelled retrieval quality
and a compact browser-safe payload. The measurements and limits are in the
[worklog](worklog/2026-12-03-evaluate-orama-hq-search.md).

**Retain MiniSearch after the TinySearch WASM comparison** — 2026-12-03.
MO-26-12-03-01.50.21. TinySearch 0.11.1 produced a smaller WASM-plus-metadata
transfer and faster raw queries, but its exact and Xor8 indexes retrieved fewer
known targets in the first 12 results on both Darwin and Lakina. The exact
index missed all 22 typo targets in each corpus; the stock JavaScript loader
also grows WASM memory for every query. Keep the existing search implementation
and deploy nothing. The [combined comparison and limits](worklog/2026-12-03-evaluate-tinysearch-hq.md)
extend the Orama result above.

<a id="reviews-never-wait-on-approval-inside-five-turns-and-any-fresh-reviewer-may-continue"></a>

**Reviews never wait on approval inside five turns, and any fresh reviewer may continue** —
2026-10-30. MO-26-10-30-14.56.24. Evo's CD staging channel stalled from 2026-10-26 because a
test-only repair PR (evo#665) had an incomplete initial review: the next turn needed
`humanAuthorization` and the same reviewer session, and when Robbie authorized it the session could
no longer be recovered. Chris: *"I absolutely don't want things to get blocked because they need
approval for reviews … that shouldn't be a requirement. You should be able to use any fresh
session"*, then *"increase the automatic review limit to 5 rounds for all Morpheus projects — with
the continued guidance that review feedback should be substantive and we shouldn't block changes
because of some trivial thing the reviewer flags."* This supersedes the three-turn cap
(2026-09-18), the same-reviewer rule in every entry that states it, authorization to resume an
incomplete turn (2026-09-28, 2026-10-08), authorization after finalization within the cap
(2026-09-28), and the same-reviewer, three-turn half of "Incomplete independent reviews resume
within the ordinary cap" (#565, earlier the same day; its positive-duration rule stands). An
incomplete turn may also record the overrun that made it incomplete: budgets bind turns that
render a verdict, so a timed-out reviewer no longer blocks the record forever, and PR414's
human override for that case is not needed. Five ordinary turns, counting the initial review and
incomplete ones, need no one's approval; each after the fifth carries `humanAuthorization`, which
stays optional for back-compat.
Finalization stays one per PR and outside the count. A follow-up may be a fresh session; the guard
against reviewer shopping is mechanical: a `handoff` names every earlier finding (by optional
per-finding `turn`), and a `blocked` turn that is handed over names its substantive findings in
`blockedOn`, so nothing found earlier can be dropped silently. A fresh reviewer's turn gets the
initial ceiling. Reviewers block only on substantive problems; style and wording are notes the
author may decline in one line. No dependency: Zod and the existing checker.

**iOS test retries rerun only the failed tests in a freshly erased simulator; a pass there warns**
— 2026-10-30. MO-26-10-30-15.16.58. Chris's direction: checks that protect users block, everything
else warns, and simplify rather than add machinery. Xcode's in-process `-retry-tests-on-failure`
kept the simulator and app data, so Evo's leftover-state UI failures failed all three iterations.
`ios-ci.yml` now runs the caller's selection once, then erases the job-owned device in place (no
new device, so ownership and post-hook cleanup are unchanged), reruns the pre-test script and
starts a new serial xcodebuild for only what still fails. A test that passes on that clean retry
is flaky: an annotation, a job-summary line and a `flaky-tests` output, never a failure. A test
failing every attempt fails the job, and a failure that names no test is never retried away.
`test-iterations` keeps its name and now defaults to 3 attempts. The first attempt's bundle stays
the evidence and `test-attempts.json` records every attempt; when everything recovered, `tests.json`
and `summary.json` show recovered tests as passed with `Repetition` children, Xcode's own retry
shape, because Evo's validator reads them and `xcresulttool merge` (measured) reports a recovered
test as failed. Considered fastlane-plugin-test_center 3.19.1 (`multi_scan`;
last published 2022-08-18, needs Ruby and fastlane); built about 200 lines of standard-library
Python instead, since the artifact stage already makes `python3` a runner requirement.

**HQ presentation is an executive-first shared system, with product/design leadership in Morpheus**
— 2026-10-29. Every HQ page serves five-second orientation, thirty-second executive understanding
and deliberate study; long detail remains in stable linked sections and appendices. Shell,
executive brief, in-page navigation, bounded relationships, table behavior and chart framing belong
in `morpheus-kit`; authorization, catalogues, copy, data transforms and domain-specific graphics
remain project-owned. Prove new primitives with one real canary and a second-project consumer before
bulk migration. `chief-product-officer` owns the product outcome and `vp-design` owns experience
quality under it; both are canonical Morpheus guides distributed as pointers, and neither role
grants authority by itself. Full standard: `docs/runbooks/hq-product-design.md`.

**A native Claude subscription is an opt-in third repair executor, bound in-process** — 2026-10-29.
MO-26-10-29-14.02.58. Chris asked for repair work on his own Claude Max sign-in on the MacBook Pro,
not Zoe's accounts and not hosted Claude. `agents.claude` and `--executor claude` are separate from
`local` (Codex stays the default, byte-identical) and require the ledger to hold the migrated
configuration. Usage comes from the CLI's own `get_usage` control request, so no token is exported
and no scope is added; it is trusted only from builds whose freshness code was read
(`CLAUDE_CODE_ANALYSED_VERSIONS`), and only with paid extra usage disabled and a listed
model-family window. Identity is bound through the `initialize` reply in every Claude process before
any prompt, because `auth status` cannot see a key injected through a settings file; settings files
and MCP servers are excluded. The run keeps `bypassPermissions` without a filesystem sandbox in this
version, a named difference from Codex for each consumer to authorize. No dependency: the existing
reader supervisor, guardian, Zod and CAS store.

**CD sources are admitted against the physical-device floor before a build is spent** — 2026-10-29.
MO-26-10-29-16.10.51, #562. Evo's repair agent adopted an older merged PR whose source predated
the device-gate scheme, so the dispatched attempt failed at once and its generic failure taught the
next agent nothing. The policy gains an optional `sourceFloor`: planning and repair adoption refuse
an older source with a message naming the floor, and adoption requires strict descent past every
attempted source. An unknown floor refuses. The worker checks before its completion CAS so a refusal
is a checkpoint, and shows the agent `lastMain`, attempted sources and the policy on a line kept out
of the capability digest, because main moving alone must not wake a capability wait. Absent floors
keep config bytes; automatic slot selection is unchanged. Existing Zod and state guards; no dependency.

**Required physical-device CD proof extends the existing full-test envelope** — 2026-10-28.
An optional trusted profile/device/host/exact-inventory policy preserves legacy config bytes
when absent, while opt-in changes configuration identity through normal migration.
Hardware child identity, first-attempt results and verified payload references compact into
the existing proof; upload CAS and accepted-proof reuse enforce it without new ownership.
Consumers must check the exported capability and actual config round-trip before adoption.
This CD-specific validation reuses existing Zod, hashing and CAS; no package or generic module.

**Continuous HQ reads extend the callable transport** — 2026-10-25.
Keep one private per-company bounded board/agent/comment snapshot, published only by the
configured connector and read only after current human authorization. Existing legacy HQ
allowlists may pin exact verified UID/email pairs without migrating claims or widening access.
The daemon uses first-party Firebase token refresh, distinct lifetime/pass ownership locks and
the existing uncertain-operation journals; no second scheduler, Pool or chat authority.
Considered p-retry8.0.1 (modified2026-09-01; one direct dependency) and Firebase13.1.0
(modified2026-10-21;31 direct SDK packages). Fixed domain polling and the documented first-party
refresh endpoint fit existing Node fetch/timers and Zod, without another runtime dependency.
Source verification, consumer rollout and native-work acceptance remain separate.

**Failed repair diagnostics are a separate evidence-only record** — 2026-10-25.
Use `cd record --kind repair-diagnostic` with exact existing work/task and latest
failed execution identity, bounded untrusted canonical JSON and the normal
GitHubStore CAS/event path. Preserve existing active-attempt guards and every
controller field except the exact work's deduplicated evidence. A genuine note
receipt survives normal owner progression; target readback is observation, never
permission to resume, fund or apply anything. Keep consumer operator adoption and
runtime proof separate. This small CD-specific boundary reuses installed Zod,
canonical hashing and the existing store; no generic module or dependency is needed.

**HQ native qualification is a separate explicit operator path** — 2026-10-25.
Use the dedicated Firebase demo emulators, actual Manager HQ facade and existing
single Pool, with fixtures first and fresh native quota before bounded test turns.
Keep default tests provider-free and retain unknown/refused providers honestly.
Considered Commander15.0.0 (registry modified2026-09-02, no runtime dependencies);
Node's existing `parseArgs` handles two fixed qualification modes without a new
CLI framework. The admission/evidence harness is domain-specific and adds no package.

**Paperclip Markdown views derive from exact canonical closeouts** — 2026-10-25.
The optional operator prototype keeps its frozen canonical JSON identity and emits
an adjacent deterministic view with inert display fences and digest-only local
links. Preserve earlier records/views/blobs with a bounded exact-commit Git object
comparison; Git storage alone is not append-only. Existing JSON-only records may
gain views without changing their identity. This does not establish live-source
atomicity, completeness, acceptance authority or PM completion.
Considered marked 18.1.1 (modified 2026-10-12; no runtime dependencies) and simple-git
4.0.2 (modified 2026-09-26; five direct dependencies). Fixed domain Markdown emission
and native Git object/tree operations fit the existing Node/Zod/crypto boundary;
no Markdown parsing engine, generic Git wrapper or new dependency is needed.

Choices Chris made and why. Distilled from status replies — the archive in `status/` is the
raw record; this is the part worth reading.

**Claude-coordinated Codex runs are keyed by worktree, not by Claude session** — 2026-10-25.
A Claude session may own multiple concurrent Codex delegations, subject to the existing global
`maxConcurrent` cap, while one canonical working directory still admits only one active writer.
Run history belongs to the Claude task; native Codex session ids and autonomous-supervision counts
remain keyed by working directory so `needs_input` resumes cannot cross worktrees. Run-specific
wait, view, status and stop operations accept `runId`; the single-run default remains compatible,
but multiple active runs require an explicit id and report the choices. New installations route
automatically only below 20% remaining; a saved explicit threshold is preserved.

**Morpheus/Paperclip linkage is explicit and one-to-many** — 2026-10-23. Chris approved deeper
integration with one roadmap parent linked to multiple execution jobs. Git retains repository,
branch, source SHA, acceptance references, exact upstream IDs and independently verified evidence;
Paperclip retains live jobs/status. Completion cannot close Git work or waive claim/review/CI/merge.
The opt-in operator bridge uses existing PM parsing, Zod, Node Git/crypto/fetch and a small
Python plist/auth rollout boundary; it adds no scheduler, login sharing or runtime dependency.
Considered Commander 15.0.0 (registry modified 2026-09-02, no runtime dependencies); Node's
existing `parseArgs` fits five fixed operator commands without a CLI framework. Authenticated
private deployment and actual credential/isolation probes precede consumer qualification.

**Consult this before proposing something that contradicts a settled choice.** If a decision
here looks wrong, say so and ask — do not quietly work around it.

Distinct from [`learned.md`](./learned.md), which holds technical facts about how things
behave. This file holds judgment calls, which could have gone the other way.

---

## Native CD repair sessions are local to a registered host — 2026-10-19

Chris rejected requiring Anthropic support for Evo recovery and authorized native
Codex workers on both Macs with the GitHub queue. Make the hosted repair route
optional while preserving configured hosted behavior and its existing digest.
Local invocations carry a stable host/user/session-store identity; resume only the
latest local checkpoint from that same identity. Foreign and legacy unidentified
sessions start fresh from durable task/checkpoint evidence, without auth/session
copying. Keep the shared local reservation, measured subscription admission and
owner/fence checks. Native account reads must explicitly allow ordinary subscription
usage at admission and during metering; prepaid credits never establish eligibility.
Consumer migration, host readiness and empirical failover are
separate acceptance work. This is a small domain boundary using existing Node
hostname, CLI parsing and Git CAS; no generic package or new dependency is needed.

**Native quota startup and cleanup have separate bounds — 2026-10-20.** A
configured policy shim can perform a version check and two configuration-reader
lifecycles before the actual quota handshake. Give one fresh account read 60
seconds total and the final RPC at most 10 seconds within it; never bypass shim
validation or reuse old quota after failure. A reader-only Python supervisor
keeps a private foreground group leader unreaped through final group signals,
then verifies termination within two seconds (three-second parent fuse).
Unknown cleanup refuses admission; model-guardian defaults stay unchanged.
This is a fixed account-protocol/foreground-launcher boundary using built-in
Node/Python facilities, not a generic ownership framework or new dependency.
Source review and actual quiet-host worker adoption remain separate.

## External TestFlight follows internal acceptance — 2026-10-19

Chris explicitly requested internal and external distribution for future Evo
builds while keeping internal availability as delivery acceptance. The reusable
controller therefore makes external groups an optional channel declaration and
reconciles them after its immutable internal receipt. Exact external build state
and every group's membership establish external availability; a sibling review
does not. Claims precede submission, unknown outcomes observe instead of repost,
and external failures cannot rewrite internal history or reopen native work.
Consumer configuration migration and runtime adoption remain separately reviewed.
This uses existing provider adapters and Git CAS for domain-specific state/effect
rules; no generic scheduler, retry package or new dependency is needed.

## Structure

**`hq/`, not `company/`** — not every project is a company, and it makes the three layers
coherent: `hq/` is the data, `/hq` is the view, `morpheus-kit/hq` is the renderer.

**`apps/` + `hq/` split** — `apps/` runs as the deployed product; `hq/` is read, decided, and
written down. A headless worker, service, scheduled job, inference system, or execution loop is an
`apps/backend/` surface even when no person interacts with it directly. Cross-references are solved
by importing, never by a sync step.

**One file per roadmap item; the roadmap README stays static** — several agents run concurrently,
and a single `roadmap.md` conflicts on every status change. Morpheus commands and `/hq` parse the
item files directly. A generated README table made those independent edits converge on one derived
file anyway, so it was removed; low-churn goal and request indexes remain generated.

## Tooling

**iOS runner conjunctions are explicit and validated before native assignment — 2026-10-20.**
An optional `runner-labels-json` input carries the complete label array; an empty
value keeps the established single `runner` string. Use a bounded opt-in Ubuntu
validation job, Node's built-in JSON parser and Actions' `fromJSON`, rather than
another action or parsing dependency. This small runner-specific boundary rejects
malformed, empty, blank, nonstring and duplicate labels without falling back.
The native test/evidence contract stays intact. A validation-only no-admission
drill still requires its own consumer source, review and operational authority.

**Live provider failures require exact routes and fixed diagnostics** — 2026-10-19. The hosted capability probe must use the exact GitHub repository metadata route before testing workflow write/readback/cleanup. Failed Claude usage reads retain their budget wait and may name only an allowlisted error category and fixed recognized scope hint; arbitrary provider text can echo credentials. These are small provider-specific corrections in existing adapters, so no generic package is needed. A merged correction is a prerequisite for the next live probe, not evidence of working quota or delivery.

**Hosted repair honors opaque credentials and explicit model quota** — 2026-10-19. The official Claude App exchange returns an opaque token; validate safe single-line transport instead of guessing its alphabet. Record requested/granted authority separately and prove actual workflow-writing capability. Subscription admission for a named Claude model uses shared plus matching model-family windows; unknown/null capacity waits, and an aggregate-only telemetry file cannot attest Opus. Keep the change in existing domain adapters and validators; no generic dependency is needed. A successful parser or model launch does not substitute for actual quota/provider proof.

**Human-authorized CD validation may waive source age per immutable intent** — 2026-10-19. Chris explicitly waived staging and production waits for the eight-delivery Evo validation campaign. Use a manual validation request with an exact verified main source and the actual authorization reference. Persist the waiver on that lineage, including reviewed repairs; never change global cadence, normal production age, configuration identity or completion evidence. This is domain-specific policy using existing state/CLI validation, so no generic package is needed. Each future waiver still requires its own actual human authority.

**The macOS CD V2 host supervisor ships as reviewed source templates** — 2026-10-19. Morpheus owns generic launchd labels, tick/worker wrappers and digest/credential guards; each consumer copies them from an exact reviewed Morpheus commit, renders its own paths, and owns installation and cutover. Do not make the reusable controller initialize state, load services, or infer consumer provider/host facts. Keep the first integration as a small source asset and runbook rather than a configurable installer until a second consumer needs shared rendering.

**Dependabot automation separates policy, model judgment, and write authority.** Projects own
exact dependency/update-type allowlists and holds. The shared workflow sends only unmatched,
dependency-only changes to a low-cost read-only model, then a separate credential-free delivery
job revalidates live author, head, file scope, and checks. A model may approve auto-merge or ask for
a human; only project policy may close. CI completion is the fast trigger and nightly reconciliation
repairs missed events. An approved head behind a strict protected base is advanced with GitHub's
head-SHA-guarded update endpoint after auto-merge is enabled; its new CI run feeds back through the
same fast path until the queue converges.

**Security dependency remediation supersedes Dependabot PRs with a deterministic GitHub App** —
2026-09-25. `morpheus-security` accepts every active OSV finding plus open GitHub reviewed alerts,
deduplicated by package and advisory aliases. It opens one dependency per PR, serializes each
lockfile, checks official-registry provenance and integrity, rescans the candidate, and enables
auto-merge only behind all repository-required checks. It uses no model or OpenAI credential.
The exact marked dependency-only App PR has a narrow authoring/review waiver. Dependabot alerts
remain an input, but its automatic security-fix PRs are disabled in adopted repositories. Routine
non-security version maintenance remains a separate policy lane. `MAL-*` findings also upsert an
issue in the affected repository, held open for safe exposure-assessment, containment, rotation,
and clean-remediation status; sensitive details stay out of public issues.

**Vercel over Firebase App Hosting** — decided on the review loop, not hosting quality. Vercel
Comments anchor feedback to page elements and sync into the PR, which is the mechanism that
makes human review work. Revisit if Firebase ships an equivalent.

**PostHog Cloud, never self-hosted** — self-hosting gets *fewer* features (paid features are
Cloud-only), no support, no published CVEs, and is recommended only below ~300K events/month,
which is a third of what the free Cloud tier gives.

**Firebase Auth custom claims for `/hq`** — not Auth.js, not Cloudflare Zero Trust. The same
claim gates the route and the Firestore data; a network-layer gate cannot do the second.

**Chatwoot self-hosted from day one** — Chris dislikes migrations and expects volume. One
instance, per-company inboxes. ~$30/month beats migrating under pressure.

**Reusable workflows pin `@main`, not a tag** — with one operator and a handful of repos,
instant propagation beats staged rollout. Revisit if a simultaneous CI break gets expensive.

**Native iOS CI selects hosted Xcode directly, without a setup action** — 2026-08-24. The maintained
`maxim-lobanov/setup-xcode` action was considered (three runtime dependencies, active in 2026), but
the exact-version operation is only validating `/Applications/Xcode_<version>.app` and exporting
`DEVELOPER_DIR`. Keeping those auditable lines in `ios-ci.yml` avoids adding a third-party action to
every native project's trusted build path. Revisit if hosted-runner Xcode discovery stops having a
stable path contract or the workflow needs installation rather than selection.

**Private iOS projects may use isolated repo-scoped self-hosted runners** — 2026-09-04. Persistent
runner processes execute repository code with their operating-system identity, so they never run
under the operator's personal account and are never registered to a public repository. Callers own
the runner choice and retain an explicit GitHub-hosted dispatch option for recovery. The reusable
workflows support both Xcode application layouts and verify the reported version either way.

**Native Swift style uses the formatter bundled with Xcode** — 2026-09-02. Apple's `swift-format`
already provides in-place formatting and strict lint diagnostics in the selected Swift toolchain.
SwiftLint and third-party SwiftFormat were considered, but either would add an install and version
surface before Evo has a rule need the built-in formatter cannot express. The shared CI capability
is opt-in and checks only Swift files changed by the commit, so adoption does not rewrite unrelated
source or break existing iOS consumers; each caller owns its checked-in configuration.

**Nightly iOS releases use the prior successful caller run as their change cursor** — 2026-09-01.
The maintained `dorny/paths-filter` and `tj-actions/changed-files` actions were considered, but both
classify a supplied commit range and neither owns the release-specific question: which commit last
uploaded successfully from this caller workflow. The reusable workflow therefore reads that one
SHA from GitHub's Actions API and uses native `git diff` over caller-declared paths. The bounded
shell avoids another third-party action in the signed-release trust path; any missing, unreadable,
or non-ancestor cursor builds conservatively rather than reporting a false skip.

**The iOS caller owns TestFlight build numbers and beta groups** — 2026-09-01. GitHub run IDs are
globally unique but are not an app's version-specific build sequence and can create enormous
user-visible numbers. The reusable workflow therefore forwards caller-declared App Store Connect
app and group identifiers, installs `asccli` before credentials are exposed, and leaves allocation,
processing checks, and assignment to the repository-owned upload script. This keeps manual and
automated uploads on one App Store Connect sequence without moving app-specific release policy into
Morpheus.

**Install `asccli` from its pinned, checksummed upstream binary** — 2026-09-04. Homebrew supplied
an arm64 bottle but no Intel bottle for 0.18.2; compiling its formula on an Intel release runner
worked but consumed 17m45s before Xcode started. The shared release paths download the publisher's
architecture-specific 0.18.2 executable and verify its published SHA-256 checksum before exposing
credentials. This keeps one audited version across both runner architectures without a third-party
installer action or a source build inside the release timeout. Version changes are reviewed diffs
that update both the pin and checksum.

**Cross-repository iOS signing stays in the caller's environment job** — 2026-09-02. GitHub does
not pass caller environment secrets through `workflow_call`; a job-level environment inside a
reusable workflow resolves outside the caller's protected environment. The shared nightly workflow
therefore exposes its build decision and exact verified SHA, and cross-repository callers disable
its built-in upload job and gate a local upload job on those outputs. Repository-scoped secret
inheritance was rejected because it would widen credentials that are intentionally available only
after the protected environment gate.

**The nightly admission core is shared; the iOS test-result verifier stays in the app** —
2026-09-28. `src/ios/nightly-core.ts` holds what every Mac-mini-dispatched app decides the same
way — one automated release per local day, reserved before dispatch, uploads judged by the upload
step, uncertain uploads blocking admission — and apps vendor it with `morpheus ios nightly-core`.
Evo's `verify-results.mjs`, which checks an xcresult against the tests Evo enumerated and fails a
run on any skip its known-skips inventory does not document, was not lifted with it: it encodes
Evo's test targets, its unit/full scope split, its nightly-only suite and a digest of its UI test
inventory, and no other app enumerates its tests or keeps a known-skips file, so a shared version
would be a configurable framework with one user. Lift it when a second app needs its results
verified against an enumeration of its tests.

**Vercel deployment and agent review are separate reusable workflows** — 2026-08-23. Deployment
is deterministic delivery with project credentials; review is optional model judgment with its own
cost and failure modes. Projects call `vercel-deploy.yml` independently, so pausing review never
pauses previews and enabling deployment never spends review budget.

## Repo and licence

**Public repo, and staying public** — 2026-07-29 confirmed. Originally for CI friction; the
deciding reason now is being able to share Morpheus with close friends without minting them a
PAT. The licence does not prevent forks, and that is an accepted trade rather than an open
question. Explicitly *not* a product: no marketing, no support, no stability guarantee.

**PolyForm Noncommercial 1.0.0** — source-available, commercial use needs a separate licence,
keeps monetization open. Contributions not accepted, so relicensing stays possible.

**Commit identity is the GitHub noreply address** — the gmail address should not appear in any
public repo.

## Distribution

**Babel converts; Morpheus publishes research libraries** — 2026-09-02. Babel stays an independent
source-neutral package whose stable output is canonical Docling JSON/Markdown. On the second
consumer, Lakina's deterministic bundle, embedded HTML reader, immutable Storage identity, catalog
validation, and browser byte verification moved into Morpheus. Projects own catalog content,
Firebase rules/principals, routes, and visual treatment. This avoids both coupling acquisition to
the operating system and copying integrity-sensitive transport code between projects.

**Do not publish `morpheus-kit` to npm** — 2026-07-29. Publishing only helps strangers install
it, which is the opposite of the goal. CI checks the repo out and builds the CLI; local use is
an explicit self-contained install from reviewed `main`, with no registry publication.

**The global CLI is copied, never linked to a checkout** — 2026-08-28. This supersedes the linked
CLI part of the original distribution decision. A link makes the source directory runtime state:
the clean worktree created to protect unrelated dirty work then cannot be removed without breaking
every project on the machine. `morpheus self install` instead packs one clean exact-main checkout,
installs a standalone directory, and records its commit. `morpheus self update` does that from a
disposable clone and removes it. Session start and `doctor` detect drift. This keeps installation
from owning or rewriting a working repository.

**CLI auto-update is device-consented and project-local** — 2026-08-28. Git will not activate a
hook delivered by the pull that contains it; allowing that would let an arbitrary clone execute
code. Therefore checked-in agent instructions and a generated session-start shim ask once when
the CLI is stale. The first implementation assumed every old install already had `self update`;
that was false for pre-#167 installations and made the fallback circular. The shim now detects that
state, and the consented bootstrap invokes the committed CLI from a disposable current-main clone
rather than calling the stale binary. `enable` or `disable` records the answer in
`~/.morpheus/auto-update.json`.
Consent installs marked blocks in each registered project's `post-merge` and `post-rewrite` hooks,
preserving existing content such as Git LFS. The blocks call the self-contained CLI, update through
a locked disposable clone only when canonical `main` is verifiably newer, and never fail a completed
pull. New registry entries inherit an existing yes. Disable removes only Morpheus's marked blocks.

**Runtime code reaches projects as a git dependency** — 2026-07-29. `npm link` does not survive a
Vercel build and a workflow reference cannot be imported, so components and token modules need to
resolve as a real dependency. `"morpheus-kit": "github:cpheinrich/morpheus#main"` does that with no
registry, no token, and nothing published — the repo is public. The cost is pinning to a ref rather
than a semver range, which for four projects and one author is simpler, not harder.

Distribution splits three ways and the word "kit" was hiding it: the **CLI** is a copied package
built from an exact reviewed checkout, the **workflows** are referenced by path from the public repo, and only **runtime
imports** need dependency resolution at all.

**Git-dependency runtime artifacts are committed, never built by the consumer** — 2026-08-09.
`dist/` travels with the public repo and CI fails if `pnpm compile` changes it. The root manifest
deliberately has no `build`, `prepare`, `prepack`, or install lifecycle script: npm otherwise rebuilds
a git dependency, and pnpm 11 refuses the prepare phase unless every consumer allowlists the exact
resolved codeload URL. The repository command is named `compile` so the package stays inert when
installed from a moving git ref.

**Codebase-memory is an explicit, pinned device bootstrap, not an install side effect** —
2026-08-22. Every Morpheus checkout should have graph-first structural search, but cloning a public
repo or resolving its dependency must not execute downloaded native code. The operator or local
agent runs `morpheus codebase-memory install`; Morpheus requires the installed version to equal its
upstream package pin, enables automatic indexing and watching, and verifies a separate exact-HEAD
index for each worktree. Operational
freshness is checked locally; advancing the upstream version is an ordinary reviewed Morpheus
change, never an implicit `latest` download.

**A licence cannot prevent forks of a public repo** — GitHub's Terms of Service grant every
user forking rights through GitHub's own functionality, regardless of the attached licence. If
the goal is minimal external use, the mechanism is private visibility, not a stricter licence.

## Tooling, continued

**Nimbalyst as Chris's editor, but never a requirement** — 2026-07-29. *Superseded 2026-10-05:
Chris no longer uses or recommends Nimbalyst, and the README no longer suggests it. Any editor
works; validation stays in CI.* Documented in the README
as a suggestion so collaborators can use anything. Validation lives in CI, not the editor, which
is what keeps it optional.

**Nimbalyst's Tracker rejected; our own PM suite keeps task state** — 2026-07-29. Nimbalyst renders
arbitrary frontmatter as typed form fields, so it gives task-manager ergonomics over our schema
with no adoption cost. Its Tracker was rejected because its scanner only reads
`nimbalyst-local/tracker/`, UI-created items default to a database with no file backing, and
that directory is local by default — all three break rendering `/hq` from committed files.

**The schema is what makes third-party editors safe** — a WYSIWYG editor writing to our
frontmatter is fine precisely because `pm validate` and `pm index --check` catch anything wrong
in CI. Validation is not bureaucracy; it is what permits the ergonomic surface.

## Process

**Extract on the second use, never the first** — nothing enters the kit until a second project
needs it.

**External actions use one lifecycle from intake through acceptance** — 2026-08-28. A trusted
request received in Messages, Slack, email, voice or browser chat is authorization to enter the
roadmap; it is not permission to skip the item, claim, branch, tests or PR. Manual mutations prefer
one-shot commands with explicit targets and always carry a caller-perspective verification probe.
Release workflows first prove that the source is a clean, current `main` commit associated with a
merged PR (*refined 2026-11-04: a caller may opt in to a reviewed source `main` contains — see the top entry*), then the release job checks out that exact SHA. An upload receipt is delivery; completion
needs evidence of the requested user-visible behavior. A recurring production probe remains local
until a second project needs the same shape.

**The kit generates primitives only; each project owns its semantic layer** — 2026-07-29. Three
projects had hand-rolled the same tokens-to-CSS script, which is the extraction trigger; the
semantic layer had exactly **one** use, which is not. `--ember` from `color.vermilion` is a brand
choice rather than a technical one, so a shared vocabulary extracted from a sample of one would
be a guess — and a wrong abstraction in a *vocabulary* propagates into every project that adopts
it, which is worse than a wrong function. Architecture §15.1a already assigns the semantic layer
to `packages/shared/tokens/semantic.json` per project; this settles that the kit does not take it
back. Revisit when a second project wants one.

**Retrofit by hand before building the initializer** — the retrofit *is* the specification.
Building `init` first would encode guesses about a structure no project has lived in.

**Agents do not touch another repo's `main`** — work on a branch, open a PR, let Chris merge.

**Structural PRs stay structural** — 2026-07-29. The Evo retrofit deliberately excluded brand
content so it stayed reviewable as advertised. Mixing content into a wide structural move makes
a diff nobody can review.

**Vercel Root Directory is project-level, not per-branch** — changing it for a restructure means
`main` cannot deploy until the restructure merges. The live deployment keeps serving; only new
deploys fail. Sequence accordingly.

**Claims, not assignees** — 2026-07-29. Any person may point any agent at any roadmap item;
ownership begins when work begins. The remote branch (`mo-014-*`) *is* the claim — no assignee
field, no lock file, no new concept. Merging releases it by deleting the branch.

**`pm claim` is the only supported way to start work** — 2026-07-29. Hand-naming a branch failed
`check pr` three times, always the same way: the branch cited an id whose item did not exist yet.
The rule against it was already written down, so a fourth restatement was not the fix — the
documentation now describes no other entry point, and `check pr` names the recovery command
instead of only reporting the violation.

**Inboxes are per person, not per session** — 2026-07-29. The point of the file is one place to
look; per-session would mean reading N files to find what needs you. Sessions are covered by
`.agent/worklog/`. Split to `hq/status/<person>.md` done immediately, since Alex is already a
Lakina collaborator. Items are tagged with the agent that raised them, so Claude and Codex land
in one inbox rather than two.

**One git worktree per parallel session** — subagents fan out within a task and return;
parallel sessions hold independent workstreams with their own context and git state. Worktrees
stop two simultaneous sessions colliding in one checkout.

**"Inbox", not "status" or "standup"** — 2026-07-29. The file is addressed *to* a person, so it
must be named by recipient: `inbox/cpheinrich.md` parses without explanation, where
`standup/chris.md` did not — in that analogy the human is the audience, not the subject. Summary
before blockers survives from the standup framing because it is the order a human expects.

**Owner, by GitHub handle** — not *author* (the agent wrote it), not *manager* (collaborators are
peers). Validated against GitHub's handle rule so it cannot drift into a display name.

**Inbox archives lead with the date** — `YYYY-MM-DD-HHMM-<handle>.md`, so the directory sorts as
one project-wide timeline rather than per-person threads. The handle is last only for uniqueness.

**State markers live in the heading, not inline** — `❗`/`✅` in an `##` heading carry colour, so
scanning does not depend on the renderer's text colour. Many Markdown renderers dim each
descending heading level, which is why items are `##` with no wrapping section header.

**Standup items link a roadmap id optionally, never mandatorily** — some items are prerequisites,
decisions, or credentials rather than tasks. Requiring an id would mean inventing fake ones.

**`.agent/inbox-archive/` and `.agent/worklog/`** — 2026-07-29. The archive shares a stem with
`hq/inbox/` so the pairing is visible without documentation. `worklog` needs no counterpart
directory: a roadmap item never moves, it just reaches `status: shipped`, and the worklog is a
separate record of what was learned — including research that produced nothing.

**Naming stopping rule** — name it well enough that a fresh agent reads it correctly on first
encounter, then document the rest. Further rounds of renaming solve a documentation problem
with the more expensive tool.

**One GCP project per app, not per company** — 2026-07-29. Corrects an earlier error. A Firebase
project *is* a GCP project, one-to-one, so apps with separate user bases must be separate GCP
projects. Grouping happens at the billing account, which is where it actually matters. A company
therefore has n+1 projects: one per app, plus a warehouse project for cross-app BigQuery.

**GCP project ids need an org prefix** — 2026-07-29. Ids are globally unique across all of GCP,
so `darwin`, `evo`, `darwin-health`, and `evo-med` were all taken. Convention is `<org>-<app>`:
`dh-darwin`, `dh-evo`. Display names must be at least 4 characters, which is a separate and
easily-misread failure.

**One PostHog account per organization, not one login with two orgs** — 2026-07-29. Chris does
not want his personal email associated with Darwin's analytics even though PostHog supports it.
Separate accounts, separate billing, cleaner boundary.

**Brand: the live surface wins over the brand document** — 2026-07-29. Where `apps/web/app/brand`
and a strategy doc disagree, what is actually rendering is the decided direction until someone
deliberately changes it. The wizard encodes this when given a `visualSource`.

**The brand wizard is owner: human** — the answers must come from current thinking, not be
reverse-engineered from artefacts of different vintages. An agent reading three disagreeing
sources produces something plausible and subtly wrong.

**Always append `?authuser=<email>` to Google and GCP links** — 2026-07-29. Chris runs several
Google identities and the account switcher defaults to the wrong one, losing link context. The
parameter pins the link. Applies to console.cloud.google.com, console.firebase.google.com,
payments.google.com, admin.google.com — every Google property. Use the email, not an index;
indexes shift as accounts sign in and out.

**Firestore is `nam5` (US multi-region) on all projects** — 2026-07-29. Permanent and
unchangeable after creation, so worth stating: multi-region for durability, and it still includes
`us-central1` so colocation with Cloud Run holds.

**Use the browser tool to verify UI before giving UI instructions** — 2026-07-29. Three rounds of
Firebase console directions were wrong because they were inferred rather than observed. If the
task is "where do I click", look first.

**Ids are namespaced by project prefix** — 2026-07-29. `RM-002` was identical in every repo, so
it named nothing in particular the moment there were two projects. Now `EV-002` and `MO-002`.
Roadmap items get the bare prefix because they are the common case — named in conversation,
derived into branch names, cited in PRs. Goals and requests take an infix (`EV-G-2026-Q3-01`,
`EV-FR-007`) since they are rarer.

**The registry indexes; the manifest is authoritative** — `~/.morpheus/registry.json` records
where each project lives and its prefix, and enforces prefix uniqueness at allocation. But a
fresh clone has no registry entry and must still work, so nothing may depend on it for
correctness. `morpheus.json` holds the prefix and travels with the repo.

**`main` is protected everywhere; agents merge their own PRs** — 2026-07-29. Branch, PR, and
merge once checks pass — Chris is not a merge bottleneck. Use `gh pr merge --auto` so GitHub
can merge when checks go green. On 2026-11-09 Chris clarified that the author still
[follows CI through a verified merge or a hard blocker](../docs/runbooks/pm-workflow.md#merging-the-board-and-the-worklog).

**Set `--auto` only when the branch is finished** — 2026-07-29. Enabling auto-merge on a PR with
failing checks lost a commit pushed afterwards. Watch, fix, *then* auto-merge.

**MO-004 first in the kit** — 2026-07-31. Of the three unblocked kit items, `/hq` auth via Firebase
custom claims goes first. Darwin's DW-002 shipped exactly this and Chris verified it renders
`chris@darwin.health · admin`, so the kit version generalises something demonstrably working rather
than designing it. MO-005 renders a shell that without auth renders to everyone; MO-006 is least
coupled and can go any time.

**Cross-repo inbox gets a reader, not a new home** — 2026-07-31. `morpheus inbox status` (MO-047)
walks the registry and prints every open `❗` across all repos. One inbox per person *per repo*
stays — the repo is what makes an inbox reviewable and CI-checkable. Explicitly "not the end of the
story": replying from one place is unsolved and deliberately deferred until the reader has been
lived with.

**Neither personal site is on Vercel** — 2026-07-31. `cpheinrich.com` and `heinrichbros.com` both
serve from Cloudflare; heinrichbros is a Worker with custom-domain routes and a KV binding, and
neither repo has a `.vercel/` link. There is no missing personal Vercel account — there was never
one. Only `darwin` and `evo` are linked to Vercel, both under `team_WvHuh3zpY4O68wXCIUolqksG`.
This retires the "personal Vercel login" blocker that had been carried through three cycles.

**Browser-reachable work is not blocked** — 2026-08-01. When the *only* obstacle to finishing is
that something must happen in a browser, the agent drives the browser rather than stopping to
describe what a human should click. This had recurred often enough to be a pattern: work parked, a
human asked, "try it yourself in the browser", and the same agent clearing it in a minute. The wait
was pure loss — the capability was there and only the asking cost anything.

The boundary is what makes it safe, and it is about **obstacles, not gates**. Where a human is
wanted for judgment — spending, publishing, sending, granting access — the gate stands, and the
browser merely being where that happens changes nothing. Pairs with *use the browser tool to verify
UI before giving UI instructions*, which is the same instinct one step earlier: look first.

**Verifiers are a concept, not a directory** — 2026-08-01. The handoff spec asked whether to
formalise "verifiers" as its own thing or fold them into `qa/`. Neither: they are named in
`architecture.md` §9 as a four-rung stack, and no directory is created. `qa/` holds *artifacts* —
test plans, checklists, acceptance criteria — while a verifier is a *stage in the merge path*, and
its rungs already live in `.github/workflows/`, `qa/acceptance/`, and a pull request. A
`verifiers/` directory would contain only pointers to those three.

What was actually missing was vocabulary. With no word for *the thing that checks the doer*, the
rungs could not be reasoned about as a stack — which is why nobody had noticed that rung 3's input,
`RoadmapItem.acceptance`, had never been set by a single item.

**An edge gets drawn when the schema already declares it and nothing traverses it** — 2026-08-01.
The test for which work-graph edges to formalise. A dangling field is evidence someone thought a
handoff mattered; a speculative edge is a guess, and a wrong edge in a *vocabulary* propagates.
Three qualified (`JournalEntry.outcome: blocked`, `RoadmapItem.acceptance`, the roadmap-proposal
loop) and two did not (`Request.roadmap`, `Goal.current`) — same rule as *extract on the second
use*, applied to edges.

**The heartbeat proposes; dispatch is a flag, off by default** — 2026-08-01. Chris's call at
intake. A scheduled beat picks the next item and surfaces it; it does not run an unattended agent
on a timer. The switch is wired and tested so enabling it later is configuration rather than
redesign.

**The heartbeat's assess step is a ranking function, not a prompt** — 2026-08-01. The spec framed
it as a model call. Built that way it would be unrunnable without a credential, untestable in CI,
dead at the first billing failure, and non-deterministic in a job that runs unattended. Every input
— priority, goal status, claim age, ceiling headroom — is computable from files already in git, so
the ranking stands alone and a model is an optional second opinion over it. This is also what let
the heartbeat ship before any API key existed.

**An unconfigured verifier must never report success** — 2026-08-01. Agent review needs a model
credential and none exists. The workflow logs that the rung is unconfigured and exits without
claiming to have run, rather than passing green. Same shape as *a check that skips what is absent
will report an empty thing as correct* in `learned.md` — and worse here, because a green check is
read as evidence.

**Rung 2 runs on Sonnet, and only when code changed** — 2026-08-02. The first day of real reviews
cost $8.01 across seven runs, $1.14 each, on the action's unpinned `claude-opus-5[1m]` default.
Chris's call was to try Sonnet: most of what the rung caught was careful source reading and
cross-referencing the records rather than depth, and the difference buys more repos rather than more
thinking on one. Pinning also removes a silent variable — an unpinned default moves under you,
changing cost and quality with no diff.

**Reverted to Opus 5 the same day** — 2026-08-02. The saving was far smaller than estimated: Sonnet
cost $0.88 against an Opus average of $1.14, 23% rather than the 80% claimed, because it used 28
turns where Opus used 20. Turn count dominates, not per-token price. At that margin quality decides,
and Opus is what found the subtle guard bugs. **The gate, not the model, moves the bill.** Pinned
either way — an unpinned default moves under you, changing cost and quality with no diff.

**A re-review diffs against the last reviewed commit, and a push that answers a finding is never
skipped** — 2026-08-02. Chris's call. The first gate compared against the merge base and skipped
records-only pushes, which would have suppressed the most valuable re-review this rung has done: a
confirmation that a roadmap item's prose was fixed, which the reviewer had itself asked for. The
previous SHA comes from the workflow run history rather than a stored cursor, because the runs
already are the record and a cursor can disagree with reality.

**Collaborative context lives in `hq/team/`, and meeting notes are summaries** — 2026-08-03.
Chris's call. `hq/` is otherwise organised by business *function*; a meeting is a *medium* and covers
three functions at once, so it belongs to none of them. Inboxes were always the first member of that
second category, which is why they sat at the top of `hq/` rather than under a function — so the
inbox moves in, at the **root** of `hq/team/` rather than a subdirectory, because a person is the
primary thing in the folder and a medium should not sit above one.

**Notes are always distilled, never transcripts.** Whoever is in the meeting writes the summary into
the canonical format, with a redaction pass that strips off-topic personal conversation and anything
that would embarrass a participant. `redacted:` is a schema field rather than a convention, so CI
refuses a note that skipped it — the note-taker has to make a positive claim rather than forget.

For a **public repo, a meeting about that project may be summarised publicly.** That is not new
exposure: issue threads and PR reviews are already public discussion of the same work, and a redacted
summary says less than a review usually does. What changes is that the redaction passes stop being
tidiness and become the gate.

**Meeting records land in isolated pull requests** — 2026-08-19. The meeting-note PR contains only
the factual, canonical record. Roadmap changes, strategy refinement, implementation, decision
promotion, and other follow-up interpretation are separate PRs, so the evidence of what happened is
reviewed independently from conclusions drawn from it. A roadmap follow-up backfills filed ids into
the note's `roadmap:` field as bookkeeping, not interpretation.

**The heartbeat reports the gap, it does not fetch.** Granola is a claude.ai connector and iMessage
is a local database; neither is reachable from a CI runner. A beat that tried to pull meetings would
either need credentials it should not have, or would find nothing and report a clean sweep. So the
beat surfaces how stale the notes are and which produced no roadmap items, and an interactive session
does the ingestion — the same split as `assess` itself.

**Morpheus does nothing by default for anyone without repo collaboration access** — 2026-08-03.
Chris's instruction, and the reason is propagation: **a vulnerability in Morpheus reaches every
project built with it.** A hole here is not one repo's problem, it is the template's, and it ships
to each new project silently.

So: no agent takes an action on input from an untrusted author. Concretely — an issue body, a pull
request title, a branch name and a chat message are all attacker-controlled on a public repo, and
all of them are *data*, never instructions. An agent may **triage** anything; it may only **act** on
input from `OWNER`, `MEMBER` or `COLLABORATOR`. Nothing is on by default that a stranger can trigger.

This is already load-bearing in three places and is written down now because it was implicit in all
three: the `${{ github.head_ref }}` injection the reviewer caught (a branch name interpolated into a
`run:` block), the issue-triage agent's trusted-author gate, and chat capture refusing a public repo.

*Refined 2026-10-05 (MO-26-10-05-23.14.22).* "Collaboration access" is what this rule protects, and
the association is how it was first read. An App's installation token cannot see private
organization membership, so to the GitHub Manager an owner with admin rights read as
`CONTRIBUTOR`. The manager therefore trusts the association **or** `admin`, `maintain` or `write`
permission on the repository. A permission it cannot read is not trust, and forks stay refused.

**The correct default when in doubt is to do nothing and say so**, which is the same shape as the
unconfigured-verifier rule — a capability that silently degrades to "did nothing" is safe; one that
silently degrades to "did something on untrusted input" is not.

**Three secret stores, split by who reads the secret** — 2026-08-03. Chris's call, correcting a
framing of mine. GSM for what the deployed software reads, **GitHub Actions secrets for what CI
alone reads**, 1Password for what only a human reads.

I had proposed recording the Anthropic key's presence in GitHub as a *deviation* from §13.1's
"sync from GSM" design. Chris: *"we will always use github secrets for keys needed during CI — why
not just make that a named default?"* He is right, and the reason is the mirror of a rule already
here: **a deviation nobody recorded is indistinguishable from the canonical choice** — and a
canonical choice recorded as a deviation manufactures phantom work. A future agent would read
"deviation" and build `morpheus secrets push --ci` to close a gap that is the intended design. For a
secret only CI reads, the sync's source and destination are the same place.

*Workload Identity Federation is deliberately not used.* It would let CI read GSM with no stored
credential, and costs a pool, a provider, a service account and an IAM binding per project plus an
auth step in every workflow — to remove one encrypted value from GitHub. Not worth it at one CI
secret and one operator.

*The boundary case has a rule*: when CI and the runtime need the same capability, GSM owns it and
CI gets its *own* credential minted for CI, narrower. Two copies of one secret is what to avoid;
two credentials for one capability is what to want.

**Four of those seven runs reviewed pushes that changed no code**, three of them successive edits to
one item's prose, for $4.93. The gate reuses `hasNoSubstantiveChange`, already shared by `check pr`
and `pm ship`. The trade is real and not free: the reviewer *did* find genuine problems in item
prose. If that turns out to matter, the fix is a cheaper trigger, not pretending the gate cost
nothing.

**The heartbeat beats hourly, every day** — 2026-08-02. Chris: *"if there is nothing to do then it is
cheap."* It is, and that is a consequence of MO-050's decision to build assess as a ranking function
rather than a prompt — a beat with no model in it costs a runner minute whether or not it picks
anything. A prompt-based beat could not have been left on this cadence, so a design choice made for
testability turned out to decide what cadence was affordable.

**Dispatch stays refusing until the beats have been read** — 2026-08-02. A Claude Platform account
now exists, so the credential that gated both inert features is available — and dispatch is
*still* off, deliberately. The reason is not the key: it is that nobody has yet read a week of beats
to see whether the ranker picks what Chris would have picked. Dispatching on a judgment neither of
us has checked means an unattended agent acting on it while he sleeps, and the ceiling is the only
thing between a bad ranking and a queue full of bad PRs.

**So a future session finding `dispatch: false` beside a working key should not read that as an
oversight.** The far side is also genuinely unimplemented — `heartbeat --dispatch` refuses with *"no
dispatcher is implemented yet"* — so enabling it is an item, not a config flip. Revisit once the
scheduled beats have run and their picks have been compared against what a human would choose.

**The review rung proves itself on one repo first** — 2026-08-02. Agent review stays on Morpheus
only, though the key would enable it everywhere. The persona has never been run against a real pull
request, and if it turns out noisy the cost of tuning it in one repo is far below the cost of
turning it off in five — a model-graded reviewer that gets ignored is worse than none, because the
rung then reads as covered. Rolling out later is one `uses:` block per repo.

**Rolled out to Evo on 2026-08-18**, which is this decision's own next step rather than a reversal
of it — the rung had by then caught guard bugs, a superseded design it retracted itself a pass
later, and a test passing for a reason nobody had written. Darwin and Lakina are still to come.

**It was not one `uses:` block.** The estimate missed a required input:
`.github/agent-review-prompt.md`, which `loadReviewContext` **throws** without rather than falling
back, because rung 2 with a generic prompt is rung 1 with a model attached. So every consumer needs
a persona, and **a persona cannot be copied.** Morpheus's closes on `ParseIssue[]` in
`src/pm/parse.ts` — a file and a convention Evo does not have, which would have told Evo's reviewer
to check for something untrue, the first step toward manufacturing findings.

What transfers is the *structure*: intent mismatch, silently widened scope, absent-reads-as-correct,
contradicted decisions, how to report, what not to do. The worked examples have to be that repo's
own recorded failures — which means **`learned.md` is the input to a persona**, and a repo without
one is not ready for the rung. Evo's also reorders the list, leading on arithmetic and the
information/advice boundary, because a wrong calculator number there is acted on by someone taking
prescription medication.

**Voice context splits static from live** — 2026-08-01. A voice session starts cold and cannot read
the repo, so context arrives as text and competes with the conversation for room. What the project
*is* goes into claude.ai project knowledge once; what the board looks like *today* is regenerated per
session and pasted. Uploading everything each time would work and would waste most of the window on
things that never change.

The split also makes the workflow independent of a question the documentation does not answer:
whether project knowledge reaches a voice conversation. Voice mode is available inside a project chat
— verified in the UI, the composer offers it when the Chat/Cowork toggle is on Chat — but if the
knowledge did not reach it, `--full` inlines the explainer and nothing else changes.

**Handoffs are correspondence, not record** — 2026-08-01. `local/handoffs/`, both directions, never
committed. What is worth keeping from a handoff becomes a roadmap item, a decision, or a worklog
entry — and those are committed. Keeping the handoffs themselves would archive the packaging rather
than the content, and `local/` is already gitignored in every scaffolded project.

**Out is a command, back is a skill** — 2026-08-01. The two directions are not symmetric, and
building them the same way would have made one of them wrong. Generating a brief is deterministic —
board, inbox, commits since the last handoff — so it is `morpheus voice brief`, testable and reusable
by every project. Ingesting a returning spec is judgment: it was written without the codebase in
view, so it has to be checked against the repository and its false premises found. A command cannot
do that, and a skill that also hand-derived the board state would drift from the CLI's version.

**Hosting deviations must reach the manifest** — 2026-07-31. §4 says the canonical stack lives in
`architecture.md` and only *deviations* are recorded per project, but `heinrichbros.com` runs on
Cloudflare Workers with no `deviations` entry, and neither it, `cpheinrich.com`, nor `lakina` sets
`domain`. A deviation nobody recorded is indistinguishable from the canonical choice, which is how
a stale premise survives three inbox cycles.

**Cloudflare Email Sending is the canonical transactional email service** — 2026-08-01.
*Superseded 2026-08-19 for customer-facing mail — see the audience-split entry below. Still
canonical for admin and internal mail.* Chris's
call, made while moving `cpheinrich.com` off Cloudflare Pages onto Vercel. Cloudflare is already
load-bearing and permanent: registrar and DNS for every domain — including the two that host on
Vercel — plus R2 for public media. Email Sending is a service inside a vendor already in the
stack, and it is a plain bearer-token REST endpoint, so using it does not tie a project to
Cloudflare *hosting*. Resend would have been a net-new dependency, a second account, and another
credential to rotate, to replace something that works.

The §6 row `Email, accounts | Google Workspace` was about human mailboxes and said nothing about
application email, which is exactly how a project ends up choosing a provider per-project rather
than reading one off the spec. Both rows now say which they are. Reach for another provider only
when Cloudflare cannot do the job, and record it as a `deviations` entry.

**Resend is canonical for customer email; Cloudflare Email Sending for admin mail only** —
2026-08-19. Chris's call, resolving the inbox item the consumer-auth extraction raised. The
2026-08-01 decision predated any field evidence; Evo's launch supplied it — Resend verified
`evo.med` in 52 minutes and delivered auth mail to Gmail inboxes (not spam) from a domain with no
sending history, and the scaffold's tested `deliver()` semantics were built against it. Customer
mail is deliverability-critical, so the field-proven vendor wins that audience; admin and
internal mail has no sender-reputation stakes, so the already-in-the-stack vendor keeps it. The
split is by *audience*, sharper than the options the inbox item offered: not "which vendor for
transactional mail" but "who is the recipient".

**Inbox items propose options, not open questions** — 2026-08-01. Chris's idea. An open `❗`
item that is a decision carries three concrete options plus `Other`, one recommended and first, so
replying is a selection rather than a composition. His reply time is the bottleneck and agent
generation time is not, so an item demanding prose spends the scarce resource to save the abundant
one.

The stronger reason is upstream of speed: **three real options cannot be written without having
done the analysis.** A bare `~` lets an agent hand over an under-examined question and call it
collaboration.

**The caveat is load-bearing.** Options railroad — three plausible-looking choices can hide that
the right answer is a fourth thing. The same day this was decided, a question was posed as "darwin
and evo use Vercel DNS, so cut over" when the premise was false; as three Vercel-flavoured options
it would have been *harder* to catch, since each would have reasserted it. So `Other` is
structural, options go only where the analysis is real, and non-decisions keep a plain `~`.

Not enforced by `inbox validate`: the validator cannot distinguish a real option set from three
restatements of one choice, and a check that cannot tell those apart would pass the filler it
exists to prevent — the `learned.md` shape where a check reports an empty thing as correct.

**Roadmap ids are timestamps, not a coordinated integer** — 2026-08-01.
`PREFIX-YY-MM-DD-HH.MM.SS` in **Pacific time on every machine**, taken from the clock when the
item
is first written. A *fixed* zone, not the author's local one: ordering is the scheme's whole job
and is meaningless if authors measure from different origins. (An earlier draft of this entry
said UTC, which is what shipped first and was then changed — the entry had gone stale against
the code.) A sequential integer requires every writer to agree on what the last one was, and
that agreement does not exist: in one day `pm new` offered an id a parallel session held as an
untracked file, would have offered one an open PR's branch held, and four items were created in
the *same second* by a decomposition fan-out. Forks make it unfixable — a contributor's `origin`
is their fork, so no query tells them the truth.

**An id that needs no answer cannot be given a wrong one.** The clock needs no coordination and
no network, preserving `pm new`'s offline allocation. On collision the seconds field steps
forward, so ordering survives without randomness.

The slug lives in the **filename**, not the id: the timestamp already makes the id unique, so
the slug's only job is recognition when browsing, while the id is what every cross-reference
repeats. Capped at 64 and cut at a word boundary, preferring the shortest intelligible name.

Migrated ids keep the old number against the item's own creation date — `MO-045` →
`MO-26-07-29-045` — so `grep MO-045` still resolves against history that cannot be rewritten,
and real chronology survives. Goals and requests stay sequential; they are rare and have never
collided.

**A slug is a handle, not a summary** — 2026-08-01. Verb-noun, two to four words, at most 32
characters: `fix-photo-picker`, `update-roadmap-ids`. It does not have to be unique, because the
timestamp beside it already is, so it carries none of the burden of saying what the work *is* —
that is the title's job. Stop words are dropped and familiar abbreviations applied, and a
trailing stop word, dangling negation or stranded modal is trimmed, because ending on `and`,
`not` or `may` reads as a thought cut in half. Negations are only stripped from the *end*:
removing `not` from the middle of a title would assert the opposite.

**Prefer `--slug`.** No sentence reliably reduces to verb-noun, so the derived form is a
fallback rather than the intent — "Roadmap ids become timestamps, not a coordinated integer"
derives to
`roadmap-ids-become-timestamps` where `update-roadmap-ids` says as much in half the space.

**One slug function, not one per consumer.** Branch names and filenames both come from
`slugForFilename`. They were two implementations with different caps, and the same item got
`…-open-an-issue-and` on its branch against `…-may-open-a-pr-carrying` in its filename.

**Migrating ids repoints structured references, not prose** — 2026-08-01. Worklog frontmatter
carries `roadmap: MO-052`, which a tool resolving it would fail to follow once the item is
renamed, so `pm migrate-ids` rewrites those. Prose mentions in `architecture.md`, worklog bodies
and merged pull requests are deliberately left alone: the old number is the last field of the
new id, so
`grep MO-052` still finds it, and rewriting narrative in a historical record would be editing the
past rather than repairing a link.

The distinction is worth stating because it is the one judgement call in an otherwise mechanical
migration — a link is repaired, a sentence is not.

**A folder gets a README when an agent could do the wrong thing without it** — 2026-08-02.
Chris's call, after a `/hq` dashboard was built that did not match the folder structure it
rendered. The explanation existed in `architecture.md` and the agent never reached it: locality is
what a README buys.

Not every folder. The triggers are that it feeds something else, carries a convention filenames do
not reveal, is generated, or is a seam between projects. Framework-standard directories are
excluded — a README restating `components/` is noise that can also go stale. Measured across six
repos, "every folder" would have meant 150-200 files; the rule as written means roughly 30.

**Short, and pointing rather than repeating.** Depth stays in `architecture.md` so there is one
copy to keep true.

**Scaffolded by `morpheus init`, not enforced by a check.** A check that demands a file gets a
file — stubs written to silence it. The previous scaffold wrote `Nothing here yet.` into every
directory, which is that failure already in the codebase: a file that looks documented and says
less than the folder name.

**A tool reads the filesystem, not the README.** A dashboard deriving its sections from prose
turns the README into a config file that looks like documentation, and the two drift.

**Every repo is on `hq/team/`; there is no compatibility path back** — 2026-08-05. Morpheus,
Lakina, Darwin, Evo, heinrich.llc, heinrich.money and heinrichbros.com. The `hq/inbox` fallback in
`inbox validate` existed only for the window where Morpheus had migrated and the others had not,
because the reusable workflows pin `@main`; that window is closed and the fallback is deleted.

**A missing `hq/team/` is an error again**, and `isRecordsOnly` no longer exempts `hq/inbox/`. Left
in place, compatibility code that never fires reads to the next person as evidence that both
layouts are supported, and a repo re-creating the old directory would have merged as "records only"
rather than being asked about.

**The team README is copied from the `init` scaffold, never retyped.** Lakina migrated
independently and produced no `hq/team/README.md` at all — two agents, one spec, different results.
Every repo migrated on 2026-08-05 has a byte-identical copy because it was extracted from
`dirReadmes["hq/team"]` rather than written each time.

**`meeting-notes/` is scaffolded, not created on first use.** The folder carries the redaction gate
— `redacted: true` is a claim `team validate` refuses a note without — and a gate you only meet
after hand-creating the directory is one you meet after the first transcript is already committed.
Its README stays short and points at Morpheus's canonical copy: one document about what may be
published, so there is nothing to drift.

**Historical records keep the old paths.** Worklog entries and shipped roadmap items still say
`hq/inbox`, the same rule `pm migrate-ids` applies to prose mentions. Live documentation gets
repointed because somebody will act on it; a record of July is a record of the past. The test is
*will somebody follow this link*, not *is this string current*.

**Analytics vocabulary is project-owned and provider-neutral** — 2026-08-11. User-facing projects
carry `packages/shared/schema/analytics.ts`; app-level PostHog or Firebase code only transports it.
Names are semantic lower-snake-case outcomes, each event owns an explicit property allowlist and
version, and common context is limited to schema version, surface, environment and release.

**Why:** web and mobile need one product vocabulary, but nominally universal events such as
`activation` conceal product-specific meanings and make cross-project reporting look more
comparable than it is. Cross-project KPIs therefore map each project's explicit events to a metric
later. The scaffold stays dependency-free and runtime helpers wait for a second proven consumer.

**Firebase Google Auth records the public origin explicitly** — 2026-08-11. `publicDomain` in
`morpheus.json` is the canonical production origin or hostname for OAuth and other public-service setup.
`morpheus firebase auth setup` accepts `--domain` for an immediate invocation, but future checks
must read the durable manifest record; absent origin is unknown rather than proof that Firebase's
generated domains are enough. This prevents the most deceptive Auth failure: a provider marked
enabled while the actual app domain still loops in the browser.

**Brand exploration is visual-first and durable** — 2026-08-12. New projects start from
`hq/brand/brand-vibes.md` and a `moodboard/` folder rather than an `answers.md` questionnaire. The
optional scratchpad has four open prompts and guides exploration only; final canonical records never
cite it. The first agent handoff produces one versioned `research/brand.html` review surface with
five stable, comparable directions: Brand System, Home, Marketing, Typography, and Compare All.
Heavy local concept media lives in Git-ignored `research/assets/`, while the selected package is
promoted only after human review and the concept page remains as evidence rather than being replaced
by a prose summary.

**Rung 2 reviews once on open, then only when asked** — 2026-08-17. Chris's call. `opened`,
`reopened` and `ready_for_review` fire the review; `synchronize` no longer does. A second look is
requested by name with `@claude` in a comment.

This is the follow-through on *the gate, not the model, moves the bill*, one level up: the gate
skipped records-only pushes and left every code push paying again, because the trigger cannot tell a
push worth re-reading from one that is not. **A human typing `@claude` is that judgment, made by
someone who has read the thing** — so the honest fix was to stop guessing rather than to guess
better. Requiring the request also puts the spend behind an intent, which is the shape the inbox
format was already redesigned around.

The trade is named rather than hidden: the most useful re-review this rung has done was unprompted,
confirming a fix it had itself asked for. Under this it would have needed one comment. That is
judged the cheaper side.

**Only `OWNER`, `MEMBER` or `COLLABORATOR` can request one.** Same rule as everywhere else, and the
default here is spending money — the workflow holds the key and write access to comment.

**The re-review cursor narrows with the trigger.** It reads the caller's successful runs as a
stand-in for "someone reviewed this commit", which is true only while the caller reviews every push.
Left unscoped it would find a green run that reviewed nothing and decline in silence — the one
direction a verifier must never fail in. It stays scoped to `synchronize` for consumers whose caller
still runs on every push, rather than being deleted.

**Reviews bill the Max subscription; the API key is the fallback, not a companion** — 2026-08-18.
Chris's call, after the month's bill: $243.36 of prepaid credits, all of it rung 2, $123.91 of it
one day of per-push reviews. `CLAUDE_CODE_OAUTH_TOKEN` (from `claude setup-token`) now feeds
`claude-code-action`'s `claude_code_oauth_token` input on morpheus and evo.

The money is the smaller half of the reason. **A prepaid balance fails as an outage; a
subscription limit fails as a throttle.** The empty balance turned the verifier off for six days
while every check stayed green — the exact shape `learned.md` warns about, bought as billing
configuration. The same event on the subscription slows Chris's own sessions instead, which is a
failure someone notices.

**When both credentials exist, the token wins and the key is withheld** — not passed alongside.
The action exports whatever it receives and Claude Code prefers an `ANTHROPIC_API_KEY` in its
environment, so passing both would keep billing the credits silently, with nothing anywhere to say
so. The key stays declared as a working fallback for consumers without a token; revoking it here
is a separate decision, deliberately not taken as a side effect.

**Review findings land inline on the diff; the tracking comment is the verdict** — 2026-08-18.
Chris's call. A block of prose citing `file:line` makes the human do the join by hand; an inline
comment sits on the code and threads its own reply. The tool was always allowed — the persona's
"post a single review comment" is what routed everything into the block, so this is a prose change
to the personas, one per repo.

Two constraints keep the tracking comment load-bearing rather than vestigial: **delivery is proved
only by the tracking comment** (inline comments are separate API objects the delivery check cannot
see, so a review that is only inline comments reads as undelivered), and **the re-review gate reads
file mentions from it** — hence the verdict's one-line-per-finding `file:line` summary. Findings on
lines outside the diff also stay in the verdict, because the inline tool can only anchor inside the
diff and a comment forced onto the nearest diff line reads as being about that line.

**Reviews are acted on before merge; the content still gates nothing** — 2026-08-19. Chris's
call. A review could be merged past unread, or merged mid-flight — Morpheus's `main` required
*zero* status checks. The settled decision that rung 2 does not block is untouched by the fix,
because what it forbids is the review's **verdict** gating the merge; what ships here gates the
**process**: `agent-review / delivery` is a required check that fails on a requested-but-undelivered
review (pending while one runs, skipped-and-satisfied when none was owed), and conversation
resolution is required, so every inline finding must be visibly closed — reply where declining,
resolve everywhere. The reviewer can insist on being read; it still cannot stop a merge by being
wrong.

**The waiver is the load-bearing half.** Requiring delivery without `review-waived: <reason>`
would have turned the six-day credit outage into six days of blocked merges — a gate that fails on
its own infrastructure trains the same bypass the content rule guards against. Same validation and
same reporting as `skip-tests:`: merging unreviewed stays possible, and stops being silent.

**Enforcement buys the act of disposition, not its quality.** An agent can resolve a thread
without engaging, as a human can. The accepted seam: a push made during the previous commit's
in-flight review carries its own skipped delivery check, so a merge inside that minutes-wide
window can outrun the reviewer — closing it costs per-push reviews, which is the bill already
declined.

**Morpheus's agent review is temporarily off** — 2026-08-21. Chris's call. Both its automatic and
`@claude` callers pass `enabled: false`; the reusable workflow stays intact and enabled by default
for consumers. The switch is inside the called workflow so `agent-review / delivery` remains a
reported, skipped-and-satisfied required check rather than disappearing and blocking every merge.

**Imagery is part of the canonical package, not optional styling.** `moodboards.md` preserves the
references that survived selection, `imagery.json` identifies approved art and stable sources, and
`application.md` maps every asset to an actual public-web or product surface. `brand status` stays
red when a package has a token set but no approved imagery or no image-to-surface mapping. This is
the guard against a carefully reviewed direction turning into a neutral first home page.

**Third-party GitHub Actions use immutable commit SHAs** — 2026-08-28. Human-readable comments keep
the upstream major visible. Morpheus-owned reusable workflows remain on the established `@main`
contract so consuming repositories receive fixes without coordinated version bumps; external tags
do not receive that trust.

**Motion-design exploration is a repository skill before it is a plugin** — 2026-08-31. Chris's
call. The repeatable value is the procedure itself: inspect the real shell and brand, research
current references, compare six genuinely different motion systems under one visual theme, and
stop before production implementation. Morpheus owns the canonical Codex skill under
`.agents/skills/motion-design-exploration`, `morpheus init` copies it into every project kind, and
Evo carries the same file directly. Plugin packaging is deliberately deferred until distribution
beyond Morpheus repositories is worth another lifecycle and manifest.

**The agentic-CTO skill lives in Morpheus; other projects point to it** — 2026-10-21
(MO-26-10-21-19.17.32). Chris asked for a skill that lives in Morpheus and that other Morpheus
projects reference, and on 2026-10-21 for it merged so he can use it elsewhere. The canonical
files are `.agents/skills/agentic-cto` with a byte-identical Claude mirror; `morpheus cto guide`
prints them from the installed CLI; `morpheus init` writes a one-file pointer for both providers in
every project kind. Unlike the motion-design copy above, this guidance is meant to keep absorbing
new direction, and N copies would drift silently where `self update` reaches every project at once.
The pointer keeps the spend and gate boundaries in force even before the guide is read. A one-off
engagement's caps, waivers and quota thresholds are fields of each written mandate, never values in
the skill. `scripts/sync-agentic-cto-skill.mjs` propagates an edit; a test refuses drift. Built on
the existing template, CLI and gray-matter seams; no dependency, and plugin packaging stays deferred.

**Front-end visual evidence is a declared path contract, default-on per repository** — 2026-09-01.
`review.visualEvidence` in `morpheus.json` owns the include/exclude globs. A matching change blocks
without a recording or screenshot at either GitHub's attachment service or an exact public HTTPS
prefix approved in `allowedUrlPrefixes`; recording is preferred but screenshot-only evidence
remains valid. Prefixes are path-scoped rather than hostname-scoped so a repository can approve its
own bucket without trusting every tenant on a shared provider. CI validates the URL without network
fetching and makes no claim about whether it meaningfully demonstrates the UI. Heuristic-looking
paths outside the contract warn only. Existing manifests roll out explicitly one repository at a
time; `morpheus init` adds the default block without replacing authored review settings. A
repository may disable the gate only with a substantive reason, so an opt-out is durable and
reviewable rather than an environment toggle.

**Google Storage evidence retains the required email account selector** — 2026-10-19.
The Google-link policy and visual evidence policy apply together: an already approved
`storage.googleapis.com` media path may carry exactly one `authuser=<email>`.
The selector does not sign or expire the public object. Keep origin/path checks and reject
numeric indexes, duplicate selectors, other queries, credentials and fragments. Other providers
retain query-free evidence URLs. Reuse native URL parsing and the existing Zod email validator;
this is a small provider-specific policy correction, with no new generic module or dependency.

**A first research-library publish commits its catalog pointer last** — 2026-09-02. Babel remains
the independent acquisition and canonical-conversion package. Morpheus reads one completed local
directory, deterministically derives the ZIP and embedded HTML identities, creates missing remote
objects with generation-match zero, verifies their metadata, and only then creates the project
catalog manifest with exclusive-create semantics. It never edits the local directory. A failed
publish may leave harmless content-addressed objects for an identical retry, but cannot leave a
catalog entry pointing at a partial upload.

**TestFlight processing observes the upload resource as well as the builds collection** —
2026-09-04. A successful `builds upload` transport returns an upload id before Apple validates the
bundle. Failed validation never produces a build, so polling only `builds list` turns an actionable
server error into a 20-minute timeout. Preserve the id, fail immediately when its state becomes
`FAILED`, and include Apple's first error code and description; continue using the exact processed
build as the authority for group assignment.

**Independent review is author-managed and default-on** — 2026-09-10. This supersedes the legacy
advisory GitHub review policy: one fresh session, one author response and at most one same-reviewer
follow-up for substantive findings. Worklog evidence and a PR label are enforced by deterministic
conventions. No model call per push. Unresolved substantive disagreements remain open for human
judgment. Use existing Zod, JSON and native Git for this Morpheus-specific evidence protocol; no
new orchestration or parsing dependency is needed. See the independent-review runbook.

**Keep the current CLI grammar while splitting its implementation** — 2026-09-10.
Commander 15.0.0 was considered (maintained, no runtime dependencies). Adopting it would
change permissive unknown-option, missing-value and repeated-value behavior. This audit
remediation therefore keeps the small domain-specific argument contract and uses native
Node filesystem primitives for the existing shared helper contracts. A grammar change
should be deliberate user-facing work, not a side effect of cleanup.

**Firebase release controls run in caller-owned composite actions** — 2026-09-10.
Extract the concrete Evo PR205 source/readiness policy into a shared action; keep project IDs,
compatibility choices, protected environments and the complete publication lock in the consumer.
Use official firebase-tools 15.29.0 for rules deploys (published 2026-09-02, 70 CLI dependencies)
and google-github-actions/auth for scoped CI authentication. Node built-ins implement only the
Morpheus-specific immutable-source, readback and receipt contract, adding no runtime package.
The shared action can merge without activating Evo's held proposal or provisioning credentials.

**Review ownership must be explicit at the point of work** — 2026-09-11. The authoring agent
launches the isolated reviewer and owns responses, evidence, CI and merge. `review prepare`
prints a packet; neither that command nor a PR-monitoring agent schedules review. Legacy GitHub
review instructions must be marked opt-in wherever they remain. This clarifies the September 10
policy after OpenClaw inferred that another agent would monitor and review its PRs.


**One worktree per implementation task; startup fetches before context** — 2026-09-13.
Chris clarified that conversations are not task boundaries. New sessions fetch canonical trunk and
fast-forward clean local trunk; active branches and dirty work are preserved. Claiming new work
prepares an isolated current-trunk checkout, while explicit resume reuses the task branch/worktree.
A session ID may remember that association, but an unrelated request cannot inherit the old task.
This supersedes the earlier one-worktree-per-parallel-session phrasing. Context receipts require
source containing the observed trunk, and startup does not certify reading. Considered simple-git
3.36.0 (published metadata modified 2026-04-12, five direct dependencies); native Git plus Node's
filesystem/crypto primitives fit this repository-specific lifecycle without another Git wrapper.

**Task worktrees use system temp and are removed after verified merge** — 2026-10-13.
Chris wants source directories to contain one primary checkout per repository. New task
worktrees go under the OS temporary directory, keyed by the common Git directory; existing
linked worktrees are not moved while active. After a PR merges, the author runs `pm cleanup
<ID>` from another checkout. It requires one exact merged PR, current trunk containing its
merge commit, matching branch ancestry, and a clean unlocked linked worktree before deleting
the checkout and obsolete branch refs. Startup never deletes a worktree because another
session may still be using it. Ignored local data is preserved, apart from reproducible
`node_modules` install caches. The existing native Git implementation is reused; a new Git
wrapper dependency would add no useful safety at this boundary.

**Generated session receipts do not prevent task cleanup** — 2026-10-13. Context refresh
writes one ignored `local/sessions/<worktree-hash>.json` into every active task checkout.
Preserving all ignored `local/` content made post-merge cleanup refuse routine completed
tasks. Cleanup may remove that exact validated receipt for the worktree after the merge,
activity, and cleanliness proofs. Any other `local/` entry remains protected.


**Cleared review survives verified integration of already reviewed documentation** — 2026-09-16.
Chris approved this exception after Lakina's TestFlight migration exhausted both passes, cleared
every finding, and then stalled on a separately reviewed README change required by strict branch
protection. Keep the two-round cap and escalation for substantive unresolved concerns. Preserve
original review hashes; record source completed reviews and explicit merges. Native Git must prove
the merge was conflict-free and exact, and incoming paths must be regular documentation/records.
No new review or permission is required for that proof. Changed requirements still need review.
Reuse existing native Git, Zod and JSON for this Morpheus-specific evidence protocol; no generic
merge or orchestration library is introduced.

**Independent review is capped at three turns, not two** — 2026-09-18. Chris's call. The initial
review plus at most two same-reviewer follow-ups, each at the follow-up ceiling; the third turn
exists only when the second returned `blocked` and the author addressed those concerns. A cleared
turn ends the review and an incomplete one escalates, so the cap cannot be spent on ceremony. The
purpose of the cap is unchanged: an author and a reviewer trading fixes and findings indefinitely
is unproductive and burns credits, so only substantive concerns still unresolved after the last
turn leave a PR open for human judgment. Records carry the turns as a `followUps` array; the
single `followUp` shape remains valid as one turn so older records and documentation-integration
sources are not invalidated. This does not decide the post-clearance trunk-advance question
(inbox item of 2026-09-16, issues #245 and #247), which stays open.

**Merging trunk never invalidates a cleared review** — 2026-09-18. Chris's call, resolving the
2026-09-16 inbox question and #245 with an option none of A, B or C offered: the human-team
convention, where integrating `main` does not reopen a review. The reasons: the gate is already a
large step up from no review at all; CI must still pass on the integrated result; and a review that
goes stale whenever trunk moves punishes exactly the PR that is waiting for a long CI run, or an
agent that is not actively driving the merge, by burning turns on ceremony. If it leaks, tighten
it then. The one refinement: a merge Git reproduces exactly needs nothing, but a hand-resolved
merge is unreviewed authoring and must be named in the record with its reason, so the leak is
visible rather than hidden inside a merge commit. Rebasing after review is unsupported because it
rewrites the reviewed commits. This supersedes the 2026-09-16 documentation-only exception, whose
record field is still parsed but no longer enforced. Late CI corrections after coverage (#247)
remain a separate, open question: a plain code commit after `covered` still invalidates.


**Serialize same-account TestFlight signing with the operating system lock** — 2026-09-22.
The shared action mutates the user's keychain search list/default and provisioning profile directory.
A per-repository concurrency group cannot protect two repositories under one GUI account. Keep
Xcode's established export behavior and hold an inherited kernel flock from upload-script entry
through shell cleanup and remaining children. The account's canonical home fixes the lock domain
across runner-specific HOME/TMPDIR values. Never unlink the lock file; kernel descriptor ownership
replaces stale-PID heuristics. The existing host-wide job lease remains compatible and must stay
while any signing lane uses older code. Isolation outside the search list remains unproven on the
release host, so this fix does not change how Xcode discovers identities.

Considered filelock 4.0.1 (published 2026-09-19, no required runtime dependencies). This small
macOS-only exec boundary uses Python's existing fcntl/os primitives instead of adding a package
installation to the credentialed release path. It adds no package dependency.

**Late corrections after clearance spend a review turn** — 2026-09-22. Chris's call, closing
#247 and the late-CI half of the 2026-09-16 inbox question. When full CI shows a fix is needed
after the reviewer already cleared the code, the author commits the fix and spends one of the
remaining follow-up turns on the same reviewer, naming the scope decision in that turn's
`scopeReason`; the author makes that decision within the task's budget, and the record shows it.
This is the explicit scope decision the runbook already required, given a shape a validator can
check. The three-turn cap, the follow-up ceiling, the same-reviewer rule and the final
cleared-on-covered rule are unchanged: a clean review has two such slots, one that used a fix
follow-up has one, and a correction needed after the last turn leaves the PR open for the human,
as today. A turn after a `blocked` turn still needs no reason; an `incomplete` turn is still never
followed. The first follow-up after an initial review with no substantive findings is the same
shape. Every Morpheus record with that shape already carries a reason (those turns were trunk
integrations); six merged Evo and Lakina records do not, but merged records are never
re-validated and no open `agent-reviewed` PR has the shape, so nothing in flight is refused.
Merging trunk still spends no turn (2026-09-18).

**Review evidence has floors, real session ids, tracked deferrals and conditional clearance** —
2026-09-22. Chris's call after the first two-week survey of Lakina and Evo records. The turn cap
and the trunk-merge rule stay as they are; the leaks were on the evidence side. An initial review
under one minute at normal or high risk is refused (small keeps no floor). `reviewerSession` must
be the runner-issued id and may appear in one worklog only, because reviewers were being named by
the author and reused. The small ceiling is 10 minutes, not 5: every small review that needed
execution overran it, and two worklogs picked between elapsed figures by which side of 5 they
landed on. A finding left deferred or open names a roadmap item that must exist, incidental ones
included, because those are the ones that rotted. Conditional clearance is adopted from #241 with
mechanical conditions only: the reviewer sets paths and evidence, the author records compliance,
and `check pr` verifies the fix stayed inside the paths; a condition cannot be added or widened by
the author.

**The initial normal/high-risk review floor is 30 seconds** — 2026-10-07, Chris's call while
reviewing Evo's Dataset Collector change. This supersedes the one-minute floor above. A measured
48-second independent review found a substantive race, and its same-reviewer follow-up verified
the fix; the old floor rejected that useful review solely for its duration. The floor still rejects
shorter normal/high-risk reviews, while small risk keeps no floor and all timing evidence,
ceilings, same-reviewer, and finding-resolution requirements remain.

**An authorized same-reviewer turn can rescue an under-floor initial review** — 2026-10-08
(MO-26-10-08-04.07.50). Chris authorized extra turns on evo#412, lakinacapital#509 and kairos#70,
whose clean 21–25 s initial reviews were honestly recorded incomplete, and the floor check made that
authorization useless. The under-floor pass still never counts as a review: it is preserved as
`initialOutcome: "incomplete"` (the record's `outcome` stays the final verdict), and the record is
accepted only when a same-reviewer follow-up with `humanAuthorization` measures at least 30 seconds
and clears. An incomplete initial turn of any length resumes only with authorization on the next
turn, matching incomplete follow-ups; that turn needs no late-correction `scopeReason`, because it
reopens no clearance. No dependency: Zod and the existing validator.


**Each iOS CI test job owns disposable simulator devices** — 2026-09-25. The reusable
workflow resolves the caller’s destination to type/runtime and creates a fresh uniquely
named device. A JavaScript action’s unconditional post hook removes it and its exact
XCTest worker clones. Native simctl and Node built-ins cover this Apple-specific lifecycle
without an SDK/dependency or global shutdown that could interrupt another job.

**Persistent iOS runners clone one warmed, dedicated template** — 2026-09-26. Creating a pristine
device per job nearly doubled unchanged Evo UI case time after the ownership fix. A self-hosted
runner now keeps exactly one deterministic Morpheus template, completes its first boot under a
per-user BSD kernel lock, leaves it shut down, and runs every test on a uniquely owned
clone. The existing post hook still deletes the job clone and XCTest workers. GitHub-hosted
runners keep pristine creation because their virtual machines cannot reuse the template. The
template never receives app data, so cloning it does not copy a user's simulator state.
Considered `proper-lockfile` 4.1.2 and `lockfile` 1.0.4; both were last published in 2022 and add
dependencies. The action uses macOS's built-in `lockf -k`, whose process-owned lock releases on
exit without deleting a successor's lock file or inferring liveness from a timestamp.


## 2026-09-25 — Personal Codex/Claude bridge is an opt-in package

`plugins/codex-claude/` stays outside morpheus-kit and project scaffolding. Chris wants to use
it across unrelated projects and machines without changing other contributors' defaults.
Install a self-contained personal copy explicitly; routing defaults off. Codex remains the
persistent chat and coordinator, Claude CLI owns its native saved sessions, and the worker
runs on the same execution host/worktree. Native authentication is never copied between hosts.
Full-access permissions may map to Claude; unsupported confinement fails closed. A guardian
lease bounds orphan lifetime, output and run time; saved sessions do not require idle workers.

Adopted @modelcontextprotocol/sdk 1.30.1 (maintained September 2026, 17 direct dependencies)
for protocol compatibility, ws 8.21.3 (maintained August 2026, zero direct dependencies) for
the local app-server socket, and the repository's Zod version. Considered proper-lockfile
4.1.2 (last modified 2022, three dependencies); a small atomic startup-directory lock and
single host service suffice here. Considered smol-toml 1.9.0 for memory settings; used the
existing app-server config/read API instead, so no TOML parser dependency was added.
A version-pinned read-only adapter covers desktop turn metadata and per-chat memory mode
that the managed daemon's public read response does not expose. Unknown versions fail
closed. This compatibility surface must be reverified after Codex updates. Claude's CLI
cannot atomically disable paid overage per invocation; account-level extra usage must be
disabled for a hard subscription-only spend boundary. No API-key fallback is implemented.

**A gateway of the coordinator's own provider is a valid delegate** — 2026-10-31
(MO-26-10-31-06.49.52). Chris, after a Claude session reported routing to the Codex gateway
although the Claude gateway sat at 0%: *"Claude should be able to delegate to a claude thats
behind the gateway as an API. Just not route to the current claude that's active on the
machine thats delegating because that would be circular"*, and the same for Codex. This
supersedes the "coordinator's own provider is never a delegate" filter shipped with the
entry below. Only the coordinator's own native login is excluded. Automatic routing picks
the roomiest gateway of either provider below the threshold, else keeps the work here; an
explicit executor prefers that provider's gateway, then the other provider's native login.
The existing start tools launch whichever worker routing chose. A same-provider worker
inherits the coordinator's model, effort and permission mode or sandbox, gets no shared
memory, and its saved session is keyed per gateway. A Claude worker's live question is
answered through a new `codex_answer` tool. Every variable a configured secret reference
names is removed from worker environments. No dependency.

**codex-claude becomes the factory delegation plugin** — 2026-10-31
(MO-26-10-31-04.37.59). `plugins/codex-claude/` is renamed `plugins/factory/` and
generalized from a two-way Codex↔Claude bridge into a provider-agnostic delegation layer.
Either Claude or Codex coordinates and fans out to workers: native Claude/Codex, or pooled
subscriptions behind a sub2api gateway. A `gateways` config lists `{ name, provider,
baseUrl, keyRef }`; `keyRef` is `env:NAME` or `secret:path`, never a raw key. Quota is read
from the gateway's admin API and fails closed. Placement is explicit model → the
most-headroom gateway below the threshold (default 90% used) → native. The earlier
native-only constraint (strip overrides, require a claude.ai/ChatGPT sign-in) existed to
avoid API-key billing; a sub2api gateway routes to the subscription, so gateway mode sets
the provider overrides instead of stripping them, while native mode is unchanged.

**Remote pool workers run through Paperclip's process adapter, not its native Runner** —
2026-10-24 (MO-26-10-24-00.59.32). Chris asked to delegate interactively from the Codex desktop
conversation to remote Claude and Codex workers through the existing bridge and Paperclip. The
pinned 2026.1012.0 Runner was considered first and rejected for this path: its Claude profile runs
the Agent SDK under an isolated config with `ANTHROPIC_API_KEY`/`CLAUDE_CODE_OAUTH_TOKEN`, and its
Codex profile pins CLI 0.160.0 with a staged credential home, so neither uses the host's own
sign-in without credential migration or a new billing path. One Paperclip issue is a pool
conversation and each provider turn one process-adapter run; the Paperclip-spawned runner owns the
SSH lease, the desktop bridge only observes and writes controls. Controller and coordinator share a
host in this version because the process adapter has no inbound channel. A per-turn atomic claim,
not Paperclip idempotency, bounds provider launches. Uses the system `ssh` client (as the pilot
does) instead of an SSH library such as ssh2, and the existing guardian, Zod and MCP SDK; no new
dependency. Live acceptance, including remote Claude pending native sign-in, is separate.
*Refined the same day after live runs:* the runner follows Paperclip's existing completion
contract with its run credential (run-attributed comment plus `done`/`blocked` disposition, no-op
wakes only observe) instead of disabling upstream repair, follow-ups use the
explicit `resume` intent, and a turn is admitted only on its exact upstream submission marker.

**The Codex/Claude bridge passes any explicit Claude model id to the CLI** — 2026-10-08
(MO-26-10-08-23.01.20). The `subscriptionModels` allowlist is gone: it refused Claude Fable 5.1
the day it was needed, and the Claude CLI already refuses an unavailable model at the first
request with its own error and no cost, so the list only ever duplicated that check a release
late. What it was really guarding against — a moving `best`-style alias quietly selecting a
paid-credit-only model — is kept as an explicit refusal of those aliases. Ids must be plain
(`^[a-zA-Z0-9][a-zA-Z0-9_.-]*(\[[a-zA-Z0-9]+\])?$`: letters, digits, `_ . -`, an optional
bracketed context suffix such as `[1m]`, never a leading dash) so a value can never be read as
another CLI flag. A saved
`subscriptionModels` key still parses and is ignored, reported by `doctor`. No dependency.

**An unmapped Codex model falls back to `opus` instead of blocking delegation** — 2026-10-24
(MO-26-10-24-18.48.39, #479). "No Claude model mapping for Codex model gpt-6.1-sol" stopped a
delegation until the user was asked to pick a model; every Codex release after the plugin's
`modelMap` does the same. Chris authorized an automatic fallback (latest Opus or Fable) for the
whole class. `modelFallback` defaults to the family alias `opus`, which the installed CLI
resolves, so no discovery call or model question is needed; Fable is not assumed available.
Explicit overrides and `modelMap` still win, moving aliases stay refused (the setting rejects
them), and `null` restores the refusal with a message naming the setting. The run's
`selection` and `claude_inspect` report `source`/`codexModel`/`reason`. It is not a retry on
CLI errors and adds no API-key or overage path. Existing settings load with the default.

**Selected native tests retain complete execution evidence** — 2026-09-26. The reusable iOS
workflow accepts optional explicit test identifiers and a caller-owned selection manifest and
result validator. Defaults still run the whole scheme. Structured xcresult summaries and logs
are uploaded even after success so retries are observable; validator failure blocks the job.
Nightly forwards the validator but never narrows the test selection. This extends existing
workflow hooks using Bash/Xcode's native JSON export, without a new parsing dependency.

## Portable credentials companions — 2026-09-26

Lakina's pilot becomes a Morpheus command because Evo and Darwin now need the same discovery
contract. Track remote URL and relative path, default to one ignored clone per consuming project,
and allow multiple projects to reference the same private remote. A shared physical checkout is
optional through a device override/symlink. Invoke its wrapper directly; do not install global
launchers during setup. GSM remains the sensitive-secret store; access to a project and its
companion is deliberately separate. Scaffolding remains offline, remote creation explicit.

Considered dotenv (18.0.4, published metadata checked 2026-09-26, no runtime dependencies) for
loading. Kept existing companion wrappers and native process/Git orchestration: dotenv does not
solve discovery or checkout migration and would change existing Bash file-reference semantics.
New stores use a small Node/Bash wrapper, with no extra dependency or generic parsing layer.

## Single-job iOS relevance bypass — 2026-09-26

Callers can provide Git pathspecs to the shared native job. A verified PR merge with no matched
changes skips native work while preserving one required check; manual/nightly and default callers
are unchanged. Uncertain comparison fails closed. Considered picomatch 4.0.7 (registry modified
2026-08-24, no runtime dependencies); Git already provides the exact diff/pathspec semantics needed,
so use it without a new dependency or custom glob matcher. The scope step still needs a runner;
it does not promise to bypass the host's job-start lock or its queue.


**Claude routing reserves 30% by default** — 2026-09-26. Chris raised the optional
bridge's default from 20% to 30% to leave coordination headroom while other Codex chats
consume the shared allowance. Automatic routing still delegates strictly below the
threshold and remains opt-in. Existing saved thresholds are preserved.

**The Codex/Claude bridge runs both ways, at 50% remaining** — 2026-10-05. Chris asked for
Claude Code sessions to delegate to Codex too, and for delegation to begin at half the
coordinator's allowance. One package, service and settings file serve both directions; the
shared `threshold` default is now 50 and saved values are still preserved (this host's was set
explicitly). Claude's subscription windows are read from a recorder status line because Claude
Code exposes them nowhere else a plugin can read without its OAuth token, which the bridge
still never reads. Claude permission modes map onto Codex sandboxes without widening. No new
dependency: `codex exec --json` and the existing guardian cover execution.

**One automatic finalization-only review turn per pull request** — 2026-09-27. Chris's call after
Evo #291 stalled on a paragraph: its reviewer's condition named the source paths, the author's fix
commit also carried the runbook prose explaining that fix, and no honest route existed — the author
cannot widen a condition, the commit was pushed so splitting it needed a force-push, and after
`covered` only the worklog may change. The cap stays at three substantive turns; beyond it, and
after any authorized extra turn, the same reviewer may spend one five-minute turn that only closes
out work it already cleared, recorded as `finalization` with attested paths, evidence and scope. It
must be last and cleared, cannot resolve a substantive finding, and its attested paths are verified
against the commits it covers, so it cannot approve implementation. Raising the cap to four was
rejected: that buys a fourth substantive round for every PR, which is the loop the cap exists to
stop. There is deliberately no blanket documentation exemption — AGENTS/CLAUDE/morpheus.json and
`.github`, `.ci`, `.morpheus` are refused outright, and other Markdown needs the reviewer's
attestation, because a runbook can state a new rule and no pattern distinguishes that from prose.
Reviewers should name related docs and generated counterparts in `condition.paths` so the backstop
stays rare. No new dependency: this is schema and Git checks in the existing checker.

**Independent-review elapsed time comes from measurement, not workload estimates** — 2026-09-28.
Issue #281 showed estimates triggering budget failures despite short runner durations. The author
captures per-turn runner metadata or real clock readings; the reviewer reports findings, not a
guessed duration. New version 2 records carry source, integer milliseconds and evidence on every
turn, with a checked conversion to elapsed minutes. Version 1 remains compatible for existing
records. Floors, ceilings, review outcomes and escalation policy are unchanged. Runner evidence
is auditable provenance, not a claim that CI can authenticate a private transcript. Existing Zod
and arithmetic suffice for this Morpheus-specific record contract; no dependency is introduced.


**Explicit authorization may reopen a finalized review** — 2026-09-28. Evo #308 received explicit
human authorization for additional same-reviewer rounds after an automatic finalization. Require
that authorization on every later turn, preserve history, and validate finalization against its
actual predecessor and original commit range. No timing, scope, clearance or CI guard is waived.
This extends the existing Morpheus-specific record validator using existing Zod and Git; no generic
module or dependency is introduced.


**An evidence-pending incomplete review can resume with explicit authorization** — 2026-09-28.
Evo #308 preserved a truthful incomplete verdict for missing evidence, followed by authorized
same-reviewer clearances. Require humanAuthorization on the next turn, retain the history, and
keep every per-turn budget, finalization and clearance guard. Existing recorded duration checks
distinguish budget overruns without a new reason field. This is a Morpheus-specific validator
change using existing Zod and Git; no generic module or new dependency is needed.


**A scheduled GitHub Manager lands stalled pull requests, reviewing and fixing in one session** —
2026-10-01. Chris's call. Twenty pull requests were open across Evo, Lakina and Morpheus and
thirteen failed conventions, mostly on a review nobody finished: the authoring session had ended
and nothing was listening. The manager is a fresh session, so it may review; because the author is
gone it also fixes its own findings and merges, instead of handing them back. That makes its fixes
unreviewed by anyone else, which is accepted and bounded rather than hidden: fix commits must stay
inside the paths of findings the record names, normative policy and project-protected paths cannot
be cleared this way, the `manager-reviewed` label counts only when the App applied it and only for
the head the App's own comment names, and every use prints as a waiver. This is a separate record, not a fourth turn: the three-turn cap,
`humanAuthorization` and finalization rules are unchanged for authors.

It runs from a private operations repository on a GitHub schedule, on the Claude subscription
token, through a `morpheus-gh-manager` App that follows the `morpheus-security` pattern — so no
machine's lifecycle is involved, and a target holds only a policy file. Cooldowns are 8 hours for
a ready pull request and 48 for a draft; an abandoned draft that has not done its roadmap item's
work is marked incomplete rather than finished for its author. Rolled out to Evo first and acting
at once, with no dry-run period, watched for about twelve hours before Lakina and Morpheus.

**WIP pull requests stay with their authors; ready PRs get 24 hours** — 2026-10-12. Chris found
that WIP pull requests often need more input, so the manager must not promote or merge a draft,
`wip/` branch, or `[WIP]`/`WIP:` titled pull request. It cancels any auto-merge already queued on
one. The ready PR cooldown is 24 hours after the later of opening and the latest head commit.
This supersedes the 8-hour ready cooldown and draft-completion behavior above; the 48-hour draft
wait remains only for a rescued trunk draft's human escalation.

Considered: Claude Code routines (acts as Chris's own GitHub user, prompt lives outside the
repository, research preview) and GitHub Agentic Workflows (its safe-outputs split is the pattern
adopted here; the dependency is a compiler and a second workflow dialect). `claude-code-action`
was considered for the session step and the pinned Claude Code CLI used instead, because the
action couples to the calling repository's event context and this run is called from a different
repository than the one it works on. No new package dependency: Zod, native Git and `gh`.

**Quiet drafts and WIP pull requests are triaged, not skipped** — 2026-10-20 (MO-26-10-20-17.24.49,
#442). Chris: some WIP pull requests are basically good to go but left as drafts, some are well
specified with incomplete implementation that another agent could pick up, and some are
underspecified, redundant or not useful and should be ignored until someone resumes them. This
supersedes the plain skip in the 2026-10-12 entry above; its rule that the manager never merges WIP
work stands. After `draftQuietHours`, one session instructed to be read-only decides `ready`,
`incomplete` or `dormant` (or escalates a genuine human decision). Only a plain draft can be marked ready, and then
the ordinary routes decide with their review, CI and merge rules unchanged; a WIP title or branch is
only reported. Apply reads from Git whether the branch changed during triage, escalating any change,
and refuses merge or close; the session token can still write, as every session's can. The verdict
lives in the existing comment marker against the head, flagged as triage's so the two attempt
budgets stay separate, and an unchanged draft costs nothing after its first classification; a push
or removing the label asks again. Triage ranks after ready
work in the session budget, and `actions.triage: false` restores the skip. Rescued trunk drafts keep
their escalation. No dependency: the existing sweep, marker, Zod schema and Git verification.

## Agent profiling reads local transcripts, never self-reports — 2026-10-07

`morpheus profile` measures where agent time and tokens go from the transcripts Claude Code and
Codex already write on the machine. Agents are not asked to report their own phases or timings:
that costs tokens in every session and records what an agent believes it did. No telemetry is
sent anywhere. Rows never carry prompts, tool-read file contents or tool output; commands are cut
to 120 characters, credential-masked and stripped of heredoc bodies, so a report can be pasted into
a PR after a glance at the command columns.

Built with no new dependency. Considered `ccusage` (maintained, Claude-and-Codex token and cost
summaries): it answers "what did this cost by day and model" but has no tool-call spans, phase
classification, idle-capped active time or subagent attribution, which are the questions here,
and the transcript reading it would replace is a few dozen lines of `readline`. Revisit if a
pricing table is wanted — that is the part `ccusage` maintains and this command does not.

**AGENTS.md holds per-task invariants; detail lives in runbooks read on demand** — 2026-10-07
(MO-26-10-07-21.31.01). Chris approved cutting startup context after profiling showed the ~50KB
`AGENTS.md` loaded into every session and subagent. Rules stay in `AGENTS.md` as one or two lines
with a "read when" pointer; their detail moved verbatim into `docs/runbooks/`, never deleted. A
test holds the file to 20KB, resolves every runbook link and anchor, and requires every `GATED`
command to be named. Runbooks rather than `.claude/skills/` because one Markdown file serves Claude,
Codex and humans with no duplicate to drift; revisit if agents demonstrably miss a trigger. Same
change: **refresh once, then only on refusal** (the gate already re-certifies past the term when
nothing moved), **focused local tests first with at most one full suite per PR**, and a **loop
breaker** — instruction changes, mirrored into the scaffold template.

**A dirty trunk checkout is rescued to a draft PR at session start** — 2026-10-08
(MO-26-10-08-04.06.59). *Publishing superseded 2026-10-28: only a private repository gets the push
and draft; elsewhere the rescue stays a local branch — see "Trunk rescues stay local unless the
repository is private" below.* Chris's call after Lakina's main checkout sat 188 commits behind for three
weeks behind one Xcode-rewritten tracked file: "if local main is dirty then it should just move the
uncommitted changes to a branch and push that as a WIP PR." `context brief` commits tracked edits on
the trunk branch to `wip/trunk-<date>-<host>`, pushes, opens a draft PR, resets and fast-forwards.
Untracked files are never committed (secrets, build junk) and never deleted; orphaned build output
is only named. Mid-operation or off-trunk it reports instead. `doctor` reports rather than acts,
because `--all` reaches checkouts no session is in. `self update`/`self ensure` use a disposable
clone and have nothing to rescue, so only `self install`'s refusal was improved. The GitHub Manager
escalates an unadopted rescue draft to a human rather than giving it a session. Native Git plumbing
(a private index, `commit-tree`, a create-only `update-ref`) and `gh`; no dependency.

**Trunk rescue resets IDE churn, and unadopted rescue drafts age out instead of escalating** —
2026-10-28 (MO-26-10-28-14.08.53). About nineteen `wip/trunk-*` drafts opened in three weeks and
none was adopted; Evo opened ten in two days alternating between two Xcode diffs, and the
unadopted ones took `manager:needs-human` from 4 to 16. Chris approved making them useful or
retiring them. Three changes, each supersedes part of the entries above:

- *Churn is reset, not published.* Before rescuing, `context brief` classifies the rescue commit's
  paths (`src/session/trunk-churn.ts`). Only provably empty edits count: per-user state by path
  (`xcuserdata/`, `.DS_Store`, JetBrains' `workspace.xml`, `usage.statistics.xml`, `tasks.xml`,
  `shelf/`, `dictionaries/`), a `.pbxproj` whose OpenStep structure is unchanged apart from
  whitespace, comments and dictionary key order (arrays keep order — build phases run in it), an
  `.xcscheme`/`.xcworkspacedata` whose elements and attributes are unchanged, and any file whose
  content already equals trunk's (bytes and mode, or the same Xcode structure). When every edit is
  churn the checkout is reset after the same content proof and reported in one line naming the
  unreferenced commit that held them; one real edit and the whole set is rescued as before.
  `.vscode/` is deliberately excluded — VS Code keeps only shared configuration there — and so are
  added files, value changes such as a `DEVELOPMENT_TEAM` Xcode wrote that trunk does not have,
  and anything unparseable, which all still rescue. A false positive loses an edit; a false
  negative opens a draft that now ages out, so the rule errs towards rescuing.
- *Duplicates are judged by replay.* An open rescue holds the same edits when its change, applied to
  the current HEAD in a private index, yields exactly the rescue commit's tree. The exact-diff
  comparison from 2026-10-15 missed every repeat once trunk touched the same file (evo#654 and
  evo#675 are the same re-sort); `patch-id` stays rejected because it ignores whitespace. Only the
  twenty most recent local rescue branches are compared.
- *Rescue drafts age out.* The GitHub Manager's sweep closes an untouched rescue draft once it has
  gone `RESCUE_MAX_AGE_DAYS` (7) without a push, commenting how to recover the kept branch, and
  never escalates, triages or reviews one. A reopened rescue is not closed again on the same head.
  This replaces the 48-hour human escalation stated above and in the 2026-10-12 and 2026-10-20
  manager entries ("the 48-hour draft wait remains only for a rescued trunk draft's human
  escalation", "Rescued trunk drafts keep their escalation"); `draftQuietHours` now governs triage
  only. A rescue someone takes out of draft, queues or reviews is theirs and is left alone.

No dependency. Considered `xcode` (Cordova's pbxproj parser, maintained, one dependency),
`@bacons/xcode` (still alpha, three) and `fast-xml-parser` (six). Each would still need the
canonical comparison written on top, and a forgiving parser is the wrong property here: these
readers must refuse anything unusual and keep quoting exact, because a misread becomes a discarded
edit. Built instead, about 150 lines together.

**The review floor is waived for a trivially small change** — 2026-10-08 (MO-26-10-08-06.45.12).
Chris's option A after six independent reviews of the same five-line workflow `if:` (evo#412,
lakinacapital#509, kairos#70) took 21–30 s, all clean: on a change that small the 30-second floor
measures the diff, not diligence. The validator computes the size itself from Git over the whole
reviewed range, `base` to `covered`, so an author cannot declare it: at most 20 changed non-test
lines (added plus removed) and 40 test lines, every non-test file configuration, workflow or prose
by extension, nothing binary. `.agent/worklog/` and `hq/product/` are not counted — they are the
task's own records. Generated output such as `dist/` *is* counted, because excluding it would trust
every project to verify its mirror. Tests get their own, larger cap because they change no shipped
behaviour and CI executes them, but still a cap, so a large test rewrite keeps the floor. Any source
file, script or extensionless file keeps the floor however few lines change. A test is recognised
by its file name, never its directory, because `tests/` also holds helpers and actions with
executable steps. A turn recorded at zero never qualifies: zero is the template's placeholder, and
the waiver relaxes the 30 seconds, not the measurement. Only the floor is
waived: authorization to resume an incomplete turn, ceilings and every other rule stand. Native
`git diff --numstat`; no dependency.

## iOS QA pins use accessibility frames and placement screenshots — 2026-10-09

For MO-26-10-09-22.50.25, each pin captures its own PNG and screen ID at placement. The
existing serve-sim accessibility stream moves the visible marker with native content; a marker
is hidden off screen or after navigation. Screen IDs come from serve-sim's pinned native AX
bridge, because its simplified stream removes screen-sized SwiftUI roots such as `todayScreen`.
When a root ID is unavailable, the first two app-specific AX landmarks form an `ax:`
fallback candidate. The overlay server retains its current fallback identity through a
vertical drag, because lazy lists can recycle even the second row. A later tap permits a
new candidate to indicate navigation. A pin is accepted only when a stable named native
element at its coordinate remains in place from click through the bracketed screenshot;
anonymous tree paths are not anchors because lazy lists recycle them.
Browser IndexedDB holds unsent PNGs across reloads. No package was added: screenshot matching
would introduce heavier image processing and would be less reliable on changing content.

## Frontmatter uses the maintained Eleventy fork — 2026-10-12

Morpheus uses `@11ty/gray-matter` for Markdown frontmatter. The original `gray-matter` package
still pulls `js-yaml` 3 and its unpatched `sprintf-js` advisory; the Eleventy-maintained fork
preserves the API Morpheus uses while tracking current `js-yaml`. A custom parser was rejected:
four independent records surfaces depend on the edge cases this small library already handles,
so replacing it with bespoke parsing would increase risk and maintenance rather than remove it.

## Authors capture iOS evidence; reviewers inspect pixels — 2026-10-12

Morpheus GH Manager sessions run on GitHub-hosted Linux. Evo's Mac mini already runs iOS builds,
but adding a privileged remote simulator path to the Manager would duplicate author QA and widen
its access. Authors capture each materially changed iOS screen and state from the final passing
build before independent review. The reviewer and Manager open approved captures and inspect
rendered pixels or relevant recording frames; a URL alone is insufficient. Missing or stale iOS
evidence still escalates. The Manager may recover a missing `agent-reviewed` label only after its
apply step validates the author's committed review against the live head, avoiding the mechanical
failure seen on Morpheus #353. No package added: the existing review checker is reused.

## QA pin evidence is the frame visible at the click — 2026-10-15

MO-26-10-15-13.04.47 supersedes the October 9 native placement capture requirement above.
The three accessibility reads and later native screenshot could describe different moments
around a normal scroll or navigation. Each iOS right-click now freezes the displayed MJPEG
frame synchronously in the browser. A missing frame refuses the click; accessibility is only
optional marker and screen context, never a condition for Send. The native placement route was
removed. Keep the original click image per pin across reload and batch submission.
Browser tests run the actual iOS and web overlays in Chromium and WebKit through multi-pin,
navigation or scroll, reload (iOS), and Send. The maintained `@playwright/test` package at
1.63.0 adds Playwright and its browser core to dev dependencies only; browser engines are
installed in the dedicated CI job. This is the smallest credible real-browser test harness
for two distinct overlay architectures and catches failures DOM-level tests missed.

## CD V2 owns delivery through internal availability — 2026-10-18

Christopher authorized a requirements-first redesign, implementation and eight consecutive
real deliveries across staging and production. [The design](../docs/cd-pipeline-v2.md)
replaces Evo's incident-gated admission with a GitHub-authoritative lineage ledger and
one reconciler; issues and PRs are progress projections. Staging runs every six hours
when relevant inputs change; production runs daily from source on main at least 24 hours.
The exact build being internally testable is success; external review is separate.

Considered Temporal, GitHub Agentic Workflows, SQLite/Litestream and existing CI-repair
actions. Keep existing GitHub/Mac executors and a small first-party reducer: the alternatives
add a service or do not own the complete delivery lifecycle. Provider wrappers remain
reusable Morpheus code, with Evo identities/hooks/configuration. Live Git contention and
process-failure probes support the design; they do not prove deployment. See the research,
private RCA and public validation appendix. Legacy consumers remain unchanged until explicit migration.

Implementation reuses the existing `gh` boundary and installed `jose` ES256 signer;
it adds no workflow framework or runtime dependency. A quick registry comparison
of XState and Octokit confirmed that state ownership/effect fencing remain
domain code, while the existing gh adapter already supplies authenticated REST.
The UTC slot arithmetic is small and specific to this design. Reused Evo's
owned-process guardian and native JSON execution mechanics rather than vendoring
its app identities or PR-only recovery lifecycle. Git blob reads and compact test
proofs avoid the Contents API's 1 MiB response behavior and repeated full native
inventories in hot state.

**Wait for explicit internal beta readiness before promotion — 2026-10-20.**
VALID processing may precede TestFlight beta readiness. Preserve the accepted
upload while waiting and use the existing bounded diagnosis. Reuse the current
controller state machine and Apple state vocabulary; this domain-specific guard
needs no generic retry package or dependency.


## Cancelled Ubuntu dependents require exact no-start and successful preflight — 2026-10-22

A terminal cancellation may materialize downstream Ubuntu jobs as cancelled
instead of skipped, with created/start copied and completion one second earlier.
Permit that additional companion only with the existing never-ran proof, explicit
null/zero runner-group identity, no listed steps and a successfully executed
Ubuntu preflight in the same complete exact-attempt census. Executed failures and
unverified preflight still require repair. Keep queued deadlines, native positive
census, owner/upload/tests races and current-main control selection unchanged.
This is a small provider-specific conditional in the existing controller, so no
generic dependency or new framework is needed. Source review and coherent runtime
installation/actual recovery remain separate.


## Empty external tester lists are pending, not controller errors — 2026-10-22

An existing configured external group may intentionally have no testers. After
exact identity/safety checks and blocked/unknown build-state classification,
record pending/wait-external-testers at the normal poll deadline without a tick
error or notify/membership/review call. Never fabricate availability or add/invite
testers. Malformed tester IDs still refuse; populated fresh evidence resumes the
existing once-only flow. Internal receipts and all native/upload history remain
immutable. This is a domain-specific branch in the existing reconciler; no new
dependency, schema/config migration or generic retry mechanism is needed.


## The research-engineer skill is an individual contributor under the CTO, held the same way — 2026-10-23

MO-26-10-23-00.08.15. Chris asked for a research-engineer persona and skill as the first
individual-contributor skill under the agentic CTO. It is held and distributed exactly as
`agentic-cto` is (2026-10-21 entry above): canonical files in `.agents/skills/research-engineer`
with a byte-identical Claude mirror, one generator and one generated module for both, and a
one-file `morpheus init` pointer for both providers in every project kind. The CLI reaches it as a
topic of `morpheus cto guide` — `research-engineer` for the entrypoint and
`research-engineer/<reference>` for a reference — because it works under the CTO's mandate,
budget and gates; a new top-level command was considered and rejected as a second surface for
one family. The slash keeps a skill's reference names from ever shadowing the CTO's own, so
`morpheus cto guide`, `mandate` and `provenance` are unchanged. A later individual-contributor
skill is an entry in the generator, one in `IC_SKILLS` in `src/cto/guide.ts`, a pointer template
and its two `init` writes; a registry was not built ahead of that second skill. No dependency.

## Accepted CD uploads reuse their exact durable full-test proof — 2026-10-23

An artifact-service outage after test verification and upload acceptance must not
block ordinary Apple readback and receipt creation. Reuse only the latest active
accepted attempt's immutable compact proof after its exact workflow is terminal,
with a fresh complete run sweep and pinned validator check. Validate source/run/
input/configuration, proof hashes/count/skips, artifact refs, upload identity and
claim/fence/burned reservation; missing eligibility keeps the download path and
conflicting reusable data refuses before Apple. Do not re-record compact proof as
raw test results or refresh its artifact-verification time. Failed terminal cleanup
and uploader lease expiry do not discard accepted bytes. Existing provider,
pause/cursor and receipt guards remain unchanged. This small domain-specific guard
needs no new dependency, cache, schema, API or generic recovery framework.

## Artifact admission snapshots the source before uploading — 2026-10-23

Keep the pinned maintained GitHub artifact uploader and normal archive layout; do not
write another ZIP implementation or switch to raw/nested archives. A small domain
boundary in dependency-free Python owns six exact source channels, checked byte/name
accounting, stable copying and a final whole snapshot verification. This is specific to
our native evidence/receipt/audit layouts, so no generic snapshot or retry dependency is
introduced. Every selected native stage must succeed before any native uploader, and
always/failure uploads still require their own successful admission. CI-only browser
traces use a separate 64 MiB/one-day role. Explicit 1200/30 processing values preserve
normal defaults without treating a wall-clock loop as a hard 41-call cap. See
[the contract](../docs/artifact-snapshots.md); source/ABI review, consumer adoption,
provider retention and financial/operational qualification stay separate.

**Receipt staging follows the producer's invocation identity.** The run/attempt/channel
key alone collides when the existing action uploads two apps in one job. Bind only that
channel's leaf to the full SHA-256 of its validated canonical receipt directory; changed
output availability must not buy a retry. Other leaves and all byte/retention limits stay
unchanged. Distinguish missing optional audit roots from dangling links. This corrects
the source boundary without adding a caller namespace, retry or provider behavior.

## Reviewed source funding is an explicit administrative reserve boundary — 2026-10-24

An independently reviewed source grant may fund one exact source publication request
through `cd budget reserve`, with its own positive safe-integer amount and aggregate
ceiling. Engagement values and human evidence stay in the reviewed input, never in
shared constants. Keep native configuration, ordinary paid reservation admission,
controller policy, stored epoch/digest and old paid identities unchanged. The
configured at-most-$250 guard in `reservePaid` and ordinary `cd budget reserve`
refuses new paid reservations that would exceed it; exact old reserved paid
identities still replay. Local delivery intent creation, attempt planning and
dispatch are not gated by this dollar guard and retain their existing controls.
The grant pins a strict finite
source request in the `source-ci-` namespace; it grants no native or provider action.
Snapshot inputs, check before replay and at every fresh CAS callback, and require
the complete owner-bound envelope receipt and exact reserved paid object at readback.
The hash is operator attestation/input integrity, not human authentication or a
same-user sandbox. This is a small domain-specific boundary using existing Zod,
canonical hashing and normal GitHubStore CAS; no generic module or new dependency
is needed. Actual source publication, financial review and consumer use remain
separate gates.


## Web QA pins preserve semantic HTML and viewport JPEGs at placement — 2026-10-24

MO-26-10-24-20.37.28, #482. Chris requested compact underlying HTML/hierarchy and observable UI state as primary evidence, with a quality-0.5 JPEG of the visible application viewport at each pin (longest edge 1600). Freeze both before focus/navigation; asynchronous resource work renders an inert frozen clone rather than reading the later live page. Stable route/view/entity and target fingerprints control markers independently from captured transient state; element/view/page classification keeps general feedback meaningful. Bound metadata, clone work, image bytes and browser storage; image failures retain usable HTML evidence. Legacy full-page anchor coordinates and iOS PNG transport remain compatible.

Reused modern-screenshot 4.7.0 (registry current 2026-04-16, zero runtime dependencies). Its public render API clones asynchronously, so it cannot freeze a live page at click without the small first-party synchronous snapshot boundary. A new capture framework was rejected; no dependency was added. IndexedDB is the native durable boundary for pending snapshots and images.

## Placement freezes share initial-style resets instead of repeating token dictionaries — 2026-10-24

MO-26-10-24-22.06.12, #488. Computed ordinary properties resolve CSS variables; copying every inherited custom property onto every node adds no frozen visual information. Compare resolved properties with an initial-value probe and put the initial reset in one shared clone/pseudo stylesheet. Keep resolved color properties explicit because initial border/outline/decoration colors depend on currentColor. Keep display, direction and unicode-bidi explicit; inline `all` is unsuitable because CSSOM expands it plus overrides into longhands. Preserve the existing first-party freeze boundary and modern-screenshot dependency, with unchanged 120 ms/4000-node/2 MiB/JPEG limits. No generic package or new dependency is needed for this correction. Apply document scroll exactly once; reserve child translation for nested scroll containers. Image errors remain beside the editor independently of transient save status.

## Web preview identity is independent of project display labels — 2026-10-24

MO-26-10-24-23.43.56, #494. A manifest rename must not hide an owned running supervisor or make stop falsely report success. Keep the checkout/dev-directory key but put new sessions under a stable web cache/launchd namespace. Discover legacy namespace records without moving a live lease, validate exact stored root/directory and registered supervisor argv/state-file binding, and refuse foreign or ambiguous owners. Endpoint identity includes the checkout root; port/upstream matches alone never authorize termination. Resolve colliding legacy/stable labels by the registered state-file argument, never directory order. Confirm absence of both overlay and spawned dev TCP listeners, including unhealthy or stalled HTTP services. Failed or unconfirmed stop keeps evidence and reports that limitation.

Considered npm `launchctl` 1.1.1 (registry modified 2022-06-19; four direct native/legacy dependencies). It does not solve this ownership protocol. Reuse the existing command runner and native filesystem APIs for this small Morpheus-specific boundary; no new package or generic process manager.

## Enumerate ordinary computed-style names once per placement freeze — 2026-10-24

MO-26-10-24-23.34.43, #493. A populated guide modal makes repeated native computed-style enumeration expensive even when inherited custom-property values are discarded. Reuse ordinary property names from the existing browser initial-value probe within that one freeze; read every resolved value again per element/pseudo and retain explicit colors/reset exceptions. This adds no cross-pin cache, dependency or generic serializer. A bulk cssText assignment was measured and rejected because it did not reduce the dominant enumeration work. Production time/node/byte/JPEG caps and immutable capture remain unchanged.

## Scope PR CI conservatively; keep required names and both Python boundaries — 2026-10-25

MO-26-10-24-23.13.37. Ordinary prose can skip expensive checks only after a verified
cumulative PR comparison; unknown paths/history/detector outputs run all. Main pushes
remain the full integration backstop. PM and applicable PR conventions are independent.
Always invoke the reusable Node workflow and skip its inner job to preserve the
required `node / check` status. Its new boolean defaults true for existing consumers.
Retain Python 3.9/3.14 filesystem/environment tests on one runner; run the fixed
Node 24 artifact transport once with unchanged admission/pins/caps/retention.

Considered dorny/paths-filter v4.0.3 (published 2026-08-05; Node >=24; four runtime
dependencies: @actions/core, @actions/exec, @actions/github and picomatch). Native
Git already supplies the complete checkout/diff and Node is already present. This
repository-specific four-flag selector is under 100 lines and explicitly handles
uncertain comparisons and both rename paths. Build it here without a new action,
generic filtering framework or dependency. See docs/ci-scope.md for the input map.

## DevOps responsibility and subject tags live in Morpheus — 2026-10-25

MO-26-10-25-03.01.09. Chris asked for a DevOps persona like the CTO and research engineer,
responsible primarily for timely CI/CD and incident follow-through, with event/deadline wakeups
and deeper reasoning when needed. He accepted avoiding a forever chat; durable incident records
and bounded reasoning preserve context while the existing controller remains the effect owner.
The skill uses the existing canonical/mirror/generated-guide/scaffold-pointer path. Source
availability does not claim that a new live supervisor has been deployed.

Chris also explicitly wants multiple tags on Morpheus's own roadmap tickets and worklogs,
regardless of separate Paperclip exploration. `tags` is optional open-vocabulary subject metadata;
CI/CD or infrastructure work uses `engineering` and `devops`, with narrower tags added as useful.
Tags confer no owner or authority. Legacy records remain valid, no blanket historical tagging is
performed, and a queue can later project this contract without becoming its source of truth.
Existing Zod/frontmatter/Node APIs fit these small domain fields and deterministic reads; no
additional generic tag framework or dependency is introduced.

## Codex-Claude installer probes exact shared tool-name contracts — 2026-10-25

MO-26-10-25-05.52.02. The installer validates each installed MCP server by the exact set of
names in one shared contract that also drives the server's registration loop. Counts are not a
contract: adding the remote pool tools correctly grew the Codex-facing server from nine to twenty
tools and made a valid installation fail its stale count assertion. A failure names the missing,
unexpected and observed tools, and the installer prints that message before restoring the prior
copy. Keep this as a small dependency-free module beside the server entry points; a second schema
or generic contract package would add a drift surface rather than remove one.

## Verify cancelled SourceCI by exact provider lineage — 2026-10-25

MO-26-10-25-04.11.25. A repair can have unstarted cancelled Actions jobs and a
newer successful SourceCI run at the same reviewed head in different check suites.
The source-repair verifier may discharge only those cancellations through exact
provider identities, complete/latest inventories, unique job context and a stable
finite reacquisition; genuine failures, pending/unknown and external cancellations
remain blocking. The authoritative current SourceCI contract permits floated control
refs to advance. Retain their resolved provenance and reject contradictory immutable
pins, rather than requiring incidental SHA equality across runs. Same-run rerun
supersession remains unsupported. This is a small GitHub repair-domain join using
existing Zod/API seams, so no generic retry framework or dependency is introduced.
Runtime worker adoption remains a separately qualified normal operation.

## Workflow status functions stay in supported conditionals — 2026-10-25

MO-26-10-25-05.37.37. GitHub rejects status functions in step environment and
script expressions before native jobs start. Capture native failure with a
failure-only step conditional and a literal true output, before artifact stages;
an absent output never selects diagnostics. Keep all-selected admission and
allowed-skip/test rules unchanged.

Adopt actionlint 1.7.12 (publisher release 2026-03-30; twelve direct and two
indirect Go dependencies, distributed as one static binary), rather than building
an Actions expression parser. Morpheus enables a default-off reusable Node CI
input and verifies the official Linux X64 archive's SHA-256 before executing it
inside the existing required check. Real checker regressions cover unsupported
status contexts. No runtime package, new runner job or generic parser is added.

### 2026-10-26 — Concise research records with detailed appendices

Research records put the ask, implementation, plain-language result and decision in the body.
Per-item evidence, formulas, commands, digests, spend detail and review records live in bottom
appendices. Ratio-based metrics retain their existing definitions and selection rules, while
headline values are presented as percentages and bias direction. Issue #497; no new module
or dependency is needed for this guidance change.

## CI receipts preserve workflow identity — 2026-10-26

Issue #492 proves that required-name matching does not make a later metadata job
replace an earlier failed CI job. Deduplicate only the same named job within one
Actions workflow ID. Display names may collide; different workflows and commit-status
contexts remain separate. External checks without a workflow retain suite identity, and missing suite identity refuses
the receipt. This corrects the existing GitHub-specific reducer using the current
GraphQL query and Map; no generic module or dependency is introduced.

### 2026-10-26 — Reject explicit IDs with pm ship --check

The explicit-ID command is a deliberate manual shipping escape hatch; `--check` is
a merged-PR reconciliation drift report. Combining them now fails before any item
write, instead of silently mutating files. This existing CLI guard needs no generic
module or dependency. Issue #421; MO-26-10-26-12.12.30.


Human-authorized campaign spending can explicitly remove internal holds — 2026-10-26

Chris directed this campaign to spend as needed inside its existing350 total and notify
him when it runs out, instead of blocking on parked internal maxima. An optional durable
ledger policy records campaign/cap/human reference/time through normal audited Store CAS.
It changes ordinary admission to recorded spend plus the current bounded request; it never
rewrites old reservations, invents zero settlement or changes configuration/subscription
limits. Default ledgers retain the reserved-liability guard. Status distinguishes zero
internal holds from unsettled operations and a remaining recorded-spend budget, not provider
credit or a final invoice. Delayed/concurrent costs are an explicit tradeoff, not a hard
spend guarantee. Existing Zod/canonical hash/Store suffice for this small domain-specific
change; no generic grant framework, financial registry or new dependency is introduced.

## Hard blockers need evidence and exhausted reasonable options — 2026-10-26

MO-26-10-26-15.37.42. Chris requires the delivery session and shared DevOps persona to document
what failed, why it prevents progress, alternatives tried with outcomes, remaining options and
the smallest external action needed before declaring a hard blocker. Reasonable authorized
diagnosis or recovery continues without waiting for a human prompt. The CTO guidance uses the
same record and honors an explicit engagement spending policy instead of inventing internal
holds. Default reservation accounting remains available; a campaign-specific spend-as-needed
direction does not increase its cap, erase expenses or waive review, credentials or uncertain
effect safety. Existing canonical/mirror/generated-guide distribution is sufficient.

## Project skill discovery uses loader-native entrypoints, not a second index — 2026-10-27

MO-26-10-27-13.11.05. `.agents/skills/*/SKILL.md` and `.claude/skills/*/SKILL.md` are already the
indexes each provider loads, so projects do not carry a duplicate `morpheus-skills.json`. A typed
Morpheus registry classifies project-facing skills and drives scaffolding, `skills list --json` and
idempotent missing-entrypoint sync; descriptions are parsed from the rendered frontmatter rather
than repeated. Existing project-owned files are validated but never replaced. Canonical skill
directories must be classified as project-facing or Morpheus-only, and tests reject omissions and
provider drift so future additions cannot remain undiscoverable in managed projects.

## Gemini meeting intake shares mechanics, while projects own topology — 2026-10-27

MO-26-10-27-13.40.43. Evo's pilot became reusable when Lakina needed the same intake. Morpheus owns
the discovery schema, topic-policy validation, source-identity deduplication, immutable Git reader,
bounded search, optional projection and notice gate. Each project config owns its people, account,
topics, canonical storage, optional destinations, timezone and explicit notification authority.
Same-repository notes require no projection; historical imports never create actions or notices.
The shared guide retains source interpretation, redaction and participant resolution as agent
judgment, and factual notes remain separate from later interpretation. Considered `simple-git`
4.0.2 (published 2026-09-26, five direct dependencies); retained Node's argument-safe Git process
call because the adapter is small and the pilot already proved that boundary.


## Evo CD supervision reads fresh state and retains operating authority — 2026-10-28

Chris explicitly requested fresh live state on each heartbeat and authority to
read and write supported recovery within the existing campaign mandate. A cached
private checkpoint is orientation, never a substitute for current controller and
provider facts. Failed acquisition is unknown; quiet notifications do not suspend
diagnosis or ordinary repair. Repeating invocations, checkpoints or next-check
clocks does not renew delivery progress. This changes supervision, not source
review, CI, credential scope, ownership fences or uncertain-upload safety. Actual
runtime adoption and installable TestFlight receipts remain separate evidence.

## New Gemini notes put decisions and work before detail — 2026-10-28

MO-26-10-28-12.35.17. Discovery version 2 notes declare `note_format: priority-first-v1` and lead
with an executive summary, key decisions and key action items before detailed context, discussion
and open questions. Each headline section contains useful prose or an explicit `None recorded.`;
CI validates the declared structure, and immutable projection refuses malformed bodies. Version 1
and unversioned notes remain valid history. Considered `mdast-util-from-markdown` 2.1.0 (published
2026-10-03) and `marked` 18.1.2 (published 2026-10-26); kept a small domain-specific fenced-heading
scanner instead because this boundary needs only three level-two headings and no Markdown AST.

## Public meeting-intake code uses synthetic topology — 2026-10-28

MO-26-10-28-13.40.15. Morpheus keeps reusable schemas, validation, immutable reads, formatting and
skills public, but its fixtures and examples use synthetic organizations, identities, addresses,
domains and notification targets. Real collaborators, source accounts, repository topology, group
aliases, watcher prompts and delivery journals belong in private project profiles or ignored local
state. A current-note completion notice waits for the verified factual record and any required
projection, not for separate action promotion; it states whether actions were recorded or remain
unpromoted. Historical notes still cannot notify. This removes project data from current fixtures
without rewriting already-public Git history, which needs a separate owner decision if desired.

## Superseded conventions runs pass under a name nothing requires — 2026-10-28

MO-26-10-28-14.08.43. A conventions run whose event head is no longer the PR head used to fail
silently. Now it passes with `superseded by <sha>` and runs no checks, but it reports as
`pr / superseded` and never as the required `pr / conventions`.

An in-step pass was not enough. It would attach to the old SHA, which becomes the head again if
the PR is force-pushed back to it. The pass would then read as a required green until a new run
reports, and indefinitely if none is triggered.

A job's name is fixed before its steps run, so a small `head` job decides first, and it needs proof
that the PR moved after the event: a live copy strictly newer than the payload. All of the
following fail `pr / conventions` with their reason:

- a lagging, equal-time or malformed read;
- a failed or cancelled `head` (the required job uses `always()`, because a skip would satisfy
  protection);
- a move after `head` decided.

`cancel-in-progress` stays out, because a cancelled required check blocks merges. The costs:

- one small extra job per conventions run;
- a new `pr / head` check that is not required;
- a later `pr / conventions` check run. GitHub creates it only once `head` finishes: about 6 s
  normally (21:52:32 against 21:52:38 on #544), and minutes under a runner backlog.

The third cost lengthens a window that already existed. When approval is withdrawn on an unchanged
head (a review label removed, the `review-record:` line deleted), the head's older pass stands as
its only conventions result until the new run reports. That pass is a genuine check of the same
tree. A manual merge or a GitHub Manager sweep in that window could still use it. This was accepted
as the price of never letting a superseded pass carry the required name.

## Profiling reads every Codex rollout; the floor waiver is printed, not recorded — 2026-10-28

MO-26-10-28-14.11.57. `morpheus profile` reads Codex's live `sessions/` and flat
`archived_sessions/`, plain `.jsonl` and in-place-compressed `.jsonl.zst` alike, and counts a
session found in two files once, keeping the copy written last. Every session row carries its
`source`, and the report opens with per-source counts so a before/after comparison shows what it
read. Decompression uses Node's built-in `zlib` zstd (Node 22.15+). Considered `fzstd` 0.1.1
(pure JS, last published 2024-03) and `@mongodb-js/zstd` 7.0.0 (native bindings, 2026-07); adopted
neither because the runtime already ships it. An older Node reports each compressed file as
unreadable rather than failing the run.

The trivial-diff review-floor waiver is reported as a `waived` finding under its own rule,
`review-floor`, and `review validate` prints the same `waived: review floor (trivial diff: N
non-test, M test lines)` line. Printing is enough: CI logs carry it at the time, and the size is a
pure function of the committed record and Git range, so it can be recomputed for any merged pull
request. A record field would be redundant with that computation and, being written by the author,
would contradict the decision that the author never declares the size. The distinct rule keeps
the two consumers that read `checkLocalReview` as a validity oracle — the GitHub Manager's
author-record recovery and CD repair verification — refusing an `agent-review` opt-out while
accepting a validated record that relied on the floor waiver.

## Blocked repair reports are evidence-bound candidates requiring CTO corroboration — 2026-10-28

MO-26-10-28-14.29.09. Chris requires proof of every practical authorized route before a DevOps agent may hand a hard blocker to its CTO. The existing worker completion owner validates a bounded versioned proof in result evidence, bound to the exact task, invocation, fence, frozen context, accepted claim and lease expiry. Unsupported or stale claims remain retained attempted reports and continue diagnosis; valid shape is only a digest-bearing CTO-verification-required candidate. The CTO corroborates critical primary evidence and newest authority, records its narrow acceptance or rejection, and sends practical next actions through the same supported repair diagnostic path. No prohibited attempt is required to fill a count, no self-attested clearance counts, and no schema/new scheduler/dependency is added. This extends the existing domain owner; a generic proof registry would not establish semantic exhaustion.

## Blocked CD analysis wakes on meaningful input, with a bounded recheck — 2026-10-28

MO-26-10-28-13.49.13. After two repair strategies, unchanged completed blocks with a concrete missing capability may wait at most six hours. Genuine task evidence, delivery identity/source/status, workflow completion or executor-quiescence facts wake them immediately; timer clocks and self-generated checkpoints do not. The existing opaque invocation-start receipt stores the frozen prompt context digest, so no schema field or mutable parking cursor is needed and older whole-state writers retain it. Unknown legacy receipts cannot justify suppression. This small domain policy uses the existing hash/store and adds no generic scheduler or dependency. It never grants a missing review authorization or waives admission, ownership or uncertain-upload safety.

## Context refresh is idempotent and certifies from a read log — 2026-10-28

MO-26-10-28-14.08.05. Chris asked for the context protocol's intent to be enforced in code after the
2026-10-07 instruction change did not change behaviour and agents were measured taking receipts
with `cat … >/dev/null && morpheus context refresh`. Refresh extends an unchanged receipt and asks
for nothing. Otherwise, where a provider `PostToolUse` hook is live, each required record is
certified only where this session's `local/sessions/reads.jsonl` covers it at its current
fingerprint: the whole record without a recorded baseline, else the hunks changed since the
snapshot taken with the last receipt. Credit is by content — record lines verbatim in what the tool
returned — rather than by parsing shell commands, and shell output above 20 KB (8 KB for Codex)
earns nothing because Claude keeps ~30 KB in the hook payload while showing the model a 2 KB
preview. Evidence is content-addressed and read across every worktree of the repository. The hook
enforces only after it has run and understood a result in this provider session; a human terminal,
unwired project, untrusted Codex hook or unknown payload shape stays on the assertion with a
warning, and `MORPHEUS_READ_EVIDENCE=off` is the declared escape for a hook that cannot see a read.
Receipts stay local and startup still never certifies. Considered `diff` (jsdiff, zero runtime
dependencies) for the hunks; used Git's `diff --no-index`, already required by every session
command. No new dependency.

## CI waits cover any run, and a hook refuses the third poll — 2026-10-28

MO-26-10-28-14.09.01. Transcripts showed polling rose after `wait-ci` shipped and the most
repeated polls watched release runs by id, which `wait-ci` could not take. `wait-ci --run <id>`
and `--workflow <name|file>` reuse the PR-mode loop, digest and exit codes; the run's own
conclusion decides. Instructions alone had not moved behaviour, so `context install` and `init`
wire a PreToolUse guard on `Bash` (Claude Code and Codex share the schema and the tool name) that
allows two polls of one target per session and refuses the third with the exact `wait-ci`
command. It fails open on every error, and its state lives in the **primary** checkout's ignored
`local/sessions/`, because `pm cleanup` refuses a task worktree holding any other ignored file.
`doctor` names template rules missing from a consumer `AGENTS.md`, since the scaffold is written
once. Considered `shell-quote` 1.12.0 (modified 2026-10-02, no dependencies) for finding `gh` in a
command line; built a ~60-line splitter instead, because the guard also needs `$(`, backtick and
comment boundaries and a runtime dependency in every install is not worth a hook prefilter.

## Trunk rescues stay local unless the repository is private — 2026-10-28

MO-26-10-28-15.37.55. Chris, in chat: *"For public repos, we don't have to automatically push
rescued changes."* This supersedes the publishing half of **A dirty trunk checkout is rescued to a
draft PR at session start** (2026-10-08) and of its refinements in **Trunk rescue resets IDE
churn…** (2026-10-28, #542) for every repository not known to be private. The trigger was
morpheus #452, a rescue draft that published an agent's private working document, a Tailscale
hostname and local paths. Closing a PR unpublishes nothing, and the age-out keeps the branch. At
Chris's request #452 was closed and its branch deleted the same day, with a private copy kept under
the ignored `local/rescued/`.

- *Publish only when every repository reads `PRIVATE`.* `context brief` asks
  `gh repo view <owner/repo> --json visibility` for the push remote's push and fetch repositories
  and, on a fork, the trunk remote's. Public, `INTERNAL`, a remote that is not on GitHub, a missing
  or failing `gh` and an unparseable answer all keep the rescue local: unknown is public. Remotes
  are identified from configured URLs and from where a `pushInsteadOf` rewrite actually sends the
  push. A rewrite to anywhere that is neither GitHub nor this machine is unknown. `gh` is asked for
  `github.com/<owner>/<repo>`, so `GH_HOST` cannot answer for a same-named repository elsewhere.
- *Cache for one hour, never a failure.* Answers live in the primary checkout's ignored
  `local/sessions/repo-visibility.json`, and only where Git ignores it. The item proposed about a
  day. One hour was chosen because a repository can be made public at any time, and a stale
  `PRIVATE` is the one cached value that publishes; the cost is one `gh` call per hour of rare
  rescues.
- *Local means local.* The same private index, content proofs and reset; then no push, no PR, and
  the branch is never deleted automatically, because it is the only copy. The brief prints the
  branch, diffstat, reason, `git switch`/`git cherry-pick` to recover and the two commands to
  publish deliberately. `doctor` and `doctor --all` list every `wip/trunk-*` branch with no
  remote-tracking ref on any remote, from any checkout, since no PR or age-out will surface it.
- *Dedupe matches a local branch alone in local mode* (the same replay), because there is no PR to
  require. The churn reset, the replay rule and the private-repository age-out are unchanged.
- *Published text says less everywhere.* On private repositories the commit message and PR body
  name the trunk branch and the short host label, never the absolute checkout path or the full
  hostname. This departs from the item's "private repositories are unchanged, PR body included".
  The task brief that relayed Chris's decision asked for it for every repository, as a cheap
  privacy improvement.

No dependency: `gh`, native Git and the existing replay.

## Doctor reports Codex hook trust, read-only — 2026-10-28

MO-26-10-28-17.16.16. Codex runs a repository's `.codex/hooks.json` only after `/hooks` trust and
says nothing when it declines, so a wired, untrusted read hook silently returns `context refresh` to
the bare assertion. `doctor` now names each hook Codex will not run (never trusted, changed since
trusted, switched off, or in an untrusted project) and where to run `/hooks`. It reproduces Codex's
trust key and hash from Codex's source (0.163.0–0.165.0) and its tests pin hashes Codex itself
computed; a hook it cannot reproduce reads "unverified", and an unreadable config reads "unknown",
never "untrusted". **It never writes `~/.codex/config.toml`**: trust is the user's security decision
and the desktop app rewrites that file. In a linked worktree it reports the main checkout's file,
because that is what Codex runs there.

Adopted `smol-toml` 1.9.1 (published 2026-10-09, zero dependencies, BSD-3-Clause) to read the file:
config.toml is arbitrary TOML that Codex and other installers edit, and a hand-written reader that
misparsed a form it did not know would report trusted hooks as untrusted. Considered asking the
installed Codex through `codex app-server`'s `hooks/list`, which is authoritative and was used to
verify this; rejected as `doctor`'s mechanism because the API is marked experimental and it would
start a Codex process per project on every run.

A user-level, trust-once-per-machine design is written up in the context-freshness runbook and
filed as its own item rather than built here, because it writes the user's live Codex config.

## HQ section links are a layout-mounted component, built rather than borrowed — 2026-10-28

MO-26-10-28-23.32.51. Chris asked for a copyable `#section` link on every HQ heading. He wanted it
at the design-system level and in Morpheus, so existing pages are covered without being edited.
`morpheus-kit/section-links/react` is mounted once in the HQ layout and finds headings in the DOM.
The alternative was a `<Heading>` component, which would reach only the pages someone changed.
Considered `anchor-js` 5.0.0 (last published 2023-01) and `rehype-autolink-headings` 7.1.0
(2023-11). Both inject a link node into the heading. React erases that node on the next text
update, and an injected node inside a not-yet-hydrated Suspense boundary forces that boundary to
render again on the client. The rehype plugin also covers only Markdown. Neither copies to the
clipboard. We built about 300 lines with no new dependency: one floating icon, and an `id`
attribute as the only write into a heading. That attribute logs a development-only hydration
mismatch in such a boundary; production is unaffected.

## Incomplete independent reviews resume within the ordinary cap — 2026-10-30

*Superseded the same day where the entry at the top of this file is broader ("Reviews never wait
on approval inside five turns, and any fresh reviewer may continue", MO-26-10-30-14.56.24): the
ordinary cap is five turns, not three; the continuation may be a fresh reviewer, not only the
original; and turns after finalization need authorization only beyond the five. What stands from
this entry: no authorization to resume an incomplete turn, the incomplete verdict preserved, and
every version 2 turn measured above zero.*

Chris clarified that asking for approval merely to let the original reviewer finish an incomplete
review was unintentional. The author may resume that reviewer after providing missing evidence or
fixes while an ordinary turn remains. Preserve the incomplete verdict, the original reviewer,
per-turn timing and budgets, and the three-turn cap. This supersedes the 2026-09-28 and 2026-10-08
decisions requiring `humanAuthorization` after every incomplete turn. Authorization still governs
extra substantive turns beyond the ordinary cap and turns after finalization. The review validator,
reviewer prompt, runbook, architecture, and agent instructions now state the same rule.

## Simplicity first: a design earns its complexity — 2026-10-30

MO-26-10-30-15.28.23. Chris audited a CD pipeline that had been failing for a long time and found
that much of its friction came from complexity and gates. He had asked for some of those gates, and
agents then built them stricter than he meant. The entry above is one instance. His rule, for
Morpheus and every Morpheus project: every design or plan, small or large, starts from the simplest
version that meets the requirements, and gets one quick simplification pass before implementation.
Complexity, gates and authorization requirements are added only when the system's observed
behaviour proves them necessary. When two designs give the same result in the common case, fewer
parts and fewer lines win. A requested safeguard is read narrowly. Only a check that protects users
may block: tests, device gates, signing and upload verification. Quota, approval and bookkeeping
checks warn. This is the rule Chris gave in the same audit. Agents ask before tightening a
safeguard. Reviewers apply the same preference. A simpler version with the same
behaviour is a minor finding. A gate, approval step, state, option or mechanism that the
requirements do not need is substantive.

The rule lives in `architecture.md` §2 (principle 11), in `AGENTS.md` and the scaffold template,
and in the independent-review contract and rung-2 persona. `doctor` names it in any project whose
`AGENTS.md` lacks it, which is the existing route for template guidance. It is deliberately not a
CI check or a required artifact: a check that demands evidence of a simplification pass gets
ceremony, as the folder-README decision found. It removes no existing gate. Each removal remains
its own recorded decision. No dependency.

## iOS delivery becomes stateless; CD V2 is retired — 2026-10-30

MO-26-10-30-16.04.16. After CD V2's first ten days (17 failed deliveries, a four-day staging stall
behind a repair that needed an approval that never came), Chris decided, as owner:

- **Checks that protect users block; the rest warn.** Tests, the physical-iPhone gate, Firebase
  rules compatibility, signing and upload verification block. Process checks warn or go.
- **No quota gates.** Exceeding agent quota is a warning: "get it working and get everything
  calibrated before I worry about any agent token quota".
- **Retire the validation-campaign machinery**: fault injection, campaigns, drills and the
  proofs built for the eight-delivery campaign. It was only a means to get the system working.
- **One Morpheus version, the latest**: "We should just have the latest one." A consumer's CD
  references Morpheus `main` in one place, with no per-file pins or import manifests, and hosts
  run the same reference.
- **Simplify the ledger as the lead judges best** ("I trust your judgment").
- **Production builds fresh `main` like staging, with no source-age wait,** and differs only by
  running more automated tests. CD deploys the Firebase rules for the source it ships.
- **Independent review allows five automatic rounds for every Morpheus project, and reviewers
  block only on substantive issues.** This supersedes the three-turn cap once the review-policy
  change implementing it merges; until then the runbook's cap applies.
- Host Xcode and dependency version pinning are out of scope here; Chris owns them separately.

The lead's design call, within that mandate: **replace V2 with one stateless run per slot rather
than slim it.** Nearly every V2 mechanism existed only to serve its own ledger and controller:
configuration digests and their migrations, reserved and burned build numbers, fences and leases,
pinned runtimes, the campaign and the repair queue's quota gates. With build numbers from App Store
Connect, config read from `main`, fresh `main` every slot and a single repair owner, nothing is left
for a controller to own. The ledger becomes GitHub's run history plus one annotated receipt tag per
delivered build, and the old state branch is archived by tag, not rewritten. Repair has one owner
(a fresh, time-boxed steward session started by a credential-free health check), and one
independent watchdog texts Chris. Evo's legacy release lanes already proved the stateless shape;
it gains the phone gate, rules deployment for the exact source and an internal-availability
readback. Full design and stages: architecture.md §18.2 "Stateless iOS delivery".

On Evo's cutover this supersedes the CD V2 decisions in this file, including:

- **CD V2 owns delivery through internal availability** (2026-10-18), and its refinements for
  cancelled-dependent proofs, accepted-proof reuse, empty external tester lists, cancelled
  SourceCI verification and physical-device proof envelopes;
- source finance, the spending policy and source-age waivers;
- the native and Claude repair executors, quota startup bounds, hosted repair credentials and model
  quota, and live provider route diagnostics;
- repair diagnostics, blocked-repair proofs and wakes, source floors, and the 2026-10-28
  supervision mandate;
- the macOS host supervisor shipped as templates copied from an exact commit.

Three decisions stand:

- **Wait for explicit internal beta readiness** (2026-10-20). V3 still requires internal readiness
  before it calls a build delivered.
- **Artifact admission snapshots the source before uploading** (2026-10-23). The bounded artifact
  helper that Morpheus `ios-ci` runs keeps that contract.
- **External TestFlight follows internal acceptance** (2026-10-19). External distribution is now
  reported as a warning.

No dependency: existing GitHub concurrency, Morpheus reusable workflows and the upload action's
automatic build number.

## Superseded workflow cancellations retain exact run identity — 2026-11-02

Issues #564/#577: a complete current-head census can contain an empty cancelled duplicate
beside its successful replacement. Compare stable workflow IDs and creation time/run ID,
never display name or response order. Ignore only the older cancellation after a successful
replacement, or wait while that replacement is pending. Preserve genuine failures, unmatched
cancellations and the final job-rollup check. This corrects the existing GitHub-specific
census with native Map/Date operations; no generic module or dependency is needed.


## Read-only infrastructure reporting stays outside operational authority — 2026-11-06

MO-26-11-06-15.15.12. The approved internal dashboard outcome uses the optional host package
for strictly read-only filesystem observations and one-shot HTTPS reporting; consumers own scoped
ingestion, private latest-state projection and admin UI. Never reuse mutating status/recovery
helpers. Quota reads exact stored gateway account IDs, never active refresh/model probes; account
identity and worker host are separate. Local placement/admission configuration stays authoritative.
Pinned systeminformation5.33.19 (875133 unpacked bytes, no dependencies) supplies platform metrics
and hardware inventory rather than new platform parsers; existing Zod4.1.12 validates the closed
wire shape. Both remain optional host dependencies, outside ordinary Morpheus installs. Source
clearance, protected CI and real consumer enrollment/deployed acceptance remain outstanding.


## 2026-11-06 — Complete read-only infrastructure observations

Keep the existing optional reporter and bounded projection. Reuse native devicectl and the
canonical Factory proof validator. Use native fetch for domain-specific exact-ID GitHub and
supported provider usage reads, with shared bounded decoding. Existing pinned Zod and
systeminformation cover the package boundary and hardware. No new production dependency,
scheduler or control framework is required. A separate optional org-runner credential is scoped
to enrolled identities. It does not replace repository credentials. Owner dispatcher inventory
adds observations while preserving required state publication and existing Linux lifecycle.

## Compare bounded startup and Tantivy on real tasks — 2026-11-07

Use a temporary 60/20/20 context rollout. Assign top-level sessions once to
bounded startup with Tantivy, bounded startup with ripgrep, or full decisions
and lessons with ripgrep. Omit the human inbox from the trial. Asynchronous
human–agent communication is moving to Firebase, with Firestore as the system
of record. The replacement is in progress.

The frozen comparison covered 498 queries, including 257 descriptive queries
across 249 evidence groups. At 1,000 and 2,500 returned tokens, bounded ripgrep
had 72.7% and 79.5% descriptive recall at 84.4 and 121.0 ms mean query time.
Tantivy with 16-line windows and stride 2 reached 87.6% and 90.4% at 10.2 and
15.0 ms. In the paired Tantivy run it returned about 310 fewer tokens at the
larger cap than stride 4. Those measurements used a resident worker and mostly
work-log lookups. CLI startup, whole-task success and the cost of follow-ups
need measurement under normal use.

Use the same search source scope, citation format and return budget guidance in
all arms. The required core remains a declared set of source files. A search
cache or query result cannot certify that a session read its core. Retain
only bounded local timing and token traces, and review context reminders
separately from changed requirements.


## Tantivy is the only project-record search engine — 2026-11-09

MO-26-11-09-22.31.46 supersedes the engine and startup assignment in
[the context search trial](#compare-bounded-startup-and-tantivy-on-real-tasks--2026-11-07).
The benchmark showed better recall and lower query time with Tantivy. Chris retired the
comparison after reviewing live adoption. MCP and CLI use the same pinned Tantivy binding;
a broken runtime reports an error instead of switching engines. Profiling and historical
traces stay. Existing projects with valid compact startup records keep compact startup,
and other projects keep full required reads. The installer uses the existing Tantivy
Python binding with its published wheel hashes; no additional search package is needed.

## Compact context is the default for managed projects

The owner adopted Evo's startup policy for the fleet. New scaffolds declare the
small project core. Existing projects adopt it in their manifests through
reviewed changes. Full canonical reads remain the fallback. Search for the
task's governing records once the task is known, and open the human inbox when
handling replies. Write brief decisions and lessons inline under descriptive
headings. A longer record may have its own file. Maintain one authoritative
body per record. Lakina consolidates its existing records into the two root
files and moves its mandatory startup rules into its declared core.

Supersedes the fleet rollout policy in [Tantivy is the only project-record
search engine](#tantivy-is-the-only-project-record-search-engine--2026-11-09).

**Fleet workspace authority is an operator policy, separate from attempt intent** — 2026-11-15.
MO-26-11-15-01.02.23, #707. A workspace policy fixes the complete source repository set,
primary project, execution profile/sandbox, comparison commits and credential-companion
manifest/revision references. A controller supplies only the exact published source commits.
Normalize and hash the policy before placement, then retain the complete binding through
execution, continuation, recovery and receipts. Protected operator configuration grants one
dedicated non-root execution identity access to that workspace; writable source checkouts do
not make configuration or other tenants' stores writable. Reuse the project's normal trusted
credential wrapper under separate account authorization, without forwarding supervisor or
release credentials. Each checkout has a local pinned comparison snapshot and full ancestry,
so default-branch fetch/merge-base checks need no upstream credential. The controller owns
GitHub delivery. Keep existing admission, leases, reconciliation, capacity, quota, Xcode and
review/release boundaries. Synthetic source qualification is distinct from host adoption.
These are Factory-specific policy and Git adapters using existing Zod and Node/Git APIs;
no generic module or new dependency is introduced.

## Speed up CI inside the required job first; defer tool swaps and shards — 2026-11-16

MO-26-11-16-21.10.20. Chris asked which of five CI speed ideas hold up for Morpheus. Measured
on recent Actions runs, the required `node / check` is the whole critical path and the tests
are about two thirds of it, so swapping tools that take 5–15 seconds cannot move it much.
`node-ci.yml` gains a default-off `parallel-static-checks` input that runs typecheck, lint,
the context-runtime install and the verified build concurrently before the tests, in the same
job and with the serial steps' own scripts. Morpheus opts in; other callers are unchanged.

Considered and not adopted now, each with its measurement in docs/ci-speed.md: `bun check`
(Bun 1.4.4, published 2026-10-22, a checker only) and Oxlint 1.94.0 are both far faster and
agreed with `tsc` and ESLint here, but once the checks run concurrently neither is on the
critical path, and each adds a second toolchain and reverses the pinned ESLint contract.
Vitest's native `--shard` is supported and measured, but it needs a second runner and an
aggregating `check` job; that is a separate item. Time-balanced shards and diff-reachable
test selection need custom infrastructure or drop coverage this suite depends on, so both are
rejected. The concurrent step is about forty lines of bash in the workflow; no package or
action is added.

## Default JavaScript and TypeScript lint to Oxlint — 2026-11-17

MO-26-11-17-01.05.07 adopts the previously measured Oxlint migration for Morpheus and
for newly scaffolded Next.js apps. This supersedes the linter decision in the preceding
CI pilot. Morpheus converts the existing TypeScript rules and keeps the positive and
negative lint fixtures. Fresh apps use correctness, React hooks, Next.js and accessibility
rules. Shared workflows run each repository's lint script. Existing projects migrate their
own configuration with positive and negative checks for important local behavior.
The initial version is pinned to the newest release that fits the existing pnpm policy.

## Bind optional single-project Factory credentials to the worker admission - 2026-11-21

MO-26-11-21-15.18.22 extends the existing protected workspace companion implementation to
explicitly enrolled single-project Git workers. The operator's canonical worker config
names the project and pins the exact pointer bytes, companion repo, checkout path and
revision. No controller grant or provider environment changes. The Codex and Claude worker
attaches the ignored symlink on first invocation only; continuation and result recovery
require the same enrollment digest and usable link. Independent termination proof remains
available when a result cannot be restored. This is a Factory-specific extension of the
existing Zod and Node/Git checks; it adds no package or second credential authority.


## Use React Flow for research navigation graphs — 2026-11-23

MO-26-11-23-13.52.55. The existing app study schema supplies screen IDs and
observed transitions. React Flow supplies read-only selection, navigation and
viewport controls. Dagre places the recorded routes from left to right. The
screen list, detail and graph share the viewer's existing selection and URL
history.

React Flow 13.0.2 is MIT-licensed and supports the React 19 consumer stack. It
passes the repository's dependency release age check. Dagre 3.1.3 adds the
layout calculation. The graph module loads separately from the viewer.

## Keyboard and touch access to section links — 2026-12-15

MO-26-12-14-23.55.59 supersedes the single hover-only link in the October 28 decision.
Keep the layout mount, slug rules and one visible icon. Put native links in a single portal
in heading order so users can Tab to them before pointer movement, including after a disclosure
opens. A touch pointer release reveals the action even on browsers that omit a synthetic click.

## Legacy review recovery preserves an archival prefix — 2026-12-21

MO-26-12-21-17.15.17, issue #628. Preserve unknown historical identity/timing as null in a
committed chronological archive and require a fresh measured whole-change review. Carry every
finding forward unchanged and count all archived turns toward the cap. A Git-pinned archive
prevents a migration record from silently trimming its own history; original evidence and
completeness remain reviewer-audited attestations. Reuse Zod, Git and Node structural equality
for this domain-specific extension; no generic dependency or alternate review path.

## 2026-12-24 — Share local Secret Manager access by trusted group

Keep Git-backed credentials as the default. A Google pointer selects a Cloud project explicitly
and only names the secrets a trusted local child needs. Use installed gcloud with its existing
login and the project's Zod dependency. Considered @google-cloud/secret-manager 8.1.1 but its
google-gax dependency and separate application default credential setup add friction for local
CLI users. CI secret ownership and remote worker enrollment stay unchanged.

## 2026-12-25 — Embedded comment media

Use browser MediaRecorder, canvas and the existing bounded JPEG checks. Considered openai 7.82.1 (updated December 23, no required dependencies). The single server-side transcription request fits fetch and FormData. Host authorization stays outside the shareable handler.

## 2026-12-26 — Single-owner HQ credential catalogs

Extend the local provider with an explicit opt-in managed catalog. Use native fetch,
Zod and the Secret Manager REST API for version pins and annotation preconditions.
Considered @google-cloud/secret-manager 8.1.1 (December 17, google-gax dependency).
The CLI already has a gcloud identity and the host already supplies credentials.
Avoid a second token discovery mechanism. Project filters select bindings within
one trust group. They do not grant or restrict Google access.

## Screen QA refreshes only on explicit authentication rejection — 2026-12-28

MO-26-12-28-15.55.47. Considered swift-concurrency-retry 1.0.0 (March 2025,
no package dependencies). One owner-bound credential refresh needs no backoff
or retry scheduler. Keep this policy in Screen QA and leave credential storage
and HTTP status mapping with each host.

## 2026-12-30 — Keep owner guidance in memory

MO-26-12-30-02.24.56 uses the existing Context server, MiniSearch dependency (registry 7.3.0,
zero runtime dependencies) for a small private index and the pinned Firestore SDK 8.7.0
(five runtime dependencies) for transactions and ADC. The project Tantivy cache persists
documents and shares snapshots across worktrees. Keep personal data out of it. A curator
receives evidence with checkpoints. Usage alone cannot modify the model.

## 2026-12-31 — Generate names inside the credential manager

Use the same bounded normalization in the editor and writer. The writer owns uniqueness,
alias reservation and stable IDs on rename. The short domain rules use native Unicode
normalization. Adding @sindresorhus/slugify and its two dependencies would still require
the manager-specific allocation logic. Enroll isolated managers outside the shared
writer's authority. Leave existing bindings and reader grants unchanged.
