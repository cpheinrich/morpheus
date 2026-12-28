---
roadmap: MO-26-12-24-17.25.47
---

# Local Google Secret Manager provider

The pointer opts into gcloud and selects one trust group. Offline status and list show metadata.
Access checks, text and temporary file injection, creation and rotation use explicit targets.
Existing Git companion projects retain their prior workflow. No CI or remote worker change.

Focused credential tests cover both providers, denied access, malformed input, binary data,
child status, cleanup and redirected writes. Typecheck and compilation passed. A local stub
served synthetic data to the installed gcloud CLI. The initial write stub omitted Google's
checksum acknowledgement and the CLI correctly rejected it. With that acknowledgement the
read, injection and rotation passed. The fixture uses no production values.

## Independent review

Independent review cleared the local Google Secret Manager provider after checking delayed input and cleanup on interruption. All 26 focused tests passed, including both providers. The reviewer verified the compiled fixes with synthetic credentials.

```morpheus-review
{
  "version": 2,
  "base": "515b019a4b4016a803e6e1a87d795d9854bcc5e7",
  "reviewed": "36d350f04825cc4b61423e6a280d9c9dcc5d6ce3",
  "covered": "02ab553c9d04af5614b2fa1a49e91e200e49733a",
  "authorSession": "01a25303-454d-7a31-8117-9bda3169168b",
  "reviewerSession": "/root/gsm_review",
  "risk": "high",
  "elapsedMinutes": 1.6833333333333333,
  "timing": {
    "source": "clock",
    "durationMs": 101000,
    "evidence": "UTC parent clock 2026-12-25 01:41:37 to 01:43:18 enclosing /root/gsm_review."
  },
  "outcome": "complete",
  "summary": "Independent review cleared the local Google Secret Manager provider after checking delayed input and cleanup on interruption. All 26 focused tests passed, including both providers. The reviewer verified the compiled fixes with synthetic credentials.",
  "contextRead": [
    "AGENTS.md",
    ".agent/decisions.md",
    ".agent/worklog/2026-12-24-gsm-credentials.md",
    "architecture.md",
    "docs/runbooks/independent-review.md",
    "docs/runbooks/test-quality.md",
    "docs/runbooks/local-credentials.md",
    "hq/product/roadmap/MO-26-12-24-17.25.47-add-gsm-credentials.md"
  ],
  "findings": [
    {
      "id": "GSM1",
      "severity": "substantive",
      "paths": [
        "src/credentials/google.ts"
      ],
      "description": "A delayed input pipe could become nonblocking and fail mid-write.",
      "disposition": "fixed",
      "response": "Use isatty on descriptor zero and test two delayed chunks in a single version."
    },
    {
      "id": "GSM2",
      "severity": "substantive",
      "paths": [
        "src/credentials/google.ts"
      ],
      "description": "Interruption could leave temporary credentials behind.",
      "disposition": "fixed",
      "response": "Finish fetching before creating files, forward signals during the asynchronous child and remove private files on exit. Synthetic interrupt tests passed."
    }
  ],
  "followUps": [
    {
      "reviewerSession": "/root/gsm_review",
      "commit": "02ab553c9d04af5614b2fa1a49e91e200e49733a",
      "outcome": "cleared",
      "elapsedMinutes": 0.4666666666666667,
      "timing": {
        "source": "clock",
        "durationMs": 28000,
        "evidence": "UTC parent clock 2026-12-25 01:45:23 to 01:45:51 surrounding /root/gsm_review follow-up."
      },
      "summary": "Verified delayed bytes arrived together. SIGINT, SIGTERM and SIGHUP cleaned the files and handlers with nonzero status. No new findings."
    }
  ]
}
```
