---
roadmap: MO-26-12-03-20.17.16
tags: [engineering, agents]
agents: [codex]
---

# Shared browser automation skill

Added the canonical `browser-automation` skill, generated its Claude mirror and bundled text,
and registered a full copy for both providers and every project kind. Scaffold and sync use the
existing registry described in [architecture §7.1](../../architecture.md#71-instruction-layering).
The [project-skill registry worklog](2026-10-27-index-project-skills.md) documents the distribution
contract, and the [Sentry skill worklog](2026-12-01-add-sentry-ios-skill.md) documents the generator
precedent. Full copies are readable offline after checkout. Future revisions to installed copies
use the consuming project's review path.

Confirmed that both vendors document Brave support. The skill instructs agents to discover the
actual host, available integrations and intended profile at runtime. It preserves user scope,
requires target verification and readback, and resumes after a genuine human-only step.
[Claude in Chrome](https://code.claude.com/docs/en/chrome) and
[ChatGPT release notes](https://help.openai.com/en/articles/6825453-chatgpt-release-notes).

## Validation

- `pnpm install --frozen-lockfile` passed with the existing lockfile.
- `node scripts/sync-skill-guides.mjs` refreshed the mirror and bundled text.
- `pnpm exec vitest run tests/project-skills.test.ts tests/init.test.ts tests/agentic-cto-skill.test.ts tests/product-skills.test.ts tests/visual-design-skill.test.ts tests/swift-packages.test.ts tests/sentry-bug-triage-skill.test.ts`
  passed all 164 tests across the registry, scaffold and its direct skill consumers. The browser
  regression compares the canonical file, mirror, scaffold and sync bytes for all three kinds and
  both providers. The sync test also preserves a project-owned browser skill.
- `pnpm typecheck` passed after fixing the regression matcher's readonly-array type error.
- `pnpm exec oxlint src/project-skills.ts tests/project-skills.test.ts` passed.
- `morpheus complexity check --base HEAD` passed in enforce mode, at CCN limit 15, with 13 scope
  functions measured against the admitted commit.
- `pnpm compile` passed and refreshed the committed `dist/` outputs.
- `pnpm morpheus pm index` passed. The roadmap index is static, and the goal and request indexes
  were already current.
- `node dist/cli/index.js` smoke in temporary projects with a temporary registry exercised
  `init --name 'Browser Skill Smoke' --prefix BSS --kind internal --owner smoke`,
  `skills list --json`, `skills sync`, and `skills sync --check`. Check mode exited 1 with both
  paths missing before sync and exited 0 after sync created 26 entrypoints. The catalog listed
  a full copy for both providers and every kind. Both projects' skill files matched the canonical
  file byte for byte.

## Handoff

Morpheus Context overview, coverage and cited reads worked in the admitted checkout. Search failed
in both MCP and CLI because the worker lacked a working Tantivy runtime. Direct reads on the pinned
checkout supplemented the cited records. Context refresh refused because the checkout predates
`origin/main`. The controller graph handoff and direct source reads covered the registry and its
callers because codebase-memory was unavailable on the worker. The standalone skill validator
`quick_validate.py` could not import PyYAML. The catalog and distribution tests parsed the actual
frontmatter through Morpheus's loader path.

The controller verified the Fleet patch checksum, then reran the 164 focused tests, typecheck,
skill validator, lint, complexity check, compilation, roadmap index and diff check against the
integrated candidate. The live ChatGPT extension in Brave opened a public page, followed a link
and returned the destination's page state. The smoke check used a public read-only workflow.

The rollout uses the standalone Morpheus CLI for scaffolding and project sync.

## Independent review

The independent Fleet reviewer verified the skill and project distribution, reran all 16 registry tests and typechecked the candidate. The reviewer found that a user-level Claude skill could shadow a project's own copy. The author removed the user-scope proposal from the worklog and PR body under the reviewer's condition, leaving project adoption through Morpheus and Git.

```morpheus-review
{
  "version": 2,
  "base": "215b25be5091aa9f7ee92ff13e981db6c6501377",
  "reviewed": "9fadacd5e420d5c8e51f16bf011d472e5603464b",
  "covered": "46a87c59e0ec1587fc86eb70f50176ff0bf1d69d",
  "authorSession": "01a23f44-beec-7693-8823-78e6cb502b8a",
  "reviewerSession": "87b10a97-1507-47d8-a353-de1055680403",
  "risk": "normal",
  "elapsedMinutes": 2.8325666666666667,
  "timing": {
    "source": "runner",
    "durationMs": 169954,
    "evidence": "Guardian process.json for admission 0206c6a0-2408-4558-9ca2-3c862a913d43; monotonic duration includes owned cleanup."
  },
  "outcome": "complete",
  "summary": "The independent Fleet reviewer verified the skill and project distribution, reran all 16 registry tests and typechecked the candidate. The reviewer found that a user-level Claude skill could shadow a project's own copy. The author removed the user-scope proposal from the worklog and PR body under the reviewer's condition, leaving project adoption through Morpheus and Git.",
  "contextRead": [
    "hq/product/roadmap/MO-26-12-03-20.17.16-add-browser-automation.md",
    "qa/acceptance/browser-automation.md",
    "architecture.md",
    "docs/runbooks/device-bootstrap.md",
    ".agent/worklog/2026-10-27-index-project-skills.md",
    ".agent/worklog/2026-12-03-add-browser-automation.md"
  ],
  "findings": [
    {
      "id": "F01",
      "severity": "substantive",
      "description": "The reviewer's F1 finding: a user-scope installation would take precedence over an authored project skill in Claude Code and result in two same-named skills in Codex. This would defeat the preservation guarantee of project sync.",
      "paths": [
        ".agent/worklog/2026-12-03-add-browser-automation.md"
      ],
      "disposition": "fixed",
      "response": "Removed the user-scope install plan from the worklog and PR body. The rollout uses Morpheus CLI updates and reviewed project skill copies.",
      "condition": {
        "paths": [
          ".agent/worklog/2026-12-03-add-browser-automation.md"
        ],
        "evidence": "Remove the user-scope install text from this worklog and the PR body. Confirm git diff 9fadacd5 -- . is limited to the worklog change and review record, then run morpheus review validate with the PR body. Use project-scoped rollout."
      },
      "conditionMet": "git diff 9fadacd5 -- . showed only the worklog removal and review record. The PR body omits user-scope installation, and morpheus review validate runs against that body before push."
    }
  ]
}
```
