---
tags: [engineering, qa]
---

# Serve pinned project context and code graph to Live QA

MO-26-12-04-13.27.52 extends the Factory's authenticated source reader with native Morpheus Context and Codebase Memory lookups tied to the admitted Git revision. Warm Git reads remain on the existing path. The deep reader validates tracked bytes before indexing, rejects paths outside the snapshot, and bounds the number and size of cached snapshots. Results carry exact source paths and lines.

The first internal snapshot cap excluded large tracked assets in Evo and Darwin. The operator can now increase the limit for a specific service while the defaults stay at 8 MiB per blob and 128 MiB per tree. Exact local verification at the staging pins materialized 4,611 Evo files in 1.73 seconds and 1,201 Darwin files in 0.65 seconds. These measure snapshot preparation.

The Factory implementation runs were `254de65a-c68e-42fe-afbe-9e717b8fdbe3` and `0fc9d799-fa41-493b-a81d-9bebc19dd23b`. Focused controller tests covered authenticated warm source access, revision and scope rejection, snapshot size boundaries, and code graph and project context reads using the installed native providers. Typecheck, compile, complexity and roadmap index passed.

The first independent review reproduced warm file reads waiting behind deep admission. Separate bounded reader slots now preserve warm reads while deeper operations revalidate their pins. Added a concurrent regression and ran it with the real providers. Native graph search also accepts tracked route citations and omits the exact external builtin marker seen in the broad Darwin search. The approved Darwin revision returned nine tracked citations for that search and one for the precise symbol lookup. The final focused provider run passed 39 tests with one optional Codex integration skipped.

Independent Factory Claude review cleared the exact source candidate. Twenty of twenty warm reads succeeded during 932 concurrent deep polls. The reviewer verified branch-grant revalidation, exact snapshot binding, and tracked-file citations, and filed two advisory cache observations.

The controller independently ran the native Context and graph paths on the exact Evo, Morpheus and Darwin revisions. Source admission denied anonymous calls and scope changes. The Factory reviewer used the native context MCP to inspect the project but skipped the integration-test provider bootstrap on that worker because its Tantivy Python module was unavailable.

```morpheus-review
{
  "version": 2,
  "base": "53aac664eae70c139d3a19ed481c75bfed977c35",
  "reviewed": "127618f64d6356dad83be285e3e376fcbf5f84fb",
  "covered": "127618f64d6356dad83be285e3e376fcbf5f84fb",
  "authorSession": "01a23887-00e4-7e42-a53c-0c546a6c42b7",
  "reviewerSession": "20946419-b87d-4545-89a5-766a965af4dd",
  "risk": "high",
  "elapsedMinutes": 6.285716666666667,
  "timing": {
    "source": "runner",
    "durationMs": 377143,
    "evidence": "Guardian process.json for admission e96ff7b5-2876-450f-b859-cb3a50cbd0ef; monotonic duration includes owned cleanup."
  },
  "outcome": "complete",
  "summary": "Independent Factory Claude review cleared the exact source candidate. Twenty of twenty warm reads succeeded during 932 concurrent deep polls. The reviewer verified branch-grant revalidation, exact snapshot binding, and tracked-file citations, and filed two advisory cache observations.",
  "contextRead": [
    "hq/product/roadmap/MO-26-12-04-13.27.52-serve-pinned-qa-context.md",
    ".agent/worklog/2026-12-04-serve-pinned-qa-context.md",
    ".agent/worklog/2026-12-03-serve-live-qa-source.md",
    "hq/product/roadmap/MO-26-12-02-22.51.49-warm-live-qa-source.md",
    "architecture.md",
    "plugins/factory/README.md"
  ],
  "findings": [
    {
      "id": "R-1",
      "severity": "minor",
      "description": "Cached replies do not extend the snapshot cleanup timer.",
      "paths": [
        "plugins/factory/src/fleet-deep-source.mjs"
      ],
      "disposition": "disputed",
      "response": "Keep the current bounded expiry for staging. A later query can rebuild this snapshot without blocking warm reads. The controller tested actual native Context separately."
    },
    {
      "id": "R-2",
      "severity": "minor",
      "description": "More than two active revision pins can displace an idle completed snapshot before a client reads it.",
      "paths": [
        "plugins/factory/src/fleet-deep-source.mjs"
      ],
      "disposition": "disputed",
      "response": "Keep the existing two-snapshot bound per mirror for this rollout. The three repositories have separate mirrors. An evicted result can be recomputed after revalidation, and the normal read path stays available."
    }
  ]
}
```
