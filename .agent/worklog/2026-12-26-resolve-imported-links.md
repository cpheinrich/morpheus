---
roadmap: MO-26-12-26-19.23.45
date: 2026-12-26
agent: codex
tags: [engineering]
---

# Keep imported roadmap links with their source

A task and its worklog pointed to different repositories for the same PR.
In a two-prefix fixture both the PR and issue first resolved to the receiving
repository. The [manifest mapping](../../docs/runbooks/context-search.md#roadmap-links-after-a-repository-move)
now selects the issuer at relationship construction time. A first attempt mixed
selection with edge creation and exceeded the complexity limit. Keeping issuer
selection beside the unique-ID check simplified the change. No network lookup,
new dependency or historical edit is involved.

The independent reviewer cleared the configuration, relationship construction,
MCP integration, generated output, tests and documentation with no findings.
No additional changes or follow-up were required. The Fleet result did not
enumerate individual context reads.

```morpheus-review
{
  "version": 2,
  "base": "23cfdeaa34ded1674a2e2cf5390a6ef2342009d0",
  "reviewed": "1cc75c3d21bb89c42fdb39011c4725274eeb9663",
  "covered": "1cc75c3d21bb89c42fdb39011c4725274eeb9663",
  "authorSession": "01a2b423-d727-7c11-8b66-ff622e3bf6c7",
  "reviewerSession": "01a2b58a-d91f-7092-8918-6e4dc6d983ee",
  "risk": "normal",
  "elapsedMinutes": 1.65885,
  "timing": {
    "source": "runner",
    "durationMs": 99531,
    "evidence": "Guardian process.json for admission 0a744b6b-b25a-4c5b-a90a-92fe0c5934da; monotonic duration includes owned cleanup."
  },
  "outcome": "complete",
  "summary": "The independent reviewer cleared the configuration, relationship construction,\nMCP integration, generated output, tests and documentation with no findings.\nNo additional changes or follow-up were required. The Fleet result did not\nenumerate individual context reads.",
  "contextRead": [],
  "findings": []
}
```
