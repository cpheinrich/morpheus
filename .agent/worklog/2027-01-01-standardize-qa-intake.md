---
date: 2027-01-01
roadmap: MO-27-01-01-17.08.49
agent: codex
outcome: review
tags: [engineering, qa]
---

# Shared QA evidence and intake

[QA Watch](../../docs/runbooks/qa-watch.md) reserves finalized submissions for an
existing conversation. PM tracks source batches across claims. A paired Work Station
client can alert the chat to overlapping work without consuming the station cursor.
Registration is local to a Firebase project. The watcher uses the existing Firestore
client, Zod and scheduler lock. No additional service or provider is required.

The web collector uses the existing renderer. A compact pass retains visible content
on large pages but can approximate offscreen spacing. The native collector keeps
only five unpinned frames in memory. Pins persist as protected sidecars until cleanup.
A failed finalization retries without resending saved reports. An initial simulator
run exposed a timing assumption in the launcher test. It now awaits UIKit completion
with a bounded deadline and still asserts the final hidden state.

Checked the portable Mac build, iOS simulator suites, both browser engines, PM and
watcher fixtures, skill parity, typecheck and compile. No live accounts or messages
were used in the fixtures. App adoption and signed device and conversation tests
require the released package in the consumer project.
