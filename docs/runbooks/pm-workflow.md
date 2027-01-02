# Project-management workflow — claims, ids, blocking, PR contents

**Read this when** you file or claim an item, need to block or resume one, open a records-only or meeting-note PR, use a waiver, or `check pr` refuses your PR. `AGENTS.md` keeps the one-line rules.

## QA batch links

Resolve a receipt in the reporting Firebase project before filing. Use the full
batch UUID for lookup. A short receipt may belong to more than one batch.

```sh
morpheus pm qa-batch 12345678-abcd-4000-8000-000000000001 --json
morpheus pm new roadmap "Fix picker" --qa-batch 12345678-abcd-4000-8000-000000000001,EX-QA-A7B,example-app,ios
morpheus pm link-qa-batch EX-014 12345678-abcd-4000-8000-000000000001,EX-QA-A7B,example-app,ios
```

Repeat the flag for multiple batches. Link the same batch to each related item.
Each `qaBatches` entry stores only `id`, `reference`, `project` and `platform`
(`ios`, `macos`, `web` or `tvos`). A legacy receipt such as `QA-12345678-ABCD`
must match the UUID. Commit linked records on the task branch. Keep evidence private.

Lookup refreshes origin and returns matching remote claims, local roadmap items
(including shipped ones), and local worklogs joined by `roadmap` or explicit
`qaBatches`. Check for errors before assuming a batch has no matches.
Blocked worklogs snapshot the links. Enrolled Work Station queues include the
links on creation, claim and block. The listener displays the receipts to members.

## Links in new project records

Link the source a future agent would need to understand a constraint, a dependency, a prior
attempt or a follow-up. Use relative Markdown links to specific sections where possible.
Keep the worklog's `roadmap` field and the roadmap's `prs` and `issues` fields current.
When a decision replaces an earlier one, write `Supersedes: [prior decision](...)` and
link the exact heading. Ordinary links describe related work. Add links as part of writing
the record, wherever they help explain a decision or outcome.

## Claiming and roadmap ids

**Claim work before starting it:**

```sh
morpheus pm claims           # what is already taken
morpheus pm claim MO-014     # stakes the branch on origin, sets in-progress, pushes
```

The remote branch **is** the claim — `pm claim` refuses if `origin` already has `mo-014-*`.

**Roadmap ids come from the clock** — `MO-26-08-01-15.26.34`, `PREFIX-YY-MM-DD-HH.MM.SS` in
**Pacific time on every machine**, not the author's local zone. A fixed zone is what makes ids
from different contributors comparable; a local one silently reorders the board the moment two
people are in different places.
No remote is consulted because none can help: a fork contributor's `origin` is their fork, so no
query would say which ids Morpheus has issued. On collision the seconds field steps forward, so a
fan-out gets `:34 :35 :36 :37` and ordering survives. **Name the slug like a branch.** `morpheus pm new roadmap "<title>" --slug update-roadmap-ids`
— verb-noun, two to four words, ≤ 32 characters. It is a handle, not a summary: the description
belongs in the title and body, and the id above it is already unique, so the slug does not have
to be. Omitting `--slug` derives one from the title, which is a fallback rather than the intent —
"Roadmap ids become timestamps, not a coordinated integer" derives to
`roadmap-ids-become-timestamps` where `update-roadmap-ids` says as much in half the space.

Items migrated from the old integer scheme read `MO-26-07-29-045`: their own creation date plus the
old number, so `grep MO-045` still resolves against git history that cannot be rewritten.

`morpheus pm migrate-ids` also **repoints structured references** — `roadmap:` in worklog
frontmatter, which a tool would otherwise fail to resolve. Prose mentions are left alone
deliberately: the number is still in the new id, and rewriting narrative in a historical record
edits the past rather than repairing a link.

**Goals and requests are still sequential**, and for those `pm new` allocates against the remote
as well as the item files, because the files only hold ids that have already merged — an id
another session holds sits on its branch and nowhere else. If `origin` cannot be reached it still
allocates, but says so; treat that id as provisional until `pm claim` accepts it.

**Never create the branch by hand.** `pm claim` derives it from the item id, so the two cannot
disagree; hand-naming has already failed `check pr` twice by referencing an id that did not exist
yet.
Never start an item without claiming it; another agent, possibly on someone else's machine,
may be on it. Move the item to `review` when you open the PR. Merging deletes the branch and
releases the claim.

