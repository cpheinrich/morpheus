# CD V3 release runtime (`morpheus-kit/cd-v3`)

Side-effect-free decisions a stateless iOS delivery workflow and its host share. The module
makes no network calls, holds no state and has no event loop. The host reads history and
receipts, calls these functions, and performs every effect itself. It is additive. `src/cd`
(V2, historical), `scheduler-admit`, `release-preflight` and `ios-testflight-upload` are
unchanged.

```mermaid
flowchart LR
  host[Host scheduler] -->|persist inputs + requestedAt, dispatch| wf[Delivery workflow]
  host -->|history since requestedAt - 1h| rec[reconcileDispatch]
  rec -->|replay same inputs| host
  wf --> sa[scheduler-admit] --> va[verifyAdmission + checkAdmissionHistory]
  va --> pf[release-preflight] --> build[build, test, upload]
  rerun[Failed-job rerun] --> vg[verifyGrant]
  build -->|staging receipt| store[(Caller's trusted receipt store)]
  store --> pe[promotionEligibility] --> promote[Caller promotes]
```

## Extracted responsibilities

| Function | Decides | Host still owns |
|---|---|---|
| `admissionContent`, `verifyAdmission` | Signed scheduled inputs for one lane. The signed bytes are the caller's header plus `repository`, `channel`, `scheduler-id`, `scheduled-for`, `upload` and `source-sha` lines (`-` when absent), joined by `\n` with no trailing newline. Values are signed verbatim. `scheduled-for` may be either strict UTC spelling, `2026-01-01T06:00:00Z` or `2026-01-01T06:00:00.000Z`, and its bytes are never normalized. The function refuses a missing field, a CR, LF or `=` in a value, a naive, offset, date-only or impossible instant, another repository, channel or scheduler id, a malformed signature, a non-Ed25519-public key and a bad signature. | Signing key custody, the per-lane header and scheduler-id policy, and where the public key is read from |
| `grantContent`, `verifyGrant` | A failed-job rerun of exactly one `runId:attempt` and source in one lane | Issuing grants and withdrawing them. A grant never stands in for a missing dispatch |
| `checkAdmissionHistory` | Admit, reconcile, reject or hold for one attempt. It rejects when the run is missing from its own history, the run was created more than 24 hours after the occurrence, this or another run of the occurrence was explicitly withdrawn, another run admitted, or an earlier attempt admitted. A run cancelled without admission or withdrawal, such as a pending duplicate that GitHub concurrency replaced, does not take the occurrence. The exact attempt that admitted reconciles later with no new effect, even after a withdrawal | Complete history reads, including jobs, and running the existing `scheduler-admit` marker step. Setting `withdrawn: true` on a run only when trusted policy or history shows its owner withdrew it. A `cancelled` conclusion alone is not withdrawal, and a lane whose policy says otherwise maps it in its own adapter |
| `historySince`, `reconcileDispatch` | For one persisted dispatch: `found` (the admitted run first, else the earliest), `withdrawn` when no run admitted but one was explicitly withdrawn (never replayed), `wait`, `replay` of the same inputs once 10 minutes have passed since the request or the last replay, or `hold` when history is unreadable, incomplete or too short, or a time is unreadable. A run cancelled without admission or withdrawal is not a match, so a lost original that concurrency cancelled is replayed | Persisting the inputs, `requestedAt` and `lastReplayAt` atomically before dispatch. The host also dispatches the replay. A found run is not a delivery |
| `parseStagingReceipt`, `promotionEligibility` | Whether a staging receipt proves the exact source for this repository and profile. It always checks the role, synthetic flag, source, ASC app, bundle and group. It compares the run, run attempt, upload, build and build number only for the values the caller supplies; an omitted value is not checked. It also requires `VALID` processing and an internally ready state, and the caller's source relation must be `first`, `same` or `ahead`. `observedAt` must parse but has no freshness limit | Writing receipts to a trusted store and refusing self-reported ones. Supplying the run, upload and build identities it already knows, and deciding how old a receipt may be. The host computes ancestry against production's last source, reads App Store Connect and promotes |

Receipt fields reuse `ios-testflight-upload`'s names (`repository`, `sourceSha`, `runId`,
`runAttempt`, `appId`, `bundleId`, `buildNumber` and `uploadId`, all as strings). They add
`schemaVersion: 1`, `role`, `synthetic`, `profile`, `groupId`, `buildId`, `processingState`,
`internalBuildState`, `internalGroupId` and `observedAt`. A consumer that already has receipts
maps them into this shape; nothing here migrates them.

Every time these functions read (`scheduledFor`, `created_at`, `requestedAt`, `lastReplayAt`,
`since`) must be a strict UTC instant in either spelling above; `parseUtcInstant` is the shared
parser. A naive, offset, date-only or impossible time, or an invalid `now`, holds or refuses.

## Using a draft ref

`dist/` is committed and the manifest has no install-time build. A consumer can therefore pin
the exact commit and import the subpath:

```sh
pnpm add "morpheus-kit@github:<owner>/morpheus#<exact-commit-sha>"
```

```ts
import { verifyAdmission, reconcileDispatch, promotionEligibility } from "morpheus-kit/cd-v3";
```

A host that cannot reach `node_modules` can instead check out that commit and import
`dist/cd-v3/index.js` directly. The module imports only `node:crypto`, `zod` and `croner`, the
last through the scheduler's instant helpers.
