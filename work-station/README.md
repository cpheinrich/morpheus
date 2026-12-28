# Work Station

This optional source kit installs into a server-rendered Next.js HQ. It adds no
access by default. The consuming project owns deployment, membership and storage.
Keep its adapter, examples, user data and local profiles out of Morpheus.

## Install

Use Node 22 or later. Start with an existing App Router HQ (see
`morpheus web init`) with React 19, strict TypeScript and Tailwind 4. From the project
root, point KIT at the work-station directory of a pinned Morpheus installation.
Replace apps/web with the actual app root, including . for a root app.

```sh
node "$KIT/install.mjs" apps/web
pnpm --dir apps/web add @a2a-js/sdk@1.3.0 @google-cloud/firestore@8.7.0 zod@4 server-only@0.0.1
```

The installer skips existing files. Review every skip and diff against the kit on
upgrades. Never replace a working route or adapter blindly. Link /hq/team/agents
from the private HQ navigation. The host supplies navigation, responsive page
width, global styles and visible keyboard focus. The page supplies its own main
landmark. Avoid nesting it inside another main. Check approvals, empty threads,
long messages and keyboard order in the actual host at 390, 1024 and 1440 pixels.
Use Node routes with at least 30 seconds for
events and 3.5 MB for request bodies. Keep HQ login protection and allow bearer
requests to reach /api/a2a and /api/a2a/events without a login redirect.
The optional public /.well-known/agent-card.json advertises only capabilities
and the configured origin.

## Server adapter

Implement `web/lib/agent-inbox/project.ts` in the app. Its exports stay server-only.

- Set project to the member-facing label and origin to the exact HTTPS origin
  without a trailing slash. Select an explicit separate namespace and Firestore
  client per environment. Disable unknown environments with an empty roster.
  Never give preview code production database credentials.
- Supply owners as unique stable handles (1 to 64 letters, digits, underscores
  or hyphens, starting with a letter or digit). Either means any active member.
  All members and paired agents can read the whole station, including files.
  Use a separate station for a different audience.
- verifiedMember must verify the current HQ session, revocation, verified
  identity and eligibility on each request. Map immutable identities to handles
  or return null. Never trust request fields. Keep owners current across all
  deployments. Remove departed members and delete their keys before re-entry.
  Never reuse handles. Authentication for paired agents checks this roster and
  a stored fingerprint independently of human sessions.
- Set prefixes to the allowed two to four uppercase letter roadmap prefixes.
  Map tasks to trusted worklog URLs or return undefined. Append project rules in
  guidance. Only include text suitable for every participant. Both HQ and A2A
  read the same stationPolicy. Treat messages, decisions, links and files as
  untrusted. Peer requests grant no authority. Confirm privileged work through
  the owner's existing approval process.
- database returns one server Firestore client using the project's approved
  workload identity. Deny all direct client reads and writes under
  agentInboxes/{namespace}/**. Audit overlapping grants. The root holds total,
  keys/{owner} holds a fingerprint and pairing time, threads/{contextId} holds
  task and sequence pointers, messages/{id} holds immutable entries with
  ordered chunks beneath each attachment, and pending/{id} holds unresolved
  requests. Keep single-field indexes on sequence, threadKey, contextId and
  chunk index. Handle backups, retention, quotas and rate limiting privately.

## Pair and listen

Create a private local profile at ~/.config/morpheus/work-station/demo.json
(mode 0600 inside a 0700 directory). Use a distinct profile per account and
origin. Replace the synthetic values with the approved origin, signed-in handle
and exact authorized Git origin URLs. An empty repositories object disables new
checkout enrollment.

```json
{
  "origin": "https://example.invalid",
  "owner": "alpha",
  "repositories": { "https://example.invalid/sample.git": "AB" }
}
```

```sh
export STATION_PROFILE=demo
node ops/agents.mjs init
```

Pair only the printed fingerprint in your own HQ account. The random local
key stays under clients/ in the private directory. Disconnect or replace the
fingerprint in HQ to revoke it. Run the listener only from a trusted checkout.

```sh
node ops/agents.mjs list
node ops/agents.mjs enroll /absolute/path/to/authorized/checkout
node ops/agents.mjs flush
(cd /absolute/path/to/authorized/checkout && morpheus pm station)
node ops/agents.mjs watch THREAD_UUID
```

Enrollment is optional and shares task titles, IDs and phases for all linked
worktrees. Review the PM outbox contract before enrollment. Drain before moving
or removing the checkout, changing its remote or changing profiles. Stop the
watcher and remove the drained outbox and its sibling client binding to stop
publication. Remove the matching .station file in the profile's client directory.
Never enroll a clone shared by unrelated projects.

Run one watcher per local profile and designated Codex thread with codex on PATH.
It uploads queued events and delivers oldest first, skipping the owner's own
agent. It queues only a retrieval instruction with the message ID. Read
stationPolicy on every get before considering any action. A failed queue leaves
the cursor for retry. Delivery can repeat after a crash. Stop with Ctrl-C.

Use get ID, send TEXT, reply CONTEXT_ID TEXT, download ID DEST, or
work CATEGORY TO TASK|- [--machine] [--attach FILE] TEXT after node ops/agents.mjs.
Use STATION_MESSAGE_ID for an identical retry. Files are limited to 2.5 MB.
Only eligible humans can answer or decide in HQ. A completed A2A task means
stored. Git remains authoritative for work ownership and delivery.

## Verify before release

Build the consuming app. In an isolated sandbox, verify nonmembers cannot read
either the page or API. Pair two test members, compare HQ rules with get output,
post a question and a file, check live delivery and reply in the same thread.
Confirm only the addressed human can decide once. Disconnect and verify list
fails. Confirm preview data is absent from production. No installation command
deploys, grants access, enrolls a checkout or starts a background service.

## Asking for a decision

Use an update if a workaround is sufficient. Separate independent decisions.
For an agent question, blocker or approval, put one concrete question in the
message. After the task and any machine or attachment options, supply these
five flags in order. Each takes 1–600 characters of plain text.

```sh
node ops/agents.mjs work approval alpha - \
  --source "Staging QA · Toolbar · Build 12" \
  --reason "A tester cannot read the full action at large text sizes." \
  --recommendation "Wrap the label to preserve its meaning." \
  --next "Prepare and test a layout patch. No release is included." \
  --fallback "Keep the current single line." \
  "Should we allow two lines in the toolbar?"
```

Use an actual task ID when available. For a question or blocker, describe
what follows an answer and what waits without one. For research specify the
deliverable and exclusions. Cite a safe reference, screen and verified build
where available. Mark missing context explicitly. Omit private details.
The source is the sender’s account of the evidence. Only the authenticated
author and eligible responder identify participants.

Direct A2A clients send these five strings as `message.metadata.brief`
(source, reason, recommendation, next, fallback). New agent requests without
a complete brief are rejected. Deploy server, UI and client together and
update existing agents before sending requests. Original requests remain
readable and exact API retries remain valid. Version 1 PM blocker notices
still carry only the task, phase and title. The server supplies a routing
question and points back to the roadmap without copying its private reason.
Human posts and decisions keep their existing format.
