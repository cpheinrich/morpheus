---
roadmap: MO-26-12-16-11.11.18
tags: [engineering]
---

# MO-26-12-16-11.11.18 - Share Work Station

Extracted the HQ interface, transactional Firestore store, A2A routes and
listener as an optional source kit. The installer skips existing files.
Membership and storage stay behind a disabled server adapter. Only project
handles and member-visible rules reach the page. The listener pins local
profiles to HTTPS origins and checks the PM outbox binding before draining.

An initial emulator run caught a stale store import. Replaced it with the
adapter and verified all nine focused tests against loopback Firestore,
including concurrent decisions and attachment round trips. Checked the
inbox, pairing and rules at 390 and 1160 pixels with synthetic data in a
Chromium component harness. No downstream deployment or live queue test.

Review follow-up aligned the standalone task validator with ROADMAP_ID.
All 11 focused tests passed with the local Firestore emulator. A synthetic
two-page listener run attempted events 1, 3, 3 and 4. The owner agent's
event 2 advanced the cursor, failed queue 3 left it at 2 and restart at 4
produced no duplicates.

Inspected the installed page in a production Next.js fixture with a synthetic
member, mocked browser data, navigation and global styles. The first build
needed strict TypeScript for the action schema. Documented that requirement.
Inbox, empty, long, approval, rules and pairing fit at 390, 1024 and 1440 px.
Keyboard traversal reached Approve, Request changes and Decline. Each project
still verifies its actual shell, identity integration and queue.

[Roadmap](../../hq/product/roadmap/MO-26-12-16-11.11.18-share-work-station.md) · [Setup](../../work-station/README.md)
