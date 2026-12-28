# Shared Swift products

The [root SwiftPM manifest](../../Package.swift) registers each opt-in library and its tests.
Use the [extraction runbook](../../docs/swift-packages.md#extracting-a-product-from-an-app)
before moving app code here. [ScreenQA](ScreenQA/) is the UI example.
[Subscriptions](../../docs/swift-packages.md#subscription-status) shares its
timing cases with the TypeScript module. Run both Swift suites with `Morpheus-Package`.
