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
| `admissionContent`, `verifyAdmission` | Signed scheduled inputs for one lane. The signed bytes are the caller's header plus `repository`, `channel`, `scheduler-id`, `scheduled-for`, `upload` and `source-sha` lines (`-` when absent), joined by `\n` with no trailing newline. The function refuses a missing field, a CR, LF or `=` in a value, a non-canonical instant, another repository, channel or scheduler id, a malformed signature, a non-Ed25519-public key and a bad signature. | Signing key custody, the per-lane header and scheduler-id policy, and where the public key is read from |
| `grantContent`, `verifyGrant` | A failed-job rerun of exactly one `runId:attempt` and source in one lane | Issuing grants and withdrawing them. A grant never stands in for a missing dispatch |
| `checkAdmissionHistory` | Admit, reconcile, reject or hold for one attempt. It rejects when the run is missing from its own history, the run was created more than 24 hours after the occurrence, another run of the occurrence was cancelled or admitted, or an earlier attempt admitted. The exact attempt that admitted reconciles later with no new effect | Complete history reads, including jobs, and running the existing `scheduler-admit` marker step |
| `historySince`, `reconcileDispatch` | For one persisted dispatch: `found` (the admitted run first, else the earliest), `wait`, `replay` of the same inputs once 10 minutes have passed since the request or the last replay, or `hold` when history is unreadable, incomplete or too short | Persisting the inputs, `requestedAt` and `lastReplayAt` atomically before dispatch. The host also dispatches the replay. A found run is not a delivery |
| `parseStagingReceipt`, `promotionEligibility` | Whether a staging receipt proves the exact source for this repository and profile. It checks the ASC app, bundle and group, the upload, build and run attempt, and the build number. It also requires `VALID` processing and an internally ready state, and the caller's source relation must be `first`, `same` or `ahead` | Writing receipts to a trusted store and refusing self-reported ones. The host computes ancestry against production's last source, reads App Store Connect and promotes |

Receipt fields reuse `ios-testflight-upload`'s names (`repository`, `sourceSha`, `runId`,
`runAttempt`, `appId`, `bundleId`, `buildNumber` and `uploadId`, all as strings). They add
`schemaVersion: 1`, `role`, `synthetic`, `profile`, `groupId`, `buildId`, `processingState`,
`internalBuildState`, `internalGroupId` and `observedAt`. A consumer that already has receipts
maps them into this shape; nothing here migrates them.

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
