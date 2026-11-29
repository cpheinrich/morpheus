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
