---
roadmap: MO-26-12-26-19.40.35
date: 2026-12-26
agent: codex
tags: [engineering]
---

# Make the current operating rules easier to find

A sample project with a different owner still named a specific person in the
[iOS test policy](2026-09-09-focused-ios-tests.md). The new scaffold refers to
the project owner and keeps the explicit request and CI requirements. The
regression check failed on the previous template. A second isolated CLI run
confirmed the owner and guidance after compilation.

The [Work Station instructions](../../work-station/README.md#server-adapter)
were outside context search even though the [PM guide](../../docs/runbooks/pm-workflow.md#work-station)
uses them. Added that exact path to the local manifest and regenerated the
code graph exclusions. With a 1,000-token budget, searching for Work Station
verifiedMember revocation returned the membership section first.

A one-hop lookup from the old ASO policy originally reached only its task.
The delivery proposal had no such links. Both now point back to the governing
passages in the [specification](../../architecture.md). This uses existing
relationship types and leaves the historical records intact.

Ran the focused agent instruction, initializer, client install, MCP and source
tests (129 passed), typecheck, compile, PM index and validation, context setup
check, complexity and whitespace checks. No new search engine or provider required.

The independent reviewer cleared the guidance, generated instructions, search configuration, tests and records with no findings. The reviewer checked the source and used installed CLI dependencies for focused assertions. Local dependencies and the graph were unavailable in that checkout. The author ran the focused suites.

```morpheus-review
{
  "version": 2,
  "base": "e18fee55c084677a48aaee45c2dbe76c542591b4",
  "reviewed": "e1544a55fea38255c127f3b015a0b80ba3801fc3",
  "covered": "e1544a55fea38255c127f3b015a0b80ba3801fc3",
  "authorSession": "01a2b423-d727-7c11-8b66-ff622e3bf6c7",
  "reviewerSession": "01a2b59a-9bcb-7a21-9ff7-d2d45d45d171",
  "risk": "normal",
  "elapsedMinutes": 1.4532666666666667,
  "timing": {
    "source": "runner",
    "durationMs": 87196,
    "evidence": "Guardian process.json for admission 8246dab1-7e95-4dc7-aa31-d92dc8fd450c; monotonic duration includes owned cleanup."
  },
  "outcome": "complete",
  "summary": "The independent reviewer cleared the guidance, generated instructions, search configuration, tests and records with no findings. The reviewer checked the source and used installed CLI dependencies for focused assertions. Local dependencies and the graph were unavailable in that checkout. The author ran the focused suites.",
  "contextRead": [
    "AGENTS.md",
    "docs/runbooks/independent-review.md",
    "docs/runbooks/test-quality.md",
    "hq/product/roadmap/MO-26-12-26-19.40.35-clarify-project-authority.md",
    "architecture.md",
    "docs/runbooks/context-search.md",
    ".agent/worklog/2026-09-09-focused-ios-tests.md",
    "work-station/README.md",
    ".agent/worklog/2026-12-26-clarify-project-authority.md",
    "hq/product/roadmap/MO-26-09-09-09.40.13-focused-ios-tests.md",
    ".agent/decisions.md",
    ".agent/worklog/2026-08-05-swap-seo-aso-tools.md",
    ".agent/worklog/2026-10-30-record-stateless-cd-design.md",
    ".agent/worklog/2026-11-09-correct-delivery-owner-docs.md"
  ],
  "findings": []
}
```
