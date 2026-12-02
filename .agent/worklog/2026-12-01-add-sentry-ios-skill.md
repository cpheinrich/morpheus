---
roadmap: MO-26-12-01-23.13.48
tags: [engineering]
agents: [codex]
---

# Shared Sentry bug-triage skill

Chris requested a project-wide skill for app bug investigation, important nonfatal iOS errors,
and explicit human prompts when Sentry MCP or SDK integration is missing. The existing project
skill registry and pointer distribution are specified in
[architecture.md](../../architecture.md#71-instruction-layering).

Added the canonical guide for both providers, a centrally maintained CLI guide, all-kind project
pointers, catalog/help entries, and distribution tests. New scaffolds and skills sync both resolve
to the same guide; existing authored skill files remain protected by the sync implementation.

Validation:

- Skill creator quick validation: passed.
- Focused distribution tests: 21 passed.
- Full Vitest run: 4770 passed, 7 failed. One guide-list expectation was updated; six failures
  were due to missing local actionlint 1.7.12. After installing the documented Homebrew package,
  the two affected files passed (18 tests). The full suite was not rerun under the one-run rule.
- Typecheck, compile, lint, complexity check (17 functions, CCN limit 15), skill sync check
  (22 entrypoints), roadmap index and diff check: passed.

The initial review found no substantive issue but exceeded its time ceiling, so it did not clear the change. The same independent reviewer performed a bounded follow-up of the same commit, found no issues, and cleared the skill and distribution changes. Consumer-project adoption remains separate.

CI, merge and consumer-project adoption remain.

```morpheus-review
{
  "version": 2,
  "base": "dd7ec01f5d2061d0e3a46daf3d7c6c6c4f45942a",
  "reviewed": "6523587fb338295c57ff29b055f32629b0f3387b",
  "covered": "6523587fb338295c57ff29b055f32629b0f3387b",
  "authorSession": "01a23594-11a8-7e90-878e-6620af72065e",
  "reviewerSession": "/root/sentry_skill_review",
  "risk": "normal",
  "elapsedMinutes": 24.224133333333333,
  "timing": {
    "source": "runner",
    "durationMs": 1453448,
    "evidence": "Codex runner task_complete for reviewer turn 01a235c9-0c3c-7480-9a5e-5639e5537795a: duration_ms=1453448."
  },
  "initialOutcome": "incomplete",
  "outcome": "complete",
  "summary": "The initial review found no substantive issue but exceeded its time ceiling, so it did not clear the change. The same independent reviewer performed a bounded follow-up of the same commit, found no issues, and cleared the skill and distribution changes. Consumer-project adoption remains separate.",
  "contextRead": [
    "AGENTS.md",
    "docs/runbooks/independent-review.md",
    "docs/runbooks/pm-workflow.md",
    "docs/runbooks/test-quality.md",
    "architecture.md",
    "hq/product/roadmap/MO-26-12-01-23.13.48-add-sentry-ios-skill.md",
    ".agent/worklog/2026-10-27-index-project-skills.md",
    ".agent/worklog/2026-12-01-add-sentry-ios-skill.md"
  ],
  "findings": [],
  "followUps": [
    {
      "reviewerSession": "/root/sentry_skill_review",
      "commit": "6523587fb338295c57ff29b055f32629b0f3387b",
      "outcome": "cleared",
      "elapsedMinutes": 0.36225,
      "timing": {
        "source": "runner",
        "durationMs": 21735,
        "evidence": "Codex runner task_complete for reviewer turn 01a23844-e6a9-7332-8c4b-b4ac4899755a: duration_ms=21735."
      },
      "summary": "Rechecked the same commit against the ticket, context and distribution paths; found no substantive or minor issues and cleared the change. Focused tests passed 16/16."
    }
  ]
}
```
