---
roadmap: MO-26-12-24-18.26.01
tags: [design, ios]
---

[Task](../../hq/product/roadmap/MO-26-12-24-18.26.01-verify-apple-app-icons.md)

## Summary

MO-26-12-24-18.26.01 adds an Apple app icon check to the shared VP of Design guide. Agents can find it for icon-only work, through brand review and in newly scaffolded project instructions. Compare the approved, installed, processed and app-level images per platform and bundle. Leave an explicit owner and recheck for unresolved differences. Draft edits require authorization. This guidance grants no release authority.

Existing projects using the guide command receive its content with a Morpheus update. Their local files are not overwritten. No account automation, new dependency or CI gate.

## Test plan

- Reproduced the missing scaffold pointer with the new regression test. Ran pnpm exec vitest run tests/product-skills.test.ts tests/project-skills.test.ts tests/init.test.ts. All 103 passed, covering both providers, the scaffold and the rendered product guide.
- Ran node scripts/sync-product-skills.mjs, pnpm typecheck, pnpm compile, pnpm morpheus pm index, pnpm morpheus pm validate and git diff --check. Inspected node dist/cli/index.js product guide vp-design.
- morpheus complexity check --base origin/main passed at CCN 15 and advisory 15. Six functions checked out of 91 in three measured files. No product UI changes.

- CI caught 16,068 bytes in the generated agent instructions. Shortened the pointer and verified 15,987 bytes with the existing limit unchanged. Recompiled, typechecked and ran the same three Vitest files plus tests/agent-instructions.test.ts. All 124 passed.

## Independent review

Independent review cleared all 12 diff entries with no findings. In-memory compilation matched both JavaScript files and source maps. The reviewer checked the rendered CLI, both providers, all three scaffold kinds, authorized draft selection and follow-up ownership. Review covered guidance and synthetic checks only. No live account actions were needed for review.

The reviewer cleared the shorter pointer for all three project kinds at 15,987 bytes with the CI fixture. It still reaches the full check and preserves release safeguards. Both generated files matched compilation.

```morpheus-review
{
  "version": 2,
  "base": "927dec91ebf51fe7a738aceec1d0ff0827ea238b",
  "covered": "aad6646538fb0c43cd56d96c85a5b22cf84e9d06",
  "authorSession": "01a287df-34e0-7e00-bf63-1792b0d543da",
  "elapsedMinutes": 1.70605,
  "timing": {
    "source": "clock",
    "durationMs": 102363,
    "evidence": "Controller clock around /root/apple_icon_review turn 1 in Unix milliseconds from 1798165734156 to 1798165836519."
  },
  "outcome": "complete",
  "findings": [],
  "reviewed": "22c0df58cc5d972bf6f8e53bb18113984ef5cdca",
  "reviewerSession": "/root/apple_icon_review",
  "risk": "normal",
  "summary": "Independent review cleared all 12 diff entries with no findings. In-memory compilation matched both JavaScript files and source maps. The reviewer checked the rendered CLI, both providers, all three scaffold kinds, authorized draft selection and follow-up ownership. Review covered guidance and synthetic checks only. No live account actions were needed for review.",
  "contextRead": [
    "AGENTS.md",
    ".agent/context-core.md",
    "docs/runbooks/independent-review.md",
    "docs/runbooks/test-quality.md",
    "hq/product/roadmap/MO-26-12-24-18.26.01-verify-apple-app-icons.md",
    "architecture.md",
    "src/project-skills.ts",
    ".agents/skills/vp-design/SKILL.md",
    ".agent/worklog/2026-08-12-brand-concept-review.md",
    ".agent/worklog/2026-12-20-apple-delivery.md"
  ],
  "followUps": [
    {
      "reviewerSession": "/root/apple_icon_review",
      "commit": "aad6646538fb0c43cd56d96c85a5b22cf84e9d06",
      "outcome": "cleared",
      "elapsedMinutes": 0.5615333333333333,
      "summary": "The reviewer cleared the shorter pointer for all three project kinds at 15,987 bytes with the CI fixture. It still reaches the full check and preserves release safeguards. Both generated files matched compilation.",
      "scopeReason": "Shorten the scaffold pointer after CI detected that the generated instructions exceeded the byte limit.",
      "timing": {
        "source": "clock",
        "durationMs": 33692,
        "evidence": "Controller clock around /root/apple_icon_review turn 2 in Unix milliseconds from 1798166102066 to 1798166135758."
      }
    }
  ]
}
```
