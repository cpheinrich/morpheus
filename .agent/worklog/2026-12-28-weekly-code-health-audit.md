---
agent: codex
date: 2026-12-28
roadmap: MO-26-11-30-08.59.17
outcome: review
tags: [engineering, devops]
---

# Weekly code-health audit refresh

Refreshed existing audit PR #782 against exact `origin/main` `38e97257eff3d94994b125d88bfffe1bd32b8e98`. The [dated audit](../../qa/audits/2026-12-28-technical-health.md) contains the ranked findings, scope, confidence, and validation boundaries.

Factory CI on main failed in one xcodes SMS fixture. The audit makes the fixture follow the pinned xcodes 2.1.0 transcript and isolates its phone index from the host environment. The next most actionable CI finding is the intermittent artifact download failure. Its existing draft integrates current main. No high or critical dependency advisory surfaced in the audited locks.

## Changes

- Emit the synthetic trusted-phone list before the selection prompt and set the test's phone index to the single-phone default explicitly. The child still exercises the same SMS and code input path.
- Retain the eight underscore prefixes for required but unused mock callback arguments.

## Validation

- `pnpm typecheck` and `pnpm compile`
- `pnpm exec vitest run tests/artifact-workflows.test.ts tests/workflows.test.ts tests/ci-scope.test.ts` (283 tests on the audit tree)
- `python3 -m unittest discover -s tests -p 'test_*.py'` in `plugins/factory/src/host` (283 passed after the fixture change)
- Six pnpm security audits, production Knip, Vulture 2.14, jscpd 5.4.3 (8 lines, 80 tokens), and repository-wide and changed-scope complexity
- PM index, PM, team and inbox validation and range-level whitespace checks.

## Remediation and open questions

- [Draft #868](https://github.com/cpheinrich/morpheus/pull/868) was refreshed onto the exact baseline. Its only manual merge resolution preserved the independently added decision sections. The workflow, focused tests, and review record validate.

The audit PR stays open and non-draft under its existing WIP hold.

The reused roadmap remains the historical recurring claim. Its December 21 title and baseline identify that earlier cycle. The dated report above records the current baseline and scope.

## Independent review

Independent review conditionally cleared the fixture and audit. It found the incorrect zero-degree graph claim and missing branch-protection evidence. The corrected report records the bounded query, verified callers, four required checks, and both WIP holds. The reviewer passed both focused PTY tests with an intentionally invalid inherited phone index. The earlier roadmap anchor remains historical.

```morpheus-review
{
  "version": 2,
  "base": "38e97257eff3d94994b125d88bfffe1bd32b8e98",
  "reviewed": "402ffd3b056820f6557dde0eb631a68a2f732eb0",
  "covered": "3e9952b782d0960632cfeba03d1f0a94a84a5168",
  "authorSession": "01a2bcf1-40a1-7bf3-b545-06660119fcd0",
  "reviewerSession": "/root/morpheus_review",
  "risk": "small",
  "elapsedMinutes": 4.8494,
  "timing": {
    "source": "clock",
    "durationMs": 290964,
    "evidence": "Author transcript timestamps from review invocation 2026-12-28T14:09:16.234Z to verdict 2026-12-28T14:14:07.198Z."
  },
  "outcome": "complete",
  "summary": "Independent review conditionally cleared the fixture and audit. It found the incorrect zero-degree graph claim and missing branch-protection evidence. The corrected report records the bounded query, verified callers, four required checks, and both WIP holds. The reviewer passed both focused PTY tests with an intentionally invalid inherited phone index. The earlier roadmap anchor remains historical.",
  "contextRead": [
    "AGENTS.md",
    "docs/runbooks/independent-review.md",
    "docs/runbooks/test-quality.md",
    "hq/product/roadmap/MO-26-11-30-08.59.17-audit-code-health.md",
    ".agent/worklog/2026-12-21-weekly-code-health-audit.md",
    "qa/audits/2026-12-21-technical-health.md",
    ".agent/worklog/2026-12-28-weekly-code-health-audit.md",
    "qa/audits/2026-12-28-technical-health.md"
  ],
  "findings": [
    {
      "id": "MOR-DEC28-01",
      "severity": "substantive",
      "description": "The regex-style file filter produced a vacuous zero and the report presented it as a structural finding.",
      "paths": [
        "qa/audits/2026-12-28-technical-health.md"
      ],
      "disposition": "fixed",
      "response": "Corrected report and PR body with the three glob scopes, positive controls, bounded candidate counts and verified source consumers.",
      "condition": {
        "paths": [
          "qa/audits/2026-12-28-technical-health.md",
          ".agent/worklog/2026-12-28-weekly-code-health-audit.md"
        ],
        "evidence": "Use the valid glob query, report 95/6/0 candidates and 3090/1100/78 positive controls, cite direct callers, and pass range-level whitespace checks."
      },
      "conditionMet": "The dated report and proposed PR body contain the exact scopes and counts and describe sampled callers. Direct source confirmed kebab, isoMillis and prefixOf. Range diff check passed."
    },
    {
      "id": "MOR-DEC28-02",
      "severity": "substantive",
      "description": "The report omitted the active protection checks and hold proof required by the audit ticket.",
      "paths": [
        "qa/audits/2026-12-28-technical-health.md"
      ],
      "disposition": "fixed",
      "response": "Added the protected check names, automatic branch deletion and both live WIP holds.",
      "condition": {
        "paths": [
          "qa/audits/2026-12-28-technical-health.md",
          ".agent/worklog/2026-12-28-weekly-code-health-audit.md"
        ],
        "evidence": "Cite live main protection, branch deletion, and the open/non-draft audit and open/draft remediation states with auto-merge disabled."
      },
      "conditionMet": "Live main protection has the four listed check contexts. Original #782 and refreshed #868 are open and held in WIP, with null autoMergeRequest. The report and proposed body include the findings."
    },
    {
      "id": "MOR-DEC28-03",
      "severity": "minor",
      "description": "The reusable roadmap retains the previous date and baseline.",
      "paths": [
        "hq/product/roadmap/MO-26-11-30-08.59.17-audit-code-health.md"
      ],
      "disposition": "fixed",
      "response": "Explained the historical roadmap anchor in the current worklog and linked the exact December 28 baseline."
    }
  ],
  "followUps": [
    {
      "reviewerSession": "/root/morpheus_review",
      "commit": "3e9952b782d0960632cfeba03d1f0a94a84a5168",
      "outcome": "cleared",
      "elapsedMinutes": 0.6352666666666666,
      "timing": {
        "source": "clock",
        "durationMs": 38116,
        "evidence": "Author transcript timestamps from follow-up invocation 2026-12-28T14:17:50.336Z to verdict 2026-12-28T14:18:28.452Z."
      },
      "summary": "Cleared the one-line table formatting fix. Pandoc confirmed all six rows render together, and both diff ranges passed.",
      "scopeReason": "Remove a blank line that split the previously reviewed governance row from the evidence table."
    }
  ]
}
```

The reviewer cleared the subsequent table formatting fix and confirmed with a Markdown parser that the governance finding renders as the sixth row.
