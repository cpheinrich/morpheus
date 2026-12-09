---
date: 2026-12-07
agent: codex
roadmap: MO-26-12-07-17.49.54
outcome: review
tags: [engineering, ios, qa]
---

# Let hosts choose the Screen QA launcher edge

The idle launcher, its hit target, and the space it reserves now follow the configured edge. Hosts can choose the leading or trailing edge. The default retains the physical right placement. The active toolbar and existing configuration initializer keep their behavior.

Factory run `df452b31-bb43-4946-9246-9220149cabd2` used Codex GPT‑6.2 Sol via `studio-codex` on the MacBook Pro. The controller verified the patch SHA-256 `da87386d654cd1b26d9a59dfa88bd5b518db49a222ce98db92e290c6465dcd30` and its cleanup receipt. The worker’s focused iOS 26.5 simulator run passed 15 tests. The controller inspected the default, left-to-right leading, and right-to-left leading renderings. These use a synthetic window, so scene-level overlay behavior is an app acceptance scenario.

The controller independently ran TypeScript type checking and compilation, regenerated the roadmap indexes, and ran the Swift complexity check. The check measured 20 changed functions with no findings.

The controller reran `ScreenQALauncherTests`, `ScreenQATargetTests`, and `ScreenCommentToolbarAppearanceTests` under the `MorpheusScreenQA` scheme using Xcode 27.2 and an isolated iOS 26.5 simulator. The combined result contained 15 passes, zero failures, and zero skips. The Swift-package manifest tests passed 11 checks.

The initial independent Fleet review `d509b752-48c3-44fa-8b00-2eb9b0c30341` on the MacBook Pro identified SQA-01. The synthetic window did not verify the production extension inside a real window scene. The focused remediation used Fleet run `5380dd6f-0e87-4788-adac-45cb6f186bf9`, patch SHA-256 `fa593686c79ea551a88bcda03160a4557ad46f6966bf206ec46dc7609459a480`. The hosted fixture asserts asymmetric safe areas, a 44-point target, coordinate taps, host action reflow, access denial and the active toolbar. A deliberately wrong default edge failed the fixture. The controller repeated the hosted five-test run on iPhone 17 Pro iOS 26.5 with zero failures or skips.

The separate exact-candidate Fleet review `78efcc90-9ae3-4792-872a-29b0c53a73bf` on MacBook Pro ran all five hosted scene tests and inspected six rendered screenshots. It cleared SQA-01 and found no new substantive issue. Verified review artifact SHA-256 `db9591763bf48d3e517ec7821d9cd0811c8d3cbac6658ca2466810a653abdcb4`.

The hosted scene covers the launcher's placement, touch target, safe-area reservation and access states. SQA-01 is resolved. No new substantive findings.

```morpheus-review
{
  "version": 2,
  "base": "cb1b2063335a652bd5426a1808755462cac55c11",
  "reviewed": "2d5684286241fc1c3b141d40bc621aa396e79d1a",
  "covered": "e9cc7922c82a9f01b84ee8999c957e126cecf18d",
  "authorSession": "01a25336-806b-7771-a4e3-9e9b94407bb7",
  "reviewerSession": "01a25365-3713-75e1-b2e3-99281efe0aff",
  "risk": "normal",
  "elapsedMinutes": 3.5446666666666666,
  "timing": {
    "source": "runner",
    "durationMs": 212680,
    "evidence": "Factory d509b752-48c3-44fa-8b00-2eb9b0c30341. Guardian process.json for admission 0624ea90-cb93-419a-80a1-cc582d6aff68; monotonic duration includes owned cleanup. Cleanup was proven later by a fresh owned-process census (reconciliation.json)."
  },
  "outcome": "complete",
  "summary": "The hosted scene covers the launcher's placement, touch target, safe-area reservation and access states. SQA-01 is resolved. No new substantive findings.",
  "contextRead": [
    "AGENTS.md",
    ".agent/context-core.md",
    "architecture.md",
    "docs/runbooks/independent-review.md",
    "docs/runbooks/pm-workflow.md",
    "docs/runbooks/test-quality.md",
    "docs/runbooks/device-bootstrap.md",
    "src/review/local-prompt.ts",
    "morpheus.json",
    "docs/swift-packages.md",
    "hq/product/roadmap/MO-26-12-07-17.49.54-support-leading-qa-launcher.md",
    ".agent/worklog/2026-12-07-support-leading-qa-launcher.md",
    "hq/product/roadmap/MO-26-11-22-01.29.25-publish-swift-packages.md",
    "qa/acceptance/publish-swift-packages.md",
    ".agent/worklog/2026-11-22-publish-swift-packages.md"
  ],
  "findings": [
    {
      "id": "SQA-01",
      "severity": "substantive",
      "description": "The original synthetic overlay fixture did not prove that left placement and hit targets are correct in a real window scene.",
      "paths": [
        "packages/swift/ScreenQA/Tests/MorpheusScreenQATests/ScreenQALauncherTests.swift"
      ],
      "disposition": "fixed",
      "response": "The XcodeGen fixture runs the actual production Swift package in a hosted UIWindowScene. The follow-up independently verified all five tests and six captures."
    }
  ],
  "followUp": {
    "reviewerSession": "01a25378-47b2-7730-bcfd-fc442de2d998",
    "commit": "e9cc7922c82a9f01b84ee8999c957e126cecf18d",
    "scopeReason": "Review the real-scene test and verify that SQA-01 is fixed.",
    "handoff": {
      "reason": "The initial Fleet run was terminal, so the exact-candidate response used a fresh reviewer with the original finding and evidence.",
      "findings": [
        "SQA-01"
      ]
    },
    "outcome": "cleared",
    "elapsedMinutes": 4.704883333333333,
    "timing": {
      "source": "runner",
      "durationMs": 282293,
      "evidence": "Factory 78efcc90-9ae3-4792-872a-29b0c53a73bf. Guardian process.json for admission 1d7fd6c9-afe9-4f30-ac7e-da019366fb2c; monotonic duration includes owned cleanup. Cleanup was proven later by a fresh owned-process census (reconciliation.json)."
    },
    "summary": "Five hosted simulator cases passed and six captures were inspected. SQA-01 is resolved."
  }
}
```
