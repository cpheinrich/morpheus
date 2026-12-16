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

## Independent review

The independent reviewer cleared both local launch paths and confirmed all 62 focused tests. The same reviewer cleared the Fleet effort split and deterministic checkpoint fixture in the follow-up. No findings remained. Operator deployment is separate.

```morpheus-review
{
  "version": 2,
  "base": "1750a4f25b737eaa250a0bc9d6f5239fe9636f24",
  "reviewed": "2f31c356ac4184049ae5c5444ad71a452af4356c",
  "covered": "7d7a11fc602aedeed3250fc10f060cdb1b4163d4",
  "authorSession": "01a28012-2926-7202-b25d-d88c03e241bb",
  "reviewerSession": "01a2801a-65cf-7922-bd71-d7abb6836c9a",
  "risk": "small",
  "elapsedMinutes": 9.680583333333333,
  "timing": {
    "source": "clock",
    "durationMs": 580835,
    "evidence": "Factory run 8465ffa5-0a9d-4be6-81ba-eff9849b3529 from createdAt 2026-12-16T18:25:43.279Z to terminal run.json timestamp 2026-12-16T18:35:24.114Z"
  },
  "outcome": "complete",
  "summary": "The independent reviewer cleared both local launch paths and confirmed all 62 focused tests. The same reviewer cleared the Fleet effort split and deterministic checkpoint fixture in the follow-up. No findings remained. Operator deployment is separate.",
  "contextRead": [
    "hq/product/roadmap/MO-26-12-16-10.21.00-upgrade-factory-astra.md",
    ".agent/worklog/2026-11-17-upgrade-factory-codex-default.md",
    ".agent/worklog/2026-11-24-default-factory-fast.md",
    ".agent/worklog/2026-12-16-upgrade-factory-astra.md",
    "hq/product/roadmap/MO-26-11-24-23.36.49-default-factory-fast.md"
  ],
  "findings": [],
  "followUps": [
    {
      "reviewerSession": "01a2801a-65cf-7922-bd71-d7abb6836c9a",
      "commit": "7d7a11fc602aedeed3250fc10f060cdb1b4163d4",
      "outcome": "cleared",
      "elapsedMinutes": 3.55835,
      "timing": {
        "source": "clock",
        "durationMs": 213501,
        "evidence": "Factory run 1bd2ff68-aa2a-4d84-9599-d69fb6f6b177 from createdAt 2026-12-16T18:35:54.284Z to terminal run.json timestamp 2026-12-16T18:39:27.785Z"
      },
      "scopeReason": "A live enrollment audit found shared Claude reasoning on affected Codex workers. Review the provider-specific effort and the output checkpoint test correction.",
      "summary": "The reviewer checked the extra Fleet and fixture changes and cleared the updated candidate."
    }
  ]
}
```
