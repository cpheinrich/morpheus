---
date: 2026-12-14
agent: codex
roadmap: MO-26-12-14-21.54.31
tags: [engineering, devops]
outcome: review
summary: Recognize the workflow source by repository ID when it runs its own CI.
---

GitHub returned repository ID 1315563549. The PR checker still reads the event base
for this repository, and consumers use protected main. Caller references remain
unchanged pending separate migration. No runner labels or permissions changed.

The initial test included the iOS application checkout alongside tooling. Limited
the assertion to the tooling paths. A Git fixture timed out in that first run.
The corrected workflow and Node suites passed all 245 tests. Typecheck, compilation,
index generation and complexity checks passed. Hosted validation follows on the PR.
