---
roadmap: MO-26-12-03-23.07.38
tags: [engineering, devops, ios]
agents: [codex]
---

# Restore Sentry symbol tooling in TestFlight upload

The Homebrew tap resolves the legacy Sentry CLI alias to a different formula. A clean runner failed its release tooling step before archive or upload. App Store Connect showed no new build for that attempt.

The composite and nightly workflow now obtain the original Sentry CLI from its versioned macOS universal release. Both check its SHA-256 before execution. The pinned asset supports the existing debug-file upload command. The MacBook Pro Factory worker supplied the implementation and regression tests. The controller verified the artifact checksum and the original release binary.
