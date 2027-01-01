---
date: 2027-01-01
roadmap: MO-27-01-01-02.28.34
tags: [engineering, qa]
---

# Short QA receipts

A separate registry is unnecessary for the UUID-based receipt. The live request and response must still match in full, even when their prefixes agree. The guide explains unique lookup and ambiguous results. Local web previews have no remote UUID to resolve, so they use the short ID directly. Their creation timestamps now order the queue alongside old IDs.

Compilation and all 233 focused tests passed. The synthetic Chromium host showed the short receipt with clipboard access disabled. Complexity passed. The local graph refused to start alongside an unverified generation, so I checked callers and storage in source.
