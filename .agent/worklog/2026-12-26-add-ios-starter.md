---
roadmap: MO-26-12-26-19.52.25
date: 2026-12-26
agent: codex
tags: [engineering]
---

# Run the shared Screen QA package in a new iPhone app

A disposable project initialized with a second owner had the project records
and no native target. A small [example](../../examples/ios/) gives an owner a
working consumer before setting up signing or a backend. XcodeGen already
supports the package requirement in the Swift guide. Keeping the project spec
here avoids adding an Xcode generator or provider setup to the CLI.

The first isolated run exercised entry and exit. Both Release launches looked
identical. The outer interactive shell used a reserved variable for its status,
so I checked the archive, lock and test bundles directly. Added a test count
check to the script and repeated it in a fresh directory. The Debug and Release
suites each passed one test on an iPhone 17 Pro simulator with iOS 27.2. The
unsigned device archive contained an arm64 executable. Both simulators were
removed. The single pin resolved to the published v0.11.0 commit.

The launch argument exists only in simulator Debug builds. The sample sender
returns an offline error. A real project must supply identity, permissions and
delivery. Removing the example and guide links reverses this change without
changing any consumer pin or published product.

## Independent review

Independent review cleared the sample without findings. The reviewer checked the locked revision, tagged source, eligibility, script and all five screenshots, including identical Release captures. The reviewer relied on the author for native execution and used direct reads for new files absent from the graph.

```morpheus-review
{
  "version": 2,
  "base": "74d6e4d0d372837f0e9913923bd8cd099a8a0b8e",
  "reviewed": "350e149bb3e278da4e0bfe6bd9fa3e90b13c9ddd",
  "covered": "350e149bb3e278da4e0bfe6bd9fa3e90b13c9ddd",
  "authorSession": "01a2b423-d727-7c11-8b66-ff622e3bf6c7",
  "reviewerSession": "01a2b5a6-3abf-7482-9f21-846620112f4e",
  "risk": "normal",
  "elapsedMinutes": 1.45,
  "timing": {
    "source": "clock",
    "durationMs": 87000,
    "evidence": "Controller UTC clock before Factory run b3ad635f-68c5-485b-8e11-156f6167e27c and on observed completion: 2026-12-27 03:58:18 UTC to 2026-12-27 03:59:45 UTC."
  },
  "outcome": "complete",
  "summary": "Independent review cleared the sample without findings. The reviewer checked the locked revision, tagged source, eligibility, script and all five screenshots, including identical Release captures. The reviewer relied on the author for native execution and used direct reads for new files absent from the graph.",
  "contextRead": [
    "AGENTS.md",
    ".agent/context-core.md",
    ".agent/decisions.md",
    "architecture.md",
    "docs/swift-packages.md",
    "docs/runbooks/independent-review.md",
    "docs/runbooks/test-quality.md",
    "docs/runbooks/context-freshness.md",
    "hq/product/roadmap/MO-26-12-26-19.52.25-add-ios-starter.md",
    "hq/product/roadmap/MO-26-11-22-01.29.25-publish-swift-packages.md",
    ".agent/worklog/2026-11-22-publish-swift-packages.md"
  ],
  "findings": []
}
```
