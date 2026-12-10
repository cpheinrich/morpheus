---
date: 2026-12-09
agent: codex
roadmap: MO-26-12-09-15.29.07
tags: [ios, engineering]
---

# Screen QA draft recovery

The package writes the pinned screenshot and unsaved editor text to the current account's protected draft folder. A host can keep private recording checkpoints in the scoped accessory folder, replay an interrupted commit, and apply a completed transcript once. Save and Send are separate actions. Configured text limits report overflow without clipping the draft.

The Claude Opus 5.5 implementation ran on the MacBook Pro through Factory runs `acbaec56-5722-4b04-a0c5-ea0b7189267a` and `80e34fd3-856e-47d9-b09e-c6190db40530`. The controller verified each patch digest and its published base before applying it. The first full simulator suite reported 81 passed with two existing skips. The controller's focused check of that candidate passed 33 tests. The follow-up added locked-storage, editor dismissal, stale operation, and pending-edit coverage. It passed 41 focused tests.

The controller's corrected candidate passed 39 focused simulator tests and its complexity check covered 104 changed functions. The shared package used synthetic screenshots, a new session for relaunch tests, and opaque files for accessory recovery. The host app integration is responsible for physical capture, network interruption and full-duration acceptance.
