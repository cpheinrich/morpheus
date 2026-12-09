---
date: 2026-12-09
roadmap: MO-26-12-09-00.48.34
tags: [engineering, ios, qa]
---

The manual Screen QA draft already had one UUID shared by every uploaded report. Review and the completion alert now show its first two UUID groups as a copyable Batch ID. This covers record-only and handoff submissions, keeps the reference across retries, and leaves the full report and handoff identifiers available to the host. The Evo follow-up uses the displayed prefix to find the batch within the reporter's Firestore account.

The Codex Standard Factory author ran on MacBook Pro slot 2. Run `704f8228-21c3-45aa-9581-6f261183787b` produced a verified private patch against `049278287a4e` and settled with termination verified. The worker ran 23 focused Swift test cases and five synthetic UI cases and captured Review, upload, record-only and handoff receipts. The worker reproduced clipped native alert content on iOS 26.5 and excluded centered alerts from the QA toolbar's inset reservation. The controller reproduced the missing ID on the old package with a separate simulator harness and inspected the four candidate captures.

The controller replayed the Evo owner's Firestore REST query on a synthetic local emulator. It retrieved all matching pinned reports, included older reports, preserved the full UUID, and handled collisions and missing matches. No schema migration is needed.
