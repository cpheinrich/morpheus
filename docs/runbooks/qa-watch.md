# Watch submitted QA in an existing chat

Use this for ongoing intake from finalized Firestore submissions. For the local preview
overlay or a pasted receipt, follow [comment QA](qa-comments.md).

## Configure a trusted checkout

Declare the receiving Firebase projects in morpheus.json. For example,
`{"qa":{"watch":{"projects":["example-staging"]}}}`. Select one with
`--project example-staging` on every command. A single entry is the default.
Use the same project across task worktrees. Registration is machine-local per Firebase
project. Never point two unrelated products at a shared submission collection.

The trusted producer writes immutable qaSubmissions/{lowercase-uuid} documents with
schemaVersion 1, matching id, reference, platform (ios, macos, tvos or web), authenticated
uid, nonempty commentIds and a server timestamp submittedAt set at finalization.
Restrict qaSubmissions and qaIntake to trusted server access. The worker uses Firestore
application default credentials to read submissions and transact on qaIntake.
The active gcloud account needs Firebase Auth user lookup for registration. Authenticate
through the approved Google login flow if needed. Never paste tokens or private keys.
Registration verifies the matching email, enabled account and UID. Repeated
`--author <email>` replaces self with an explicitly approved list. Re-register after
access changes. A new registration starts after the server read time and skips history.

## Start and operate

Check status before registering. For Codex, run these in the intended chat and keep the
last command running as a background process with a stable working directory.

```sh
morpheus qa watch status
morpheus qa watch register --thread "$CODEX_THREAD_ID"
morpheus qa watch run
```

For Claude Code, register with `--monitor` instead of --thread, then use the Monitor
tool in this conversation with command `morpheus qa watch run`. Each stdout line is
a wake. Never forward it to another chat or public logs. No new agent is launched.
A listener polls at startup and every 60 seconds after each pass, up to 50 documents
per page. One machine lock protects the listener. Status reports the provider, author
count, pending count, check time in epoch milliseconds and failure/staleness. Verify
a recent successful check. State lives under ~/.morpheus/qa-watch/<project>/.
Keep that directory private and outside version control.

Use `morpheus qa watch pause` and `resume` to suspend and catch up.
After a crash, restart run with the existing registration. Check configuration and
Google access on poll failures. A missing Codex binary or failed delivery also sets
failure. A successful queue operation only means the message was queued.
Finish or safely hand off active tasks before `stop`. Stop ends listening by the
next cycle. Wait for the process to exit before replacing the registration.
Reconcile outstanding IDs before replacing it, as a new cutoff excludes old work.

## Handle a wake

Run the exact ack command once before filing. Stop on refusal. The shared qaIntake
transaction reserves a UUID and one of two project slots before notification.
Unacknowledged offers retry after five minutes and can move between machines.
A successful ack holds the slot without expiry. Duplicates cannot ack again.
Use the same UUID, token and project with wait to release capacity for a blocked
question, continue to reacquire it before resuming, and done after completion.
If capacity is full, defer continue. Keep one implementation task per slot and
serialize additional items in the same batch. See `morpheus qa guide` for the
PM, twin, evidence, review, CI and merge workflow.

For an abandoned reservation, verify the old chat and workers have stopped and check
PM links, claims and open PRs first. Only then run
`morpheus qa watch recover <uuid> --confirmed-idle` in the replacement chat.
Follow its printed wake, which rotates the token and schedules retries. Resume
existing work. Never use recovery to override a live owner or a completed batch.

## Work Station coordination

For a paired project start the listener from the trusted primary checkout with
`morpheus qa watch run --station-owner <paired-owner>` and the client's usual
STATION_PROFILE if required. Check `node ops/agents.mjs list` first. While a batch is
pending, active or waiting, the listener follows new human and other-owner messages
using a separate sequence cursor. It sends retrieval IDs to the QA chat. The regular
station listener retains its own cursor. Check status for stationFailure. On a failure
use list directly and restore the paired listener. This does not suspend solo intake.

Use the coordination instructions in `morpheus qa guide`. Read current scope at pickup
and before merge even if the listener has been quiet. Announce affected surfaces and
publish major progress through the existing work update command. Hold competing changes
until the participants agree. The station is optional and the remote branch owns the work.
