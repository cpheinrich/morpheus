---
date: 2026-12-28
roadmap: MO-26-12-28-18.27.15
tags: [engineering]
summary: "Rank approved HQ destinations and expose section links."
---

The existing MiniSearch payload supports both destinations without another
service or a repository crawl. A page name in a section breadcrumb is not
an exact identity. Preserve file matches and collapse shared URLs before
the cutoff. See [HQ search](../../architecture.md#hq-search).

## Independent review

Independent review checked the synthetic page and section captures. Conditional clearance was satisfied by fixing duplicate IDs, preserving query values and rejecting protocol-relative paths. All 75 focused tests passed.

```morpheus-review
{
  "version": 2,
  "base": "137c178b24d04d9d83c1db8635c931dbb5989ac4",
  "reviewed": "12eeb8ce8dfc1830ff700397059067c30259af53",
  "covered": "6c6df775400258adafcc4960142229411bf7fc9b",
  "authorSession": "01a2bf9c-60a9-7080-911c-ead17247ad55",
  "reviewerSession": "/root/review",
  "risk": "normal",
  "elapsedMinutes": 1.3333333333333333,
  "timing": {
    "source": "clock",
    "durationMs": 80000,
    "evidence": "UTC 2026-12-29 02:30:08 before spawning /root/review through 02:31:28 on observing the completed review."
  },
  "outcome": "complete",
  "summary": "Independent review checked the synthetic page and section captures. Conditional clearance was satisfied by fixing duplicate IDs, preserving query values and rejecting protocol-relative paths. All 75 focused tests passed.",
  "contextRead": [
    "hq/product/roadmap/MO-26-12-28-18.27.15-index-hq-pages.md",
    "architecture.md",
    "docs/runbooks/hq-product-design.md",
    "docs/runbooks/test-quality.md",
    ".agent/worklog/2026-12-28-index-hq-pages.md"
  ],
  "findings": [
    {
      "id": "HQ1",
      "severity": "substantive",
      "description": "Duplicate approved destinations abort indexing",
      "paths": [
        "src/hq-search/build.ts"
      ],
      "disposition": "fixed",
      "response": "Include page and section ordinals in internal IDs.",
      "condition": {
        "paths": [
          "dist/hq-search/build.js",
          "dist/hq-search/build.js.map",
          "dist/hq-search/index.js",
          "dist/hq-search/index.js.map",
          "src/hq-search/build.ts",
          "src/hq-search/index.ts",
          "tests/hq-search.test.ts",
          "dist/hq-search/build.d.ts",
          "dist/hq-search/index.d.ts"
        ],
        "evidence": "Test duplicate aliases, distinct query values and placeholder host. Run pnpm exec vitest run tests/hq-search*.test.* tests/web-scaffold.test.ts, pnpm typecheck, pnpm compile, morpheus complexity check and git diff --check."
      },
      "conditionMet": "6c6df775 added the three regressions. All 75 tests passed and typecheck, compile, complexity and diff checks passed."
    },
    {
      "id": "HQ2",
      "severity": "substantive",
      "description": "Slash cleanup collapses distinct query values",
      "paths": [
        "src/hq-search/index.ts"
      ],
      "disposition": "fixed",
      "response": "Restrict cleanup to the pathname.",
      "condition": {
        "paths": [
          "dist/hq-search/build.js",
          "dist/hq-search/build.js.map",
          "dist/hq-search/index.js",
          "dist/hq-search/index.js.map",
          "src/hq-search/build.ts",
          "src/hq-search/index.ts",
          "tests/hq-search.test.ts",
          "dist/hq-search/build.d.ts",
          "dist/hq-search/index.d.ts"
        ],
        "evidence": "Test duplicate aliases, distinct query values and placeholder host. Run pnpm exec vitest run tests/hq-search*.test.* tests/web-scaffold.test.ts, pnpm typecheck, pnpm compile, morpheus complexity check and git diff --check."
      },
      "conditionMet": "6c6df775 added the three regressions. All 75 tests passed and typecheck, compile, complexity and diff checks passed."
    },
    {
      "id": "HQ3",
      "severity": "minor",
      "description": "Placeholder host accepts protocol-relative URLs",
      "paths": [
        "src/hq-search/build.ts"
      ],
      "disposition": "fixed",
      "response": "Require a raw HQ path prefix.",
      "condition": {
        "paths": [
          "dist/hq-search/build.js",
          "dist/hq-search/build.js.map",
          "dist/hq-search/index.js",
          "dist/hq-search/index.js.map",
          "src/hq-search/build.ts",
          "src/hq-search/index.ts",
          "tests/hq-search.test.ts",
          "dist/hq-search/build.d.ts",
          "dist/hq-search/index.d.ts"
        ],
        "evidence": "Test duplicate aliases, distinct query values and placeholder host. Run pnpm exec vitest run tests/hq-search*.test.* tests/web-scaffold.test.ts, pnpm typecheck, pnpm compile, morpheus complexity check and git diff --check."
      },
      "conditionMet": "6c6df775 added the three regressions. All 75 tests passed and typecheck, compile, complexity and diff checks passed."
    }
  ]
}
```
