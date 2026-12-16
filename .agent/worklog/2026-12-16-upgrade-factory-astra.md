---
roadmap: MO-26-12-16-10.21.00
tags: [engineering, devops, factory]
---

# Upgrade the Factory Codex default

Both local controller paths select GPT-6.3 Astra at Medium effort. Standard
is the baseline speed. Explicit selections and operator speed controls remain
available. Fleet requires a separate matching service and executor rollout.

The gateway initially rejected the model. Adding its identity mapping also
required refreshing the account selection cache. All 62 focused Factory tests
passed, along with typecheck, compile, PM indexing and scoped complexity.

Fleet previously shared reasoning between providers. An optional Claude effort
preserves the prior value when an operator changes Codex. In an isolated copy
of the candidate the five additional suites passed 123 tests with three opt-in
integrations skipped. The output limit test failed on unchanged main too. Its
fixture now waits for a persisted session before flooding the log.
