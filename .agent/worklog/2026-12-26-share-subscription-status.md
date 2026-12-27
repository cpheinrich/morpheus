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
