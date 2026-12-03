---
date: 2026-12-03
roadmap: MO-26-12-03-01.16.33
tags: [engineering, research]
outcome: evaluated
summary: "Orama searched faster in memory but missed more known HQ targets and produced much larger browser indexes; retain MiniSearch."
---

# Orama versus MiniSearch for HQ search

## Decision

Keep MiniSearch for now. The best Orama configurations tested were faster at
median query time, but none improved recall at the 12-result UI limit on both
consumer catalogues. The compressed Orama index was about seven times larger.
The requested condition for replacing the shared package was therefore not met;
no preview deployment, production comparison or consumer rollout followed.

The linked [Orama repository](https://github.com/oramasearch/orama) publishes
`@orama/orama` 3.1.18 as a TypeScript/JavaScript browser library, not a
WebAssembly search core. Its [documentation](https://docs.orama.com/docs/orama-js)
states that it runs in a JavaScript runtime with zero runtime dependencies.
The tested WASM premise does not describe this package.

## Existing delivery contract

The shared package owns indexing and ranking. Darwin, Lakina, Kairos,
Morpheus Enterprises and cpheinrich.com import it. The Darwin and Lakina HQ
index routes are prerendered during the web build behind their HQ gates. The
[architecture](../../architecture.md#hq-search) requires a versioned URL and
`private, max-age=31536000, immutable` response. The dialog's dynamic import
and authenticated fetch begin only when a user opens search inside `/hq`;
one mounted dialog reuses its loaded index. The versioned private HTTP cache
supports reuse after navigation. The current implementation already meets
the requested lazy-download boundary by design; cross-navigation cache reuse
has not been measured in a live browser in this investigation.

## Method

- Source catalogues: Darwin `02a044b` (316 Markdown records), Lakina
  `2e33023b` (883 current catalogue records). Darwin PDFs were omitted
  from this comparison, so results do not cover PDF extraction. The local
  Lakina checkout was three unrelated commits behind its remote; its older
  `.next` index was not treated as the current catalogue.
- Both engines indexed the same documents produced by
  `markdownSearchDocument`. MiniSearch used the production payload,
  reload and `searchHq` ranking. Orama 3.1.18 used the same six searchable
  fields and production boosts, with its saved index reloaded before search.
  The Orama adapter applied the same source weighting and exact-identity
  promotion before returning 12 results.
- Deterministic samples of 50 records per catalogue yielded known-target
  title and filename queries, a unique term from deep body text when present,
  and a one-character deletion from a unique title word when present.
  There were 145 Darwin and 152 Lakina labelled queries. Recall@12 means
  that the known source record appears in the UI's first 12 results; top-1
  means it appears first. This is a retrieval proxy, not human relevance
  judgement for open-ended topic queries.
- Local Node 26 runs on one Mac measured warm in-memory search. Timings vary
  with machine load and do not include network transfer, decompression, or
  browser rendering. The same process and queries compared each pair.

| Corpus | Configuration | Top-1 | Recall@12 | Median query | p95 query |
| --- | --- | ---: | ---: | ---: | ---: |
| Darwin | MiniSearch production | 126/145 | 138/145 | 0.50 ms | 1.13 ms |
| Darwin | Orama stop words + fuzzy only on miss | 128/145 | 136/145 | 0.12 ms | 0.31 ms |
| Lakina | MiniSearch production | 138/152 | 149/152 | 1.15 ms | 3.04 ms |
| Lakina | Orama stop words + fuzzy only on miss | 140/152 | 142/152 | 0.37 ms | 2.69 ms |

Orama exact search without a fuzzy fallback lost every typo case. A
one-edit fallback recovered 20/22 Darwin and 15/22 Lakina typo targets,
versus MiniSearch's 22/22 on both. A two-edit fallback improved those to
21/22 and 17/22, still below MiniSearch's total recall. Combining exact
and fuzzy candidates for every query increased p95 sharply (up to 22 ms
for one edit and 86 ms for two on Lakina) without surpassing MiniSearch
recall. Raising title/path boosts did not change these outcomes. Stop words
improved latency slightly; stemming lost deep-text targets.

| Corpus | MiniSearch index gzip | Orama JSON index gzip | Orama seqproto gzip |
| --- | ---: | ---: | ---: |
| Darwin | 222 KB | 1,509 KB | 1,325 KB |
| Lakina | 834 KB | 5,783 KB | serialization failed |

Orama's default saved document store duplicates searchable full text in
addition to postings. Removing raw text from saved document records still
left indexes over five times larger than MiniSearch; that mutation was only
a size experiment, not a supported deployment design. The seqproto plugin
restored a Darwin test index, but failed on Lakina with
`RangeError: Start offset 16777228 is outside the bounds of the buffer`.
It is unsuitable for this corpus without a separate repair.

An esbuild browser bundle of the shared MiniSearch adapter was 7.0 KB gzip;
an Orama bundle importing only `create`, `load` and `search` was 21.2 KB
gzip. The Orama figure excludes our adapter, so this understates its
relative browser-code cost. A proposed Orama implementation would also need
to stay lazy, and its larger download would slow the first search open.

## Verification and limits

The benchmark used Orama's documented [search fields, exact matching and typo
tolerance](https://docs.orama.com/docs/orama-js/search) and
[stop-word configuration](https://docs.orama.com/docs/orama-js/text-analysis/stop-words).
No source or deployment code changed. The comparison does not claim
production browser latency or open-ended topical relevance. A future
reconsideration needs a representative human-labelled query set and a
compact, browser-safe index format before spending effort on previews.

The codebase-memory exact-worktree install could not complete because its
upstream installer reported ownership conflicts in existing Claude and Codex
hook configuration. Source files and the Morpheus Context MCP were read
directly; no graph-completeness claim is made.

## Independent review

Independent review cleared the conservative Orama decision. The reviewer found one minor record omission; the roadmap item now links PR #804. The reviewer did not independently reproduce the local benchmark, and no live deployment was made.

```morpheus-review
{
  "version": 2,
  "base": "6ddc4e523125ac678931cac8939af0fbc858e2bc",
  "reviewed": "c07f69e1ac7924c4b03f7d1e7b56339a7884c618",
  "covered": "81d992e0c6ec61476e01f871d96a9e9a74afc0d0",
  "authorSession": "01a23afa-8b19-70e1-b164-014d65c9c891",
  "reviewerSession": "/root/orama_research_review",
  "risk": "small",
  "elapsedMinutes": 2.9833333333333334,
  "timing": {
    "source": "clock",
    "durationMs": 179000,
    "evidence": "Observed UTC clock readings around reviewer invocation: 2026-12-03 09:22:20 to 09:25:19."
  },
  "outcome": "complete",
  "summary": "Independent review cleared the conservative Orama decision. The reviewer found one minor record omission; the roadmap item now links PR #804. The reviewer did not independently reproduce the local benchmark, and no live deployment was made.",
  "contextRead": [
    "AGENTS.md",
    "docs/runbooks/independent-review.md",
    "docs/runbooks/pm-workflow.md",
    "docs/runbooks/test-quality.md",
    "architecture.md",
    ".agent/decisions.md",
    ".agent/worklog/2026-12-03-evaluate-orama-hq-search.md",
    "hq/product/roadmap/MO-26-12-03-00.30.35-make-apptweak-canonical-aso.md",
    "hq/product/roadmap/MO-26-12-03-01.16.33-evaluate-orama-hq-search.md"
  ],
  "findings": [
    {
      "id": "R01",
      "severity": "minor",
      "description": "The research roadmap item omitted PR #804 from prs, leaving the completed item without its PR link.",
      "paths": [
        "hq/product/roadmap/MO-26-12-03-01.16.33-evaluate-orama-hq-search.md"
      ],
      "disposition": "fixed",
      "response": "Set prs: [804] in commit 81d992e0c6ec61476e01f871d96a9e9a74afc0d0."
    }
  ]
}
```
