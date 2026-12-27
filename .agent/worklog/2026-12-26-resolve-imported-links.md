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
