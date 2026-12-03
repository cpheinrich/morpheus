---
date: 2026-12-03
roadmap: MO-26-12-03-01.50.21
tags: [engineering, research]
outcome: evaluated
summary: "TinySearch WASM is smaller and its native queries are faster, but it loses known HQ results and the stock loader grows memory per query; retain MiniSearch."
---

# TinySearch WASM and the HQ search comparison

## Decision

Keep MiniSearch. [TinySearch 0.11.1](https://github.com/tinysearch/tinysearch/tree/v0.11.1)
produced smaller browser artifacts and faster raw searches, but neither its
exact nor Xor8 index improved recall at the 12-result UI limit on both HQ
catalogues. Its stock browser loader also grows linear memory on every query.
The required joint search-speed and retrieval-quality improvement was not
established, so no replacement, preview deployment, production comparison or
consumer rollout followed. This extends the [Orama investigation](2026-12-03-evaluate-orama-hq-search.md),
which also retained MiniSearch after lower recall and a much larger payload.

## Same corpus and labelled queries

The input is the earlier Orama benchmark's extracted Darwin `02a044b` catalogue
(316 Markdown records) and Lakina `2e33023b` catalogue (883 records). Lakina's
snapshot was three unrelated commits behind its remote. Darwin PDFs were
omitted. Both engines received the same documents from
`markdownSearchDocument`: title, path, headings, metadata, aliases and body
text. The deterministic 50-record samples generated 145 Darwin and 152 Lakina
known-target title, filename, unique deep-text and one-character-deletion typo
queries. The same expected document IDs and 12-result limit define recall@12.
This is a retrieval proxy, not human judgement of open-ended relevance.

TinySearch's released CLI generated `wasm32-unknown-unknown` modules at build
time for both documented indexers, `exact` and `xor8`, with Rust 1.100.1. The
input TOML indexed all six fields and used the document ID as the returned URL.
The build used `--release` without optional `wasm-opt`; version 0.11.1 came
from source commit `d6c92d5`. A compact JSON sidecar supplied the display
href, path, kind and 190-character excerpt, which TinySearch's WASM result
does not contain. The comparison counts that sidecar in transfer size.

Node 26.7 on an Apple Silicon Mac instantiated the actual generated WASM and
used the released loader's string allocation, result decoding and JSON parse
behavior. The `raw` mode requested the first 12 native results. The
`promoted100` experiment requested 100 candidates and then promoted exact
record identities and coarse README/roadmap source groups before returning
12. TinySearch returns no numeric scores, so this cannot reproduce MiniSearch's
field boosts and source-weight ranking exactly. MiniSearch used its production
payload, reload and `searchHq` call. Search timing was three passes after a
warm-up pass in one process; network, browser rendering and UI sidecar lookups
were not timed. Only rows from this run should be compared for latency.

| Corpus | Engine and mode | Top-1 | Recall@12 | Median | p95 |
| --- | --- | ---: | ---: | ---: | ---: |
| Darwin | MiniSearch production | 126/145 | 138/145 | 0.70 ms | 1.72 ms |
| Darwin | TinySearch exact raw | 105/145 | 114/145 | 0.29 ms | 0.46 ms |
| Darwin | TinySearch exact promoted100 | 110/145 | 116/145 | 0.92 ms | 1.41 ms |
| Darwin | TinySearch Xor8 raw | 90/145 | 113/145 | 0.31 ms | 0.54 ms |
| Darwin | TinySearch Xor8 promoted100 | 105/145 | 114/145 | 0.74 ms | 1.22 ms |
| Lakina | MiniSearch production | 138/152 | 149/152 | 1.72 ms | 4.18 ms |
| Lakina | TinySearch exact raw | 113/152 | 124/152 | 1.24 ms | 1.82 ms |
| Lakina | TinySearch exact promoted100 | 125/152 | 125/152 | 2.11 ms | 2.98 ms |
| Lakina | TinySearch Xor8 raw | 92/152 | 126/152 | 1.28 ms | 2.05 ms |
| Lakina | TinySearch Xor8 promoted100 | 108/152 | 130/152 | 1.63 ms | 2.31 ms |

The exact index returned **0/22 typo targets** on each catalogue, versus
MiniSearch's 22/22. Xor8 is a probabilistic membership index, not typo
correction: it returned 0/22 Darwin and 2/22 Lakina typo targets in its
promoted mode. Even excluding typos, the best exact adapter only tied
MiniSearch on Darwin (116/123) and trailed it on Lakina (125/130 versus
127/130). Requesting 100 candidates improved some identities but made median
search slower than MiniSearch on both catalogues.

| Corpus | MiniSearch payload reload | Tiny exact WASM instantiate | Tiny Xor8 WASM instantiate |
| --- | ---: | ---: | ---: |
| Darwin | 86.20 ms | 0.69 ms | 0.57 ms |
| Lakina | 243.09 ms | 0.84 ms | 0.72 ms |

These are local component timings, not end-to-end browser startup. WASM
instantiation excludes network transfer, sidecar parsing and the first query's
lazy index initialization; the MiniSearch measurement reloads its in-memory
payload. No claim about first-open UX follows from these figures alone.

| Corpus | MiniSearch JSON gzip | Tiny exact WASM gzip | Tiny display sidecar gzip | Tiny combined gzip | Tiny Xor8 combined gzip |
| --- | ---: | ---: | ---: | ---: | ---: |
| Darwin | 210 KB | 124 KB | 31 KB | 155 KB | 159 KB |
| Lakina | 780 KB | 276 KB | 87 KB | 364 KB | 411 KB |

These sizes use gzip level 9 on the same snapshots. The tiny stock JS loader is
additional; the prior Orama report's 1,509/5,783 KB JSON indexes used default
gzip settings, so those numbers are directional rather than byte-for-byte
compression matches. TinySearch's small transfer is a real advantage, but it
cannot offset the measured retrieval loss.

## Browser integration risk

The 0.11.1 generated module exports `search`, `free_search_result` and `memory`,
but no input allocator. The [supplied JavaScript loader](https://github.com/tinysearch/tinysearch/blob/v0.11.1/assets/tinysearch_loader.js) therefore calls
`memory.grow()` for every query to place the query string and never reuses or
frees that space. The benchmark reproduced that path: Darwin's exact module
grew from 1.25 MB to 97.0 MB across 1,450 search calls. This unbounded growth
needs a supported allocator/reuse fix before a browser rollout, regardless of
retrieval quality.

A replacement would also need a build-pipeline Rust/WASM toolchain and two
private, versioned assets (WASM and display sidecar) fetched only after HQ
search opens. The current MiniSearch route already builds the index at deploy
time and lazy-loads it behind HQ authentication with a private immutable cache.
No new delivery code was written because TinySearch did not meet the adoption
criterion.

## Three-engine outcome and limits

On the same labelled queries, the earlier best Orama configuration reached
136/145 Darwin and 142/152 Lakina recall@12, below MiniSearch's 138/145 and
149/152. TinySearch's best tested recall@12 was 116/145 with exact on Darwin
and 130/152 with Xor8 on Lakina. Orama was faster in its separate local run
but transferred much more data; TinySearch was smaller and faster in raw mode
but lost more targets and has the stock-loader memory problem. Neither
warrants preview or production account testing under the requested threshold.

The results do not establish browser network latency, PDF recall, open-ended
relevance, or behavior on later catalogue revisions. The exact task worktree
could not be indexed by codebase-memory because its upstream installer found
ownership conflicts in existing Claude and Codex hook configuration; the
current main graph and source files were checked for the unchanged HQ search
implementation. The benchmark used TinySearch's published code and binaries,
not a fork with custom fuzzy ranking or input-memory repair.

## Independent review

Independent review reproduced the reported recall, compressed sizes and per-query WASM memory growth. The reviewer conditionally cleared one missing initialization comparison; the worklog now includes the measured local component times and their browser-startup limits. No runtime search change was made.

```morpheus-review
{
  "version": 2,
  "base": "bef8e30e0f17614d223b5069a1cecfa76d4ce335",
  "reviewed": "829cdb1a2385f6d2e16975b7e5be6388caf233d1",
  "covered": "9ecd9f9d682db1cab206f52b3d50b2cbc7fbbc90",
  "authorSession": "01a23afa-8b19-70e1-b164-014d65c9c891",
  "reviewerSession": "/root/tinysearch_research_review",
  "risk": "small",
  "elapsedMinutes": 3.3666666666666667,
  "timing": {
    "source": "clock",
    "durationMs": 202000,
    "evidence": "Observed UTC clock readings around reviewer invocation: 2026-12-03 09:56:46 to 10:00:08."
  },
  "outcome": "complete",
  "summary": "Independent review reproduced the reported recall, compressed sizes and per-query WASM memory growth. The reviewer conditionally cleared one missing initialization comparison; the worklog now includes the measured local component times and their browser-startup limits. No runtime search change was made.",
  "contextRead": [
    "AGENTS.md",
    "docs/runbooks/independent-review.md",
    "docs/runbooks/pm-workflow.md",
    "docs/runbooks/test-quality.md",
    "architecture.md",
    ".agent/decisions.md",
    ".agent/worklog/2026-12-03-evaluate-orama-hq-search.md",
    ".agent/worklog/2026-12-03-evaluate-tinysearch-hq.md",
    "hq/product/roadmap/MO-26-12-03-01.50.21-evaluate-tinysearch-hq.md"
  ],
  "findings": [
    {
      "id": "RIN",
      "severity": "substantive",
      "description": "The ticket requires an initialization comparison, but the worklog originally reported only query timing; readers could not assess this dimension.",
      "paths": [
        ".agent/worklog/2026-12-03-evaluate-tinysearch-hq.md"
      ],
      "disposition": "fixed",
      "response": "Added measured MiniSearch payload reload and TinySearch WASM instantiation times for both corpora, with limits, in commit 9ecd9f9d682db1cab206f52b3d50b2cbc7fbbc90.",
      "condition": {
        "paths": [
          ".agent/worklog/2026-12-03-evaluate-tinysearch-hq.md"
        ],
        "evidence": "Check the initialization figures against /tmp/tinysearch-hq-eval/bench/results.jsonl and run git diff --check; state that WASM instantiation excludes sidecar parsing and network transfer."
      },
      "conditionMet": "Asserted both rounded table rows against results.jsonl (Darwin 86.20/0.69/0.57 ms; Lakina 243.09/0.84/0.72 ms), documented that WASM timing excludes sidecar parse and network, and git diff --check passed. Only the conditioned worklog changed."
    }
  ]
}
```
