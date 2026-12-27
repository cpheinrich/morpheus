---
date: 2026-12-26
roadmap: MO-26-12-26-17.18.34
tags: [engineering, web, qa]
---

Signed-in Darwin and CPHQ opened and accepted right-click pins. Mac Control-click
produced a button-zero context menu with no pin in Chromium and WebKit. Handle
that event in preview and production and consume WebKit's trailing click.
The first browser fixture clicked the new marker. Move the next normal click
to the exposed edge of the button. Typecheck, compile, PM index, complexity,
152 focused unit checks and the browser panel suite cover the change.

The reported Safari message comes from the startup catch. The same signed-in
page opened on the Studio, so the original exception remains unknown. Retry
once with ordinary HTML, nested CSS, text tools and fixed colors. Keep the
same draft, authorization and receipt path. Metadata errors leave text usable.
All 18 browser cases passed in isolation after fixing a test selector that
omitted the scope and screenshot label. Two earlier runs shared a trace
directory and one lost a trace. Inspected both engines' synthetic captures.
Hosted projects must adopt the new revision.

## Independent review

Review found that strict styles could leave recovery controls unreachable. I met the conditional clearance with scoped constructed styles, cleanup and real browser assertions. Both engines passed and I inspected the updated captures. No disagreement. The original Safari exception is unknown.

```morpheus-review
{
  "version": 2,
  "base": "c9e5eb9c27cf675076a5bc9139aee95464f80b95",
  "reviewed": "0a9404f6517d89723f4b41546640ea095c92a343",
  "covered": "67ee8c3aa37805215e3a12ed1466243bc7f09805",
  "authorSession": "01a2b510-37bc-7502-807f-84aae266d452",
  "reviewerSession": "/root/hq_review",
  "risk": "normal",
  "elapsedMinutes": 1.0333333333333334,
  "timing": {
    "source": "clock",
    "durationMs": 62000,
    "evidence": "/root/hq_review UTC 2026-12-27T01:25:30 through 2026-12-27T01:26:32"
  },
  "outcome": "complete",
  "summary": "Review found that strict styles could leave recovery controls unreachable. I met the conditional clearance with scoped constructed styles, cleanup and real browser assertions. Both engines passed and I inspected the updated captures. No disagreement. The original Safari exception is unknown.",
  "contextRead": [
    "hq/product/roadmap/MO-26-12-26-17.18.34-fix-hq-comment-pins.md",
    "hq/product/roadmap/MO-26-12-22-13.39.52-restore-qa-right-click.md",
    ".agent/worklog/2026-12-22-restore-qa-right-click.md",
    ".agent/worklog/2026-12-25-web-comment-tools.md",
    "docs/runbooks/qa-comments.md",
    "docs/runbooks/test-quality.md",
    "AGENTS.md"
  ],
  "findings": [
    {
      "id": "HQ1",
      "severity": "substantive",
      "description": "Strict CSP could block inline recovery styles leaving the panel unreachable.",
      "paths": [
        "src/qa/web/mount.ts"
      ],
      "disposition": "fixed",
      "response": "Adopt a scoped constructed sheet, remove it on teardown, retain the inline fallback and reject unusable positioning or pointer events.",
      "condition": {
        "paths": [
          "src/qa/web/mount.ts",
          "tests/browser/qa-web-production.spec.ts",
          "dist/qa/web/mount.js",
          "dist/qa/web/mount.js.map",
          "docs/runbooks/qa-comments.md",
          ".agent/worklog/2026-12-26-fix-hq-comment-pins.md"
        ],
        "evidence": "Use a scoped constructed document sheet and cleanup with inline fallback, reject unusable mounts. Add strict CSP coverage, run typecheck, compile, complexity, QA Vitest and both browser engines, inspect captures."
      },
      "conditionMet": "Only permitted paths changed. Typecheck, compile, complexity, 152 unit and 20 browser tests passed including strict style policy and existing stylesheet retention. Inspected refreshed captures for both engines."
    }
  ]
}
```
