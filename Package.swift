// swift-tools-version: 6.2

// Shared native packages published from Morpheus. SwiftPM reads a dependency's manifest from the
// repository root, so every package lives under this one manifest and every product shares the
// repository's release tags. Each product is opt-in: a consumer links only the products it names.
// Products use Apple frameworks only; a dependency here would reach every consumer's lock.
// Run all product tests with Morpheus-Package. See docs/swift-packages.md.

import PackageDescription

let swiftSettings: [SwiftSetting] = [
    .defaultIsolation(MainActor.self),
    .enableUpcomingFeature("MemberImportVisibility"),
    .enableUpcomingFeature("DisableOutwardActorInference"),
    .enableUpcomingFeature("GlobalActorIsolatedTypesUsability"),
    .enableUpcomingFeature("InferIsolatedConformances"),
    .enableUpcomingFeature("InferSendableFromCaptures"),
    .enableUpcomingFeature("NonisolatedNonsendingByDefault"),
]

let package = Package(
    name: "Morpheus",
    platforms: [.iOS(.v18), .macOS(.v14)],
    products: [
        .library(name: "MorpheusQAEvidence", targets: ["MorpheusQAEvidence"]),
        .library(name: "MorpheusScreenQA", targets: ["MorpheusScreenQA"]),
        .library(name: "MorpheusSubscriptions", targets: ["MorpheusSubscriptions"]),
    ],
    targets: [
        .target(name: "MorpheusQAEvidence", path: "packages/swift/ScreenQA/Sources/MorpheusQAEvidence",
                swiftSettings: swiftSettings),
        .testTarget(name: "MorpheusQAEvidenceTests",
                    dependencies: ["MorpheusQAEvidence"],
                    path: "packages/swift/ScreenQA/Tests/MorpheusQAEvidenceTests",
                    swiftSettings: swiftSettings),
        .target(
            name: "MorpheusScreenQA",
            dependencies: ["MorpheusQAEvidence"],
            path: "packages/swift/ScreenQA/Sources/MorpheusScreenQA",
            swiftSettings: swiftSettings
        ),
        .testTarget(
            name: "MorpheusScreenQATests",
            dependencies: ["MorpheusScreenQA"],
            path: "packages/swift/ScreenQA/Tests/MorpheusScreenQATests",
            swiftSettings: swiftSettings
        ),
        .target(
            name: "MorpheusSubscriptions",
            path: "packages/swift/Subscriptions/Sources/MorpheusSubscriptions",
            swiftSettings: swiftSettings
        ),
        .testTarget(
            name: "MorpheusSubscriptionsTests",
            dependencies: ["MorpheusSubscriptions"],
            path: "packages/swift/Subscriptions/Tests/MorpheusSubscriptionsTests",
            resources: [.copy("cases.json")],
            swiftSettings: swiftSettings
        ),
    ],
    swiftLanguageModes: [.v5]
)
