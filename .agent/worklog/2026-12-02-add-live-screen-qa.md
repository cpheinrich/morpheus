---
date: 2026-12-02
agent: codex
roadmap: MO-26-12-02-13.05.42
tags: [engineering, ios, qa]
outcome: review
---

# Add live sessions to the native screen QA toolbar

The native QA toolbar can start, mute, and end an optional Live QA session. The shared
package handles foreground app-window evidence, throttling, coalescing, and teardown.
The app supplies eligibility, audio, connection state, and storage. The package guide
documents the Swift API and shows a synthetic transport and screen exclusion.

The first simulator build exposed missing explicit Combine and optional closure handling.
An unattached `UIWindow` in the package test runner could not get a UIKit render-server
snapshot, so the mask and JPEG tests exercise the production renderer with synthetic SwiftUI
pixels. The 320-point fixture also exposed a truncated Review label, which was corrected by
changing widths and spacing in the opted-in layout. The legacy contrast tests still exercise
the original toolbar appearance.

All 46 tests across the six Swift suites passed on an iPhone 17 Pro simulator using
iOS 26.5 and Xcode 27.2. The 11 package integration tests, typecheck, compile, roadmap
index check, and enforced complexity check passed. The simulator run includes rendered
synthetic toolbar fixtures for all six states. Actual foreground capture and navigation
across the host's screens require a consuming app to exercise the active scene.

The private patch goes to the delivery owner for downstream app and service verification,
independent review, and release.

The controller independently repeated all 46 simulator tests on Xcode 27.2, the 11 Swift package integration assertions, typecheck, compilation, PM index, and enforced complexity. The simulator recorded a UIKit QoS runtime warning associated with rendering. The consuming-app physical run remains separate.
