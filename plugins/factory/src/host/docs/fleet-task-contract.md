# Factory task contract

The [A2A 1.0.1 specification](https://a2a-protocol.org/v1.0.1/specification/) and
[normative proto at its release commit](https://github.com/a2aproject/A2A/blob/3303592588e388e62e0f69f701af531d2f4e3991/specification/a2a.proto)
pin the vocabulary. The contract covers task and context identity, message roles, input-required
continuation, terminal state, and distinct artifacts. Adopted semantics are exercised by the
normal Factory Node tests. A change to the adopted behavior updates the rule and its fixture
together. The Firestore documents are Factory's persistence format.

| Rule | Reference | Factory behavior |
| --- | --- | --- |
| Task versus context | A2A §3.4.2–3.4.3 | A reply retains its task ID. A fresh brief has a new task ID. A provider session ID is separate. |
| Task state and messages | A2A §4.1 | Map known lifecycle states to the pinned task enum and use the standard user and agent roles. |
| Idempotency | A2A §3.3.1 | Repeated cancellation has one effect. Factory additionally requires replay-safe submission and answer IDs. |
| Outputs | A2A §3.7 and §4.1 | The final summary is text. File artifacts carry independent metadata and an exact object reference. |

Factory adds a controller-only terminal receipt alongside the task state. It
binds the settled task and claimed slot to supervisor and guardian evidence for
the last invocation. The [operator instructions](../../../README.md#read-slot-readiness-and-a-terminal-receipt)
define its session, never-launched and unknown classifications, and separate the
optional project readiness probe from claim and launch authorization. A workspace receipt
also retains the exact source set and normalized operator policy digest, including pinned
comparison and companion revisions. Interactive status retains this same receipt. Fixed
prelaunch diagnostic codes distinguish source fetch, checkout and executor invocation;
uncertain invocation evidence never becomes never-launched proof. Projects without a workspace
policy retain the original `project`/`revision` submission. An opted-in project requires exact
workspace intent from every consumer; there is no downgrade to the single-repository contract.

Scheduled Manager triage uses one exclusive slot and a controller scoped to that
project. New enrollments submit through `submit_manager_triage` and bind the repository,
numeric owner, base, PR and packet profile to the exact Git revision in the admitted source.
The legacy `morpheus-manager-triage` project keeps its original submission and Git source.
Both require the `manager-triage-packet-v1` invocation profile and a single
`decision.json` completion artifact. The invocation profile comes from protected worker
configuration and verified native turn evidence.
The [Manager runbook](../../../../../docs/runbooks/gh-manager.md#scheduled-fleet-triage)
defines qualification and activation.

### Scheduled Manager repair workers

The dormant `submit_manager_repair` operation requires the protected project controller,
matching project and root IDs, and a canonical brief whose SHA-256 is its message ID.
Service approval binds the exact repository name, numeric owner, PR, source branch, original
head, main base SHA and ordered path scope. It admits at most one submission per role,
repository, PR and original head. An identical replay returns that task. A failed or canceled
attempt holds on that head. Recovery requires a fresh legitimate PR head under fresh
approval or a later, explicitly reviewed reconciliation procedure.

The two worker profiles are `manager-repair-implementation-v1` and
`manager-repair-review-v1`. Each requires a separately enrolled Standard Claude
identity and slot. Each dedicated Studio supervisor uses a canonical root-owned,
private configuration.
Under `execution.fleetManagerRepair` it sets `project`, `profile`, `provider`,
`worker: { uid, hostId, slotId }`, `sourceMirror`, and
`approval: { target, allowedPaths }` to match the protected service. In the protected
worker file, `fleetManagerRepair.enrollment` carries the same object and
`fleetManagerRepair.claudeBinary` names the root-controlled executable. The supervisor
authenticates as the configured UID and checks the worker's matching enrollment and Claude
gateway before sending the profile on heartbeat and claim. The service binds UID, host and
slot independently. Use a dedicated macOS executor account with a read-only sandbox, a
canonical root-controlled bare mirror, a private checkout root and a 300-second or
shorter deadline. The worker has no
workspace, credential companion, GitHub App, scheduler or deployment credentials.

Before preparing an attempt the supervisor checks the mirror's canonical GitHub origin.
The upstream PR ref and same-repository branch must match the original head, and the
default branch and main must match the approved base SHA. The supervisor fetches those
commits without updating mirror refs. The worker independently checks its approval, the
mirror origin and objects, and the clean detached checkout with its exact local comparison.
The base must be an ancestor. Files are literal repository-relative paths. The packet
contains at most 48 KiB of approved UTF-8 regular-file evidence at the head and base.
The model has no checkout, tools or MCP, and uses the existing sandbox and inference relay.

The single native turn can return up to 16 KiB of JSON containing a Git patch. The worker
checks the native session, verifies cleanup, rechecks the exact checkout and applies the
patch to an isolated index. Success yields one canonical `repair.patch` scoped to the
approved files. The supervisor requires the matching session receipt and live lease
before private upload. A correctly formed empty patch records that the worker found
no supported repair and holds the same head. Timeouts, questions, resumes and invalid patches cannot complete
the task. Interrupted cleanup keeps the attempt held through the existing lease rules.

For the review role, set `fleetManagerRepair.candidateKit` in the protected worker file
to the absolute canonical path of the operator-installed, pinned Morpheus package.
Use a Node release with synchronous module resolution hooks, such as Node 22.15 or later
in the 22.x line. Install the pinned `package.json`, compiled `dist` tree and resolved
production dependencies together. The builder's compiled files and reachable dependency
packages must be root-owned with protected parent directories and no write access for the
executor account. A self-contained pnpm `node_modules/.pnpm` layout is supported. Each
dependency link must resolve entirely within the kit. Missing targets, link loops, and
unsupported file types fail qualification.

The executor verifies this inventory before it loads `dist/gh-manager/fleet-repair-git.js`
and checks Node's import resolutions against the inventory. The review profile and
private-input capability are advertised only after qualification succeeds. Before enrolling
a host, the operator must verify the release pin and qualify the actual installation as the
dedicated macOS executor, using its approved Node, sandbox, mirror and Standard Claude route.
Synthetic fixtures cover the package checks and settlement behavior.

The review attempt reads one sealed `repair.patch` through the supervisor. The executor
checks its manifest generation and the authenticated implementation artifact's byte
count and digest. The canonical builder reconstructs the tree and commit with isolated
Git objects and an index. Only the bounded repair diff goes to the tool-free Claude
turn. A clear verdict, matching native session, verified cleanup, and live authority
allow trusted code to emit `review.json`. Interrupted supervision may recover the
termination receipt but cannot reconstruct a clear result from the native transcript
or settlement journal alone. Production enrollment, scheduling and protected apply
are outside this runtime.

Claims, capacity, attempt identity, checkout ownership, approval policy, and the provider
session live in Factory. Firestore listeners wake runners and clients, and a transaction owns
the task, slot and writable workspace. An expired lease does not release ownership. An uncertain
attempt uses the indeterminate state and needs evidence of cleanup. The default pilot route
keeps each continuation on its claimed host. Commands address the exact attempt and question.

The [pilot diagram](../../../README.md#authenticated-studio-pilot) shows how both hosts
reach the authenticated service and receive private Firestore wake signals.
The service owns the task, mailbox, and artifact operations. Deployment requires
enrolled identities. The observer's dashboard credentials do not grant those capabilities.
Use the loopback emulator for source checks.

The cutover lets active local runs finish, retains the previous installed build, and checks a
local delegation before enabling one remote slot. Final acceptance requires a real controller
submission, a remote question and answer, and a returned artifact opened on the controller.
The standard A2A transport bindings, external discovery, and push notifications are outside
this contract.
