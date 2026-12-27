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
