---
roadmap: MO-26-12-28-06.15.24
date: 2026-12-28
agent: claude
tags: [engineering, devops]
---

# Declared names and named failures for the HQ secrets reader

Alex asked for an adversarial review of Lakina's HQ secrets rollout. Two of its findings are
in the CLI reader, so they come here. The rest concern Lakina's deployment and are in that
repository's records.

`src/credentials/catalog.ts` gains an optional `names` list on the managed pointer and two
error classes, `Denied` (401, 403) and `Failed` (any other non-success, carrying the status).
`src/credentials/managed.ts` narrows the visible entries to the declared names before any
value is fetched, and maps each failure to one line. The server handler is unchanged: it
still answers 503 for any provider failure and returns no provider text.

Choices, each small enough to reverse:

- **A field declared by an alias alone is delivered under that alias.** The alternative,
  requiring the primary name, would make a checkout declare a name it does not use.
- **Doctor fails on a declared name the catalog lacks; run warns and starts.** A check should
  fail on a mismatch. Refusing to run would let one deletion in HQ stop every command in
  every checkout that declares the name.
- **Messages are written here and never quote Google or `gcloud`.** That keeps the existing
  rule that provider diagnostics are not surfaced, and costs the detail in them. The HTTP
  status is passed through.
- **A private Git-common pointer still replaces the committed one whole.** Merging `names`
  from one and `account` from the other was considered and left out: two files deciding one
  environment is harder to reason about than one.

## Tests

`pnpm exec vitest run tests/hq-secrets.test.ts tests/credentials.test.ts tests/google-credentials.test.ts`:
72 tests pass, 28 of them new. `pnpm typecheck` passes. `morpheus complexity check` passes.
Scope: the three files that import the changed modules.

The new tests passed on first run, so nine mutations were tried against them. Eight failed
at least one test: aliases ignored, `names` ignored, inherited variables not cleared, a
denial reported as an outage, doctor ignoring a missing name, run silent about one, the
revision not rechecked, and the HTTP status dropped. The ninth computes the missing names
from the loaded set instead of the available set, which is the same set for a declared
name, so it is an equivalent mutant.

One path was run for real. On the machine that prompted this, which has no `gcloud`, the
built CLI's `credentials doctor` in the Lakina checkout now prints "gcloud is not installed
here. HQ secrets are read with a Google identity. Install the Google Cloud CLI." and exits 1.

Not run against Google. Every provider response here is a fake. In particular the fake
answers 403 for a disabled version, and I believe Google answers 400; the "disabled field"
case covers the 400 path with a hand-built response.

## Dead end

A roster entry of type `serviceAccount` looked necessary so an agent identity could read
team secrets. It is not: `grant()` reads only the secret's own policy, so an inherited
binding conditioned on the manager prefix is neither refused nor overwritten. Left out.

## Independent review

The reviewer found the names narrowing correct and well pinned, and no message able to carry provider, subprocess or secret text. One substantive problem: every HTTP error other than 401, 403 and 404 printed "may be an outage", including the 400 for a disabled or removed version, and the new runbook made that phrase the trigger for github-fallback. Cleared on condition C1, which was met. Six minor notes and one incidental one were fixed in the same commit.

The reviewer ran the focused tests, a fresh compile against the committed output, the built
CLI with a fake `gcloud`, and ten mutations of its own, five of which survived the first
version of the tests. Twelve mutations were run after the fixes and all fail a test.

The reviewer numbered its findings F1 to F7 and I1. The record schema needs three characters,
so they are F01 to F07 and I01 below. Its condition C1 is the condition on F01.

