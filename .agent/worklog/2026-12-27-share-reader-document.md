---
roadmap: MO-26-12-27-18.57.50
date: 2026-12-27
agent: codex
tags: [engineering, devops]
---

# Share library reader document preparation

## Summary

- Expose `prepareBookReaderHtml` beside the existing research library verifier. Two hosts already use this exact DOM transformation. Native browser APIs cover it without another package.
- Correct the runbook to use a sandboxed srcdoc and a no-referrer policy. The host still verifies the asset and owns the iframe. No sanitizer, viewer, access or storage change.
- Run Playwright's configured browser directory and include library changes in browser CI. Check browser imports against CI scope.

## Test plan

- `pnpm exec vitest run tests/ci-scope.test.ts tests/research-library-reader.test.ts tests/research-library.test.ts` passed 50 tests. The reader tests first failed without the export.
- `pnpm test:qa-browser` passed all 68 browser tests including isolated chapter navigation. A synthetic document also produced byte-identical output to both existing hosts in Chromium and WebKit.
- `pnpm typecheck`, `pnpm compile`, `pnpm morpheus pm index`, `morpheus pm validate`, `morpheus complexity check`, `git diff --check` passed.

## Open questions

None. Host imports will follow independently.

## Independent review

Fresh independent review cleared cd4bc57835005199b58a11e82429a372a487b98e with no findings. The reviewer confirmed fragment scrolling and isolation from the built export on a synthetic HTTPS page in both browsers. The task graph timed out, so the reviewer checked the baseline graph and read the changed source directly.

```morpheus-review
{
  "version": 2,
  "base": "98886e557258184c4c0b7a3b070784d95ec03bd6",
  "reviewed": "cd4bc57835005199b58a11e82429a372a487b98e",
  "covered": "cd4bc57835005199b58a11e82429a372a487b98e",
  "authorSession": "01a2ba4e-092d-7381-84c3-543fbba5a6fe",
  "reviewerSession": "01a2ba9c-fc19-77e2-bcda-23ff63ec93f8",
  "risk": "normal",
  "elapsedMinutes": 1.8333333333333333,
  "timing": {
    "source": "clock",
    "durationMs": 110000,
    "evidence": "Controller UTC clock from Factory delegation 8eb2c4c6-e8e4-49f6-83b9-2c9d7e67fb4f at 2026-12-28 03:06:19 UTC to completion observed 2026-12-28 03:08:09 UTC."
  },
  "outcome": "complete",
  "summary": "Fresh independent review cleared cd4bc57835005199b58a11e82429a372a487b98e with no findings. The reviewer confirmed fragment scrolling and isolation from the built export on a synthetic HTTPS page in both browsers. The task graph timed out, so the reviewer checked the baseline graph and read the changed source directly.",
  "contextRead": [
    "AGENTS.md",
    ".agent/context-core.md",
    "architecture.md",
    "docs/runbooks/research-library.md",
    "docs/runbooks/independent-review.md",
    "docs/runbooks/test-quality.md",
    "docs/runbooks/context-freshness.md",
    "hq/product/roadmap/MO-26-12-27-18.57.50-share-reader-document.md",
    ".agent/worklog/2026-12-27-share-reader-document.md",
    ".agent/worklog/2026-09-02-mo-26-09-02-21.23.41-research-library.md",
    ".agent/worklog/2026-09-02-mo-26-09-02-21.48.38-split-library-exports.md"
  ],
  "findings": []
}
```


