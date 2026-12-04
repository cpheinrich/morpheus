---
date: 2026-12-03
roadmap: MO-26-12-02-22.17.46
tags: [engineering, devops, factory]
---

# Prepare verification for scheduled Fleet PR repairs

The first candidate reconstructs a repair from verified private patch bytes and checks a distinct
independent review invocation for the same candidate. It reuses the existing Manager policy and
leaves scheduled dispatch and apply disabled. The protected integration still needs trusted
repair-specific receipts, immutable review input and an expected-head update before any real
repair is applied.

Earlier Fleet attempts ended on deadlines or after the runner lease expired. A fresh Standard
Codex Fleet attempt finished the retained draft against the current claimed source, rebuilt
distribution files and returned a private patch. The controller authenticated the receipt,
recomputed the patch digest and reproduced the exact worker tree. The final source also checks
native session UUID identity without regard to letter case.

The controller passed 182 focused tests across four GitHub Manager suites, typecheck, lint,
compile and complexity. The compile reproduced the authenticated tree. The scheduled route
remains held for protected integration and a genuine first repair.