```morpheus-review
{
  "version": 2,
  "base": "38e97257eff3d94994b125d88bfffe1bd32b8e98",
  "reviewed": "289c51f1e73a68248c2535de7a878941d3c63e10",
  "covered": "6da917249e6c8ea0b48bd00088b6bbd84703d9d1",
  "authorSession": "83cb3134-60dd-5ee0-9c41-34d4f99b6635",
  "reviewerSession": "af37d2a7dc30b6a89",
  "risk": "high",
  "elapsedMinutes": 9.107983333333333,
  "timing": {
    "source": "runner",
    "durationMs": 546479,
    "evidence": "Agent tool task af37d2a7dc30b6a89 completion usage: duration_ms=546479."
  },
  "outcome": "complete",
  "summary": "The reviewer found the names narrowing correct and well pinned, and no message able to carry provider, subprocess or secret text. One substantive problem: every HTTP error other than 401, 403 and 404 printed \"may be an outage\", including the 400 for a disabled or removed version, and the new runbook made that phrase the trigger for github-fallback. Cleared on condition C1, which was met. Six minor notes and one incidental one were fixed in the same commit.",
  "contextRead": [
    "hq/product/roadmap/MO-26-12-28-06.15.24-declare-hq-secret-names.md",
    ".agent/worklog/2026-12-28-declare-hq-secret-names.md",
    "docs/runbooks/local-credentials.md",
    ".agent/decisions.md",
    ".agent/worklog/2026-12-26-manage-hq-secrets.md",
    ".agent/worklog/2026-12-26-prepare-team-secrets.md",
    "docs/runbooks/test-quality.md",
    "architecture.md",
    "AGENTS.md"
  ],
  "findings": [
    {
      "id": "F01",
      "severity": "substantive",
      "paths": [
        "src/credentials/managed.ts",
        "src/credentials/catalog.ts",
        "tests/hq-secrets.test.ts",
        "docs/runbooks/local-credentials.md"
      ],
      "description": "A non-auth 4xx, such as the 400 for a disabled or removed version, printed \"may be an outage\", which the new runbook made the trigger for github-fallback. The 401 half of the refusal guard was untested.",
      "disposition": "fixed",
      "response": "Only 408, 429, 5xx and no answer say outage. Any other 4xx says its pinned version may be disabled or removed and that it is not an outage. 401 asks for a new sign-in. Rows pin 401, 400, 499, 408, 429 and 500.",
      "condition": {
        "paths": [
          "src/credentials/managed.ts",
          "src/credentials/catalog.ts",
          "tests/hq-secrets.test.ts",
          "dist/credentials/managed.js",
          "dist/credentials/managed.d.ts",
          "dist/credentials/managed.js.map",
          "dist/credentials/catalog.js",
          "dist/credentials/catalog.d.ts",
          "dist/credentials/catalog.js.map",
          "docs/runbooks/local-credentials.md",
          "architecture.md",
          ".agent/worklog/2026-12-28-declare-hq-secret-names.md"
        ],
        "evidence": "The three-file focused vitest run passes with the disabled-field row changed, a new 401 row and at least one row on the outage side at the boundary. pnpm typecheck. pnpm compile with git status showing only the named dist files. morpheus complexity check. Two mutations each failing a test: 401 removed from the denial test in catalog.ts, and the new 4xx branch made to print the outage line."
      },
      "conditionMet": "72 tests pass across the three files. Rows added for 401, 499, 408 and 429; the 400 row now expects the not-an-outage line. pnpm typecheck passed; pnpm compile changed only the six named dist files; morpheus complexity check passed. Both named mutations failed a test (1 and 2 failures), as did ten more, including the reviewer's four survivors. Only condition paths changed."
    },
    {
      "id": "F02",
      "severity": "minor",
      "paths": [
        "src/credentials/managed.ts"
      ],
      "description": "A declared name the catalog lacks was not cleared from the child's environment, so an inherited stale value could stand in for it.",
      "disposition": "fixed",
      "response": "Declared names join the clear list. A test sets an inherited value and asserts the child does not receive it."
    },
    {
      "id": "F03",
      "severity": "minor",
      "paths": [
        "tests/hq-secrets.test.ts"
      ],
      "description": "Unpinned lines: a field with both its name and an alias declared, the empty-token line, the invalid-bytes line, the account-list line and the text of the team-account line.",
      "disposition": "fixed",
      "response": "A test or row pins each. The reviewer's surviving mutants now fail."
    },
    {
      "id": "F04",
      "severity": "minor",
      "paths": [
        "docs/runbooks/local-credentials.md",
        "architecture.md",
        "src/credentials/managed.ts"
      ],
      "description": "The documents overstated the behaviour, and doctor listed a name as not loaded when its field was delivered under a declared alias.",
      "disposition": "fixed",
      "response": "The runbook now has a table of what each line means for recovery. Doctor lists fields with no declared name."
    },
    {
      "id": "F05",
      "severity": "minor",
      "paths": [
        "src/credentials/managed.ts"
      ],
      "description": "A failed token read said the login had expired when Google might be unreachable, and a mistyped pointer returns 403 under resource-scoped IAM.",
      "disposition": "fixed",
      "response": "The token line says the login may have expired or Google could not be reached. The denial line adds that the pointer may name something that does not exist."
    },
    {
      "id": "F06",
      "severity": "minor",
      "paths": [
        "src/credentials/managed.ts"
      ],
      "description": "declared was exported with no importer, and the invalid-pointer line did not say which field was wrong.",
      "disposition": "fixed",
      "response": "The export is dropped. The line now names the offending keys, never a value."
    },
    {
      "id": "F07",
      "severity": "minor",
      "paths": [
        "docs/runbooks/local-credentials.md"
      ],
      "description": "A committed names list fails closed on an older CLI, and the new section did not say to update first.",
      "disposition": "fixed",
      "response": "The section opens with it."
    },
    {
      "id": "I01",
      "severity": "incidental",
      "paths": [
        "tests/hq-secrets.test.ts"
      ],
      "description": "The usage check, moved but not changed by this change, had no test.",
      "disposition": "fixed",
      "response": "A test pins the line for three misuses and that gcloud is not called."
    }
  ]
}
```
