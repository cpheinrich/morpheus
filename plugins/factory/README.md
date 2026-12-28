# Factory

General-purpose agent delegation: either Claude Code or Codex can coordinate, and it fans
out to workers — native Claude/Codex, or pooled subscriptions behind a sub2api gateway.
A persistent Codex task can coordinate Claude Code, and a Claude Code session can
coordinate Codex (see [Claude coordinating Codex](#claude-coordinating-codex)). This package is optional and **off
by default**. Cloning Morpheus, installing its CLI, and scaffolding projects do not install
or activate it.

Every worker runs **on the host where the bridge runs**, in checkouts on that host. A gateway
provides model access through a pooled subscription; it does not run the worker anywhere
else. Onboarding other machines as a worker fleet is out of scope. Direct delegation uses the six `factory_*` tools. Paperclip execution, internal pool/HQ
dispatch and their legacy modules are removed.

This README is the canonical reference; the `delegate` (Codex) and `delegate-to-codex`
(Claude Code) skills are short procedures that point here.

## Status: experimental, off unless this machine opts in

- **Repository-owned status.** `release` in `src/config.mjs` marks Factory `experimental`
  with default mode `off`. The plugin manifests say so, and `bridge.mjs doctor` reports
  `factory: { status, mode, enabled }` for this machine.
- **Personal installs only.** `node scripts/install.mjs` is the only installer. On the machine
  it runs on, it registers `factory` in your own Codex personal marketplace and
  `factory@factory-local` at Claude Code user scope. Nothing distributes it: `morpheus init`,
  the device bootstrap, `self install`/`self update`/`self ensure`, session start and cloning
  a repository never install, register or enable it (Morpheus's
  `tests/factory-distribution.test.ts` holds this). An install on one machine does nothing
  for another machine or person.
- **Installing is not enabling.** The one switch is `mode` in this machine's private
  `~/.local/share/factory/config.json`. With no file it is `off`, and the hooks exit without
  output or starting the service. `bridge.mjs enable manual|automatic` opts in and `disable`
  opts out. A reinstall or update never writes that file, except to carry an old
  `codex-claude` install's settings to a machine that has none, so a saved choice, on or off,
  survives.
- **The coordinator stays the manager.** Codex in the usual setup, or Claude Code when it holds
  the conversation, decides when to call the provider-neutral `factory_*` tools, writes a
  self-contained brief, supervises the run and verifies the result. Hooks never dispatch user
  prompts. `manual` and the legacy `automatic` value both mean model-directed delegation; the
  latter remains accepted so an installed machine does not need a settings migration.

## Where things live

- **Source, instructions, tests:** `plugins/factory/` in Morpheus. Edit this package
  and submit a reviewed Morpheus PR to change its behavior.
- **Installed source copy:** `~/plugins/factory/`, registered in your
  personal marketplace. Codex and Claude Code additionally keep their own plugin caches. These
  are copies, not links to your working tree: editing the source or pulling Morpheus changes
  nothing that runs until you re-run the installer.
- **Personal settings and bridge records:** `~/.local/share/factory/` (0700 directory,
  0600 files). `FACTORY_HOME` relocates this for testing or a separate installation.
- **Claude conversations and memories:** Claude's native store, normally `~/.claude/`.
  The bridge records the session id per root task; it does not merge stores.
- **Task records and checkouts:** `task-<hash>.json` per root task, `runs/<runId>/` per run,
  `workspaces.json` (checkout ownership) and `worktrees/<task-hash>/<slot>/<repo>-<hash>/`
  (checkouts Factory created), all under the Factory home. See the
  [worked example](#worked-example).
- **Host and fleet tooling:** `src/host/`, a separate package with its own lockfile (worker
  setup, Xcode host updates, fleet pin coordinator, storage watchdog, sub2api install and
  the placement core). Installing the plugin copies it but never builds or runs it; see
  [Host package](#host-package).
- **Private host manifest:** `~/.local/share/factory/hosts.json` (owner-only), read only by
  the host package.
- Nothing about your subscription, selected executor, machine paths or conversation content
  belongs in the Morpheus repository.

## Install on each execution host

Prerequisites: macOS, Node 22+, Python 3, pnpm 11, and Codex CLI with
`codex plugin add` (verified with 0.172.0). The dual-provider install also needs Claude
Code on PATH. Include
`~/.local/bin` and `/opt/homebrew/bin` in the host's environment when needed. The coordinator
uses its own sign-in as usual. What a worker needs depends on its route:

| Worker route | Needs on this host |
|---|---|
| Native Claude (a Codex task with no eligible gateway, or one asking for Claude) | `claude auth login` with a `claude.ai` subscription; no API key or provider override |
| Native Codex (a Claude session with no eligible gateway, or one asking for Codex) | `codex login` with ChatGPT; `OPENAI_*`/`CODEX_API_KEY` are stripped |
| Either provider behind a gateway | A `gateways` entry and admin login references (see [Gateway mode](#gateway-mode)); no native sign-in for that worker |
| Claude behind a gateway | Additionally **no saved `claude.ai` login**: run `claude auth logout`, because a saved login was observed to override the gateway token, so this host cannot also use the native Claude route |

From this package directory, explicitly run:

```sh
node scripts/install.mjs
```

For a Codex-only Fleet controller, run `node scripts/install.mjs --codex-only`.

The installer copies the package, installs its locked dependencies, tests it, verifies the
installed MCP servers against their exact tool-name contracts and identical provider-neutral
Factory schemas, and checks that neither hook manifest dispatches prompts. It adds the reviewed
local package to `~/.agents/plugins/marketplace.json`, preserving the existing catalog name
and other entries, then runs `codex plugin add factory@<catalog-name> --json`.
A first install uses `personal` when no catalog exists. A contract error lists the
missing, unexpected, and observed tool names. The saved Factory mode survives installation.

**Updating.** Re-run the installer from an updated source; nothing else updates an install. It
keeps `config.json`, so the saved `mode`, gateways, `keyRef`s and admin references survive. The installer reserves the existing bridge startup lock before changing the marketplace,
standalone copy or either plugin cache. It asks an existing bridge to shut down through its
idle-only operation; active or starting work refuses the update with the old files intact.
While the update or rollback runs, a temporary socket refuses new bridge requests, including
from older clients. The reservation is released on success or failure.

Finish delegated runs first. An old bridge without the shutdown operation must idle out
(about six minutes without bridge requests); the installer never kills it. Existing startup
locks and unresolved worker records are preserved, never cleared by age. Diagnose an interrupted
startup or worker through its existing owner before retrying. This coordinates the local bridge
and default legacy store; separately installed Fleet services still require their operator's
normal drain/update procedure. Start a new Codex task or Claude session afterwards; an open one keeps the tools
and skills it loaded.

**Migrating from `codex-claude`** (this package's name until 2026-10-31) is part of the same
run. When the installer finds the old install it carries the old settings into
`~/.local/share/factory/config.json` (mode, limits, model and effort maps, project modes;
not `threshold`, which reversed its meaning from percent remaining to percent used and
returns to its default), restores the Claude status line the old recorder had chained,
uninstalls the old Claude plugin and marketplace, removes the old Codex plugin and its
personal-marketplace entry, and deletes `~/plugins/codex-claude`. It prints each step. It
leaves `~/.local/share/codex-claude` (old run records, safe to delete once no session that
used the old plugin is open) and the inert `hooks.state` lines for the old plugin in
`~/.codex/config.toml`, which Codex owns while it runs.

Start a new Codex task to load the installed skill/tools. Review and trust the plugin hooks
through `/hooks`; installing a plugin does not itself trust hooks. On each execution host,
start the local Codex service if needed:

```sh
codex app-server daemon start
node ~/plugins/factory/scripts/bridge.mjs doctor
node ~/plugins/factory/scripts/bridge.mjs enable manual
```

`enable automatic` is a compatibility alias for the same model-directed behavior. `disable` is a master off switch and
stops active delegated runs, retaining conversations. Disabling/uninstalling the plugin
in Codex removes its tools/hooks; existing normal workers expire when their owner lease
stops. Explicit background workers must be stopped before uninstalling.

The mode is personal to this host, not to Morpheus projects or colleagues. A project's
mode can be set under `projects` using the canonical project key returned by `inspect`.
A project or task `off` takes precedence over executor overrides. Global `off` takes
precedence over everything. No daemon is started by an off-mode hook.

## Everyday use

Ask Codex naturally:

- “Use Claude for this task.”
- “Use Codex for this task.”
- “Use the Factory for this larger implementation.”
- “Keep this quick answer local.”
- “Stop Claude.”
- “Show Claude's live output.”

**On the local route, routing chooses once per root session.** The first
local `factory_delegate` of a root session routes like this. The
[Fleet route](#opt-in-from-the-normal-codex-factory-tools) instead uses the
enrolled worker for the selected provider and supervises by run ID.

1. With no explicit provider, the gateway with the most headroom below the threshold
   (**90% used** by default). With no gateway configured, or none below it, the **other
   provider's native login** on this host. Work never silently stays with the coordinator.
2. With an explicit provider (“use Claude”, `provider`), that provider's roomiest eligible
   gateway; otherwise that provider's native login if it is the other provider. Asking for the
   coordinator's own provider with no eligible gateway is refused: the coordinator's own native
   login is never a worker, because that would be circular.

**A gateway of the coordinator's own provider counts:** it is a separate subscription reached
as an API, so a Claude session can hand work to the Claude behind a gateway and a Codex task to
the Codex behind one.

The first successful primary launch then **pins** that executor and gateway (or native login)
for the root session. Every later delegation, primary or `fresh:true`, uses the pinned route and
never re-routes: a pinned gateway that is missing, changed provider, unreadable or at the
threshold refuses until it is eligible again, and asking for the other provider needs a new root
session. A failed launch pins nothing. This is subscription usage, not a token count for a single chat.
The coordinator still consumes its own allowance while supervising. Missing/stale usage is
reported as unknown and never treated as headroom. Existing saved thresholds are preserved
when updating the plugin; change one with `bridge.mjs config`.
Routing hooks do not replace the desktop's model engine or forcibly preempt a running
generation.

## Model-directed delegation

Both root agents discover the same six tools: `factory_inspect`, `factory_delegate`,
`factory_status`, `factory_wait`, `factory_answer` and `factory_stop`. Root identity is injected
by the MCP host, so a model cannot invent another chat's identity. Codex's per-request
`_meta.threadId` takes precedence over the legacy `CODEX_THREAD_ID` environment fallback:
desktop MCP connections may be shared or outlive the chat that launched them. A missing or
malformed identity still refuses delegation. Every run-control operation
also verifies that the run belongs to that root session.

- **Decide whether to delegate.** The controller can do the work directly or use the Factory
  when independent parallel work, better tools or expertise, or available subscription headroom
  justify the queue time, briefing, integration, verification and likely rework. Keep tightly
  coupled work and rapid feedback with the current owner. Honor explicit requests to use or
  avoid the Factory and any routing required by an existing workflow. When independent review
  is required, use an eligible fresh reviewer. Factory is one option.
- **Sticky primary worker.** The route is pinned as described above. The primary conversation
  keeps the working directory of its first launch (Claude resumes a session only from that
  directory) and spans every repository its task maps; see
  [Multi-repository workspaces](#multi-repository-workspaces).
- **Fresh work.** `fresh:true` (allowed only after the primary has launched once) starts a
  separate conversation on the pinned route with its own map, kept on its run record. It never
  replaces the primary saved session. A target the primary already maps becomes the source of a
  separate isolated worktree. This is not isolation between conversations of one root task, which
  share that task's ownership: an unowned linked worktree adopted by an idle fresh conversation
  can later be adopted by the primary or another fresh conversation too. Isolation is between
  root tasks; within one, one writer per checkout and `maxConcurrent` still serialize active runs.

- **Manager contract.** The root sends a self-contained brief, waits, handles only routine
  reversible clarification itself, sends authorization/spending/publishing/material decisions to
  the user, and independently verifies the result. Codex `needs_input` resumes through
  `factory_delegate` with the originating `runId`; a live Claude question uses `factory_answer`.
- **One implementation owner.** Give one worker a cohesive change, such as a whole screen or
  feature rather than slices of it, through focused tests and rendered evidence of the exact
  candidate commit. The controller arranges required independent review with a separate reviewer
  and owns publishing. Send concrete corrections to the same worker conversation when the
  route permits. That private reply states the review outcome, its rationale, the applicable
  acceptance criteria, the exact evidence and the correction. It adds no verification beyond
  what the repository already requires.
- **Soft provider preference.** When choosing the provider for a new route or Fleet task,
  prefer Codex for frontend, UI/UX and visual work and Claude for unusually complex backend
  work. An existing worker owner, a sound scope, availability, quota, enrollment and an
  explicit user choice come first. This is coordinator guidance only: no classifier, gate,
  override or routing code applies it.
- **Verified-screen checklist.** For visible changes, before review:
  1. Carry the requested visual outcomes into the review packet. Run the focused UI tests that
     exercise the changed flow, including existing cases that navigate through the screen.
  2. Capture the materially changed states from a build of the exact candidate commit.
  3. Open the images and inspect the pixels; a link alone is not a check.
  4. Replace the captures after any visual fix.
- **Worker brief.** Every ordinary local, standalone and Fleet worker receives the common
  [`prompts/worker-handoff.md`](prompts/worker-handoff.md). Only the question channel differs
  by provider: a local Claude worker can ask through AskUserQuestion, while Codex and Fleet
  Claude workers return the structured `needs_input` report. The brief states the run limit
  handed to that invocation's guardian, including on a same-session continuation, and no other
  time or token budget. Send actionable environment blockers through the existing private
  question channel. Fleet forwards the question field of `needs_input`; a terminal `failed`
  result carries a bounded service diagnostic.
- **Edit guard and recursion.** While an owned worker is active, `PreToolUse` refuses the root's
  native edit tools in that checkout (Claude Code `Edit`, `Write`, `MultiEdit`, `NotebookEdit`;
  Codex `apply_patch`). Shell commands are not inspected, so this is an accidental-race guard,
  not a sandbox. Workers run with `FACTORY_DELEGATED=1`; hooks exit and MCP delegation refuses.

### Multi-repository workspaces

One task (root session) has one primary worker conversation, however many repositories it
touches. `factory_delegate` takes explicit targets: `cwd` (the working directory, fixed at the
first primary launch; defaults to the root's own directory) and `repos` (up to 16 more). The
root's starting repository does not limit the others, and nothing is inferred: a later
delegation without targets reuses the task's map, and a root that has moved to another
repository does not add it. Each target resolves to a checkout the task owns:

| Target | Resolves to |
|---|---|
| A repository the conversation already maps, its original, or a path inside its checkout | That checkout |
| A different linked worktree of an already mapped repository | Refused: use `fresh:true` |
| An unowned linked worktree (a claimed task checkout, e.g. from `morpheus pm claim`), including the root's own | Adopted and owned |
| Any original checkout, the root's own included, or a fresh target the primary already maps | A new detached worktree at its committed HEAD under `$FACTORY_HOME/worktrees/`, owned by the task |
| Another task's checkout (idle or not), a path inside one, a symlink to one, or a checkout containing one | Refused |
| A directory outside Git, the root's own included | Refused: name a repository with `cwd` or `repos` |

Two roots that start in the same original checkout therefore get separate worktrees and never
share or take over each other's, even while one is idle. Every mapped checkout is owned; no
task writes an original.

The map (`repository → { path, source, owned }`, keyed by the canonical common Git directory)
persists in the task record, so adding a repository resumes the same native conversation instead
of starting a worker per repository. `factory_inspect` reports it as `workspace`. Uncommitted
edits in an original are never copied, and the worker is told the original is reference only.
Ownership lives in one registry, `$FACTORY_HOME/workspaces.json`, written by the bridge alone;
ownership is recorded when the worker launches (a failed launch claims nothing) and released only
when the checkout directory is confirmed absent (`git worktree remove` or `morpheus pm cleanup`);
a permission or I/O error reading it keeps the owner. Factory never deletes a worktree it
created: the work stays there until you merge or remove it. A record from before workspaces
whose `primaryCwd` is a linked worktree migrates on its next delegation, keeping its saved
conversation. One bound to an original checkout or a directory outside Git cannot move (its
native session resumes only from that directory) and is refused with the remedy: start a new
root session, which gets task-owned worktrees.

Every checkout is guarded as one unit: no active run may share or nest a directory with another
run's checkouts, `PreToolUse` refuses the root's native edits in any of them, and global or
per-repository `off` for any target refuses the launch. A Claude worker receives the other
checkouts (and a linked worktree's common Git directory) with `--add-dir`; a Codex worker
receives them as `sandbox_workspace_write.writable_roots` only under `workspace-write`. Neither
permission mode changes, so a read-only sandbox stays read-only. Under full access this is an
ownership convention enforced at delegation, not an OS sandbox: the worker's shell can still
write anywhere its user can.

### Worked example

A Codex task `T1` starts in `/work/app`, an ordinary clone of repository A (an *original*
checkout). Repositories B and C are cloned at `/work/lib` and `/work/docs`. Paths below are
illustrative; real records hold absolute canonical paths, and a repository is keyed by its
canonical common Git directory.

**1. First delegation: A plus B.** The root calls `factory_delegate` with:

```json
{ "prompt": "Add the parser to lib and use it in app. …", "cwd": "/work/app", "repos": ["/work/lib"] }
```

Both targets are originals, so each becomes a detached worktree at its committed HEAD. The
route is chosen and pinned (here a Claude gateway named `claude-pool`), and one Claude
conversation starts with its working directory in A's new checkout and B's checkout passed with
`--add-dir`. The Factory home now holds:

```text
$FACTORY_HOME/
├── config.json
├── task-<hash(T1)>.json          root task record
├── workspaces.json               checkout ownership, one writer
├── runs/<runId>/run.json         one directory per run
└── worktrees/<hash(T1)>/
    └── primary/
        ├── app-<hash(A)>/        detached worktree of /work/app
        └── lib-<hash(B)>/        detached worktree of /work/lib
```

`<hash(T1)>` is 32 hex characters of the SHA-256 of the task id; `<hash(A)>` is 8 hex characters
of the SHA-256 of repository A's common Git directory. The task record (abridged):

```json
{
  "id": "T1",
  "workerBinding": { "executor": "claude", "gateway": "claude-pool" },
  "primaryCwd": "$FACTORY_HOME/worktrees/<hash(T1)>/primary/app-<hash(A)>",
  "workspace": {
    "/work/app/.git": { "path": "$FACTORY_HOME/worktrees/<hash(T1)>/primary/app-<hash(A)>", "source": "/work/app", "owned": true },
    "/work/lib/.git": { "path": "$FACTORY_HOME/worktrees/<hash(T1)>/primary/lib-<hash(B)>", "source": "/work/lib", "owned": true }
  },
  "sessions": { "primary:$FACTORY_HOME/worktrees/<hash(T1)>/primary/app-<hash(A)>": "<claude-session-id>" }
}
```

`sessions` maps the conversation's key to the provider's native Claude session id; a Codex worker
uses `codexSessions` the same way. `factory_inspect` reports the map as
`workspace: { "cwd": <primaryCwd>, "repositories": <the workspace map> }`. `workspaces.json`, written
after the worker launched:

```json
{
  "$FACTORY_HOME/worktrees/<hash(T1)>/primary/app-<hash(A)>": { "taskId": "T1", "project": "/work/app/.git", "source": "/work/app", "claimedAt": 1793850000000 },
  "$FACTORY_HOME/worktrees/<hash(T1)>/primary/lib-<hash(B)>": { "taskId": "T1", "project": "/work/lib/.git", "source": "/work/lib", "claimedAt": 1793850000000 }
}
```

**2. Later: add C.** `{ "prompt": "Document the parser in docs. …", "repos": ["/work/docs"] }`
adds `primary/docs-<hash(C)>/` to the map and **resumes the same native Claude session** from the
same working directory. No second worker or second root is started for the extra repository.

**3. Later again: no targets.** `{ "prompt": "Fix the review findings. …" }` reuses the saved map
(A, B and C) and the same session. If the Codex task has since moved to another repository, that
repository is not added; only a named target is.

**A separate root task.** Another Codex task `T2` that also starts in `/work/app` gets its own
`worktrees/<hash(T2)>/primary/app-<hash(A)>/`. Naming T1's checkout from T2 is refused, even while
T1 is idle.

**A fresh conversation.** In T1, `{ "prompt": "…", "fresh": true, "cwd": "/work/app" }` gets
`worktrees/<hash(T1)>/fresh-<first 8 characters of its runId>/app-<hash(A)>/`, on the pinned
route, recorded on its run rather than in the task's `workspace` and `sessions`.

**Already-claimed checkouts.** Had T1 started in a linked worktree from `morpheus pm claim`
instead, that worktree would be adopted in place (`"source": null`) rather than copied.

**Cleanup.** Merge or keep the work, then remove each checkout with `git worktree remove` (or
`morpheus pm cleanup` for a claimed one). The next delegation that reads `workspaces.json` drops
entries whose directory is confirmed absent.

## Permissions depend on the coordinator

These rules apply to every delegation, one repository or many; the multi-repository workspace
did not change them.

**Codex coordinating** (a Codex task calling `factory_*`). Delegation requires the task to run
with verified **full access** (sandbox `dangerFullAccess`). Anything narrower is refused; there
is no sandbox emulation. The task's approval policy then sets the worker's permissions:

| Codex approval policy | Claude worker | Codex worker behind a gateway |
|---|---|---|
| `never` | `bypassPermissions` | full access |
| `on-request` | `default` (asks; tool permissions go to the user) | `read-only` |
| anything else | refused | refused |

A loaded task's settings come from the app-server. For an unloaded desktop task the bridge reads
the latest turn from its rollout. That turn must be active and recorded within 24 hours, with
`permission_profile.type: "disabled"` and `sandbox_policy.type: "danger-full-access"`, or even
`factory_inspect` refuses. In practice: choose Full access for the Codex task, then send a
message so the active turn records it.

**Claude coordinating** (a Claude Code session calling `factory_*`). Full access is not
required. The session's mode, recorded by the plugin's hooks (send one message after trusting
them), is mapped and never widened:

| Claude permission mode | Codex worker | Claude worker behind a gateway |
|---|---|---|
| `plan`, `default` | `read-only` (Codex exec cannot ask) | the same mode |
| `acceptEdits`, `auto` | `workspace-write`, approvals off, no network | the same mode |
| `bypassPermissions` | full access | the same mode |
| anything else | refused | the same mode |

**Extra checkouts never widen a mode.** A Claude worker gets them through `--add-dir`; a Codex
worker gets them as writable roots under `workspace-write` only, so `read-only` stays read-only.
Full access is never permission to skip a business approval, repository review, spending or
sending rule.

The separate [unattended gateway worker](#explicit-unattended-codex-gateway-worker) takes its
sandbox from its own private job configuration, not from these tables.

## Gateway mode

To delegate to pooled subscriptions behind a sub2api gateway, add a `gateways` list to the
config. Each entry names a provider, the gateway origin, and a key reference — never a raw
key:

```json
{
  "gateways": [
    { "name": "claude", "provider": "claude", "baseUrl": "http://gateway:8080", "keyRef": "env:FACTORY_CLAUDE_KEY" },
    { "name": "codex", "provider": "codex", "baseUrl": "http://gateway:8080", "keyRef": "secret:factory/codex" }
  ]
}
```

`keyRef` is `env:NAME` (an environment variable), `secret:path` (a 0600 file) or
`exec:/path/to/command arg…` (a command run without a shell, split on whitespace, whose
trimmed stdout is the value), resolved at spawn time and never logged. The `exec:` form is
how a credentials manager stays the single source of truth, for example
`exec:/opt/homebrew/bin/darwin-env get FACTORY_CLAUDE_KEY`; give the command an absolute
path, since the bridge service inherits the PATH of whichever session started it.

For local placement, `factory_delegate` defaults to `gpt-6.3-astra` at Medium effort on Codex
and `claude-opus-5-5` with the controller's mapped effort on Claude. Both use Standard
speed unless the operator saves a Codex default. The `selection` reports the requested model, effort and speed. An explicit
Codex model other than GPT-6.3 Astra inherits the controller's effort unless overridden. Legacy client model maps do not select models for
`factory_delegate`. Unattended services retain their explicitly configured model.
Codex selects a dedicated gateway provider with a required environment key and sets the
default service tier per launch. A missing gateway key fails before any request and cannot
fall back to the controller's Codex login. Claude workers disable Fast mode for the child
session. These controls apply to fresh and resumed worker turns.

The operator can save a default speed for Codex workers behind a configured Codex
subscription gateway. It is stored separately in `$FACTORY_HOME/worker-speed.json` and
does not change the controller's own Codex or Claude settings. A fresh installation has
no saved value and uses Standard:

```sh
node ~/plugins/factory/scripts/bridge.mjs codex-speed          # print the saved default
node ~/plugins/factory/scripts/bridge.mjs codex-speed fast     # opt in on this controller
node ~/plugins/factory/scripts/bridge.mjs codex-speed standard # reset
```

An explicit `speed` always wins, so `speed: "standard"` selects Standard. The default never
reaches the controller's native Codex fallback or any Claude worker; those stay Standard
unless the user explicitly authorizes Fast. If `speed` is omitted, a resumed Codex session
keeps its recorded speed (Standard for legacy sessions without speed), even without a `runId`.
An invalid saved value refuses a fresh Codex gateway launch that relies on the default.

Factory reads usage from the sub2api admin API. In Simple Mode each provider
uses one shared gateway route. Factory reads every page of the account list
and scores a pool by its roomiest active, schedulable OAuth account with known
usage. An account's score is its highest utilization across its active 5-hour
and 7-day windows. Accounts on cooldown and failed usage reads contribute no
headroom. The threshold applies to the pool score.

Factory picks the worker provider and honors explicit model requests. Standard
Claude model IDs and family aliases select Claude, and standard OpenAI model
IDs select Codex. Specify the provider for custom model IDs. Sub2api owns OAuth,
account selection, session stickiness and failover within the selected provider
pool. The account that supplied the pool score can differ from the account
that serves a request.

- **Claude.** Inspection, start and `doctor` ask sub2api for
  `GET /api/v1/admin/accounts/<id>/usage?source=active&force=true` for each
  eligible account. Sub2api may serve a short cached answer. `updatedAt` is the
  gateway's timestamp for the selected reading.
- **Codex.** Factory reads stored usage windows and `codex_usage_updated_at`
  for OAuth accounts with a known ChatGPT subscription plan. Forcing the usage endpoint would send a model
  request. Windows whose reset times have passed are skipped.

The admin references apply to one gateway origin. Use the provider's shared
Simple Mode route for the pool score to describe the accounts the gateway can
schedule.

Each request times out after 15 seconds. Configure the admin login as references too:

```json
{
  "admin": {
    "emailRef": "exec:/opt/homebrew/bin/darwin-env get FACTORY_ADMIN_EMAIL",
    "passwordRef": "exec:/opt/homebrew/bin/darwin-env get FACTORY_ADMIN_PASSWORD"
  }
}
```

Without `admin`, the service falls back to `FACTORY_ADMIN_EMAIL` and
`FACTORY_ADMIN_PASSWORD` in its own environment. That environment is the one of the
Claude or Codex session that first started the service, which is rarely the shell that
exported them (a desktop-app session exports nothing), so `env:` references and the env
fallback usually mean "quota unknown, routing native". `bridge.mjs doctor` shows each
gateway's `usedPercent` and its `updatedAt`, whether it is below the threshold, whether its `keyRef` resolves,
and where the admin login came from, so a misconfiguration is visible before a delegation
is attempted.

When a gateway is selected, the bridge sets the provider overrides instead of stripping
them and skips the native sign-in check. Native mode is unchanged: it still strips
overrides and requires a `claude.ai`/ChatGPT sign-in. **A saved `claude.ai` login defeats
the Claude gateway:** with both present, the Claude CLI was observed to keep using the
saved login and fail with `401 Invalid API key` against the gateway token (and to take
over two minutes doing it), although the documented precedence says the token wins. On a
host that delegates Claude work through a gateway, run `claude auth logout`; `doctor` notes
the combination.

Legacy controller-specific commands map model and effort independently at each Claude launch:

| Codex selection | Claude alias |
|---|---|
| GPT-6 Astra / GPT-5.6 Sol / GPT-5.5 | opus |
| GPT-5.6 Terra | sonnet |
| GPT-5.6 Luna | haiku |

Low/medium/high/xhigh map to their matching effort values; minimal/none map to low;
max/ultra map to max. These are configurable approximations, not claims of equivalence.
Explicit model/effort overrides take precedence, then `modelMap`.

A Codex model missing from `modelMap` — Codex ships new ones faster than this table changes;
`gpt-6.1-sol` once blocked every delegation until the user was asked to pick a Claude model —
uses `modelFallback`, default `opus`. That family alias follows whatever the installed Claude
CLI resolves it to, so no model choice is asked for. The run's `selection` (and
`claude_inspect`'s preview) records `source` (`override`, `mapped` or `fallback`), the Codex
`codexModel`, and for a fallback a `reason`, so the coordinator can report what ran. Set
`modelFallback` to another fixed model or family alias (`fable`, `sonnet`, a full id) to
change it, or to `null` to refuse unmapped models with a message naming the setting. It is
not a retry: authentication, rate-limit, permission and transport failures are reported as
they are, and an explicit model the CLI rejects still fails that run. Unsupported effort
values still fail visibly.

Any explicit model is passed through to `claude --model`: a family alias (`opus`, `sonnet`,
`haiku`, `fable`) or a full id such as `claude-fable-5-1`, from an override or from
`modelMap`. The Claude CLI is the authority on what the subscription can run: an id it does
not recognize fails that run at the first request with the CLI's own error, at no cost, and
the bridge reports it as a failed run rather than guessing a substitute. Moving aliases
(`best`, `latest`, `default`, `newest`, `auto`) are refused because they could select a
paid-credit-only model without anyone choosing it. There is no fixed allowlist: a model
released after this plugin needs no configuration change. A saved `subscriptionModels` list
from an earlier release still parses but no longer restricts anything; `doctor` says so.

Configuration is a validated JSON document. Read it with `bridge.mjs config`, edit a copy,
and apply it with `bridge.mjs config -` with `{"value": <complete configuration>}` on stdin.
Do not edit settings while a second writer is updating them. Unknown settings are rejected.

## Claude coordinating Codex

The installer also registers a Claude Code plugin (`claude-plugin/`, marketplace
`factory-local`) with a `delegate-to-codex` skill, the same `factory_*` contract (plus legacy
`codex_*` compatibility tools) and hooks, and sets a
recorder status line. Skip that half with `node scripts/install.mjs --codex-only`. The same
`mode`, `threshold` and `projects` settings govern both directions; `bridge.mjs disable` stops
both. Start a new Claude session after installing, and review its hooks.

- **Allowance.** Claude Code gives its five-hour and weekly subscription windows only to the
  status line command. `bridge.mjs statusline install` points the status line at
  `scripts/claude-statusline.mjs`, which records the windows to `claude-usage.json` and prints
  `5h N% · 7d N%`; an existing status line is kept and run through it instead
  (`statusline uninstall` restores it). A snapshot older than 20 minutes, or one with an
  expired window, is unknown and never triggers a handoff. Surfaces that do not run a status
  line (headless `-p`, possibly the desktop app) therefore stay unknown until an interactive
  terminal session records one; manual delegation still works.
- **Settings source.** Hooks record the session's working directory and permission mode from
  Claude's own hook input, its effort from `CLAUDE_EFFORT`, and its model from the latest
  assistant reply in the transcript. Until a hook has run, delegation refuses.
- **Legacy model and effort mapping.** `codexModelMap` maps the Claude family (fable/opus/sonnet/haiku) to an
  approved `codexModels` entry; `codexEffortMap` maps effort. Unmapped values use Codex's own
  configured default rather than a guess.
- **Permissions, never widened.** See the Claude table in
  [Permissions depend on the coordinator](#permissions-depend-on-the-coordinator). Full access is
  `--dangerously-bypass-approvals-and-sandbox`; `workspace-write` writes inside the checkout, the
  task's other checkouts and their linked worktrees' Git directories. Under `workspace-write`
  Codex may be unable to push or reach the network; Claude does those steps.
- **Execution.** Each handoff runs `codex exec --json` under the same guardian lease, output
  cap and run limit as Claude workers, with the prompt on stdin. The primary conversation's
  saved Codex session id is resumed with `codex exec resume`. Codex cannot ask mid-run, so a
  question arrives as a `needs_input` result and is answered with `factory_delegate` and
  that result's `runId`, `replySource` (`root` or `user`) and `replyReason`, within the
  same supervision budget.
  One Claude session may run multiple Codex delegations concurrently when their checkouts do
  not overlap. A second writer in an overlapping checkout is refused with the owning run id; the global `maxConcurrent` limit still applies. `factory_inspect` lists all
  active runs and the five most recent terminal runs. Pass `runId` to wait, status or stop.
- **Subscription only.** The bridge requires `codex login status` to report a ChatGPT
  sign-in and strips `OPENAI_*`/`CODEX_API_KEY` from the worker. Paid Codex credits cannot be
  detected from `exec` output; manage that in your ChatGPT account.
- **No loops.** Both workers run with `FACTORY_DELEGATED=1`; the hooks of either plugin
  then do nothing and both MCP servers refuse to start a further delegation.

### Same-provider workers behind a gateway

When routing picks the coordinator's own provider behind a gateway, `factory_delegate`
launches that worker; the run's
`executor` and `gateway` fields say what ran.

- **A Claude worker for a Claude session** runs `claude -p` with the gateway's base URL and
  token, the session's own model and effort, and the session's own permission mode, so it is
  never wider than the coordinator. It can ask live questions; the coordinator answers them
  with `factory_answer` (`source: root` for a routine clarification, `user` to attest a real
  answer).
- **A Codex worker for a Codex task** runs `codex exec` against the gateway with the Factory
  selection, which defaults to GPT-6.3 Astra at Medium effort and supports explicit overrides.
  Its sandbox follows the task's approval policy: never-approve full access maps to full
  access, on-request to read-only.
- **Sessions are kept per task on the pinned route.** A root session pins executor and
  gateway once; its primary provider conversation is keyed by its first working directory and
  spans the task's mapped checkouts. Because the route never changes, the conversation never
  resumes on another gateway or native login. A `needs_input` reply must use the route and run it
  came from.
- **Credentials stay out of the worker.** It gets only the provider's own variables; every
  variable a configured `keyRef`, `emailRef` or `passwordRef` names is removed from its
  environment, along with `FACTORY_ADMIN_*`.
- **No shared memory.** Memory sharing exports the other agent's store, so a same-provider
  worker receives none.

## Sessions, output and supervision

Factory exposes an additive `task` view on desktop delegation, status, wait and answer results.
Its ID identifies the delegated work, while the legacy run ID still addresses a concrete local
invocation. The first invocation's ID serves as the task ID. A follow-up to an open question keeps
that task ID even if the provider starts another invocation. A new brief after a settled result
gets a new task ID even when the provider reuses its conversation.

The view uses the adopted task state names from [A2A 1.0.1](https://a2a-protocol.org/v1.0.1/specification/).
In particular, a question is `TASK_STATE_INPUT_REQUIRED` even when the provider turn has exited.
Unverified cleanup or an unclassified interruption has `TASK_STATE_UNSPECIFIED`. This is a
local lifecycle projection with existing MCP tool inputs and run history. It does not expose an A2A
transport binding. A non-error Claude result without a structured report keeps the live worker in
its current state. On ordinary exit without a later structured report, Factory reports failure.

The cross-host pilot uses the [Factory task contract](src/host/docs/fleet-task-contract.md).

Each Codex task remains a normal saved Codex conversation. The plugin associates its
working directory with a saved Claude session id and resumes it on subsequent handoffs.
It does not create a native Claude model choice inside Codex or import Claude messages as
native assistant turns. Progress and results arrive as tools and Codex commentary; a
read-only loopback viewer can display streamed text in the Codex browser panel. Claude's
own transcript retention still applies: a session deleted by Claude cannot be resumed.

For an unloaded Codex desktop task, the bridge validates active turn metadata from its
rollout, including `.jsonl.zst` compression on Node 22.15+. Earlier Node 22 releases can
read plain rollouts and report a clear runtime requirement for compressed ones. Completed, stale or restricted
turns still refuse. An unavailable rollout reports a task-metadata error; reopen that task
and send a message rather than substituting another session. `bridge.mjs doctor` reads
gateway quota independently, so healthy quota does not prove a task can delegate.

The working directory defaults to the Codex turn's actual directory. Other repositories join
the same conversation as task-owned checkouts (see "Multi-repository workspaces"); a different
checkout of a repository already mapped needs `fresh:true`. Codex must wait for the worker to
stop before editing its checkouts. The bridge prevents overlapping runs, applies
`maxConcurrent`, and never replays a task automatically after a crash.

In the reverse direction, a Claude session can own multiple concurrent Codex runs in
non-overlapping checkouts. `needs_input` resumes and supervision counts remain per run's
working directory. The bridge never permits two active writers in overlapping checkouts, even
when both belong to that Claude session.

Claude questions return through its permission-control stream. Codex may answer routine,
reversible clarifications with a recorded reason; substantive product decisions, new
permissions, sending, publishing, spending, and destructive operations still need the user.
A tool permission is not interchangeable with a clarification. The `source: user` field
is the coordinating agent's attestation to an actual user answer, not an independent
approval UI. Structured/prose `needs_input` results resume the same conversation with its
`runId`, `replySource` and `replyReason`. Autonomous supervision is capped at eight replies by default. A genuine user answer
remains allowed at the limit and resets that autonomous budget; its audit record is retained.

Permission mapping is in [Permissions depend on the coordinator](#permissions-depend-on-the-coordinator).
Business/repository approval rules remain part of the handoff even under full access.

## Subscription billing

The bridge verifies Claude's local authentication is `claude.ai`/`firstParty`, removes
API/provider overrides from the child environment, and rejects provider overrides in known
Claude settings files. It does not read or copy authentication tokens. There is no API-key
fallback. A reported paid-overage event stops the run. **Disable Claude extra usage in your
account if you require a hard subscription-only spending boundary:** the CLI does not
expose an atomic per-run “no overage” switch, and detecting an event cannot undo usage
already incurred. The CLI's reported dollar cost is a list-price estimate, not proof that
an API charge occurred.

## Memory sharing

Native project instruction loading remains unchanged. To enable cross-agent reads, set
`memorySharing: true` and explicitly select relevant Markdown files in
`memorySources[canonicalProjectKey].codex` and `.claude`. No whole-store scan or automatic
cross-project synchronization occurs. Each read returns at most 12 files/16,000 characters
with provenance; symlinks escaping an owner's memory store are rejected.

Sharing requires Codex's native memories to be enabled globally and for the task. Unknown
controls suppress sharing. Claude's disable environment flag or a disabled setting also
suppresses sharing. Custom Claude memory roots must be declared in its settings and files
still explicitly selected. These are read-only exports: each agent writes its own memory
through its normal workflow. With full filesystem access, ownership instructions are not
an OS write barrier. The plugin never joins the stores or rewrites AGENTS.md/CLAUDE.md.

## Cleanup and recovery

Saved chats are disk records, not idle model processes. A run has one guardian and one
Claude process group. Polling `wait` renews the owner lease; status/viewer reads do not.
After 60 seconds without an owner by default, the guardian interrupts Claude, escalates to
terminate/kill if needed, and removes descendants remaining in its owned process group.
A hard two-hour run limit and 16 MiB combined output cap apply by default; each worker brief
states the configured `maxRunSeconds` its guardian enforces. Output parsing
and displayed progress are bounded. Completed runs leave the in-memory map; the shared
bridge exits after five idle minutes.

Normal interruption and SessionEnd hooks request a stop. A Codex crash or service crash
is covered by the guardian lease. On recovery the bridge checks saved process identities
before signaling an orphan; it never kills every `claude` process or trusts a PID alone.
Unrecognized ownership blocks a replacement run. Programs that intentionally detach into
new sessions are outside process-group ownership; don't ask workers to launch persistent
servers/daemons without a separately managed lifecycle.

Background mode is opt-in for each run and survives lost leases, but still has time/output
limits and an explicit stop operation. Machine shutdown ends live processes; saved native
Claude conversations survive. Bridge records/logs contain task content, remain local and
private, and can be removed once no run is active; deleting logs does not delete native
Claude chats. There is no cross-machine history synchronization.

## Remote and compatibility boundaries

Install and enable on the machine actually executing the Codex task. Its Claude login,
filesystem and memory stores are used. Authentication on your laptop does not authenticate
the Mac mini. The remote chat displays tool progress normally; the optional loopback viewer
requires a forwarded port to open locally. No inbound network port is opened; its control
socket is local and private.

Loaded tasks use the public app-server settings response. Detached desktop tasks use only
the active turn fields required by the bridge and validate that contract before delegating;
new Codex versions remain compatible while the contract is intact and fail closed when it
changes. Per-task memory control similarly checks the database schema before making a
read-only `state_5.sqlite` query because the public read response omits it. Run doctor after
updates. A reinstalled client replaces an idle earlier bridge service automatically and
refuses the upgrade while that service still owns Claude work.
Claude stream/question/resume protocol was tested with the installed Claude Code CLI.
Windows is unsupported. Linux exercises portable tests in CI but is not a desktop support
claim. A host missing authentication is reported; the plugin never copies another host's login.

## Host package

`src/host/` holds the tooling that used to live in the `morpheus-factory` repository:
TypeScript placement/admission/broker core, Python/shell worker setup, per-host Xcode
update controller and LaunchAgent installer, fleet pin coordinator, storage watchdog and
the sub2api gateway install. It keeps its own `package.json`, lockfile and workspace file,
so `pnpm install` there never joins Morpheus. Every command is explicit capability setup on
the Mac it changes; the plugin installer and Morpheus never build it, install software
(Xcode, runners, Docker, Colima, Tart, provider CLIs) or load its services.

Personal hosts, paths, runners and devices live only in `$FACTORY_HOME/hosts.json`, owner
only, validated by `src/host/worker/host_config.py`. The package's fixtures, examples and
docs are synthetic, and a test rejects personal metadata by shape. See
[`src/host/README.md`](src/host/README.md) for commands and for moving a host's services
from a source checkout to the installed copy, with rollback.

## Development

```sh
pnpm install --frozen-lockfile
pnpm check
pnpm test
(cd src/host && pnpm install --frozen-lockfile && pnpm check && pnpm typecheck && pnpm test && pnpm build)
```

Tests use fake subprocesses and local fixtures; they do not spend model allowance. Live
subscription smoke checks are explicit and recorded in the task worklog. Dependencies:
standard MCP SDK for transport/schema compatibility, `ws` for the local app-server socket,
and Zod for validated settings/tool inputs. No Morpheus runtime dependency.

Protocol references: [Codex hooks](https://learn.chatgpt.com/docs/hooks),
[Codex memories](https://learn.chatgpt.com/docs/customization/memories),
[Claude headless mode](https://code.claude.com/docs/en/headless), and
[Claude memory](https://code.claude.com/docs/en/memory).

## Operational dashboards for enrolled workers

For cross-system diagnostics, use the project’s Operations Desk runbook to find its approved
read-only snapshot and enrollment instructions. The project operator enrolls each trusted
execution account with the dashboard’s own identity. Check when the snapshot was observed.
Use `factory_inspect` and the exact authorized run status to verify placement and outcomes.

### Explicit unattended Codex gateway worker

A trusted host service can invoke a bounded worker without a desktop conversation:

```sh
node plugins/factory/scripts/gateway-worker.mjs --config /private/service/job.json --admission-id CALLER_UUID < /private/service/prompt.txt
node plugins/factory/scripts/gateway-worker.mjs --status ADMISSION_ID
node plugins/factory/scripts/gateway-worker.mjs --config /private/service/job.json --admission-id NEW_CALLER_UUID --resume ADMISSION_ID < /private/service/continuation.txt
```

This separate opt-in entry point currently supports **Codex through one explicitly
configured gateway**. It does not inspect a desktop identity, native account or quota.
Desktop permission admission and routing remain separate. No installer,
launchd job or consumer policy is added. The operator must authorize the service job
and its permissions; possession of a private configuration is its local authority.

Create an owner-only (`0600`) JSON file **outside every checkout**, in a trusted
operator-controlled directory. The fields below are required; unknown fields are refused:

```json
{
  "version": 1,
  "jobId": "repair-worker",
  "cwd": "/absolute/claimed-worktree",
  "gateway": {
    "name": "existing-pool",
    "provider": "codex",
    "baseUrl": "https://gateway.example.invalid",
    "keyRef": "env:SERVICE_GATEWAY_KEY"
  },
  "model": "gpt-6.1-sol",
  "effort": "medium",
  "sandbox": "workspace-write",
  "approvalPolicy": "never",
  "maxRunSeconds": 3600,
  "maxLogBytes": 1048576
}
```

Add `"speed": "fast"` to opt new standalone Codex sessions into Fast. Omit `speed` or use
`"speed": "standard"` for Standard. A continuation keeps its recorded launch speed, including
Standard for admissions made before this setting existed.

`cwd` must name the already claimed isolated checkout. The runner canonicalizes it;
claim lifecycle and independent review are the consumer's responsibility. Independent
review jobs need a distinct `jobId`, isolated checkout and native session. Sandbox is
exactly `read-only`, `workspace-write` or explicitly authorized `danger-full-access`.
Only `never` approval is supported; other modes refuse rather than widen. Prompts arrive
on stdin (up to 1 MiB), and the common noninteractive handoff preserves repository
requirements, review gates and the prohibition on recursive Factory delegation. It also
states the job's `maxRunSeconds`.

The key resolver supports the existing `env:`, `secret:` and `exec:` references. The
key is passed only in the provider environment, never argv or the job record. A minimal
child environment and per-binding isolated `CODEX_HOME` prevent inherited desktop
identity, native login or provider configuration from selecting another billing path.
Provider, URL, API-key environment source, model and effort are pinned on every turn;
credential or gateway failure produces evidence without native or paid-vendor fallback.
Known key values are redacted from guardian stdout/stderr across read boundaries before
writing logs. Operator-controlled credential commands and agent commands still run as
the authorized OS user; this is process ownership, not a security boundary against that
user or a full-access worker. Keep service config/state out of agent-editable paths.

State is under `$FACTORY_HOME/unattended` (default `~/.local/share/factory/unattended`),
which must be private and outside the checkout. All callers on the host must use the
same Factory home. Do not point desktop or other author processes at this
service-owned claimed checkout while it is in use: this lock serializes unattended
jobs, not independent tools or desktop processes. The result contains `admissionId`,
`binding.jobId`, canonical checkout/gateway/model/permission binding, native `sessionId`,
`resultPath`, `terminationVerified`, exit code and the provider's structured `result`.
A verified nonzero exit before inference can include `diagnosticCode: "input_too_large"`
when Codex reports that exact typed turn-start rejection. This code is available from the
original result and `--status`. Provider stderr and input text stay in private worker state.
The consumer must generate and durably save a fresh UUID for each intended invocation
**before calling the CLI**, passing it as `--admission-id`. If the consumer dies before
receiving stdout, that saved ID is sufficient for `--status` or a same-ID retry; no
filesystem discovery is needed. The runner exclusively reserves the admission directory
before credentials or worker launch. Repeating an ID returns its existing evidence for
the same binding and never spawns again; a different binding refuses. If a crash left
incomplete reservation evidence, replay refuses rather than reclaiming the ID. Do not
invent a replacement ID for an operation whose effect is unknown. Omitting the flag
keeps an autogenerated ID for interactive callers that can retain the returned report;
unattended consumers must provide their own durable ID. A continuation uses a **new**
caller UUID and `--resume` with the earlier admission ID.

A caught preparation failure before guardian spawn, or an OS `ENOENT` refusal of
the guardian executable before it starts, retains `prelaunchFailure` in admission
evidence: `phase` (`preparation` or `guardian-spawn`), `proof: "never-launched"` and
a fixed sanitized summary. The result is terminal `failed`, with `sessionId: null`,
`terminationVerified: true` and `exitCode: null` (no worker exited). Status and same-ID
replay return that retained failure, including after credentials or setup are repaired;
they never repurpose the failed UUID. After correcting setup, the consumer saves a
**fresh UUID without `--resume`**, because this invocation created no native session.
Missing proof or a possibly started guardian remains unverified; an error or absent
PID alone is insufficient evidence. Old unknown admissions are not retroactively cleared.

Verified terminal results with a native session also expose optional `timing`:
`source: "runner"`, UTC `startedAt`/`endedAt`, positive integer `durationMs`, and
`evidence` naming this admission's guardian `process.json`. The guardian measures with
a monotonic clock from just before provider spawn through provider/tool waits and owned
cleanup; credential preparation is outside that interval. The existing deadline and lease
clocks are unchanged. Status and same-ID replay recover the identical measurement even
if the caller lost stdout or `result.json`. For independent-review records, copy source,
duration and evidence and compute `elapsedMinutes = durationMs / 60000`; UTC timestamps
locate the turn and do not measure its duration. Legacy/incomplete timing, unknown
termination, rejected admission and null-session results omit `timing`; never substitute
zero, filesystem times or an estimate for an unmeasured reviewer turn.

Admission evidence is persisted before worker spawn. The guardian holds a kernel lock
for that canonical checkout, and a durable pointer names the exact admitted run. Two
jobs cannot write there together. Rejected admission returns `needs_input` without
launching a provider.

The CLI process is the service owner and renews its guardian lease. There is no desktop
owner lease. If the actual service process dies, the guardian expires that lease, kills
its owned descendants and retains events/process evidence. Deadline and output limits
also stop owned descendants and retain the native session. `--status` reconstructs a checkpoint
from those files after restart without a provider call. Continue only with the previous
admission ID, a verified terminated session and an identical binding, including job,
checkout, gateway credential reference, model and permissions. A changed workspace or
route never resumes that session. No automatic retry or continuation is performed.

For unattended runs, each provider receives a unique inherited run marker. The guardian
combines a full same-user process census with parent/start-identity tracking, so ordinary
`start_new_session`/`setsid` tools remain owned after their launcher exits. Cleanup signals
individual descendants after rechecking their start identities and requires an empty
verified census before releasing admission. An unreadable census or ambiguous identity
keeps admission held. Process environments are inspected in memory and never logged by
this census. Like the existing full-access contract, this cannot contain a user or tool
that deliberately discards ownership metadata and evades observation; use OS-enforced
isolation for untrusted processes. Merely detaching a tool does not discard its marker.

A dead guardian or missing/corrupt process evidence leaves the workspace held with
`needs_input`, even when its PID is gone. An operator must independently reconcile that
exact worker group and descendants before repairing the retained evidence; deleting a
lock or retrying under another Factory home is not recovery. The runner intentionally
does not guess termination or kill a possibly unrelated reused PID. Normal verified
cleanup admits the next invocation. Logs, prompt and native session/checkpoint files
remain private for consumer investigation; apply the service's retention policy there.

An exited admission whose guardian could not verify cleanup at exit (`cleanupVerified: false`, for
example after a census error or a tool that outlived the window) can be re-proven explicitly:

```sh
node plugins/factory/scripts/gateway-worker.mjs --reconcile ADMISSION_ID
```

It runs one fresh, read-only census with the same tracker and standard as the guardian and sends
no signals. The census covers:
- the run marker;
- the owned identities the guardian recorded, and their descendants;
- the guardian's own recorded identity.

Only when that census finds nothing does it write `reconciliation.json`, which is bound by SHA-256
to that admission's `process.json` and `admission.json`. `process.json`, with its original timing
and provenance, is never changed.

It refuses and writes nothing when any of the following holds:
- a recorded process or the guardian is still alive;
- the census is unreadable or an identity is missing or malformed;
- the record is for another run, or is running, rejected or never launched;
- cleanup was already verified.

Process start times are compared the way the guardian recorded them: the reconcile drops `TZ` and
uses `LC_ALL=C` before any `ps`, and it refuses recorded identities that are not in that format.

`--status` and the guardian's admission gate accept a valid proof through one shared check, so
`--resume` then continues normally. A later change to either bound file invalidates the proof.
Repeating `--reconcile` is idempotent, and exits 0 only when termination is verified.

JSON is the CLI's only non-help output. A worker failure exits 1; completed and
`needs_input` reports exit 0, so consumers **must inspect the result**, not the exit code
alone. Pre-admission errors use `{ outcome, summary, evidence, question }`; admitted
runs wrap that report in `result` with the correlation fields above. A completed worker
turn is never proof of delivery or consumer acceptance. Authenticated gateway smoke,
installed runtime verification and actual delivery receipts remain separate rollout
requirements; fake-provider lifecycle tests establish none of them.

## Authenticated Studio pilot

The Codex-only `factory_remote` tool uses the current desktop root for ownership.
Its explicit operations are `readiness`, `submit`, `get`, `wait`, `answer`,
`cancel`, and `download`. Keep a stable message ID for each brief and each answer. `wait`
returns the latest snapshot within 25 seconds. Download writes a new private
file under the controller's Factory home and returns its path. The existing
local Factory tools remain available for local delegation.

```mermaid
flowchart LR
  Pro[Codex controller] -->|Authenticated operations| API[Factory service]
  Studio[Studio supervisor] -->|Claims and status| API
  API -->|Transactions and wake documents| FS[(Firestore)]
  FS -->|Native listeners| Pro
  FS -->|Native listeners| Studio
  API -->|Private generations| GCS[(Cloud Storage)]
  Studio -->|Fixed local command| Worker[Studio gateway worker]
  Worker -->|Private gateway connection| Sub2API[Sub2API]
  Sub2API -->|Provider requests| Provider[Subscription accounts]
```

### Enroll a single-project credential companion

Ordinary Git execution routes do not attach any companion by default, even when the
project tracks `.morpheus/credentials.json`. An operator can opt a dedicated execution
account into the declared companion for a single project. Add `fleetCredentials` to
that route's **protected worker JSON only**, not to its supervisor route, service config,
task submission, or repository. Do not combine it with `fleetWorkspace`.

```json
{
  "fleetCredentials": {
    "project": "app",
    "manifestSha256": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    "path": "/opt/factory/companions/app-private",
    "repository": "https://github.com/example/fixture-credentials.git",
    "revision": "3333333333333333333333333333333333333333"
  }
}
```

`project` must match the selected Git source route. `manifestSha256` hashes the exact
bytes of `.morpheus/credentials.json` at the published source SHA, including its declared
relative `local/` path and `bin/` command. `path` is the **host** path, not the source path.
Use the canonical absolute path for both the protected worker JSON and the separate
companion checkout. Keep the JSON and its ancestors root-owned and unwritable by the
worker, including ACLs. The JSON may be `0640`, readable by the dedicated account's group.

1. Verify companion access and private visibility separately from project access.
   Provision a clean standalone Git checkout using the operator's existing authenticated
   Git access and a credential-free `origin`; never embed tokens in config or remote URLs.
   Check out the approved commit and record `git rev-parse HEAD` as `revision`. Grant
   read/traverse access only to authorized execution identities. For a dedicated group,
   use root-owned `0750` directories and executables and `0640` data and Git files; check
   ACLs and every ancestor. The account must be able to read the declared wrapper, its
   inputs, and Git metadata, but must not be able to change them. Under that account,
   enroll only this exact canonical checkout in Git `safe.directory`, not `*`.
2. Drain the selected host/slot and verify it has no active admission, waiting question,
   retained checkout awaiting recovery, or uncertain cleanup. Install the compatible
   executor/worker and protected JSON at that idle boundary. Do not change an active
   companion in place: the first launch and every continuation require the enrolled
   revision and the original enrollment. To pull updates, use the operator's authenticated
   Git access and a clean default branch with `git pull --ff-only` at an idle boundary (or
   stage a separate protected checkout), then pin the reviewed new SHA in the JSON.
3. Canary the actual account and enrolled project through the eligible slot for each
   configured provider. In a fresh admitted attempt, require the declared `local/` symlink
   to resolve to the pin, `git check-ignore -- <declared-local-path>` to list it, and
   `git ls-files -- <declared-local-path>` to return nothing. Require `morpheus credentials
   list` to show names only, `morpheus credentials doctor` to succeed without values, and
   `morpheus credentials run -- <trusted-command>` to verify a required input by exit status
   only. Continue the canary and verify an unenrolled route has no attachment. Never dump
   environment variables, read secret files, or put values in prompts, logs, or artifacts.
4. If the canary fails, keep the route drained. At a verified idle boundary restore the
   previous known-good protected checkout and matching pin, or remove `fleetCredentials`
   and admit fresh credential-free attempts. Do not reuse a credential-bearing checkout
   after removing enrollment. Keep the route unavailable if cleanup is uncertain; do not
   replace a link or revise a saved admission to force it to resume.

The worker links the ignored path before the first Codex or Claude invocation. It revalidates
the committed and working pointer, repository, revision, wrapper protection, and exact link
on continuation and completed-result recovery. A changed or removed enrollment cannot
resume an older session or restore its result; termination proof remains available for cleanup.
The companion is not exported to the provider process. Use the ordinary `morpheus credentials`
commands; `setup` and `sync` belong to the operator, not to an admitted worker. Enrollment does
not change controller project grants, sandbox permissions, or approvals for external actions.
The OS account remains the read-access boundary; do not share it with unauthorized workloads.

### Enroll a read-only graph inspection route

Use a dedicated project enrollment for each repository to inspect. On the service,
set the project to `revision: "git"`, give it a unique workspace key and one
exclusive Codex slot, and set `inspectionController` to the Firebase UID of the
dedicated controller. Grant that UID only inspection projects. Assign one worker
identity to each slot. Keep databases, provider deployments and GitHub publishing
credentials outside the inspection identity's authority. Keep ordinary project
enrollments and workers for implementation.

On the Mac, use a dedicated unprivileged execution account with a private home
and a separate attempt root and mirror binding for the project. Install the
verified **native** Codebase Memory 0.10.8 executable from the reviewed Morpheus
pin to a canonical absolute path owned by the operator. All ancestors must be
operator-controlled and unwritable by the execution account. Do not use an npm
shim or let the worker install or update the executable. Use the normal protected
worker configuration outside the checkout with:

```json
{
  "sandbox": "read-only",
  "approvalPolicy": "never",
  "fleetInspection": {
    "project": "example-inspection",
    "binary": "/opt/factory/tools/codebase-memory-0.10.8/codebase-memory-mcp"
  }
}
```

These are additive fields on an otherwise complete worker configuration. Omit
`fleetCredentials`, `fleetWorkspace`, `fleetClaude` and `fleetManagerTriage` on this
route. Each enrolled revision must contain a regular `morpheus.json` at its root.
Install the Morpheus CLI and its pinned Tantivy runtime for the same execution
account. Qualify them on the staging executor through a pinned MCP search that
returns a Tantivy citation, a cited read, and a Context coverage check for each
Evo and Morpheus checkout. The worker verifies the admitted Git root and head, rejects
out-of-tree tracked symlinks and local extras, builds a private per-admission
graph, and verifies its indexed SHA before starting the model. The graph commands
and native `scout` MCP share an owner-only `CBM_RUNTIME_DIR` under `/private/tmp`
with a path short enough for macOS Unix sockets. During preparation, Fleet owns
the foreground Codebase Memory daemon. Cancellation stops the active preparation
command, reaps that daemon, and removes the private runtime before the executor
returns a prelaunch failure. Codex starts in scratch with
shell, external apps, plugins, hooks and web search disabled. Both MCP servers
are required and pinned to the admitted checkout. The seven enabled, read-only
Codebase Memory scout tools each have an explicit Codex approval. The worker's
global approval policy is `never`. A missing or failed MCP server blocks the
inspection turn.

Before enabling a user-facing service, send a synthetic Git fixture through
each project and check the exact revision, a positive graph finding, pinned
Context coverage and a terminal `codebase-memory-scout-v1` receipt. Probe a wrong
controller, an unavailable executable and a mismatched revision. Verify no
artifact upload, native fallback or alternate slot. To withdraw the route,
stop new submissions, drain the exclusive slot and remove only its inspection
enrollment and worker configuration. Fleet removes the runtime directory after a
prelaunch failure or verified worker termination. If a crash interrupts cleanup,
reap the owner-only `/private/tmp/fleet-cbm-<first 13 characters of admission ID>-*`
directory after verifying termination, along with the retained attempt data.

Each invocation inspects one committed repository and returns a text summary.
For separate Evo and Morpheus enrollments, submit each exact revision to its
inspection enrollment and combine the two findings at the controller. The
scout profile provides structural discovery and coverage signals. Private
inputs, artifact publication, continuation, related workspaces, shell-based
tests, and file edits are outside this route.

### Serve source from a warm mirror

Run `node scripts/fleet-source-service.mjs SOURCE_CONFIG` on the mirror host under
a dedicated, unprivileged reader account. Run the service behind the operator's
HTTPS ingress and forward exactly `POST /v1` to its loopback port. The ingress
passes the Firebase bearer token, disables response caching and body logging,
and limits request size to 4 KiB. Use a dedicated, non-anonymous controller UID
in the Firebase project's default tenant. The host verifies the token against
the configured project, then uses the same token and that project's Firebase
Web API key to check the enrolled account with Identity Platform. Ensure the
key allows `identitytoolkit.googleapis.com` requests from the mirror host.
Keep the launch configuration, executable and their parent paths under operator
control. This service requires no service account, user ADC, Firestore or Storage IAM.

Put the following settings in an owner-only regular JSON file outside any checkout.

```json
{
  "firebaseProjectId": "pilot-project",
  "firebaseApiKey": "<pilot-project Firebase Web API key>",
  "port": 8081,
  "grants": { "source-controller-uid": ["fixture"] },
  "projects": {
    "fixture": {
      "mirror": "/opt/factory/mirrors/fixture.git",
      "mainRef": "refs/heads/main",
      "scratch": "/opt/factory/source-scratch/fixture",
      "branches": {
        "0123456789abcdef0123456789abcdef01234567": "refs/heads/approved-preview"
      }
    }
  }
}
```

Grant read/traverse access only to the declared canonical bare mirrors. The
reader's scratch directory is canonical, owned by that account, and mode
`0700`. Omit `scratch` and `branches` for main-only access. A pin reachable
from the direct main ref is read from its Git objects. Each exact off-main pin
must be explicitly enrolled and reachable from its named direct ref. Reads,
searches, and listings of that pin use a short-lived, metadata-only detached worktree in
private scratch. Git reads the shared mirror's objects through an alternate.
The worktree leaves candidate files unmaterialized, and the reader removes its
private Git metadata after use. After an abrupt process kill, remove any remaining
`inspect-*` directories in the dedicated scratch only after the process has exited.

Keep the configured refs current with the mirror supervisor's existing read-only
upstream credential and refresh schedule. Run this fetch under the mirror
supervisor's identity to qualify a protected `refs/heads/main` binding.

```sh
/usr/bin/git --git-dir="$MIRROR" fetch --atomic --no-tags --no-recurse-submodules \
  --no-auto-maintenance --refmap= origin refs/heads/main:refs/heads/main
```

Use an explicit upstream-to-mirror refspec for each approved preview ref. Run
refresh independently of voice startup. Inspection requests perform local reads
and never initiate refresh, acquire a Fleet lease, or start a model. The reader
checks the current main ref and the exact requested commit on every request.

Send `{ "op": "inspect_source", "project": "fixture", "revision": "<40-character SHA>",
"request": { "action": "status" } }` to `POST /v1`. `search` requires a literal
`query`. `read` requires a repository-relative `path`, including README and other
Markdown paths. It accepts a one-based `line` for a short window around that line or
an inclusive one-based `from` and `to` spanning at most 20 lines.
`{ "action": "list", "prefix": "docs/" }` returns up to 100 regular-file `paths`
in Git tree order. The optional prefix is literal, case-sensitive, and relative
to the repository. It can end in a slash for a directory or include a partial filename.
Use narrower directory prefixes to inspect large trees within the service's output limits.
Every response echoes `project` and `revision` and has `status` of `available`,
`preparing`, or `unavailable`. The other actions return up to 20 `findings` with
`path`, `line`, and `text`. An empty set can mean zero matches or a file outside
the read limits. A busy mirror or a pending
enrolled ref can return `preparing` and the caller can check again while voice is
active. Scope refusals return HTTP 403. Before enabling a consumer, qualify both
main and an approved preview SHA through the configured HTTPS ingress and verify
that an unrelated UID, ungranted project, and unapproved revision cannot read source.

#### Pinned Context and Graph

The same `POST /v1` envelope accepts four optional actions for an existing
`source_reader` identity. Keep the approved project and 40-character revision
on every request and retry the same request when it returns `preparing`.

| `request` | Available response |
| --- | --- |
| `{"action":"context_search","query":"fixture workflow"}` | `excerpt` and `findings` with `path`, `from` and `to` |
| `{"action":"context_read","path":"AGENTS.md","from":1,"to":3}` | Cited `excerpt` with inclusive, one-based lines. A truncated read can include `next`. |
| `{"action":"graph_search","query":"route"}` | Up to ten definitions with `path`, `from`, `to`, `symbol` and `label` |
| `{"action":"graph_trace","symbol":"sample.route","direction":"outbound","depth":2}` | Cited `anchor` and up to ten definitions with `direction` and `hop` added |

The graph trace takes a `symbol` from graph search for the same pin, an
inbound/outbound/both direction and a depth from one to three. Pass the symbol
verbatim, including the leading slash on protobuf routes. Graph search omits
synthetic HTTP routes without source lines. Graph queries can include
`truncated`. Context uses the pinned manifest's corpus rules and a
1,000-token excerpt budget. Query strings and trace symbols are limited to
256 characters. Context read accepts up to 100 lines. These actions echo
`project`, `revision`, `action`, `status` and `findings`. Use the echoed
revision for all citations. An available result can have zero findings.

`preparing` can mean the local ref is pending, the snapshot or query is
running, or the service is at capacity. `unavailable` can mean the pin is
outside the current ref grant, the snapshot failed verification, or the
requested tool or record is unavailable. Deep queries have no effect on
the warm status, literal search or source read responses. A client can keep
voice running and poll deep queries separately with backoff.

In the private service config, add an optional `deepSource` object with
`projects` drawn from the existing enrollment and an absolute `scratch`
directory owned by the dedicated non-root source service with mode `0700`.
Configure `contextBinary` and `tantivyPython` for Context and/or
`graphBinary` for Codebase Memory. Each configured executable must be an
absolute, canonical, operator-protected regular file. Use a trusted launcher
with an absolute interpreter if it needs a non-system Node or Python. Context
requires the reviewed Morpheus CLI and its Tantivy 0.27.0 runtime. The graph
requires the native Codebase Memory 0.10.8 executable. The service uses the
existing mirror and Firebase enrollment. The MCP subprocesses get private
homes, scratch directories and a minimal environment.

The service keeps two detached snapshots, up to one background query per
snapshot, and up to 16 results for each snapshot. An idle snapshot expires
after five minutes. Failed queries can be retried after 30 seconds. Each snapshot
allows up to 20,000 tracked files and a 4 MiB Git tree listing. The private `deepSource` settings
`snapshotBlobMiB` and `snapshotTotalMiB` default to 8 and 128, respectively.
Operators can set whole MiB values from 1 through 64 per blob and 1 through 512
per snapshot. The total counts a blob once for each tracked path that uses it.
For larger enrolled repositories, size scratch for both snapshots and their
tool runtimes when raising these limits.
Submodules, noncanonical paths, dangling or external links and checkout
transformations that change a blob make deep inspection unavailable. Source
file contents come from the mirror with hooks and remote access disabled.
Use a dedicated service identity with read access to the mirror. Supervisors
continue to refresh the approved refs independently and retain the referenced
objects. After an abrupt exit, a supervisor can remove abandoned
`source-context-*` directories from the dedicated scratch and that service's
`fleet-cbm-live-qa-*` runtimes after verifying their processes have exited.

Before consumer rollout, qualify reachable main and enrolled preview pins
through the existing authenticated HTTPS route. Check the actual symbols,
record citations and SHA, then repeat with a revoked preview ref, unauthorized
project and unrelated identity. Record cold and warm timing on that host.

### Controller private task inputs

Use the existing authenticated `POST /v1` endpoint. The upload and submission must use
the same controller identity, `rootId`, `project`, and stable `messageId`:

1. For each file, send `{ "op": "upload_input", "rootId": "…", "messageId": "…", "project": "…", "name": "capture.png", "type": "image/png", "bytes": "<base64>" }`.
   The response is `{ name, type, size, sha256, generation, objectName }`. Keep `generation`
   as a string. A lost reply can be retried with the same file and scope; different bytes or
   type at that name return a conflict. Use flat ASCII names starting with a letter or digit,
   containing only letters, digits, dots, underscores, and hyphens (128 characters maximum).
2. Add `inputs: [<returned descriptors>]` to the ordinary `submit` body, including its existing
   project, revision, brief and any workspace/provider fields. The optional ordered manifest
   allows up to 64 names (case-insensitively distinct), 8 MiB per file and 32 MiB total, measured
   before base64. An empty or omitted array is the legacy request. Retry the exact same
   manifest with the same message ID; changing it is a conflict. Do not substitute arbitrary
   bucket references. Unsubmitted uploads cannot be fetched by workers.
3. Supervisors advertise `privateInputs: true` on `heartbeat` and `claim`. Only the claimed
   worker can call `{ "op": "input", "taskId": "…", "attemptId": "…", "name": "capture.png" }`
   for `{ input: <descriptor>, bytes: "<base64>" }` under its live lease. Codex and Claude
   receive local file paths in the prompt, not base64 or source-project credentials.

```mermaid
flowchart TB
  Controller[Authenticated controller] -->|Upload file| Storage[Immutable private object]
  Storage -->|Verify manifest at submit| Task[Task admission]
  Task -->|Exact live worker and attempt| Supervisor[Studio supervisor]
  Storage -->|Verified generation and bytes| Supervisor
  Supervisor -->|Private executor pipe| Files[Owner-only attempt directory]
  Files -->|Local paths| Worker[Codex or Claude]
```

Input files live outside the source checkout and output directory. Files are owner-read-only
(`0400`), and the populated attempt directory allows only owner read and search (`0500`)
before the worker receives the paths. Continuation requires the sealed directory and rechecks
file modes and contents. After verifying termination and the attempt binding, the executor
restores directory write permission for removal before settlement, including cancellation.
This prevents ordinary writes and rename-over replacements, not deliberate permission changes
by a full-access process running as the same owner. Provider sessions and prompts remain
subject to existing private retention; the worker is instructed not to copy inputs into Git, logs,
results, or artifacts. The private bucket still owns cloud retention: apply the approved policy to
`factory-inputs/`, including unattached uploads, with a window longer than supported queued and
continuation tasks. This does not grant the API a delete permission or add storage credentials
to Studio.

**Rollout:** deploy the updated service first, then the supervisor and matching executor
as one reviewed runtime revision, before enabling controller uploads. Older supervisors can
still claim legacy tasks, but cannot claim tasks with private inputs. Capable slots prefer the
other input class after a successful claim within each provider, while respecting provider quota.
An old executor cannot interpret the private-input envelope as a legacy invocation. Do not roll
the service back while producers can submit inputs: an older service does not recognize `upload_input` and may
ignore `inputs` on `submit`. Stop producers and drain input tasks before rolling back the
runtime. Existing enrollment, Firestore rules and Storage IAM are unchanged.

### Qualify development worker environments

An inference receipt alone does not establish development readiness. Qualify the exact
execution identity and enrolled provider on each host before admitting real QA work:

- Read the admitted source and applicable project context through the Context MCP or the
  working CLI fallback; verify the pinned context-search runtime and complexity analyzer.
- Resolve the project's pinned package manager, compiler, formatter and test tools from the
  service's actual PATH. Install public tools into an operator-managed readable runtime,
  rather than depending on an interactive user's private home.
- Verify outbound access required for source, package resolution and documentation, and write
  access to the dedicated account's own build caches. For native work, verify the simulator
  service under the actual worker policy; a successful command outside that policy is not proof.
- Use the minimum operator-authorized profile that supports the project. When native build
  caches or simulator services require full development access, the existing
  `danger-full-access` profile requires protected operator configuration, a Git-backed
  enrollment and a private non-root home. Keep project identities, inference-only credentials,
  source mirrors and publication ownership separate. Do not copy the desktop user's auth store
  or unrelated connector credentials.
- Retain bounded logs sufficient for the observed workload. If an invocation reaches its log
  ceiling, retain its work and termination proof, repair the observed limit, and verify a new
  invocation; a successful small canary alone does not clear the original failure.

Roll one idle host at a time. Drain its availability through its authenticated supervisor,
verify there is no live journal, retain rollback files, then replace the reviewed runtime and
approved configuration. Preserve active owners. After restart, verify authenticated capability,
quota, a real invocation with required tools, private input digests and cleanup. Finally trace a
synthetic QA-tool request from its opted-in receipt through implementation, independent review,
required CI and protected delivery. Keep source capture, transport and delivery evidence distinct.

### Provision the service

1. Create a dedicated Native Firestore database, a private uniform-access
   Storage bucket with public access prevention, an Artifact Registry repository,
   and a Cloud Run runtime service account. Enable Cloud Run and Artifact Registry.
   Give the runtime Firestore User scoped to that database, Firebase Auth Viewer
   for token revocation checks, and Storage Object Creator and Object Viewer on
   the bucket. Give the deployer Cloud Run Developer, Service Usage Consumer,
   Artifact Registry Writer on the repository, and Service Account User on that
   runtime identity.
2. Apply [firestore.fleet.rules](firestore.fleet.rules) to the named database.
   The client can read only its own signal document. Firebase Auth must have the
   email/password provider enabled and two separate operator-provisioned users
   for the Pro and Studio supervisor. Record their UIDs in enrollment and place
   their distinct passwords in owner-only files on the corresponding machines.
3. Build `docker build --platform linux/amd64 -f Dockerfile.fleet -t "$IMAGE" .`
   from this directory and push the pinned image. Set `FACTORY_ENROLLMENT` as a
   Cloud Run environment variable using a private local env file. It contains
   IDs and allowed projects, with this shape:

   ```json
   {
     "projectId": "pilot-project",
     "databaseId": "factory-pilot",
     "bucket": "pilot-private-factory-artifacts",
     "users": {
       "controllerUID": { "role": "controller", "projects": ["fixture"] },
       "studioUID": { "role": "worker", "hostId": "studio", "slotId": "studio" }
     },
     "projects": {
       "fixture": {
         "revision": "0123456789abcdef0123456789abcdef01234567",
         "workspaceKey": "studio-fixture",
         "eligibleSlots": ["studio"],
         "selection": { "provider": "codex", "gateway": "studio-codex", "model": "enrolled-model" }
       }
     }
   }
   ```

   Once both supervisors and every enrolled execution account are qualified for Claude, add the
   optional `claudeSelection` object (`provider`, `gateway`, and exact `model`) to this enrollment.
   It applies to every existing Git-backed execution grant without duplicating policy by
   project. Pinned checkouts and viewer-only slots are refused before Claude submission.

   The optional top-level `"codexSpeed": "fast"` makes Fast the service-wide default for new
   Codex submissions and allows an explicit Fast request. Omitted or `"standard"` keeps every
   Codex task at Standard and refuses Fast. The service records Fast in the admitted task's
   `selection` (`"speed": "fast"`); a Standard task keeps the legacy selection without a speed.
   A replay with the same `messageId` keeps its recorded speed after the setting changes, and a
   conflicting explicit speed is refused as a different brief. Each Codex worker passes the
   recorded speed to its launch without changing the admission binding, so tasks admitted
   before an upgrade continue unchanged. Roll out in this order: deploy the service, update
   every eligible Codex worker and execution account, update the controllers so they forward an
   explicit `speed`, then set `codexSpeed`. A worker from an earlier release ignores the
   recorded speed and runs Standard. Fleet launches ignore the host job's standalone `speed`.
   Standalone jobs default to Standard and can opt into Fast in their private job file.

4. Deploy `factory-pilot` with the runtime service account, an explicit region
   and a pinned image digest. Have an admin disable the Cloud Run Invoker IAM
   check for this service so the Pro and Studio can send Firebase ID tokens.
   The application checks each token and enrollment before reading the request
   body or touching task data. Before enrollment, verify that a POST to
   `/v1` without a token returns the application's JSON 401.

### Enroll the Macs

- Use [Codex collaborator setup](#codex-collaborator-setup) to enroll a controller.
  Existing hand-managed controllers keep their configuration. Submissions and answers
  require a currently authorized root and an enabled target repository.
- On Studio, use separate unprivileged supervisor and execution accounts.
  Install Node, this plugin with `pnpm install --frozen-lockfile`, and all
  executable files on the supervisor-to-worker command path in a location
  neither account can modify. Enroll a detached pilot checkout on the execution
  account at the exact approved SHA. Add `.factory-artifacts-*/` to that
  checkout's local Git exclude list. The executor refuses a dirty initial
  checkout and uses `workspace-write` by default. Configure Codex and Python 3 on
  its system path. Use the existing gateway worker config format and a
  Studio-only Codex gateway credential reference in the execution account.
- The Studio supervisor config uses the same connection fields as the Pro,
  with Studio credentials, and a `quota` object with the enrolled gateway
  `name`, `baseUrl`, Factory `threshold`, and a private `keyRef` to a
  Sub2API key scoped to `accounts.read`, `accounts.identity.read`, and `openai.quota.read` for the
  enrolled Codex OAuth group. The supervisor checks fresh quota before each
  invocation. A Claude-capable supervisor also has a `claudeQuota` object with the
  same fields and an independent restricted key with `accounts.read` and
  `accounts.usage.read` for the existing Anthropic OAuth group. Each execution account
  receives its own inference key only, along with a protected `fleetClaude` binding
  containing the exact `gateway` object and `model`. Set `fleetClaude.effort` to keep Claude reasoning independent of the top-level Codex `effort`. Omitting it retains the shared effort. Install Claude Code on the same trusted
  path as Codex. The same slot and project workspace lease apply to both providers.
  A Claude workspace-write launch uses the macOS sandbox for the authorized checkout and
  isolated session state, including Claude Code's internal temporary files. Its guardian-owned
  relay admits only the enrolled model at the configured gateway. Read-only host profiles still
  refuse Claude execution. On macOS, the placement signal counts free and inactive pages and
  reserves 4 GiB before advertising capacity. Set an absolute `journalPath` in the supervisor's
  mode `0700` directory and an `execution` object. The latter provides
  `account` (execution username), `node`, `script` (absolute
  `scripts/fleet-executor.mjs` path), `workerConfig` (absolute owner-only
  gateway config path), and `project` (the enrolled project ID).
  Grant the supervisor passwordless sudo as the execution account for
  exactly `NODE SCRIPT WORKER_CONFIG PROJECT`, with environment setting
  disabled. Preserve the execution account's HOME and ensure sudo's PATH can
  find Codex and Python. To share this slot with another Git project, add
  `execution.additionalGitProjects[PROJECT]` with its own `account`,
  `workerConfig`, and absolute `sourceMirror`. Give each account a distinct
  operating system UID, private home, private worker config and workspace
  root. A worker must be unable to read or write any other project's mirror,
  workspace, credentials or retained state; workspace-write does not restrict
  file reads. Give the supervisor a distinct read-only Git key for each mirror
  and a separate exact sudo command per project. Keep the same quota and
  single admission journal. Recovery resolves the account from the admitted
  task's project.
  Run one launchd job under the supervisor account with
  `NODE scripts/fleet-studio.mjs STUDIO_CONFIG`. Give neither worker account
  the Pro credentials or Cloud Storage IAM.
- Xcode jobs that need CoreSimulator can opt into `danger-full-access` on a Git-backed
  enrollment. The dedicated non-root execution account must have a private home.
  Put its worker JSON in a root-controlled directory outside the home and checkout.
  The file can be group-readable by that account (root owner, dedicated worker group,
  mode `0640`); the file and its ancestors must be root-owned and unwritable by the worker.
  The supervisor must pass this protected path in its fixed executor command and matching
  sudo rule. Drain the slot before changing that binding, and use a fresh admission.
  Keep build tools and credentials separated by OS account. Share resolved dependency
  checkouts within that worker's home and keep build products per task checkout.
  Qualify the profile with an owned cache write and disposable simulator boot before
  replaying work. Keep the previous config and runtime for rollback.
- A long invocation can checkpoint completed files in its own artifact directory.
  Write them first, then atomically replace `checkpoint.json` with a JSON array of
  their flat filenames, for example `["validation.txt", "waveform.mp4"]`. The same
  maximum of eight files and 8 MiB per file applies. The same limits apply to
  the final handoff. Reserve slots for required deliverables before declaring
  optional evidence. A handoff that exceeds the file count reports the limit.
  On a guardian deadline with
  verified cleanup, the invocation fails and eligible checkpoint files become
  available privately through the existing download operation. The manifest itself
  is not returned. Use ordinary final evidence references on successful runs.
- Before starting launchd, check the gateway's `/health` from the Studio
  itself. For a smoke test, ask the worker to request a color, then generate
  a small text or PDF artifact from the answer. Confirm the controller
  downloads and opens the file, the exact Studio attempt is recorded, and
  the slot is released after verified cleanup.

During a transient inspect or renewal failure, a live attempt stays in place until
the supervisor's last confirmed service lease expires. A monotonic timer stops the
worker before that known lease boundary even if a control request is stalled.
Denied ownership and explicit cancellation still stop immediately. The existing
termination census and settlement proof govern release of the slot.

If a supervisor restarts after recording a launch and before seeing cleanup,
it uses the existing non-signaling process census only for the exact retained
task, attempt and admission. The interrupted task settles and releases its slot
when the census proves cleanup. While the original attempt remains supervised
and authorized by its current lease, late cleanup can also return its completed
structured result and the declared bounded artifacts from the exact retained
checkout. Canceled, expired or restarted attempts use cleanup-only recovery. A
cancellation that wins final settlement leaves previously uploaded files unlinked.
An unverified or still-live worker holds its slot. Operators can still use the gateway worker's `--status` and
`--reconcile` to inspect or reconcile an exact admission.
The pilot uses an enrolled Codex model and a single Studio slot. Firestore
coordinates placement, and Sub2API retains account routing behind its gateway.

### Opt in from the normal Codex Factory tools

For a repository already enrolled on the controller, use `factory_inspect` and
`factory_delegate` with `placement: "fleet"` and the absolute `cwd` of the
clean, claimed linked checkout. Publish its commit first. Supply the same
`messageId` to retry a submission with an uncertain response. The returned
`runId` works with `factory_status`, `factory_wait`, `factory_answer`, and
`factory_stop` from the same Codex root. Download declared artifacts with
`factory_remote` using the returned task ID. Omitted placement follows the Codex controller's
saved default, initially local. Once this controller's Fleet enrollment is
ready, opt in to Fleet by default:

```sh
node ~/plugins/factory/scripts/bridge.mjs placement fleet
```

Pass `placement: "local"` to override for a new request. A missing, dirty or
unenrolled Fleet checkout is refused; it does not fall back to a local worker.
Fleet accepts `provider: "claude"` or an exact enrolled Claude model on an eligible Git-backed
route. Omit the provider to use the existing Codex default. Fleet refuses `fresh: true`,
background operation and effort overrides. Fleet Codex speed follows the service enrollment's
`codexSpeed`, described in the enrollment steps below; `speed: "standard"` always selects
Standard for a new task, and `speed: "fast"` is admitted only where the enrollment enables Fast.
Fleet Claude runs at Standard speed and refuses Fast. Already-started runs keep
their original route and admitted speed. A clarification reply must omit `speed` or match
the admitted speed; it cannot change the speed. To reset the controller default,
run the same command with `local`. This preference affects the normal Codex
Factory tools; Claude tools and the explicit unattended runner are unchanged.
The Fleet route supports one checkout or the exact operator-declared workspace described below.

The controller's Codex MCP process shares one in-memory Firebase sign-in across Fleet
operations. The Firebase SDK refreshes its ID token. Each call rereads the owner-only
controller enrollment and uses the calling Codex root. A missing or unreadable enrollment
refuses the request. An endpoint, Firebase configuration, database, email or password change
retires the previous session after its active calls finish. A confirmed authentication rejection
is returned to the caller and retires the session so a later request can sign in again.
Scope refusals, temporary transport errors and HTTP 503 from an unavailable Firebase verifier
keep the current session.

Deploy and verify the reviewed API image on the existing Fleet service first. Follow
[Provision the service](#provision-the-service) for the pinned image and service probe. The
updated API returns HTTP 503 when Firebase cannot verify an identity, which keeps the session warm.
Then rerun the Factory installer from the reviewed source on the controller
(`node scripts/install.mjs --codex-only` for a Codex-only install) and restart Codex to load
the updated Factory MCP process. Verify status, wait and artifact download from that process.

To admit new commits without changing the service for each ticket, enroll the
project with `revision: "git"` and configure its supervisor `execution.sourceMirror`
as the absolute path of a bare Git repository with the enrolled upstream as
`origin`. Provision read-only upstream access for the supervisor. Give the
execution account read-only access to the bare repo and keep upstream credentials
in the supervisor's private directory. The executor's worker config `cwd` names
an execution-account-owned directory outside Git. Each attempt fetches its exact
commit and creates its own child checkout there. A clarification keeps that same
checkout. The runner records preparation before it can start a model, so a
restart during checkout can settle the attempt without a guardian receipt. Operators can retire old checkouts after verifying their attempts are
terminal. An explicit SHA enrollment continues to use the fixed pilot checkout.

For single-repository Git enrollments, the supervisor fetches the exact source
and the observed upstream default branch with their history. The worker starts
detached at the admitted revision and sees a local `origin` pinned to the
observed branch tip. Git and Morpheus startup can verify that snapshot without
access to the supervisor’s upstream key. A new admission is required to get a
newer comparison tip.

### Run isolated Git tasks concurrently

A single-repository `revision: "git"` enrollment can set `workspaceLease: "task"`.
Each new task then owns its own workspace lease and materializes an isolated
checkout under its worker's private attempt directory. Leave the option absent
for a shared workspace lease. Fixed checkouts and related-repository policies
use the shared lease. The existing slot, exact-attempt renewal, and verified
cleanup still govern the task.

A machine can run multiple supervisors on the same reviewed runtime. Register
each supervisor with its own worker identity and unique slot ID, and use the
same host ID for all slots on the physical device. Separate their protected
configuration, journals, executor accounts, writable checkouts and mirror state.
Add each slot only to its enrolled project, and check its available quota before
admitting it. Keep CI runner capacity separate from these worker slots. Verify
overlapping launches on distinct slots and check exact cleanup for each one.

The `workspaceLease` setting and slot set apply when a task is first submitted.
Retrying a stable message ID preserves the original task and eligibility after
either setting changes. A change to the task intent, including a related
workspace policy change, still requires a new message ID. Keep the currently
enrolled identities available until any tasks that need them have settled.

### Enroll a related repository workspace

This is opt-in enrollment. Existing fixed-SHA and single-repository Git enrollments keep
working. Drain the slot and retain the previous configurations before an operator changes
policy. Private configuration contains real repository/account references; the examples
below are synthetic. This source change does not install or enroll anything.

Install compatible service, supervisor, executor and controller source before changing enrollment.
Keep existing registered projects on their fixed-SHA or single-repository Git configuration
until every consumer is ready. Adding an unrelated policy does not change those submissions.
Once a project has `workspace: "related"`, submissions without the exact workspace intent refuse;
there is no legacy fallback around that policy. In particular, existing unattended dispatch/review
consumers that send only `project` and `revision` must first send every exact related revision,
retrieve and verify patches/artifacts for every related repository, and apply them to their owned
checkouts through the normal review/CI path. Then drain the slot and opt the project into the
policy. Alternatively, retain the old enrollment and create separate explicit project/slot/account
enrollments for workspace-capable consumers. Do not reuse a writable checkout across them.
Changing a live allowlist or private consumer is a separate operator action; this source PR does
neither. Product integration and live host/controller capability proof remain follow-up work.

The service's optional `workspaces` map holds the operator policy. Its key must equal the
policy `id`. Each source project is already enrolled with `revision: "git"`, the same
`workspace` ID and `workspaceKey`, compatible eligible slots, and the same Codex selection.
The controller identity must be enrolled for **every** project. Only `primary` may submit
this workspace. A submission cannot choose another profile, add a repository or credential,
or change a comparison ref. Example policy (all hashes are illustrative):

```json
{
  "id": "related",
  "primary": "app",
  "profile": "build",
  "sandbox": "workspace-write",
  "repositories": [
    {
      "project": "app",
      "comparisonRef": "refs/remotes/origin/main",
      "comparisonRevision": "1111111111111111111111111111111111111111",
      "credential": {
        "reference": "build-tools",
        "revision": "3333333333333333333333333333333333333333",
        "manifestSha256": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
      }
    },
    {
      "project": "library",
      "comparisonRef": "refs/remotes/origin/main",
      "comparisonRevision": "2222222222222222222222222222222222222222"
    }
  ]
}
```

`manifestSha256` is SHA-256 of the exact bytes of `.morpheus/credentials.json`, not
of a secret file. Omit `credential` when that project has no companion. A present manifest
without authorization is refused. The manifest must declare a credential-free GitHub
repository, a flat ignored path under `local/`, and a single executable under `bin/`.
Legacy environment overrides are refused. The companion revision is an exact operator-approved
commit, separate from source revisions; changing it changes the policy digest.

Put the same `fleetWorkspace` object in the supervisor's selected `execution` route and
in its protected worker JSON:

```json
{
  "policy": "REPLACE_WITH_THE_POLICY_OBJECT_ABOVE",
  "mirrors": {
    "app": "/opt/factory/mirrors/app.git",
    "library": "/opt/factory/mirrors/library.git"
  },
  "credentials": {
    "build-tools": {
      "path": "/opt/factory/companions/build-tools",
      "repository": "https://github.com/example/fixture-credentials.git",
      "revision": "3333333333333333333333333333333333333333"
    }
  }
}
```

Replace the `policy` string with the full JSON object. Mirror and credential maps must
contain exactly the policy's references. Use canonical absolute paths. Each mirror's
`origin` is the enrolled upstream; only the supervisor has its read credential. Give this
workspace one dedicated non-root account, private home and private workspace root. The
worker JSON and every ancestor must be root-owned and unwritable by the execution account,
including ACLs, for both workspace-write and Full Access workspaces. The wrapper, companion
root and wrapper's ancestors have the same protection; provision group read/execute access
only for this workspace's account. Configure Git's `safe.directory` for that exact protected
companion under the authorized account, as required by Git for a root-owned checkout.
Operator provisioning authorizes access separately from project enrollment. Do not grant
this account supervisor, other-tenant or release credentials. The source checkouts stay
writable; root-owned source checkouts are not the solution to an authority-file problem.

The executor validates the manifest digest, companion origin, pinned commit, wrapper path
and protection, then links the declared ignored local path to that pre-provisioned companion.
It uses `morpheus credentials run -- <trusted-command>` normally, including iOS QA's existing
credential-aware prepare command. It never clones a companion with supervisor credentials,
exports secrets into the worker environment, or asks the operator to paste values. Full
Access and Xcode/cache qualification still follow the dedicated-account rules above.

On an interactive controller, keep `projects` as the existing map of project IDs to local
repository anchors. Add `workspaces.related` as
`{ "primary": "app", "projects": ["app", "library"] }`. Call `factory_inspect` or
`factory_delegate` with `cwd` for the clean claimed app checkout and `repos` for the clean
claimed library checkout. All source commits must already be published. The plugin resolves
every SHA and verifies each checkout's root ownership; extra, duplicate or missing projects
refuse. A unique one-project workspace can also be selected with only `cwd`.

Service controllers and `factory_remote` use the same submit operation with `project`,
`revision`, `messageId`, `text`, and the fields below. Legacy direct HTTP callers may still
omit `display`.

```json
{
  "display": {
    "title": "Verify cross-repository integration",
    "summary": "Run the app checks against the pinned library revision."
  },
  "workspace": {
    "id": "related",
    "revisions": {
      "app": "4444444444444444444444444444444444444444",
      "library": "5555555555555555555555555555555555555555"
    }
  }
}
```

The primary revision must match `revisions.app`. A stable message ID replays the identical
intent only. A corrected intent needs a new ID. The service binds the normalized policy
digest, source revisions, comparison revisions and credential references before placement.
Both routes retain that binding through clarification, recovery and terminal receipts.

```mermaid
flowchart TB
  P["Operator policy: repositories, profile, credential references"]
  I["Attempt intent: exact published source revisions"]
  P --> A[Service authorizes the complete set]
  I --> A
  A --> B[Immutable workspace binding]
  B --> F[Supervisor fetches exact commits and ancestry]
  F --> C[Dedicated account verifies writable isolated checkouts]
  C --> W[Worker uses scoped trusted wrapper]
  W --> R[Receipt binds policy, revisions and termination evidence]
```

Each attempt has `WORKSPACE_ROOT/ATTEMPT_UUID/PROJECT` checkouts. Full history for the
source and approved comparison commit supports `merge-base` and ordinary complexity checks;
old shallow mirrors are unshallowed. `origin/main` (or the declared simple branch name)
is a pinned comparison snapshot. Its `origin` is the checkout's own Git directory with an
explicit pinned fetch refspec and symbolic remote HEAD, so normal fetch/default-branch probes
remain local and never inherit upstream credentials or silently advance the approved base.
This is an execution snapshot; controller-owned checkouts remain the GitHub delivery surface.
Every repository must be clean, including untracked files, immediately before its first invocation.
Continuation preserves edits while verifying all comparison refs, the local remote, policy and
source identity.
Codex workspace-write receives the full authorized writable-root set. Full Access remains an
OS-account boundary, not a per-repository sandbox.

Preparation returns fixed diagnostics `source_fetch_failed`, `checkout_failed`, or
`executor_invocation_failed`; policy changes before invocation return
`workspace_policy_mismatch`. Raw Git, sudo and credential diagnostics never enter receipts.
The runner journals these codes in its existing settlement; task results and receipts expose
them. An uncertain invocation still holds the attempt and workspace. Expiry and process death
alone do not unlock them; the existing fresh-census reconciliation remains required.

Run the synthetic qualification from the source checkout:

```sh
node --test plugins/factory/tests/fleet-workspace.test.mjs
```

It exercises the real loopback API, source fetch, executor, guardian, continuation, scoped
wrapper, writable-root argv, cache write, reporting and receipt. The companion wrapper is invoked
directly so this plugin-only fixture needs no global Morpheus CLI; the normal
`morpheus credentials run` command has its own core tests. Sudo/OS authority and the model are
fixtures. Before enrolling each actual host, the operator must repeat a bounded
canary through the intended controller entry point: fetch the declared published revisions,
write in every checkout, run the actual project's build/cache probe (and disposable simulator
probe for Xcode), invoke a trusted command through each approved wrapper without printing
values, verify another tenant's store is inaccessible, and open the returned private artifact
and receipt. Record host/profile/policy digest, all revisions and the result privately. A
heartbeat, quota observation or synthetic pass does not certify that host. No qualification
waives independent review, required CI, branch protection or the release identity boundary.

The controller applies the verified patch to its claimed worktree and owns the
implementation ticket through independent review, CI, and merge.


### Codex collaborator setup

The Fleet operator verifies the collaborator already has access to each private GitHub
repository, then enrolls their own Firebase email/password UID as a `controller` in the
existing service. Grant the exact project IDs the collaborator needs. Enroll each project
for Git source checkout and Codex execution on the appropriate slots. When an existing project
route attaches the operator's project credentials or carries other authority the collaborator
should not have, do not grant that route. Enroll a dedicated project alias instead, routed to
separate workspace-write execution accounts with no attached credential companion. Their GitHub
login controls access to local clones and PRs. The supervisor's Git access, runtime IAM and
gateway credentials stay on the service side.

Create the Firebase account with a random initial password and discard it without sharing it.
Then request a reset so the collaborator sets their own password. Either the operator or the
collaborator can run this with the profile below; it sends one Firebase reset email and prints
no secret:

```sh
node "$HOME/plugins/factory/scripts/fleet-controller.mjs" reset-password \
  "$HOME/Downloads/fleet-profile.json" "you@example.invalid"
```

The operator shares a nonsecret JSON profile through a trusted channel. Use the deployed
service's HTTPS origin and public Firebase Web SDK values. Keep profiles for private repositories
in the operator's approved channel. Use GitHub `owner/repository` identities for projects the
collaborator is enrolling as individual targets. For an existing multi-repository workspace
binding, follow the [workspace enrollment contract](#enroll-a-related-repository-workspace).

```json
{
  "endpoint": "https://fleet.example.invalid",
  "databaseId": "factory-pilot",
  "firebase": {
    "apiKey": "<public Firebase Web SDK apiKey>",
    "projectId": "<Firebase project ID>",
    "appId": "<Web SDK appId>"
  },
  "repositories": [
    { "project": "app", "repository": "example/private-app" },
    { "project": "library", "repository": "example/private-library" }
  ]
}
```

After `node scripts/install.mjs --codex-only`, run this from your own interactive macOS
Terminal in zsh. Substitute the profile path, your Fleet email and the root of each local
clone. Checkout paths may contain spaces. Fleet accepts credential-free
`https://github.com/owner/repo.git` and `git@github.com:owner/repo.git` origins.

```zsh
(
  unsetopt XTRACE VERBOSE ALLEXPORT
  unset fleet_password
  printf 'Fleet password: ' >&2
  IFS= read -rs fleet_password </dev/tty || exit 1
  printf '\n' >&2
  printf '%s\n' "$fleet_password" |
    node "$HOME/plugins/factory/scripts/fleet-controller.mjs" configure \
      "$HOME/Downloads/fleet-profile.json" "you@example.invalid" \
      --checkout app "$HOME/Projects/Private App" \
      --checkout library "$HOME/Projects/Private Library"
)
```

The hidden prompt passes the password over stdin. The CLI checks Git origins, signs in and
checks Codex readiness for every project before creating `fleet-controller.json` in your
Factory home. The existing Fleet client uses the saved password for later sign-ins, so keep the
file private. Its mode is `0600`. An existing file is preserved. For a password or grant
change, archive the existing file privately outside the active location, configure again, then
remove the stale copy once the new setup passes. Server-side revocation should remove the relevant
project grants or the controller UID from the deployed enrollment. Disable the Firebase account
and revoke its refresh tokens for full offboarding. Revocation of access and cancellation of
already-admitted work are separate operator actions.

```sh
node "$HOME/plugins/factory/scripts/fleet-controller.mjs" verify --deny "$UNGRANTED_FLEET_PROJECT"
```

Set `UNGRANTED_FLEET_PROJECT` to an existing project on the same service, confirmed by the
operator. For a positive-only check, omit `--deny` and its argument. Verify reports whether each
enrolled project currently has a placement candidate. A project can authenticate successfully
while its slots are busy, stale or out of quota. The negative check expects HTTP 403.

Run the first live task yourself in a new Codex task with verified Full Access. Review and
trust the installed hooks, then run `node "$HOME/plugins/factory/scripts/bridge.mjs" enable manual`
when you want to activate Factory. Keep local placement as the default and choose
`placement: "fleet"` for the first explicit delegation. Target a clean, claimed linked
checkout at a published commit under one enrolled project. Start with a bounded read-only
request and ask for a short private artifact recording the source revision. Confirm the
returned terminal receipt binds the intended project, revision, provider and worker session.
Repeat for the other project as needed. Keep receipts private. Capacity and quota are checked
again at admission. Any implementation still requires distinct independent review,
required CI and the ordinary PR process.

### Read slot readiness and a terminal receipt

Call `factory_remote` with `{ operation: { op: "readiness", project: "<enrolled project>" } }`
from the controller. The service returns the project's selected provider, gateway and
model, plus each eligible slot's heartbeat, capacity, busy state and quota status.
For Claude readiness, add `provider: "claude"`. Submit Claude work with the same provider
field or the exact enrolled Claude model. The existing default applies when neither is
specified. A slot must report fresh Claude headroom to claim a Claude task. The shared queue
checks a separate bounded candidate window for each runnable provider. If quota disappears
before the first launch, the same task returns to the queue after both leases are released.
Claude fetches into the shared mirror before that check and creates its attempt checkout only
after quota is approved. Checkout remains in the recoverable preparation phase before the
runner records any provider admission. If recovery reaches an empty admission reservation
before the executor, it atomically retires that exact ID and can recover a never-launched
receipt. An existing reservation still needs its ordinary termination evidence. A queued receipt is exposed as `previousAttemptReceipt` and must
match the task snapshot’s last attempt.
An accepted clarification waits with its original session and answer until quota returns.
Unattended Fleet refuses native Claude tool-permission requests in the same stream, with
guidance to try a bounded, non-destructive alternative within the existing permissions.
Malformed or unsupported native control requests stop the invocation without granting access.
Native requests do not become controller questions; a worker can still return a structured
clarification at the end of its turn.
`placementCandidate` means the slot was free in a heartbeat at most 45 seconds old
and its last scoped quota check reported headroom within two minutes. It does not
test the source checkout, inference credential, model or later claim. Every eligible
slot for a project must share that project's enrolled gateway name and model. The
model can be a versioned identifier such as `gpt-6.1-sol`. An explicit request must
match the enrolled identifier exactly. The
quota read checks the gateway name and provider. Execution also checks the exact
configured model and gateway endpoint before launching. A mismatched gateway is
`incompatible`, stale or unavailable quota is `unknown`, and a fresh exhausted
gateway is `limited`. Old supervisors still heartbeat and run tasks, with quota
shown as unknown. A new supervisor refreshes the quota observation no more than
once per minute while idle and checks again before each model invocation.

Worker control requests use a 20-second total deadline, including token acquisition
and the full response. This gives a degraded link room to finish a request while
the supervisor still stops at its last acknowledged lease boundary. Before
starting or resuming a turn it checks the attempt again after renewal for
cancellation and ownership. Controller requests use eight seconds and artifact transfers use 45 seconds.
A retryable submit error replays the same message ID once. If acknowledgement is still
uncertain, retry the same brief with that ID. Queued status reports the workspace, slot or
provider-quota condition currently holding the request.

The service grants a two-minute attempt lease and tells the supervisor its duration
on a successful renewal. A supervisor talking to an older service uses the
original one-minute grant. The supervisor measures from before the renewal request
with its monotonic clock, preserves the last confirmed cutoff during temporary contact
loss, and stops at that cutoff unless the service has acknowledged another grant.
A delayed renewal cannot shorten an existing grant. Cancellation prevents further renewals and the attempt retains its slot and checkout
until owned-process cleanup is verified.

On verified settlement, the owning controller's `get` and `wait` responses may include
a separate `receipt` with the exact task, attempt, slot, host, and latest gateway
admission. In a `session` receipt the session ID comes from the Codex CLI's
`thread.started` event and the optional timing comes from the guardian's monotonic
measurement through cleanup. A continuation's receipt covers its last invocation,
rather than summing elapsed time over prior turns. A `never-launched` receipt records
a proven refusal before launch. An `unknown` receipt records verified termination
without evidence of a session. Neither exposes a session ID. An older worker, a
cancellation before claim, or an attempt held for uncertain cleanup has no terminal
receipt. A recovered attempt can have a real session receipt and a failed task
outcome. Review consumers must also inspect the task outcome and the review itself.
Only the owning controller can read the receipt through the task API. Repeated
settlement returns the original receipt. A supervisor journals a prepared settlement
before submitting it so a lost reply or restart does not replay the worker.

Deploy a reviewed service revision first and leave existing supervisors running
until they are idle. Then upgrade supervisor, fixed executor and worker together
on each slot. Keep the old plugin build for rollback and wait for `readiness` to
show a fresh observation before testing the new receipt with a synthetic task.
Older services ignore the additive heartbeat and completion fields.
To roll back the lease change, drain and roll back the supervisors before moving
service traffic to an older revision.

### Read Factory work in an Infra desk

New Fleet submissions through `factory_delegate` and `factory_remote` supply a separate
`display: {title, summary, pullRequests?}`. Write a short action title and one sentence about
the task's purpose for the project's authorized HQ operators. Optional PR numbers must belong to
the task's own GitHub repository. Keep the worker brief, conversation, secrets and logs private.
Service controllers should supply the same fields. The HTTP API still accepts legacy submissions.
A retry with the same brief and launch binding returns the stored task. Later display copy,
including a backfill, leaves submission identity and the original execution brief intact.
When a worker reports an exact GitHub pull-request URL in its structured evidence, the result can
carry that reference. The projection only links references to the task's authorized repository.

A dashboard on a separate project can use an independently enrolled Firebase identity
`{role: "viewer", project: "fixture", repository: "example/fixture"}`. It can only POST
`{"op":"work"}` to `/v1`; the server binds the project and repository from enrollment, accepts
no caller-selected scope and returns bounded live and recent rows. Keep the reader's credential
server-side behind the desk's operator check. The Firebase client rules still deny task documents.
Never give a dashboard a controller login or direct access to the Factory database.

Both ordered lists use a collection-scope composite index on `factoryTasks`: `source.project`
ascending, `state` ascending and `createdAt` descending. Create it in the exact Fleet database
before enabling the viewer; check that it is READY and that an enrolled viewer can see a
finished fixture task. A failed history read yields a partial snapshot while current work
remains visible. An expired worker lease, pending cancellation or unverified cleanup shows
Unknown while the task is still held; a settled result takes precedence if the two reads overlap.
An unconfigured or denied reader must not be shown as an empty work list.

For a Fleet task, the originating controller uses Factory status/wait to read its current state,
clarification or result and can download declared result artifacts. Those operations are scoped
to that controller's chat. The dashboard receives neither private worker output nor a transcript
URL. The local Factory live view is separate and does not provide a remote Fleet log link.
