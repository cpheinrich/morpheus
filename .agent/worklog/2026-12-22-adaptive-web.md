---
date: 2026-12-22
roadmap: MO-26-12-22-18.14.06
agent: codex
tags: [engineering, design]
outcome: review
---
Issue #888. Follow the existing Swift palette contract. Keep dark primitives available,
scope pairs to the requested selector and leave scheme selection to the consumer.
Considered Style Dictionary 5.8.1. The existing parser already validates and names
tokens so this needs no additional dependency. Focused renderer tests and compile
cover generated bindings. Existing callers keep the default output.
