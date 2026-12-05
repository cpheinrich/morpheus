---
date: 2026-12-04
agent: codex
roadmap: MO-26-12-04-20.08.46
outcome: review
tags: [engineering, qa]
---

# Keep Live Screen QA connected through foreground interruptions

Foreground deactivation now cancels screenshot work and holds the established transport. Foreground ownership is checked against the original scene and normal app window. The original capture eligibility resumes on an active scene with a fresh frame. Connection attempts, true backgrounding, disconnection and account or window invalidation retain terminal behavior.

Factory implementation run `7fcea97e-b161-403f-93f8-3751fdbe9409` used Codex GPT-6.2 Sol on the MacBook Pro. The controller verified the private patch digest and checked it on Xcode 27.2 and an isolated iOS 26.5 simulator. The baseline Live suite passed 10 tests. The complete candidate package passed 52 tests, including uninterrupted live transport, an inactive capture window, pending upload cancellation, resumed capture and terminal invalidation. The package contract suite passed 11 tests. Typecheck, compile and enforced complexity passed. The consuming app will validate the physical OS permission flow separately.
