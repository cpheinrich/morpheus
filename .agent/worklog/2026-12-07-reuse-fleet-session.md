---
date: 2026-12-07
roadmap: MO-26-12-07-12.20.56
tags: [engineering, devops, factory]
---

# Reuse the Factory Firebase session across controller operations

The controller hit Firebase password-verification quota while supervising parallel Fleet runs. Both ordinary Fleet routes and the explicit remote tool signed in through `fleetOperation` and closed the Firebase client after every request.

The Codex MCP process now shares pending sign-in and the authenticated client for its current endpoint, Firebase settings, database and login. Each call reads the private enrollment again and checks its own root scope and applicable write authorization. Credential changes, private-file read failures and confirmed authentication rejections retire the client after active requests release it. Later requests can sign in again. Standard scope and transport failures keep the session. Authentication rejection does not replay an operation. The existing Firebase SDK handles token refresh.

The pinned stdio transport only watches stdin data and errors. Parent EOF now closes the MCP transport, releases active wait listeners, and gives Firebase up to one second to finish cleanup. The one-shot callers still own their client lifetimes.

The stdio fixture uses synthetic sign-in and transport responses to check one password verification across status, wait and artifact download, concurrent cold calls, failed sign-in, auth rejection without mutation replay, configuration rotation and refusal, redaction of malformed configuration contents, root and write authorization, listener cleanup, and EOF during a hung sign-in. The controller owns exact-candidate publication, independent Fleet review, protected CI, and verification after API rollout, controller installation and restart.

## Independent review corrections

Fleet `/v1` keeps HTTP 401 for confirmed identity denial and returns a generic HTTP 503 if Firebase Admin cannot verify an identity. Both stop before reading the request body. A 503 keeps the controller session. Submit and answer reload project mappings at local authorization. Submit, answer and cancel check the acquired session again before each HTTP dispatch, and submit and answer also verify the authorized paths. A changed session or authorized path refuses the write and requires an explicit new call.