Use **one worktree per implementation task**, not per conversation. Read-only investigation
needs no new worktree. `pm claim <ID>` from a shared or unrelated checkout prepares a detached
worktree at freshly fetched trunk and prints its absolute path. It moves only that item's new,
untracked intake file; existing items come from trunk. Read the destination's records, refresh
context there, then repeat `pm claim` there to stake the branch. No receipt is copied automatically.
An already isolated detached worktree can claim directly after reading and refreshing.

For an iOS roadmap task in an enrolled Xcode project, add `--ios` to the claim command. After
the claim succeeds it runs the [optional Swift pin update](../swift-packages.md#updating-an-xcode-pin-during-ios-work)
in the claimed worktree. The preparation-only pass never writes a pin.
New worktrees are allocated under `~/.morpheus/worktrees/`, outside the source checkout and
system temporary storage. Set `MORPHEUS_WORKTREE_ROOT` to an absolute directory path to select
a different device-local root; relative paths, empty values and unexpanded `~` are refused.
For example, `MORPHEUS_WORKTREE_ROOT="$HOME/worktrees" morpheus pm claim <ID>`.
The root contains a repository-specific subdirectory keyed by the common Git directory.
Existing task worktrees remain usable at their original paths, including when this setting changes;
resume never moves their uncommitted work. `pm worktrees` warns about checkouts still under the
current system temporary directory. Finish and clean those tasks normally; new claims use the durable root.
A recovered remote-only claim uses the current root. Cleanup retains the same merge, activity and
local-data proofs at either location. Roots on another filesystem are supported: intake and
archived search state are copied before their originals are removed. Copy failure retains the source.

Use `morpheus pm resume <ID>` to continue an explicitly named existing task. It reuses the
worktree holding its claimed branch, or checks out that branch in a worktree when needed.
Preserve its commits and edits; fetch and integrate trunk explicitly when behind. A resumed session
must not silently attach an unrelated request to its old task. Provider session IDs associate
sessions with tasks; `--session-id` on claim/resume supplies one explicitly (Codex defaults to
`CODEX_THREAD_ID`). Without an ID, the currently checked-out claimed branch identifies the task.
Do not run concurrent authors on the same task worktree.

If startup reports a missing bound worktree, verify the task's disposition. For a completed
task, run `morpheus pm unbind <ID>` from the primary checkout for the affected session, then
retry `morpheus context brief`. Supply `--session-id <id>` if the runner does not provide the
affected session ID. This clears only the matching session association. For an active task
with a remote claim, recover its worktree through `pm worktrees` and `pm resume`.

After the task PR has merged, return to the primary checkout and run
`morpheus pm cleanup <ID>`. The command verifies the exact merged PR and current trunk,
then removes only that task's clean, unlocked linked worktree and its obsolete local and
remote branch refs. `--dry-run` shows whether it can do so. An open PR, local edits,
another session binding, an open process in the checkout, an ambiguous claim, or missing
evidence leaves the worktree in place. If process activity cannot be checked with `lsof`,
cleanup refuses removal. For an unclaimed
prepared checkout, it requires Morpheus's preparation marker and proof that its HEAD
is on current trunk. Ignored local files are preserved except reproducible `node_modules`
install caches and a single validated Morpheus receipt at
`local/sessions/<worktree-hash>.json`. Any other file or symlink under `local/` keeps the
worktree in place. Session bindings persist after a session exits. If cleanup finds one from
another session, confirm that session has ended before using `--release-stale-sessions`;
the command still checks for open processes and preserves all other safety proofs.
`morpheus pm worktrees` inventories legacy sibling worktrees;
`morpheus pm worktrees prune` clears only Git registrations whose directories are
already missing and unlocked, preserving their branches. Pruning reads Git registrations
from the caller checkout; it does not require a full inventory of other checkouts. Existing
directories (including those missing their `.git` file), locked registrations, and all branch
refs remain untouched. Removal touches only the matching Git administrative registration,
never the checkout directory, so a concurrently restored checkout keeps its files (its
registration may need repair). `--dry-run` lists eligible registrations without removing them.
Branch-only cleanup after a worktree registration is gone still requires manual resolution.
Do not delete directories directly: Git registration and branches
must be reconciled together.

## Blocking

**When you hit real ambiguity, block — do not guess:**

```sh
morpheus pm block MO-051 --needs "which model, and whose subscription pays for it"
morpheus pm unblock MO-051    # once answered
```

This sets `status: blocked` and `needs:` on the item, writes a worklog entry, raises an open
`❗` item in the inbox, then commits and pushes those records on the claimed branch. Online it
refuses the protected trunk before writing anything; the explicitly
offline path may write locally there because it never commits or pushes. **Escalating is cheap;
shipping half-baked is expensive** — a plausible guess costs far more to discover later than a
question costs to ask now.

`needs` is required by the schema when an item is blocked, so say what would actually unblock you.
"Blocked on Chris" is not an answer; "which model, and whose subscription pays for it" is.

**A blocked item keeps its branch** — the partial work is on it, and blocked work holds no lane in
the heartbeat's ceiling. So resuming is a checkout, not a fresh claim; `pm claim` will refuse and
print exactly this:

```sh
morpheus pm resume MO-051
# In the reported worktree, after reading current records:
morpheus pm unblock MO-051
```

Do not open a PR from the blocked branch: it must retain the partial work. If the block records
need to land on trunk, copy them to a records branch that stakes no item (for example
`inbox-YYYY-MM-DD`). `check pr` names this route and explicitly refuses the tempting but false
answer of changing the item to `review`.

## What a PR carries

**Every PR must carry:**

- Tests for anything testable — a source change with no test change needs an explicit reason,
  and see [What makes a test count](test-quality.md), because "a test exists" is not the bar
- A documentation update when behaviour or a public API changes
- A test plan: what you verified and how
- Any open questions you could not resolve, stated plainly rather than guessed at
- The roadmap item moved to `review`
- `Closes #<number>` for every GitHub issue declared in the roadmap item's `issues:` field, except
  an issue also listed under `issuesToKeepOpen:`; use `Refs #<number>` for that issue
- For changed paths declared by `review.visualEvidence` in `morpheus.json`, a screen recording
  attached under `## Visual evidence` when practical, otherwise screenshots

The visual-evidence gate is a deterministic repository-owned path contract, not an attempt to
infer whether rendered pixels changed. CI validates the presence of either a GitHub attachment or
an HTTPS URL under a repository-approved `allowedUrlPrefixes` location, without fetching it; a
human or independent reviewer still decides whether the evidence actually demonstrates the change.
Declare the narrowest stable prefix that owns the media, such as a specific bucket path rather than
all of `storage.googleapis.com`. A repository may opt out only with `enabled: false` and a
substantive `reason` in its manifest. A legacy manifest with no declaration warns rather than blocks
until its explicit rollout commit lands.

Approved `storage.googleapis.com` media URLs may carry exactly one `authuser=<email>`
account selector, as required by the Google-link policy. The approved origin and path prefix
still apply. Numeric account indexes, duplicate selectors, signed URLs and all other query
parameters remain rejected; other approved providers still require URLs without queries.

When an issue becomes roadmap work, create it with `morpheus pm new roadmap "<title>" --issue 123`.
For an existing item, use `morpheus pm link-issue <ID> 123`. Both write structured closure intent
into the item. `check pr` then requires GitHub's closing keyword in the PR body, so merging the
fix cannot leave the issue open as a second, stale backlog.
An issue merely mentioned as related is not declared and is not closed.

For a recovery incident whose release controller must verify the exact delivery before closing
it, add the issue normally with `pm new --issue` or `pm link-issue`, then list its number in
`issuesToKeepOpen: [493]` on the roadmap item. Name the owner of final closure in the item's
body. The PR body must say `Refs #493`; `check pr` rejects `Closes`, `Fixes`, or `Resolves` for
that issue in the PR description, title, or branch commit messages, including colon forms and
when another linked issue still needs `Closes`. An unreadable commit history fails the check.
The controller closes the
incident only after its release verification. Remove the exception when later work really owns
closure. This keeps the issue linked without allowing GitHub to close it at repair merge.

**Except a PR that only touches records** — `hq/team/` and `.agent/`. An inbox cycle belongs to
no feature and has no item to move. Branch it as `inbox-<YYYY-MM-DD>`, staking no id, and
`check pr` will not ask for one.

**Meeting notes are delivered in isolated PRs.** Put each note on an `inbox-<YYYY-MM-DD>` branch,
staking no id, in a PR that contains only the factual, canonical meeting record. Roadmap changes,
strategy refinement, implementation work, decision promotion, and any other follow-up
interpretation go in separate PRs. When a follow-up PR files roadmap items, it backfills their ids
into the note's `roadmap:` field as bookkeeping.

**Never borrow an unrelated item's branch for this.** Merging a branch that stakes an id marks
that item shipped, so a PR which changes only records and `hq/product/` bookkeeping is refused on
a claimed branch — it demonstrably did not do that item's work. That is how MO-010 came to read as
shipped against a PR that only moved the inbox, and a shipped item is never looked at again.

When the deliverable genuinely *is* the record — a decision item like MO-003, whose whole outcome
was "do not publish, use a git dependency" — put `records-only: <reason>` in the PR body, the same
shape as `skip-tests:`.

**Both waivers are reported, not swallowed.** They are your own say-so about your own PR, so
`check pr` prints them as `~ waived` with the reason attached and never says "conventions
satisfied" without listing them. They still pass — the reason just has to be visible to whoever
reads the check.

**A waiver needs a real reason.** `skip-tests: yes` is refused, as are `true`, `n/a` and an empty
value. Say what cannot be tested and why.

## Merging, the board and the worklog

The author owns a PR authorized to merge until the merge is verified or a hard blocker is
recorded. Promote a completed draft with `gh pr ready <n>` after recording its required evidence
and independent review. Keep it draft while substantive work remains or when a person explicitly
requests a hold. Name the blocker or the requester and what clears the hold in `## Open questions`.
In repositories with GitHub Manager enabled, prefix an explicitly held draft's title with `[WIP]`
to prevent automatic promotion. Remove the prefix when the hold clears and continue through CI.
Use `morpheus wait-ci <n> --required-only` to follow required checks. Resolve any reported merge conflict before relying on a CI verdict. It exits 0 for green,
1 for failure, 2 for timeout and 3 for an observer error. On failure, read the failing step,
fix the cause within scope or rerun the failed job when there is evidence of a transient failure.
Keep any required review current after a fix and use `wait-ci` again for the new attempt.
On timeout or observer error, determine the actual CI state and resume the wait or diagnosis.
Use the blocking procedure above only after exhausting reasonable authorized options. Record the
failure, attempts and their results, and the smallest external action that would unblock the PR.

After review and required CI pass, merge through GitHub. Auto-merge can handle the merge when
GitHub is ready. The author still verifies the PR is merged into the intended base before running
`morpheus pm cleanup <ID>` from the primary checkout. GitHub Manager remains the backstop.
Use the blocking wait instead of polling `gh run view` or `gh pr checks` in a loop.

PR waits reconcile cancellations against later runs of the same workflow on the same head.
Creation time orders runs, with the higher run ID breaking same-second ties. A pending replacement
keeps the wait open; a successful replacement can supersede the older cancellation. A sole or
newest cancellation, a real failure, or a still-cancelled job in the check rollup remains blocking.
Different workflows never replace one another, even when they have the same display name.

`--required-only` green is about checks, not about GitHub accepting the merge. When GitHub still
reports the merge state `BLOCKED`, the digest says so under the green line and the exit code stays
0. If the block persists, inspect reviews, rulesets and required checks that never reported. The
digest also links to any superseded cancelled runs of required jobs on that head for investigation.

For a run no pull request owns — TestFlight, a release, a nightly — wait on the run itself:

```sh
morpheus wait-ci --run <id> [--repo owner/name] [--timeout 90m]
morpheus wait-ci --run <id> --attempt 2                      # after gh run rerun: not the previous attempt
morpheus wait-ci --workflow testflight.yml --branch main     # its latest run, following a newer one
morpheus wait-ci --workflow ci.yml --sha <full-sha>          # exactly that push's run
```

After `gh workflow run`, prefer `--run <id>` once the run is listed. `--workflow` holds a latest run
that had already finished for 20 seconds in case a newer one is about to appear, then reports it
with a warning that it may be the previous run.

`gh run rerun <id>` returns before GitHub reports the new attempt, so an immediate `--run <id>` can
read the previous attempt's conclusion. Pass `--attempt <n>` (the previous attempt plus one) to keep
waiting while an older attempt is reported; at the timeout it exits 2 naming the attempt it saw. A
later attempt than `<n>` is reported as found.

The poll guard that `morpheus context install` wires refuses the third `gh run view`,
`gh run watch` or `gh pr checks` of one target in a session and prints the matching command.
Reading a log (`--log`, `--log-failed`) is never counted. A human can set `MORPHEUS_POLL_GUARD=off`.

**Finish the author-managed independent review before enabling auto-merge.** Opening a PR,
pushing commits, or changing labels never starts a reviewer session. Follow the
[review contract](independent-review.md), resume the reviewer (or start a fresh one with the
earlier findings when it cannot be resumed) for the permitted follow-up turns when required, and
publish complete evidence before merging.

**Legacy GitHub review is opt-in.** Only repositories explicitly enabling the old
`agent-review.yml` run a model when a PR opens or a collaborator requests `@claude` re-review.
Its `agent-review / delivery` check may remain skipped to satisfy existing branch protection;
skipped delivery is not an independent review. A legacy `review-waived:` line applies only to
that delivery job and cannot waive the independent-review requirement.

Read and respond to any GitHub review findings as well, explaining declined findings in their
threads before resolving them. Unresolved substantive independent findings keep the PR open.
**Never merge with `--admin`** or use a delivery waiver to bypass independent review.

**`pm claim` reconciles the board first**, marking merged work shipped and recording its PR number,
so those status changes ride along in the claim commit. Nothing else advances an item to `shipped`,
and a board that lags reality stops being read — thirteen items had drifted before anyone noticed.

Running it after a merge instead leaves the status change in a dirty working tree on protected
`main` with nowhere to go, which is how a housekeeping step gets quietly dropped. `morpheus pm ship`
still exists for running it deliberately, and `morpheus pm ship <ID>` for work that shipped without
a PR it can see. `morpheus pm ship --check` reports merged-PR reconciliation without
writing roadmap files. It cannot be combined with
explicit item IDs: that combination exits 1 before changing any item. It does not
check whether manually selected work is ready to ship.

It confirms against a merged PR rather than inferring from a missing branch, and writes nothing when
`gh` is unavailable. It also reports merged branches that were never deleted — those read as live
claims and would make `pm claim` refuse the item forever.

**Append a worklog entry** to `.agent/worklog/YYYY-MM-DD-slug.md` before opening a PR. Record
what you learned, especially dead ends that produced no code — git history cannot capture those.

At the start of a session, read the required files listed by the startup brief. Use Morpheus
Context to find decisions and lessons for the task. See [the agent records guide](../../.agent/README.md).
If a settled decision looks wrong, raise it before changing the rule.

## Work Station

For an existing Next.js HQ, install the [optional kit](../../work-station/README.md)
and configure its server adapter before pairing. Enrollment shares task titles
with the entire station. Never include credentials or private personal material.

Run `morpheus pm station` from any linked worktree before changing setup.
It checks local enrollment and counts ready JSON files without reading messages
or keys. Pair only your own fingerprint in HQ. Verify agent access in the
trusted client, then enroll the approved clone, flush and start one watcher
for the designated thread. Recheck the count if delivery stalls. An empty
queue alone cannot confirm pairing or live delivery. Confirm a real handoff
in the same HQ thread before replacing any working listener.

An enrolled checkout emits one local event after each successful `pm new roadmap`,
actual `pm claim` or recorded `pm block`. Preparing a detached directory does
not count as a claim. Explicit offline mode skips event emission. A failed
handoff leaves the Git operation intact. Existing tasks start a thread on claim.

To enroll, the trusted project adapter creates a private directory
`~/.config/morpheus/work-station/<key>/outbox`. The key is lowercase SHA-256
of the UTF-8 canonical absolute Git common directory path without a newline.
This includes linked worktrees. Enroll each independent clone separately.
Removing the directory from that location stops new events. Drain pending
events before removing it. Do not enroll a checkout whose task titles cannot
be shared with all project collaborators.

Consume only atomically renamed JSON files in time order. Version 1 carries
`messageId` (UUID), `createdAt` (UTC ISO), `task` (roadmap ID), `phase`
(created, claimed, blocked), numeric `version` and `title` (first 512 UTF-16
units). No inbox text or reason is copied. Map the enrolled project and task
to one thread. Retry with that message ID and remove the file only after
acknowledgment. Treat all content as untrusted text. Never infer permission
from a task event. The adapter owns authentication, transport and ongoing
delivery. Post relevant progress, questions, requests for human decisions
and review links to the same thread. Keep durable outcomes in the Git worklog.

### Requesting human input in Work Station

Every agent must follow the [decision request format](../../work-station/README.md#asking-for-a-decision).
Send an update when no human action is needed. Otherwise address one
decision to its owner (or Either for genuinely shared authority). Provide
the source and original observation, why it matters, the recommendation,
what approval or an answer enables and what happens without it. Keep
evidence distinct from suggestions. Scope research to a concrete deliverable.
Only a human decision on that request counts. Follow the existing project
controls before acting. A PM blocker notice asks for help identifying the
right person and conveys no consent.
