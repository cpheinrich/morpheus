---
date: 2026-12-07
agent: codex
roadmap: MO-26-12-07-12.10.55
outcome: review
tags: [engineering, ios, qa]
---

# Add numbered pins to Live Screen QA

An enabled host can use the existing app window and manual QA badge for a deliberate long press during a Live QA call. Each accepted pin freezes one masked JPEG and its point and event. The numbered badge expires on the original screen after 20 seconds or disappears when that screen changes. The existing serial uploader prioritizes pinned frames and gives them up to one second to finish on normal hang-up.

Factory implementation run `834c0360-a772-4ed3-9099-ffd5f0b5c5f0` and hang-up follow-up run `b95371c4-2582-48c6-b953-6665bbb48a9c` used Codex GPT-6.2 Sol on the MacBook Pro. Both private patch digests matched their receipts. The controller ran all 60 package tests on isolated iOS 26.5 with Xcode 27.2 and all 25 package/pin Node tests. Typecheck, compile, package complexity and diff validation passed. Evo's adoption owns hardware placement, spoken pin lookup and App Store Connect evidence.

Pin uploads keep historical evidence separate from the current screen. A successful pin therefore leaves the ordinary frame comparison unchanged. The controller regression test sends a changed pinned image and verifies the same pixels can still become the current frame.
