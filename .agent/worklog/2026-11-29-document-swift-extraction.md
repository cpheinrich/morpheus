---
date: 2026-11-29
agent: codex
roadmap: MO-26-11-29-01.16.06
tags: [engineering, ios]
outcome: review
---

# Document how to extract shared Swift products

A small README in the Swift package folder points to the existing guide. The guide now
explains how to register a source and test target, keep configured services at the app boundary,
switch both native CI callers to the aggregate scheme, and check that each suite ran.
Screen QA is the reference. Subscription and authentication examples illustrate how
a shared product can use host-supplied operations.

To verify the second-product path, a disposable copy of the released manifest and Screen QA
added a synthetic library and test. Xcode 27.2 listed `Morpheus-Package` alongside the two
individual schemes. On an iOS 26.5 simulator the aggregate scheme passed all 41 tests,
including all 40 Screen QA tests and the synthetic product test. The individual probe
scheme had no configured test action. A tiny consumer that linked only the probe library
built for iOS, and its target graph did not include Screen QA.

The two focused Node suites passed all 233 tests. Typecheck, compile, PM index, metadata
validation, Markdown local links and whitespace checks passed. The branch does not change
the Swift manifest, product source, or workflows.

## Independent review

Independent review confirmed the extraction and service boundaries against the package and both Xcode probes. The reviewer noted that the consumer steps should explicitly link the selected library product to the app target. The runbook now includes that step.

```morpheus-review
{
  "version": 2,
  "base": "7cccbc0f2c078ec99142af52417eea09ad98881b",
  "reviewed": "55c06120970d195df8df3b180323494c80751764",
  "covered": "81fbc450fc0efbea19b736b73446c1fd063e0960",
  "authorSession": "01a1fb82-04ac-7af0-aa4f-7d383254c3ab",
  "reviewerSession": "/root/swift_extraction_guide_review",
  "risk": "small",
  "elapsedMinutes": 1.9131333333333334,
  "timing": {
    "source": "clock",
    "durationMs": 114788,
    "evidence": "Codex transcript recorded reviewer dispatch at 2026-11-29T09:21:29.847Z and the independent final verdict at 2026-11-29T09:23:24.635Z."
  },
  "outcome": "complete",
  "summary": "Independent review confirmed the extraction and service boundaries against the package and both Xcode probes. The reviewer noted that the consumer steps should explicitly link the selected library product to the app target. The runbook now includes that step.",
  "contextRead": [
    "AGENTS.md",
    "architecture.md",
    ".agent/decisions.md",
    ".agent/learned.md",
    "docs/swift-packages.md",
    "docs/runbooks/folder-readmes.md",
    "docs/runbooks/independent-review.md",
    "docs/runbooks/test-quality.md",
    "hq/product/roadmap/MO-26-11-29-01.16.06-document-swift-extraction.md",
    "hq/product/roadmap/MO-26-11-22-01.29.25-publish-swift-packages.md",
    "hq/product/roadmap/MO-26-11-28-20.25.10-allow-hide-qa-notes.md",
    ".agent/worklog/2026-11-22-publish-swift-packages.md",
    ".agent/worklog/2026-11-29-document-swift-extraction.md",
    "qa/acceptance/publish-swift-packages.md"
  ],
  "findings": [
    {
      "id": "MO776-01",
      "severity": "minor",
      "description": "The adoption steps could be read as adding the package reference alone, leaving the product unavailable to the app module.",
      "paths": [
        "docs/swift-packages.md"
      ],
      "disposition": "fixed",
      "response": "Explicitly instructed consumers to link the selected library to the app target before resolving and committing the lockfile."
    }
  ]
}
```
