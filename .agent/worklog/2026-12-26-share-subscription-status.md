---
roadmap: MO-26-12-26-20.04.52
date: 2026-12-26
agent: codex
tags: [engineering, ios, devops]
---

# Share subscription timing across Swift and TypeScript

An app can remain open while a paid period ends. A server can still have an
active document while a notification is delayed. Both need to decide whether
access continues at the instant of use. New modules implement those two
decisions with an explicit clock and a [shared set of cases](../../packages/swift/Subscriptions/Tests/MorpheusSubscriptionsTests/cases.json).

An earlier comparison of app configuration guards found different policies
for production identity and error precedence. Those checks stay with each
host. Timing gave a better first extraction. The prior native and server
readers also differ on incomplete membership records, so parsing stays outside
this API. Hosts must validate records and ownership before evaluating them.

The initial TypeScript test failed on the missing module. The 270 focused
checks passed after implementation. Compared both new modules with existing
logic using synthetic inputs. All 64 comparable transaction states and 1,152
valid stored reads agreed on status and access. No provider calls or writes.

Xcode 27.2 listed two product schemes and Morpheus-Package. The aggregate
scheme ran both suites on a new iOS 26.5 simulator. The exported test tree
showed 123 Screen QA passes and three subscription passes. Two existing
window-scene tests skipped. The simulator was deleted. Screen QA still builds
independently. Subscription builds succeeded on Mac and for generic iOS, tvOS
and watchOS. No third-party dependencies were added.

Consumers retain their current pins. Use the aggregate scheme in a private
validation run for this manifest. After release, compare a host's results
before switching calls. Restore its prior mapping and lock for rollback.
Do not change the ledger, notification route or feature grants in this step.

## Independent review

The independent reviewer treated the intended billing use as high risk and cleared both implementations, package isolation and the aggregate scheme without findings. The reviewer used direct source reads where a graph was unavailable and relied on the author for the native runs and private comparisons.

```morpheus-review
{
  "version": 2,
  "base": "38015f47e5a0799377227303bd1f4d5844b2c0af",
  "reviewed": "17d11189426bd7c004bc1aa7ae88f994b9066acb",
  "covered": "17d11189426bd7c004bc1aa7ae88f994b9066acb",
  "authorSession": "01a2b423-d727-7c11-8b66-ff622e3bf6c7",
  "reviewerSession": "01a2b5b1-58ac-7a81-bbd9-5540d24d6cb7",
  "risk": "high",
  "elapsedMinutes": 1.3633333333333333,
  "timing": {
    "source": "runner",
    "durationMs": 81800,
    "evidence": "Guardian process.json for admission 166c2565-f236-4594-ad5b-56f7c52f5ba0; monotonic duration includes owned cleanup."
  },
  "outcome": "complete",
  "summary": "The independent reviewer treated the intended billing use as high risk and cleared both implementations, package isolation and the aggregate scheme without findings. The reviewer used direct source reads where a graph was unavailable and relied on the author for the native runs and private comparisons.",
  "contextRead": [
    "AGENTS.md",
    "architecture.md",
    "docs/runbooks/independent-review.md",
    "docs/runbooks/test-quality.md",
    "docs/swift-packages.md",
    ".agent/decisions.md",
    ".agent/worklog/2026-11-22-publish-swift-packages.md",
    ".agent/worklog/2026-12-26-share-subscription-status.md",
    "hq/product/roadmap/MO-26-11-22-01.29.25-publish-swift-packages.md",
    "hq/product/roadmap/MO-26-12-26-20.04.52-share-subscription-status.md"
  ],
  "findings": []
}
```
