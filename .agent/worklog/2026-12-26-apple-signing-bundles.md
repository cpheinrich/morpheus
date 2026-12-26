---
roadmap: MO-26-12-26-13.12.30
date: 2026-12-26
agent: codex
tags: [engineering, devops]
outcome: review
summary: Read existing PKCS#12 exports during signed TestFlight delivery.
---

Two consumer platforms stopped during the first conversion. The runner already
loads the legacy provider for the second conversion. Use it for the input too,
with the same password, MAC, identity matching and cleanup. No new dependency.

The first fixture needed a Bash 3 compatible empty argument list. Then a synthetic
legacy export reproduced the unsupported RC2 certificate error on the old script.
After the change, pnpm exec vitest run tests/ios-release-tooling.test.ts
tests/upload-configuration.test.ts passed all 26 checks, including recovered
certificate and public key comparisons and both wrong passwords, using Homebrew
OpenSSL 4.1. CI exercises Linux OpenSSL. Also passed bash -n, pnpm typecheck,
pnpm compile, pnpm morpheus pm index and morpheus complexity check (2 measured
functions, shell inspected manually). The consumer owns the live release retry.
