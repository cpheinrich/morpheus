---
tags: [engineering, qa]
---

# Serve pinned project context and code graph to Live QA

MO-26-12-04-13.27.52 extends the Factory's authenticated source reader with native Morpheus Context and Codebase Memory lookups tied to the admitted Git revision. Warm Git reads remain on the existing path. The deep reader validates tracked bytes before indexing, rejects paths outside the snapshot, and bounds the number and size of cached snapshots. Results carry exact source paths and lines.

The first internal snapshot cap excluded large tracked assets in Evo and Darwin. The operator can now increase the limit for a specific service while the defaults stay at 8 MiB per blob and 128 MiB per tree. Exact local verification at the staging pins materialized 4,611 Evo files in 1.73 seconds and 1,201 Darwin files in 0.65 seconds. These measure snapshot preparation.

The Factory implementation runs were `254de65a-c68e-42fe-afbe-9e717b8fdbe3` and `0fc9d799-fa41-493b-a81d-9bebc19dd23b`. Focused controller tests covered authenticated warm source access, revision and scope rejection, snapshot size boundaries, and code graph and project context reads using the installed native providers. Typecheck, compile, complexity and roadmap index passed.

The first independent review reproduced warm file reads waiting behind deep admission. Separate bounded reader slots now preserve warm reads while deeper operations revalidate their pins. Added a concurrent regression and ran it with the real providers. Native graph search also accepts tracked route citations and omits the exact external builtin marker seen in the broad Darwin search. The approved Darwin revision returned nine tracked citations for that search and one for the precise symbol lookup. The final focused provider run passed 39 tests with one optional Codex integration skipped.
