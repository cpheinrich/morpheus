---
date: 2026-12-09
agent: codex
roadmap: MO-26-12-09-21.12.29
outcome: review
tags: [engineering, ios]
---

# Validate pinned Screen QA scalar limits

The SDK can enforce a host's optional Unicode scalar count before a draft can become a saved
comment and before Send marks an existing comment as started. Oversized text and the original
screenshot stay available to edit. The existing initializer and the opt-in byte policies remain
available. A legacy record with fewer than 5,000 graphemes can still exceed a scalar limit,
so the preflight applies to saved, unsent records as well as new drafts.

The targeted `ScreenQADraftRecoveryTests` suite on an iPhone 17 Pro iOS 26.5 simulator passed
14 tests, including new ASCII overflow recovery, 100,000 four-byte scalars, a legacy combining
sequence and a successful corrected Send. The tests use synthetic screenshots and a local
transport spy. A legacy normalization-only correction persists across dismissal and relaunch and sends the
corrected UTF-8 bytes. Complexity enforcement passed across 15 changed functions in four Swift files.
Native UI feedback is exercised through the consuming app's simulator editor.
