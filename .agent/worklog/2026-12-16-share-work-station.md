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

[Roadmap](../../hq/product/roadmap/MO-26-12-16-11.11.18-share-work-station.md) · [Setup](../../work-station/README.md)
