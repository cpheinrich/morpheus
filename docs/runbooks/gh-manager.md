# GitHub Manager

A scheduled agent that keeps pull requests from piling up. It sweeps a repository's open pull
requests, merges what is ready, and for the ones that stalled it reads the reviews already done,
conducts one more if needed, fixes its own findings in the same session, and lands the result.

It exists because the author-managed review loop has one failure it cannot recover from: the
authoring session ends before the loop does. On 2026-10-01 Evo, Lakina and Morpheus had 20 open
pull requests between them and 13 failed `pr / conventions`, mostly for a review that was never
finished. Nothing was listening.

## What it does to a pull request

Every run starts with a sweep that uses no model. Each open pull request gets one route:

| Route | When | What happens |
|---|---|---|
| `merge` | Reviewed, checks green, auto-merge never enabled | Auto-merge is switched on; cancelled checks are rerun. No session. |
| `merge` (update) | Auto-merge is on but strict protection holds the branch behind its base | The base is merged in with GitHub's `update-branch`, guarded on the current head. No session. If GitHub refuses (most likely because the merge from trunk carries a workflow change and the App has no Workflows permission), the next run escalates once with `manager:needs-human` and leaves auto-merge and any `manager-reviewed` clearance in place, so the pull request lands once a person merges the base in. |
| `session` | A ready pull request needs judgment: no completed review, failing checks or conflicts | One fresh Claude session (below). |
| `session` (triage) | A draft or WIP pull request has been quiet for `draftQuietHours` and has no verdict at this head | One Claude session, instructed to be read-only, that classifies it ([below](#triaging-drafts-and-wip-pull-requests)). It never merges, repairs or closes. |
| `hold` | A WIP pull request already has auto-merge queued | The manager cancels auto-merge and leaves the pull request open. |
| `close` | A stale warning's grace period ran out | Closed with a comment. The branch is left in place. |
| `escalate` | The attempt budget is spent | Labelled `manager:needs-human`. |
| `skip` | WIP inside its quiet period, recently active, already queued, a bot lane, an untrusted author, already escalated, already triaged at this head (`incomplete`, `dormant`, or `triaged-ready` when a WIP branch or title, or disabled undraft, kept it as it was), or its triage attempts on this head are spent (`triage-attempts-spent`) | Reported in the digest, not touched. |

A session ends in one of five decisions:

- **merge** — on the author's review if it is complete and valid, otherwise on the manager's own.
- **incomplete** — a ready pull request that has not done what its roadmap item defines. Labelled
  `manager:incomplete` with what is missing. The manager lands finished work; it does not finish
  features.
- **close** — other merged work made it obsolete. Closed at once when the session names the merged
  pull request that replaced it and that is verified; otherwise labelled `manager:stale` and closed
  after `closeGraceDays` unless it gets a push or someone removes the label.
- **escalate** — a human has to decide something. Labelled `manager:needs-human`.
- **wait** — nothing to do yet.

### Cooldowns

The manager does not touch a branch its author may still be driving. A ready pull request is left
alone until `quietHours` (default 24) after the later of its head commit and the time it was opened.
A draft, a `wip/` branch, or a title beginning `[WIP]` or `WIP:` is never reviewed, repaired or
merged in place. Once it has been quiet for `draftQuietHours` (default 48), measured the same way,
it is triaged (next section). A rescued `wip/trunk-*` draft is not triaged, reviewed or escalated:
once it has gone `RESCUE_MAX_AGE_DAYS` (7) without a push it is closed, the branch kept, with a
comment saying how to recover the edits. Nobody adopted any of the first nineteen, and each one in
the `manager:needs-human` queue crowded out a real decision. The close is re-checked against live
state, so a rescue pushed to, queued, reviewed or taken out of draft in the meantime is left alone,
and one a person reopens is not closed again until it gets a new push.

A session proposing its own review can validate its committed record before pushing and deciding.
From the target checkout, run `morpheus gh-manager check-record origin/<base> --body-file <file>`
with the exact proposed PR body. This local check leaves the working tree, refs, and GitHub
untouched. Apply still validates the record against the live head and enforces repository policy.

## Triaging drafts and WIP pull requests

Drafts pile up for three different reasons, and a plain skip treated them alike. Chris's direction
(2026-10-20, issue #442): review and triage them. A quiet draft or WIP pull request gets **one
session, instructed to be read-only**, that decides exactly one of:

| Decision | Means | What the apply step does |
|---|---|---|
| `ready` | It does what its roadmap item asks; only validation is left (review, CI, evidence, a clean trunk merge) | A plain draft is marked ready for review (when `actions.undraft` allows). From then on the ordinary routes apply unchanged: nothing merges without a complete review and passing required checks, and the ordinary path starts with its full attempt budget. A WIP title or `wip/` branch is reported only, because only a person can take it out of WIP. |
| `incomplete` | Well specified but unfinished | Labelled `manager:incomplete`, with a comment listing the remaining implementation and the checks whoever finishes it must run, so another agent can pick it up. |
| `dormant` | Underspecified, redundant with merged work, or low value | Labelled `manager:dormant` with the reason. Nothing is closed. |
| `escalate` | Waiting on a genuine human decision | Labelled `manager:needs-human`, quoting the decision. |
| `wait` | Cannot be classified yet | A comment saying what would let the next run decide. |

The rules that keep it bounded:

- **Draft state neither blocks triage nor authorizes anything.** Triage never merges, closes,
  implements or repairs. The apply step refuses a triage decision of `merge` or `close`, and reads
  from Git whether the branch changed between the sweep's head and now, whatever head the session
  reports. Any change, even a merge of trunk, is refused and escalated to a human; if it cannot be
  read, nothing is applied. The session's token can still write, as for every session (see the
  security model), so this is a check after the fact, and it covers this branch only.
- **One classification per head.** The verdict is kept in the manager's comment marker against the
  head commit, so an unchanged draft is not reclassified, or paid for, every run. A new push, or
  removing `manager:incomplete`, `manager:dormant` or `manager:needs-human`, asks for another look;
  a label is honoured only while it agrees with the verdict recorded for this head. Every triage
  session on a head counts against `maxAttemptsPerPullRequest`; when they run out the draft is
  skipped, not escalated, until it gets a push.
- **Separate budgets.** Triage marks its markers as its own. A draft's triage sessions never count
  against the ordinary path once it is ready, whoever marked it ready, and an ordinary session's
  attempts never count against triage if the pull request goes back to draft.
- **Ready work goes first.** Triage sessions rank after every ready pull request within
  `maxSessionsPerRun`, so they spend only budget the ready queue left.
- Queued auto-merge on a WIP pull request is still cancelled (`hold`) before anything else.
- `actions.triage: false` restores the plain skip.

## The manager review

The ordinary contract ([independent-review.md](independent-review.md)) has an author who launches a
reviewer and answers it. The manager is a fresh session that did not write the change, so it may
review it — and because the author is gone, it fixes what it finds itself. **Those fixes are
reviewed by nobody else.** That is the deliberate trade (Chris, 2026-10-01), and these are what
bound it:

- The record names every finding, and `check pr` refuses a fix commit that touches a path no fixed
  finding names. The manager cannot quietly change something it did not report.
- Every non-incidental finding must be `fixed`. There is no deferral and no dispute: the manager
  fixes it or escalates.
- It cannot clear a change to policy the project is operated by — `AGENTS.md`, `CLAUDE.md`,
  `morpheus.json`, `.github/`, `.ci/`, `.morpheus/` — or to a path in the project's
  `protectedPaths`. Those need the ordinary review or a human.
- The record is a file on the branch, so anyone who can push can write one. Two things only the
  App can produce make it count, and `pr-check.yml` reads both:
  - the `manager-reviewed` label must have been applied by `morpheus-gh-manager[bot]` (from the
    issue events), and the App removes and re-applies it at every clearance;
  - the App's own comment names the **head it cleared**. Nothing may follow that head except
    merges of trunk that Git reproduces exactly. Without this an author could wait for the label,
    push more code, and extend the record to cover it.
- CI and branch protection are untouched. The manager enables auto-merge; it never merges past a
  required check and never uses `--admin`.
- The check reports the exception every time it is used: `~ [agent-review] cleared by the GitHub
  Manager (...)`.

The record is one `morpheus-manager-review` JSON fence in the pull request's worklog, linked from
the body by a visible `manager-review-record: .agent/worklog/<file>.md` line:

```json
{
  "version": 1,
  "managerSession": "<operations run URL> (pull request N)",
  "reviewed": "<head the manager reviewed>",
  "covered": "<last commit of its own fixes>",
  "priorReview": { "state": "none | complete | stalled | exhausted | invalid", "note": "..." },
  "findings": [
    { "id": "M01", "severity": "minor | substantive | incidental", "description": "...",
      "paths": ["..."], "disposition": "fixed | noted", "response": "..." }
  ],
  "outcome": "cleared",
  "summary": "..."
}
```

After `covered`, only the worklog and trunk merges may follow, exactly as for an ordinary record.
An existing `morpheus-review` record is left as it is; it is the history the manager read.

## Security model

The jobs in `.github/workflows/gh-manager.yml` isolate credentials and execution:

| Job | Token | Model |
|---|---|---|
| `sweep` | Read only | None |
| `session` | Contents write, everything else read. Cannot label, comment, close, or change a workflow file. | Claude, on the subscription token |
| `fleet` | Optional controller credential scoped to the dedicated Manager project. | Packet-only Claude through Fleet's per-invocation relay |
| `apply` | Write | None. Runs on a fresh runner the session never touched. |

A session can only *ask*, by writing a decision file. `apply` checks each decision against live
state, the repository's policy, and a full checkout of the target before acting:

- the head must not have moved since the session finished;
- a merge on the **author's** review requires that the session pushed nothing but exact trunk
  merges, verified with Git, not taken from the decision file;
- a merge on the **manager's** review requires that its record validates with the same code
  `check pr` runs, and that the pull request touches no human-gated path;
- an immediate close needs the superseding pull request to be verifiably merged.

The audit comment is posted first in every plan. It carries the marker, so an attempt that fails
half-way is still counted, and a failure is followed by a second comment saying what was not done.
A session that writes no decision is reported and counted, never passed in silence. Everything a
model wrote is made inert before it is posted, and only the last marker in a comment is read, so
text in a summary cannot forge the manager's own bookkeeping.

**What the session token can still do.** GitHub scopes a token to a repository, not a branch, so
contents write would let a session push another unprotected branch, delete one, or create a tag.
The brief forbids it and nothing in the session's instructions points there, but it is not
technically prevented. What bounds the damage: `main` is protected; the token has no `workflows`
permission, so GitHub refuses any push that creates or changes a workflow file, which is what
stops a session editing the checks that judge it; and only collaborator-authored pull requests
are ever given to a session. A repository with tag-triggered releases should protect its tags
before adopting the manager. The cost of withholding `workflows` is that a branch whose merge from
trunk carries a workflow change may be refused on push; the session escalates that.

Pull request text does not enter the session's brief, with one exception: the branch and base
names, which must be plain (`[A-Za-z0-9._/-]`) or the pull request is skipped, and are quoted
where a command uses them. Otherwise the session is given a number and fetches the content
itself. Only pull requests from a trusted author on a branch in the repository itself are acted
on (decisions.md, 2026-08-03). Trusted means an `OWNER`, `MEMBER` or `COLLABORATOR` association,
or, when that is hidden, `admin`, `maintain` or `write` permission on the repository. The second
check exists because an App's token cannot see private organization membership: on the first
Evo run an organization owner read as `CONTRIBUTOR`. `morpheus-security[bot]` and Dependabot
pull requests have their own maintainers and are only reported.

Morpheus's import-only Security exception is a **separate review-only workflow**, not a route
through the Manager's ordinary sweep or protected-path self-review. The private Manager caller
may call `security-import-review.yml` for `cpheinrich/morpheus` only. Its model session receives
contents read, has only read-only file tools, and reviews the exact Security App-attested head
using a precomputed diff, test-merge check and OSV/npm provenance packet. It has no target GitHub
token and returns a JSON decision. A review is queued only after the required CI checks other than
the conventions check are green on a test merge whose parents are the live base and attested head;
the conventions check depends on the review label. A
separate deterministic job verifies the live head and App candidate, then posts a Manager App
comment carrying that head and its clear/findings/hold verdict. It cannot push or merge the PR.
Security checks the distinct App comment again before any merge. The review label only triggers
the existing review-metadata workflow to rerun `pr / conventions` with an App-backed proof;
neither a label nor PR prose is proof. A transient hold gets one same-head retry. Findings or a
head change require a new candidate and review. The ordinary bot-lane skip remains in force.

The App key, Claude subscription token, and optional Fleet controller configuration live only
in the private operations repository.
Target repositories hold a policy file and nothing else.

<a id="scheduled-morpheus-fleet-pilot"></a>

### Scheduled Fleet triage

The private operations caller keeps its existing GitHub Actions schedule. Keep `fleet-pilot`
disabled through review, required CI and slot qualification.

1. Independently review the exact candidate, pass required CI, and publish through the normal
   protected source path. Pin the reusable workflow and `morpheus-sha` to that published revision.
2. Deploy the matching Factory service and trusted Studio executor and gateway worker code.
   Enroll one dedicated Git-backed Factory project `morpheus-manager-triage` with its own
   controller principal and exactly one Claude slot and worker principal. The slot is exclusive
   to this project, uses a separate unprivileged execution account and read-only Morpheus mirror,
   and uses the existing enrolled Standard Claude model and quota. The controller's project list
   contains only `morpheus-manager-triage`. Keep the account's write, scheduler, deployment and
   companion credentials absent. Existing interactive workers keep their current profiles.
3. Install canonical, operator-controlled worker configuration with `sandbox: "read-only"`,
   `maxRunSeconds` at most `300`, `fleetClaude` matching the service selection, and
   `fleetManagerTriage: { "claudeBinary": "/absolute/path/to/protected/claude" }`.
   The binary and its ancestors must be root-controlled and unwritable to the worker. Keep the
   Factory state, checkout root, read-only mirror and inference credential reference outside the
   fresh per-admission Claude scratch directory. Keep `fleetWorkspace` and `fleetCredentials`
   absent. Use the existing protected Studio execution configuration and sudo allowlist to bind
   the account to the dedicated project. Record principal and host identifiers privately.
   [Fleet enrollment](../../plugins/factory/README.md#enroll-the-macs)
4. On the enrolled account and exact installed build, qualify the sandbox and relay with
   placeholders. Verify a scratch read, a denied outside read, an allowed inference connection,
   a denied connection to a second local endpoint, and empty Claude tool and MCP lists. Verify
   matching native init and terminal session IDs, verified cleanup with the protected profile
   receipt, and controller download of the declared artifact. Record the installed Claude
   version and source hashes. Keep the pilot disabled if any proof is missing.
5. Set `fleet-pilot: true`, `fleet-owner-id` to the enrolled GitHub user's numeric account ID,
   and `fleet-pilot-pr` to one eligible PR number. Supply `fleet_controller_json` in the official
   Fleet controller file format. The existing `cpheinrich/morpheus` pilot may omit `fleet-project`
   and keeps its original controller, root, source shape and replay key.

For each additional target, repeat qualification with a separate controller, project, exclusive
slot, executor account and mirror. Set the caller's `target-repository` and explicit `fleet-project`.
Under that project in the protected Fleet service enrollment, add `managerTriage`. In the
canonical worker file, add `enrollment` inside `fleetManagerTriage` next to `claudeBinary`.
Use GitHub's exact `nameWithOwner` casing in the caller's `target-repository` and both
protected `repo` fields. Packet and configuration comparisons are case-sensitive, while
Git mirror origin canonicalization ignores case.
For a synthetic target, the two values are:

| Protected setting | Example value |
| --- | --- |
| Service project `managerTriage` | `{"project":"example-manager","repo":"example/product","ownerId":123,"base":"main","controllerUid":"example-controller"}` |
| Worker `fleetManagerTriage.enrollment` | `{"project":"example-manager","repo":"example/product","ownerId":123,"base":"main","sourceMirror":"/absolute/path/to/product.git"}` |

The supervisor's `execution.sourceMirror` for that route and the worker's `sourceMirror` must
identify the same canonical supervisor-controlled mirror. The effective fetch origin must
resolve to the enrolled GitHub repository and its default branch must be `main`. The worker
needs read access to the mirror and its Git configuration. The new submission operation
requires the protected service enrollment, then records the packet profile and exact
repository, owner, base, PR and revision. The worker checks that source again before launch
and recovery. Require the matching service, supervisor, worker and tooling revisions before activation.

The ordinary sweep still decides eligibility and spends its ordinary per-run session budget
before the provider is selected. The pilot matches the configured PR and GitHub's author ID,
the exact base and head repository, `main`, and the swept head. The selected PR needs an
eligible triage route and zero triage attempts on that head. All other owner session routes
hold while enabled. Collaborators keep the native route and deterministic routes keep
their existing apply path. Disabled is the default. Dry runs and manual invocations with
the pilot configured hold those owner sessions. Only scheduled, live runs submit.

The Fleet controller receives no GitHub App token. It loads private configuration from a mode
`0600` Actions temp file and removes it on step exit. The adapter runs from the pinned Actions
tooling checkout with the optional Factory client installed alongside it. A cron replay uses
the same message ID and brief for the selected owner, PR, route and head, so the service returns
the original task. The packet route has its own submission namespace. The official client waits
up to 12 minutes after submission, with a 14-minute process deadline for authentication, submission,
status and download. This gives source fetch, the five-minute invocation, verified cleanup and
artifact publication time to finish in the same run. Pending work remains in Fleet for the next
scheduled reconciliation. Failed, cancelled and clarification tasks hold on the same head.

The trusted executor verifies the isolated checkout and builds a packet from the exact head and
the pinned `origin/main` comparison. Diffs over 48 KiB fail closed. Claude starts in empty private
scratch with tools and MCP disabled. The macOS profile restricts file reads to scratch and the
binary and system paths needed to run it. It permits network access only to the invocation's
loopback inference relay. The relay forwards the enrolled Standard model, refuses tools and MCP,
and substitutes the gateway credential outside Claude. The trusted executor publishes `decision.json`,
capped at 16 KiB, from a single successful turn with a matching native session ID. The prompt asks
for strings in the optional `missing` and `remainingChecks` fields and directs Claude to omit them
when absent. The executor also accepts a nonempty array of nonblank strings in either optional
field, trims each note, and joins them with newlines. Each resulting prose string must still be
8 to 2000 characters, and the entire model response must fit within 16 KiB of UTF-8. The job checks
the exact task, source, selection, attempt, host, slot, profile, native session, verified termination,
storage generation and SHA-256 digest. Protected apply
checks the verified envelope again and re-reads GitHub's live policy, PR identity, head and
route. It verifies the head with Git and uses the existing triage plan for `incomplete`
or `dormant`. A `wait` decision, unavailable evidence or a stale or already-triaged head
produces a digest outcome with no PR operation or attempt marker. An applied classification
spends one attempt. Apply searches the authenticated App comment history for the exact head so
a later marker for another head does not permit replay. This pilot holds ready promotion,
full review, repair, conflict resolution and evidence publication for owner sessions.
Broader work needs its own authenticated review and artifact contract, independently
reviewed patch and verification path, and the existing protected apply and CI checks before
any branch write or merge.

For each target's first scheduled proof, retain the private Actions run and its `fleet-triage-*`
and `outcomes-*` artifacts. Join the exact workflow revision and PR head to the Fleet
task, host, slot, admission, session, artifact digest, verified cleanup and apply verdict.
Observe the PR or Manager digest from the target repository. Stop new admission by
removing the pilot opt-in from the private caller. Reconcile any queued task in Fleet
before changing controller principals or moving the pilot. Existing Morpheus artifacts retain
their names. Other targets use the full repository in their artifact names to keep callers with
the same repository basename isolated.

### Scheduled Fleet repair candidate tooling

The pinned Manager tooling exposes `prepareFleetRepair`, `verifyFleetRepair` and `applyFleetRepair` from
`dist/gh-manager/fleet-repair.js`. The private caller must establish scheduled admission,
the eligible same-repository owner's PR, a bounded set of exact repair paths, and the checked-out
original head and base. Use GitHub's exact repository name, numeric author ID, PR number, head
ref and both commit IDs. Supply `current` from a fresh eligible-state observation on each call.

1. Submit the implementation with the exact `repairImplementationBrief(request)` and its
   `repairMessageId`. Keep the acknowledged Fleet root, task and context IDs under the protected
   controller. Prepare with the pinned, authenticated Factory client. The tool fetches the
   service-owned completed task and termination receipt, checks the original revision,
   and downloads the declared `repair.patch` at its recorded generation. It verifies the size
   and SHA-256 before passing bytes to Git.
2. Request independent review with `repairReviewBrief(candidate)` and its message ID. Review must
   receive the same private patch and inspect the candidate Git tree and commit reconstructed from
   it. The review task starts from the original source revision. Its trusted executor must verify
   the reconstruction against the brief before review. The completed task must publish
   `review.json` with `version: 1`, `verdict: "clear"` and the exact `candidateSha256` returned
   by `repairCandidateDigest(candidate)`. The receipt profiles are
   `manager-repair-implementation-v1` and `manager-repair-review-v1`.
3. Before protected apply, verify with a fresh observation, the original preparation and the
   acknowledged review task. The tool downloads the implementation again, reconstructs the
   candidate, compares its full identity, and fetches and verifies the exact review. The review
   needs separate task, Factory attempt, admission and native session IDs. The Factory attempt
   identifies the protected invocation. Authentication comes from the enrolled controller's
   Factory connection and the service-owned receipt. Serialized candidate or receipt JSON alone
   cannot establish it.

The initial scope is a single-parent repair on a head containing the exact base commit. Git
uses a temporary object store and index, and the tooling returns the commit and tree IDs.
The original PR's changes and repair delta both pass the Manager's protected-path and visual
policy rules. Protected or out-of-scope paths, symlinks or gitlinks in the repair delta, patch
conflicts, and PRs requiring candidate visual evidence hold. Review-required visual paths need
an evaluated evidence route before they can use scheduled repair.

`applyFleetRepair` takes the protected controller's sandbox admission, acknowledged implementation
and review tasks, installation token, and disposable checkout. It retains one reconstructed Git
object through receipt verification and the write decision. The caller supplies admission from
its protected configuration and authenticated acknowledgments. The candidate brief cannot supply
the destination or credential. The tool checks both receipts against the exact enrolled project,
run, repository, PR, owner ID, base, original head, branch and repair paths.

Immediately before apply it rereads the canonical GitHub repository, default branch and base SHA,
same-repository PR identity and numeric author authority, the Manager route and holds, and policy
at that base. The policy must still match the one used to build the candidate. It also reads the
exact remote branch. One Git push sends the verified single child to that fully qualified feature
ref with an explicit lease for its original SHA. The head lease is atomic and also refuses a
concurrent reset to an ancestor or a branch deletion. Base, policy and eligibility are live
snapshots. Ordinary exact-head review and required CI remain in force.
Each token-scoped `gh` read uses an empty private `GH_CONFIG_DIR` under the OS temp directory
with `HOME` unset, then removes the directory when the call ends.

After any push attempt, the tool reads that same ref once and reports the SHA it observed.
An observed candidate records success. An observed old or different SHA, or an unavailable read,
holds. The tool issues no replay. Git uses the canonical HTTPS URL, disables hooks, redirects
and ambient configuration, and passes credentials in the child environment.

The private controller submits the candidate through the protected service. The service seals the
authenticated implementation patch for the separately enrolled review worker. The worker runs the
pinned Manager candidate builder, confirms both Git identities, and sends only the repair diff to
one tool-free Claude turn. A clear result requires current attempt authority and verified cleanup.
See the [Factory task contract](../../plugins/factory/src/host/docs/fleet-task-contract.md#scheduled-manager-repair-workers)
for host qualification and installed package requirements.

#### Protected scheduled workflow

`requestScheduledFleetRepair` in `dist/gh-manager/fleet-repair-controller.js` verifies both roles
and returns `verified` with the private candidate, acknowledged task IDs, review identity and
sealed input descriptor, or `hold` with a reason. The reusable Manager workflow calls it from
the dedicated read-only `fleet-repair` job.

- Set `enabled` explicitly and supply `dryRun` separately. Load `config` from protected
  operations configuration. It pins the caller repository and workflow path, the dedicated Factory
  project and authenticated controller UID, the two Standard Claude role UIDs, hosts and slots, and
  the existing repair approval target and ordered paths. The Factory service must independently
  enforce the same approval and enrollment.
- Supply `runContext` from GitHub's executing context (`eventName`, `repository`, `ref`, `sha`,
  `runId`). Use an authenticated Actions run GET in `readRun` for that repository and ID,
  with Actions read permission in the operations repository. GitHub's natural schedule has no
  intended slot timestamp in its event payload. The adapter uses the verified run's UTC
  `created_at`, which stays stable across attempts of that run. It checks the event, workflow,
  repository, main ref and commit. The protected caller still owns the protected workflow and
  tooling pins.
- Pass the same-run sweep JSON and a disposable read-only source checkout with the original head
  checked out and the approved base present. Use the target's read-only installation token for
  `fetchFleetRepairState` in `readLive`. An exact needs-judgment route must survive both the
  budgeted sweep and fresh GitHub reads, including after review. Only the approved target is
  considered for repair.
- Adapt the installed Factory client with `submitFleetTask` using `submit_manager_repair`,
  `waitForFleetTask` with a bounded deadline, and authenticated `get` and `download` operations.
  The adapter closes that connection. The same run gives the same message for an unchanged brief.
  Factory owns no-duplicate admission across controller retries. The review request carries the
  candidate and authenticated implementation artifact identity. The service alone seals the patch
  into the review task's input. Keep the task bindings and descriptors private.

The `fleet-repair` input defaults to `false`. A separately reviewed private operations caller may
enable it for the current natural GitHub schedule. Pass `fleet_repair_approval_json` with the
adapter's config plus `callerSha` (the exact protected operations revision) and `toolingSha`
(the reviewed Morpheus tooling revision). The caller pins the reusable workflow to that same
Morpheus revision. Pass `fleet_repair_actions_read_token` with Actions read access to the private
caller repository and `fleet_repair_controller_json` for the dedicated Factory controller. The
target's existing installation supplies the read-only token and a separate protected apply token.

The sweep reserves one exact owner PR after ranking and budget selection. The reservation removes
it from native session and apply inputs for the run, including when Factory holds or fails. The
read-only controller verifies the authenticated private run and reads the sweep artifact by the
sweep job's exact artifact ID and digest. Only attempt one can request or apply repair. Ordinary
triage and collaborator routes follow their existing jobs.

The controller uploads only bounded task IDs and digests under a run-specific private artifact
name. The `fleet-repair-apply` job reads the controller's exact artifact ID and archive digest,
checks the run and proof binding, and rereads both authenticated Factory receipts and the sealed
input descriptor. It uses a disposable bare source fetch and the guarded expected-head writer.
The run summary records the observed disposition and links to the private proof. Apply reports
success after the candidate head is confirmed on the target branch.

Before activation, qualify the operator-owned pinned package and the N04–N06 protections on the
actual dedicated hosts. Confirm each dedicated account's provider, UID, host, slot, scope and
private receipt access, and verify the Actions run and artifact metadata on the protected caller.
The first live acceptance is a genuine eligible scheduled owner repair under normal branch checks.

## Audit trail

- **Per pull request:** one comment from `morpheus-gh-manager[bot]` each time it acts, with the
  decision, the reasoning, the findings and a link to the run.
- **Per run:** one comment on the repository's `GitHub Manager log` issue, listing every open pull
  request, its route and the result.
- **Per review:** the manager review record in the worklog, on the branch, permanently.
- **Per session:** the operations run log and its `decision-*` and `outcomes-*` artifacts (30 days).

## Policy

`.github/morpheus-gh-manager.json` on the default branch. Absent means the manager does nothing in
that repository; invalid is an error, not "off".

```json
{
  "version": 1,
  "enabled": true,
  "quietHours": 24,
  "draftQuietHours": 48,
  "maxSessionsPerRun": 4,
  "maxAttemptsPerPullRequest": 2,
  "sessionBeforeMerge": false,
  "closeGraceDays": 7,
  "protectedPaths": [],
  "model": "claude-opus-5-5",
  "actions": { "merge": true, "repair": true, "review": true, "undraft": true, "triage": true, "close": true }
}
```

Everything but `version` is optional and shown at its default. `draftQuietHours` is when a quiet
draft is triaged; it never makes a draft eligible for merge, and it does not apply to a rescued
trunk draft, which ages out on its own fixed week. `actions.close: false` keeps rescued drafts open
as well. `sessionBeforeMerge` is for a
project whose authors deliberately leave finished work open for a human to merge or redirect: a
reviewed, green pull request then goes through a session, which reads it, instead of having
auto-merge enabled from the sweep. `protectedPaths` are plain repository-relative prefixes; globs
are refused. A project may also keep
`.github/gh-manager-prompt.md`: additions to the session's brief, such as what a reviewer in that
codebase should lead on. They refine the procedure and cannot relax its rules.

## Operations

The private repository `cpheinrich/morpheus-gh-manager-ops` owns the schedule, the secrets and the
allowlist of repositories. It calls `gh-manager.yml` at an exact Morpheus commit.

Run it now, without exposing secrets to a chosen ref:

```sh
gh api --method POST repos/cpheinrich/morpheus-gh-manager-ops/dispatches -f event_type=gh-manager
```

### The App

`morpheus-gh-manager` is public-but-unlisted for the same reason `morpheus-security` is: one
registration has to be installable on a personal account and an organization.

| Repository permission | Access | Why |
|---|---|---|
| Metadata | Read | Required |
| Contents | Read and write | Push fixes; enable auto-merge |
| Pull requests | Read and write | Label, comment, edit the body, mark ready, close |
| Issues | Read and write | Labels, the log issue |
| Actions | Read and write | Read failing logs; rerun cancelled checks |
| Checks | Read | Sweep |
| Commit statuses | Read | Sweep |

Deliberately **no Workflows permission**: see the security model. No organization or account
permissions. No webhook, OAuth authorization or device flow.

### Adopt in a repository

1. Install the `morpheus-gh-manager` App on that repository only.
2. Add `.github/morpheus-gh-manager.json` (`{ "version": 1 }` takes every default) through an
   ordinary reviewed pull request.
3. Add `owner/name` to `config/repositories.json` in the operations repository.
4. Dispatch a run and read the log issue it creates.

The repository must allow auto-merge and should delete branches on merge, because a merged branch
left behind reads as a live claim.

### Turn it off

Set `"enabled": false` in the policy, or remove the repository from the operations allowlist.
Either takes effect on the next run. Removing the `manager:needs-human` label from a pull request
tells the manager to try that one again.

## Visual evidence

A session first opens the PR's existing captures and inspects the rendered pixels and relevant
recording frames for visual defects. Authors should supply iOS simulator captures from the final
passing build before independent review; that reviewer also inspects them. Missing iOS captures
remain an escalation because Manager sessions run on Linux, even though a project's iOS CI may
run on a separate Mac. A session can screenshot a pull request's **web** preview itself. It runs
a pinned Playwright (`playwright-version` input) against the preview
deployment built from its final head, checks each image, and lists the files in its decision with
`{{gh-manager-evidence:<file>}}` placeholders in the body.

The URL comes from `morpheus gh-manager preview-url <repo> <pr>`, never from text a session reads
itself, because anyone can write a comment naming any URL. The command prefers GitHub deployment
records for the commit. The App has no Deployments permission (it would need re-approval on every
installation), so in practice it binds Vercel's own pull request comment to the commit: only a
comment authored by `vercel[bot]` is read, and only a project whose embedded `inspectorUrl` equals
the `target_url` of the commit's successful `Vercel` status, and only a `*.vercel.app` preview
from it, because a collaborator can edit any comment, Vercel's included. It exits 2 until Vercel
has a successful build of the commit, so a session that just pushed waits rather than capturing an
older deployment. That URL is the branch alias, bound to the commit when the command runs; a
later push moves it, and the apply step's refusal to act on a moved head closes that gap.

The **apply** step, not the session, handles them, and only for a merge on the head the session
finished on. It validates the files (PNG or JPEG by content, at most 10 of 5 MB), checks the body
can place every one, then writes them as one orphan commit tagged `gh-manager-evidence/<commit>`
and substitutes links of the form
`https://github.com/<owner>/<repo>/raw/gh-manager-evidence/<commit>/pr-<n>/<sha256>.png`. Anything
that cannot be validated, placed or published turns the merge into an escalation. The session
holds no new credential for any of this.

**Tags, not a branch.** A branch push starts every Git-connected deployment (Vercel builds each
pushed branch), and a tree of screenshots would fail to build every time. A tag starts nothing. Each
file is named by its SHA-256, so a swapped image is detectable; but a tag is a ref anyone with
contents write can move, so a repository that wants the links immutable should add a ruleset
restricting creation, update and deletion of `gh-manager-evidence/*` tags to the App. A repository
whose workflows trigger on *all* tags (`tags: ['*']`) would run on these; scope such triggers, for
example to `v*`.

A repository opts in by adding `https://github.com/<owner>/<repo>/raw/gh-manager-evidence/` to
`review.visualEvidence.allowedUrlPrefixes` in `morpheus.json`. Without it the session escalates
missing evidence as before. Images render inline for anyone who can see the pull request, private
repositories included (verified 2026-10-08).

## Limits worth knowing

- **Sessions run on Linux.** An iOS suite cannot run there; the record says so and CI is the
  evidence. iOS visual evidence is authored on a Mac and inspected by the reviewer and Manager;
  missing captures are an escalation. Web evidence can be captured by Manager itself.
- **Sessions spend the operator's Claude subscription** and private-repository runner minutes.
  `maxSessionsPerRun` is the lever.
- **The attestation is auditable, not cryptographic**, the same as the ordinary record. What is
  enforced is who applied the label and which paths the fix commits touched.
- **Issues are not triaged yet.** That is a follow-up item.


## For authors in a repository the manager sweeps

**Read this when** your pull request may sit unattended, or the manager has touched it. `AGENTS.md` keeps a three-line summary.

A scheduled agent, `morpheus-gh-manager[bot]`, sweeps open pull requests in repositories that opt
in with `.github/morpheus-gh-manager.json`. It enables auto-merge on reviewed, green pull requests;
for ones that stalled it reads the reviews on record, conducts one more if needed, fixes its own
findings in the same session and lands the result; it triages quiet drafts and WIP pull requests as
ready, incomplete (a handoff) or dormant without changing their branches, closes obsolete ready work,
and escalates what needs a human with `manager:needs-human`.

**Morpheus is opted in too**, with its policy in `.github/morpheus-gh-manager.json` and its
additions to the session brief in `.github/gh-manager-prompt.md`. Because this repository is the
manager's own engine, the policy's `protectedPaths` keep the manager from clearing a change to
itself (`src/gh-manager/`, its CLI, `check pr` and the path classes and review waivers it applies in
`src/check/`, `src/paths.ts`, `src/dependabot/policy.ts` and `src/security/policy.ts`, `src/review/`) or to what other projects inherit
(`src/init/templates.ts`, the review and manager runbooks); `.github/` is already normative. Such a
pull request needs the ordinary independent review. If you are deliberately leaving a pull request
open for Chris to decide, say so plainly in `## Open questions` so the manager escalates it instead
of treating it as a stall.

**It is a backstop, not a plan.** The authoring agent still owns its review loop, CI and merge, and
must not leave a pull request for the manager to finish. The manager waits `quietHours` (24 by
default) after a ready pull request's last commit and `draftQuietHours` (48) after a draft's before
touching it; a draft is only ever triaged, and what it lands carries a visible
`~ [agent-review] cleared by the GitHub Manager` waiver.

**Leave its labels and records alone.** `manager-reviewed` counts only when the App applied it and
only for the head the App's comment names; a push after that needs the manager, or the ordinary
review, again. A `morpheus-manager-review` block is written by the manager, never by an author. If the manager
has pushed to your branch, pull before continuing. Removing `manager:needs-human` or pushing a new
commit tells it to look again.
