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
