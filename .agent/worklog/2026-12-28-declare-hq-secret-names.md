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
61 tests pass, 17 of them new. `pnpm typecheck` passes. `morpheus complexity check` passes.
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
