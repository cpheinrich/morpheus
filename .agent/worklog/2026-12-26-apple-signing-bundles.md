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

## Independent review

The independent reviewer verified both formats and wrong passwords, and cleared the Mac fixture after it was updated to prefer the release tool. The existing distinction between reusable workflow and action password requirements was left unchanged. No live upload was part of the review.

```morpheus-review
{
  "version": 2,
  "base": "eeba5263ed76b654c37c807e8047614d5d73589b",
  "reviewed": "abae37fc3f056eca74b6ac9bd18a0dbd790229e3",
  "covered": "513ed4659d0a633247a03e6da4a0efce2b960f45",
  "authorSession": "01a2b426-7c71-7d03-8ec4-40918d9b7ab8",
  "reviewerSession": "/root/signing_review",
  "risk": "normal",
  "elapsedMinutes": 1.3533,
  "timing": {
    "source": "clock",
    "durationMs": 81198,
    "evidence": "UTC epoch milliseconds from author immediately before invocation (1798319723554) and reviewer at completion (1798319804752)."
  },
  "outcome": "complete",
  "summary": "The independent reviewer verified both formats and wrong passwords, and cleared the Mac fixture after it was updated to prefer the release tool. The existing distinction between reusable workflow and action password requirements was left unchanged. No live upload was part of the review.",
  "contextRead": [
    "AGENTS.md",
    "docs/runbooks/test-quality.md",
    "hq/product/roadmap/MO-26-12-26-13.12.30-read-apple-signing-bundles.md",
    ".agent/decisions.md",
    ".agent/worklog/2026-12-26-apple-signing-bundles.md",
    "architecture.md",
    "hq/product/roadmap/MO-26-09-10-07.46.56-accept-testflight-identity.md",
    ".agent/worklog/2026-09-10-accept-testflight-identity.md"
  ],
  "findings": [
    {
      "id": "R1-mac",
      "severity": "minor",
      "paths": [
        "tests/ios-release-tooling.test.ts"
      ],
      "description": "The test assumed unversioned Homebrew OpenSSL.",
      "disposition": "fixed",
      "response": "Prefer installed openssl@3, preserving the override and fallback. All 13 tooling tests passed."
    },
    {
      "id": "R2-password",
      "severity": "incidental",
      "paths": [
        "architecture.md",
        ".github/actions/ios-testflight-upload/upload-testflight.sh"
      ],
      "description": "Reusable workflow documentation permits blank passwords while the action requires a value.",
      "disposition": "disputed",
      "response": "The workflow presence check and action have separate input contracts. This change preserves the action requirement and documents password-protected input."
    }
  ],
  "followUps": [
    {
      "reviewerSession": "/root/signing_review",
      "commit": "513ed4659d0a633247a03e6da4a0efce2b960f45",
      "outcome": "cleared",
      "elapsedMinutes": 0.26686666666666664,
      "timing": {
        "source": "clock",
        "durationMs": 16012,
        "evidence": "UTC epoch milliseconds from author immediately before invocation (1798319836751) and reviewer at completion (1798319852763)."
      },
      "scopeReason": "Address minor R1 by preferring the runner OpenSSL major version.",
      "summary": "Reviewer verified explicit override, installed OpenSSL 3 selection and fallback with stubbed Homebrew. No new findings."
    }
  ]
}
```
