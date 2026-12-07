---
date: 2026-12-07
roadmap: MO-26-12-07-12.20.56
tags: [engineering, devops, factory]
---

# Reuse the Factory Firebase session across controller operations

The controller hit Firebase password-verification quota while supervising parallel Fleet runs. Both ordinary Fleet routes and the explicit remote tool signed in through `fleetOperation` and closed the Firebase client after every request.

The Codex MCP process now shares pending sign-in and the authenticated client for its current endpoint, Firebase settings, database and login. Each call reads the private enrollment again and checks its own root scope and applicable write authorization. Credential changes, private-file read failures and confirmed authentication rejections retire the client after active requests release it. Later requests can sign in again. Standard scope and transport failures keep the session. Authentication rejection does not replay an operation. The existing Firebase SDK handles token refresh.

The pinned stdio transport only watches stdin data and errors. Parent EOF now closes the MCP transport, releases active wait listeners, and gives Firebase up to one second to finish cleanup. The one-shot callers still own their client lifetimes.

The stdio fixture uses synthetic sign-in and transport responses to check one password verification across status, wait and artifact download, concurrent cold calls, failed sign-in, auth rejection without mutation replay, configuration rotation and refusal, redaction of malformed configuration contents, root and write authorization, listener cleanup, and EOF during a hung sign-in. The controller owns exact-candidate publication, independent Fleet review, protected CI, and verification after controller-only installation and restart.

[Roadmap](../../hq/product/roadmap/MO-26-12-07-12.20.56-reuse-fleet-session.md) · [Acceptance](../../qa/acceptance/MO-26-12-07-12.20.56.md) · [Fleet architecture](../../architecture.md#180-optional-personal-agent-plugins)