Deploy the reviewed Fleet API image to the existing Cloud Run service and verify its revision before installing the reviewed controller MCP plugin and restarting Codex. The old API reports verifier outages as identity denials. Follow the [existing service deployment procedure](../../plugins/factory/README.md#provision-the-service) and record the deployed image digest and controller checks privately.

[Roadmap](../../hq/product/roadmap/MO-26-12-07-12.20.56-reuse-fleet-session.md) · [Acceptance](../../qa/acceptance/MO-26-12-07-12.20.56.md) · [Fleet architecture](../../architecture.md#180-optional-personal-agent-plugins)

## Independent review

Independent review cleared the corrected Fleet API and controller. Firebase verifier outages return 503 without evicting a valid session. Writes check current enrollment before dispatch. The final review cleared the API-first rollout instructions and verified the Firestore integration fixture distinguishes explicit denial from verifier outages. No substantive findings remain.

- Implementation used Factory run `0a1d472f-623b-425c-b78d-2d721b25f1c7`, codex via `studio-codex` on `macbook-pro`.
- Review corrections used Factory run `b60db0b5-365e-4cc7-a1fc-76be1242c364`, codex via `studio-codex` on `macbook-pro`.
- Initial review used Factory run `8cb56afe-31d7-48eb-8aa6-eff1377f3ec7`, codex via `studio-codex` on `macbook-pro`.
- Follow-up review used Factory run `c92a9b59-6aa8-4e18-9d7c-0cd2c825abdc`, codex via `studio-codex` on `macbook-pro`.
- Final review used Factory run `1924bd71-73e5-46ed-bca4-55fdbb006de4`, codex via `studio-codex` on `macbook-pro`.

```morpheus-review
{
  "version": 2,
  "base": "c9950c134d604ebfafa73c37d8cbe155198b1bb6",
  "reviewed": "18d29b907989be7fb9f5acce3f221452418079a1",
  "covered": "6f6459f7cc84c983ebf07c195d9ebf79bdb96c4a",
  "authorSession": "01a25230-ec1b-7fd2-9072-009098fa6c1a",
  "reviewerSession": "01a2523b-fd36-7100-9b82-178f7a59b338",
  "risk": "high",
  "elapsedMinutes": 2.67945,
  "timing": {
    "source": "runner",
    "durationMs": 160767,
    "evidence": "Guardian process.json for admission a9b3a317-4060-4c53-a7a3-62a67cf5bfc0; monotonic duration includes owned cleanup."
  },
  "outcome": "complete",
  "summary": "Independent review cleared the corrected Fleet API and controller. Firebase verifier outages return 503 without evicting a valid session. Writes check current enrollment before dispatch. The final review cleared the API-first rollout instructions and verified the Firestore integration fixture distinguishes explicit denial from verifier outages. No substantive findings remain.",
  "contextRead": [
    "AGENTS.md",
    ".agent/context-core.md",
    ".agent/decisions.md",
    ".agent/worklog/2026-11-15-accept-versioned-fleet-models.md",
    ".agent/worklog/2026-12-07-reuse-fleet-session.md",
    "architecture.md",
    "docs/runbooks/independent-review.md",
    "docs/runbooks/test-quality.md",
    "hq/product/roadmap/MO-26-12-07-12.20.56-reuse-fleet-session.md",
    "plugins/factory/README.md",
    "qa/acceptance/MO-26-12-07-12.20.56.md",
    ".agent/worklog/2026-11-03-fix-factory-inspection.md",
    ".agent/worklog/2026-11-13-attest-fleet-receipts.md",
    ".agent/worklog/2026-11-15-enroll-fleet-workspaces.md",
    ".agent/worklog/2026-12-02-scope-live-qa-graph.md",
    "hq/product/roadmap/MO-26-11-13-23.33.48-default-factory-fleet.md",
    "hq/product/roadmap/MO-26-11-15-02.43.34-accept-versioned-fleet-models.md",
    "src/review/local-prompt.ts",
    ".agent/worklog/MO-26-11-15-20.50.42.md"
  ],
  "findings": [
    {
      "id": "FLEET-01",
      "severity": "substantive",
      "description": "A transient Firebase verifier failure discards a valid shared session. fleet-service.mjs:49 asks Firebase Admin to check revocation, and fleet-api.mjs:521-522 maps every verifier exception to the exact 401 that retires the session here. If the verifier temporarily loses upstream connectivity while password sign-in still succeeds, the next request signs in again and can retire that replacement on the same outage. Repeated supervision can consume the password-verification quota this PR is meant to protect. The fixture sends a synthetic 503 directly and misses the service's conversion. Keep the request denied while verification is unavailable, surface a retryable service failure that preserves the session, and reserve retirement for confirmed identity rejection. Verify both paths through the API response contract.",
      "paths": [
        "plugins/factory/scripts/fleet-session.mjs"
      ],
      "disposition": "fixed",
      "response": "Fleet now distinguishes confirmed invalid Firebase identities (401) from verifier outages (redacted 503) before reading the request body. The MCP retains the session on 503. Focused integration and independent pinned SDK probes verify both cases."
    },
    {
      "id": "FLEET-02",
      "severity": "substantive",
      "description": "A write can still authorize against a project mapping removed before its local authorization check. withFleetSession captures config before awaiting the shared sign-in at fleet-session.mjs:78-83, and the answer path also awaits remote task reads before reaching this check. For example, a cold submit can read a mapped project and wait for sign-in while the operator removes that mapping. When sign-in resolves, the bridge can approve the old project path if that root still has write permission there, and the submit then reaches Fleet. The preexisting request-start snapshot fails this PR's explicit next-check acceptance criterion and the shared pending sign-in can expose several writes to the same stale snapshot. Resolve the current project mapping at the local authorization boundary and refuse a removed mapping or obsolete authentication configuration before sending the mutation. The current ordered warm-submission test at fleet-mcp.test.mjs:174 covers rotation between calls. Add a deterministic case that changes enrollment while a write is suspended before authorization.",
      "paths": [
        "plugins/factory/scripts/fleet-mcp.mjs"
      ],
      "disposition": "fixed",
      "response": "Submit and answer reread current mappings at local authorization. Writes recheck the active authentication after token acquisition, and submit and answer also recheck authorized paths immediately before dispatch. Deterministic suspended sign-in, mapped-path, and retry probes confirm stale writes are refused."
    },
    {
      "id": "FLEET-03",
      "severity": "substantive",
      "description": "The operator rollout instructions say the Fleet service requires no rollout step. An operator following them can install and restart the updated MCP against the old Fleet API. If Firebase certificate retrieval or revocation verification then fails while Firebase sign-in remains available, the old API returns HTTP 401 Invalid Factory identity, and the new MCP discards its shared client. Repeated requests can trigger fresh password verification and hit the quota this change addresses. The README should tell the operator to deploy and verify the reviewed API image on the existing service before installing and restarting the controller plugin, as required by qa/acceptance/MO-26-12-07-12.20.56.md:8 and the correction worklog.",
      "paths": [
        "plugins/factory/README.md"
      ],
      "turn": 2,
      "disposition": "fixed",
      "response": "The Factory README now directs operators to deploy and verify the reviewed Fleet API image before installing and restarting the controller. It also calls for verifying status, wait and artifact download. The follow-up confirmed that the README, worklog and acceptance agree."
    }
  ],
  "followUps": [
    {
      "reviewerSession": "01a25247-85ff-7a83-8967-28bf581618bd",
      "commit": "0a20247951b9fe54ba24b7a5a4b3039702f2012e",
      "elapsedMinutes": 5.07405,
      "timing": {
        "source": "runner",
        "durationMs": 304443,
        "evidence": "Guardian process.json for admission 09dc27e7-4cb8-4092-ad49-4e6402a947d7; monotonic duration includes owned cleanup."
      },
      "outcome": "blocked",
      "blockedOn": [
        "FLEET-03"
      ],
      "handoff": {
        "reason": "The initial Factory reviewer completed and its enrolled checkout was pinned to the earlier candidate.",
        "findings": [
          "FLEET-01",
          "FLEET-02"
        ]
      },
      "summary": "Verified FLEET-01 and FLEET-02 resolved using 48 focused tests and additional pinned SDK and suspended-write probes. FLEET-03 blocked on obsolete service rollout instructions."
    },
    {
      "reviewerSession": "01a2524c-a3a6-7e50-ba0e-86fb21b16028",
      "commit": "6f6459f7cc84c983ebf07c195d9ebf79bdb96c4a",
      "elapsedMinutes": 2.2299333333333333,
      "timing": {
        "source": "runner",
        "durationMs": 133796,
        "evidence": "Guardian process.json for admission 96a5870e-4d79-4a5d-b2a5-e631e5aad099; monotonic duration includes owned cleanup."
      },
      "outcome": "cleared",
      "handoff": {
        "reason": "The previous Factory reviewer completed in an enrolled checkout pinned to the prior candidate.",
        "findings": [
          "FLEET-01",
          "FLEET-02",
          "FLEET-03"
        ]
      },
      "scopeReason": "Resolve the documented API-first rollout and verify the Firestore CI fixture correction, which changes no runtime code.",
      "summary": "Verified the API-first deployment instructions and the corrected Firestore fixture, confirmed HTTP 401, 403 and 503 with an independent probe, and cleared with no new findings."
    }
  ]
}
```
