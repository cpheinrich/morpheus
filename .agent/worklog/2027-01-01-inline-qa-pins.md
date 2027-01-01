---
date: 2027-01-01
roadmap: MO-27-01-01-00.16.52
tags: [engineering, web]
---

Moved editing and scope into the active card in production and local previews. Batch notes stay below the list. New submissions decline both deployment options even for restored drafts. Already submitted batches retain their original retry identity and receipt details.

Recreating the editor would drop focus on capture completion. Reuse the active row and refresh its metadata instead. Tests exposed a detached row on re-entry after saving. The active row now comes from the live list.

Checked typecheck, compile, pm index, complexity and the seven web QA unit suites (153 tests). Reviewed four-pin screenshots at 1440, 1024 and 390. Chromium and WebKit passed all six new placement cases.

## Independent review

Independent review found that Enter could hide Stop during dictation. I kept the editor mounted and tested both preparation and recording. The reviewer inspected the browser captures and cleared the fix with no remaining findings.

```morpheus-review
{
  "version": 2,
  "base": "a984ce0acb30e31bbf37780b6c5037956401c061",
  "reviewed": "cf0d98a31104b0ebbec227b9e8b1c0592afde4a1",
  "covered": "886191d23193127c7aa7c4a33e181709ba14ff70",
  "authorSession": "01a2d052-3e77-7303-8181-558891cea400",
  "reviewerSession": "/root/web_review",
  "risk": "normal",
  "elapsedMinutes": 0.9166666666666666,
  "timing": {
    "source": "clock",
    "durationMs": 55000,
    "evidence": "Codex review /root/web_review UTC Unix seconds 1798791624 to 1798791679 measured with date +%s."
  },
  "outcome": "complete",
  "summary": "Independent review found that Enter could hide Stop during dictation. I kept the editor mounted and tested both preparation and recording. The reviewer inspected the browser captures and cleared the fix with no remaining findings.",
  "contextRead": [
    "hq/product/roadmap/MO-27-01-01-00.16.52-inline-qa-pins.md",
    ".agent/worklog/2026-12-22-restore-qa-right-click.md",
    ".agent/worklog/2027-01-01-inline-qa-pins.md",
    ".agent/decisions.md",
    "qa/acceptance/production-web-qa.md",
    "AGENTS.md",
    "architecture.md",
    "docs/runbooks/independent-review.md",
    "docs/runbooks/test-quality.md"
  ],
  "findings": [
    {
      "id": "WEB-1",
      "severity": "substantive",
      "description": "Enter could detach the only Stop control while the microphone was active.",
      "paths": [
        "src/qa/web/mount.ts"
      ],
      "disposition": "fixed",
      "response": "Keep the editor in place while preparing or recording, and restore the task pin if another draft is deleted. Verified both Enter shortcuts in Chromium and WebKit."
    }
  ],
  "followUps": [
    {
      "reviewerSession": "/root/web_review",
      "commit": "886191d23193127c7aa7c4a33e181709ba14ff70",
      "outcome": "cleared",
      "summary": "Verified compiled fix, keyboard regression coverage and all 16 final captures. Stop remains available.",
      "elapsedMinutes": 0.38333333333333336,
      "timing": {
        "source": "clock",
        "durationMs": 23000,
        "evidence": "Codex follow /root/web_review UTC Unix seconds 1798791704 to 1798791727 measured with date +%s."
      }
    }
  ]
}
```
