---
date: 2026-12-25
roadmap: MO-26-12-25-20.57.40
tags: [engineering]
---

# Embedded comments

Support selected JPEG photos and optional dictation in the shared panel, clean up failed mounts and document bundling launch code with its host. Closes #902.

Clean WebKit and Chromium sessions could open the original panel. A failed on-demand script request left the old launcher in its generic error state. No browser console was available for the original report. Keep the module with the launcher and isolate optional tools. A user-selected photo is separate from automatic evidence.

Passed compile, typecheck, 100 focused tests and ten production fixture tests on Chromium and WebKit. Screenshots in /tmp/mq-snaps. Initial source test mistook the SVG namespace for a site address. Exempted only the SVG namespace.

## Independent review

Initial review found audio byte isolation and stop-state issues and requested more visual evidence. Fixed both findings, tested the exact pooled byte range, and provided setup, recording, processing and photo captures. The same reviewer cleared both fixes and inspected all 20 captures. 101 focused tests and all 12 browser checks passed with simulated recording. No disagreement.

The reviewer cleared the unused binding rename and generated outputs. Lint, compile and 21 mount tests passed.

```morpheus-review
{
  "version": 2,
  "base": "1fdbac4e73a484fc1dd16fc6535700b5705c9c21",
  "reviewed": "e05d9e2e57817317e6f6f3d03f372597fa411142",
  "covered": "835ba7ea0d60c910e01f72b111127be4c2d552ca",
  "authorSession": "01a2b05e-cf4c-70d3-a3a9-637ad4fd5aab",
  "reviewerSession": "/root/media_review",
  "risk": "high",
  "outcome": "complete",
  "findings": [
    {
      "id": "MQ1",
      "severity": "substantive",
      "description": "Node Buffer views could upload bytes outside the audio chunk. Handler complexity was 19.",
      "paths": [
        "src/qa/web/dictation.ts",
        "tests/qa-web-dictation.test.ts"
      ],
      "disposition": "fixed",
      "response": "Copy only the view into a new Uint8Array, extract bounded reading and test exact upload bytes."
    },
    {
      "id": "MQ2",
      "severity": "minor",
      "description": "Automatic stop left the recording state visible during transcription.",
      "paths": [
        "src/qa/web/media.ts",
        "src/qa/web/mount.ts",
        "tests/browser/qa-web-production.spec.ts"
      ],
      "disposition": "fixed",
      "response": "Use a shared stopped callback and test progress after automatic stop."
    }
  ],
  "elapsedMinutes": 1.4166666666666667,
  "timing": {
    "source": "clock",
    "durationMs": 85000,
    "evidence": "UTC readings around /root/media_review, 2026-12-26T05:04:02Z through 2026-12-26T05:05:27Z."
  },
  "initialOutcome": "incomplete",
  "summary": "Initial review found audio byte isolation and stop-state issues and requested more visual evidence. Fixed both findings, tested the exact pooled byte range, and provided setup, recording, processing and photo captures. The same reviewer cleared both fixes and inspected all 20 captures. 101 focused tests and all 12 browser checks passed with simulated recording. No disagreement.",
  "contextRead": [
    "docs/runbooks/independent-review.md",
    "docs/runbooks/test-quality.md",
    "docs/runbooks/qa-comments.md",
    ".agent/decisions.md",
    "hq/product/roadmap/MO-26-11-15-18.52.12-ship-web-qa-comments.md",
    "AGENTS.md",
    "hq/product/roadmap/MO-26-12-25-20.57.40-restore-web-qa.md",
    "qa/acceptance/MO-26-12-25-20.57.40.md",
    ".agent/worklog/2026-12-25-web-comment-tools.md"
  ],
  "followUps": [
    {
      "reviewerSession": "/root/media_review",
      "commit": "516f700d74e27b2111a8331c260be734599518a1",
      "outcome": "cleared",
      "scopeReason": "Initial review found audio byte isolation and stop-state issues and requested more visual evidence. Fixed both findings, tested the exact pooled byte range, and provided setup, recording, processing and photo captures. The same reviewer cleared both fixes and inspected all 20 captures. 101 focused tests and all 12 browser checks passed with simulated recording. No disagreement.",
      "summary": "Reviewer reran exact byte isolation on compiled output, confirmed shared progress and inspected all eight new WebKit and Chromium captures. No conditions remain.",
      "elapsedMinutes": 0.45,
      "timing": {
        "source": "clock",
        "durationMs": 27000,
        "evidence": "UTC readings around /root/media_review, 2026-12-26T05:06:42Z through 2026-12-26T05:07:09Z."
      }
    },
    {
      "reviewerSession": "/root/media_review",
      "commit": "835ba7ea0d60c910e01f72b111127be4c2d552ca",
      "outcome": "cleared",
      "scopeReason": "CI lint required an unused binding to start with underscore.",
      "summary": "The reviewer cleared the unused binding rename and generated outputs. Lint, compile and 21 mount tests passed.",
      "elapsedMinutes": 0.45,
      "timing": {
        "source": "clock",
        "durationMs": 27000,
        "evidence": "UTC readings around reviewer turn 2026-12-26T05:09:29Z through 2026-12-26T05:09:56Z."
      }
    }
  ]
}
```
