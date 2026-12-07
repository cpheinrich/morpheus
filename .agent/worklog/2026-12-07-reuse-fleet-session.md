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
