---
roadmap: MO-26-12-16-11.11.18
tags: [engineering]
---

# MO-26-12-16-11.11.18 - Share Work Station

Extracted the HQ interface, transactional Firestore store, A2A routes and
listener as an optional source kit. The installer skips existing files.
Membership and storage stay behind a disabled server adapter. Only project
handles and member-visible rules reach the page. The listener pins local
profiles to HTTPS origins and checks the PM outbox binding before draining.

An initial emulator run caught a stale store import. Replaced it with the
adapter and verified all nine focused tests against loopback Firestore,
including concurrent decisions and attachment round trips. Checked the
inbox, pairing and rules at 390 and 1160 pixels with synthetic data in a
Chromium component harness. No downstream deployment or live queue test.

Review follow-up aligned the standalone task validator with ROADMAP_ID.
All 11 focused tests passed with the local Firestore emulator. A synthetic
two-page listener run attempted events 1, 3, 3 and 4. The owner agent's
event 2 advanced the cursor, failed queue 3 left it at 2 and restart at 4
produced no duplicates.

Inspected the installed page in a production Next.js fixture with a synthetic
member, mocked browser data, navigation and global styles. The first build
needed strict TypeScript for the action schema. Documented that requirement.
Inbox, empty, long, approval, rules and pairing fit at 390, 1024 and 1440 px.
Keyboard traversal reached Approve, Request changes and Decline. Each project
still verifies its actual shell, identity integration and queue.

[Roadmap](../../hq/product/roadmap/MO-26-12-16-11.11.18-share-work-station.md) · [Setup](../../work-station/README.md)

## Independent review

Review found incompatible legacy IDs, missing queue recovery coverage and stale reply targets. The fixes align ID handling, test ordered retries and clear stale targets. The third reviewer cleared all substantive findings. Tasks without a URL now render as plain text. Live host integration remains downstream.

Final verification ran 12 focused Work Station tests with the Firestore emulator, TypeScript, complexity and the production Next.js fixture at all three widths. The initial link assertion also selected the thread heading. It now checks the task inside the message.

```morpheus-review
{
  "version": 2,
  "base": "2c85a514ab77cc2137387bb67ceffd391b975440",
  "reviewed": "23c81dafdf39d3da21102843f899b19e6ab3b2ce",
  "covered": "4e439a9fe8d8e387b7003b550accd7406d129f03",
  "authorSession": "01a28007-58b0-7013-b87a-ecb66d0fe52e",
  "reviewerSession": "01a2804c-f2d6-71f3-a807-fc15fb4224e3",
  "risk": "high",
  "elapsedMinutes": 1.6054666666666666,
  "timing": {
    "source": "clock",
    "durationMs": 96328,
    "evidence": "Factory 97763819-9d5f-413a-bb7e-d639d8853b35 start to observed result on 2026-12-16 at 19:22:32.452 UTC"
  },
  "outcome": "complete",
  "summary": "Review found incompatible legacy IDs, missing queue recovery coverage and stale reply targets. The fixes align ID handling, test ordered retries and clear stale targets. The third reviewer cleared all substantive findings. Tasks without a URL now render as plain text. Live host integration remains downstream.",
  "contextRead": [
    "AGENTS.md",
    "CLAUDE.md",
    ".agent/context-core.md",
    ".github/agent-review-prompt.md",
    ".agent/decisions.md",
    "architecture.md",
    "docs/runbooks/pm-workflow.md",
    "docs/runbooks/hq-product-design.md",
    "docs/runbooks/test-quality.md",
    "hq/product/roadmap/MO-26-12-16-11.11.18-share-work-station.md",
    "hq/product/roadmap/MO-26-12-16-09.51.23-publish-work-station-events.md",
    ".agent/worklog/2026-12-16-share-work-station.md",
    "work-station/README.md",
    "docs/runbooks/context-freshness.md",
    "docs/runbooks/independent-review.md"
  ],
  "findings": [
    {
      "id": "WS-1",
      "severity": "substantive",
      "description": "Older valid roadmap IDs could stall the PM outbox and every later queued event.",
      "paths": [
        "work-station/web/lib/agent-inbox/work.ts",
        "tests/work-station-client.test.ts"
      ],
      "disposition": "fixed",
      "response": "Match the roadmap ID expression and cover older IDs followed by a current event."
    },
    {
      "id": "WS-2",
      "severity": "substantive",
      "description": "Automatic delivery had no regression test for cursor recovery after a queue failure.",
      "paths": [
        "work-station/ops/agents.mjs",
        "tests/work-station-client.test.ts"
      ],
      "disposition": "fixed",
      "response": "Exercise paginated delivery, filtering and failure recovery with synthetic RPC and queue fixtures."
    },
    {
      "turn": 2,
      "id": "WS-3",
      "severity": "substantive",
      "description": "Reply target persisted when another conversation opened.",
      "paths": [
        "work-station/web/app/hq/team/agents/AgentInbox.tsx",
        "tests/work-station-ui.test.tsx"
      ],
      "disposition": "fixed",
      "response": "Clear incompatible targets and filter stale conversations while loading. Verify the actual submitted context ID."
    },
    {
      "turn": 3,
      "id": "WS-4",
      "severity": "minor",
      "description": "A task with no worklog URL looked clickable.",
      "paths": [
        "work-station/web/app/hq/team/agents/AgentInbox.tsx",
        "tests/work-station-ui.test.tsx"
      ],
      "disposition": "fixed",
      "response": "Render plain text for a missing worklog and assert there is no anchor."
    }
  ],
  "followUps": [
    {
      "reviewerSession": "01a28052-41e2-7352-995e-c2e1d761d93e",
      "commit": "72b3703a29e48c5945b106855906fcd5e0911dae",
      "outcome": "blocked",
      "summary": "Cleared WS-1 and WS-2 and inspected the expanded evidence. Switching conversations could send a reply to the prior thread.",
      "blockedOn": [
        "WS-3"
      ],
      "handoff": {
        "reason": "The finished fresh Factory reviewer cannot resume on the primary implementation route.",
        "findings": [
          "WS-1",
          "WS-2"
        ]
      },
      "timing": {
        "source": "clock",
        "durationMs": 98669,
        "evidence": "Factory e3804372-310a-482c-8cf2-572dc1f39256 start to observed result 2026-12-16T19:28:22.715Z"
      },
      "elapsedMinutes": 1.6444833333333333
    },
    {
      "reviewerSession": "01a28054-e344-7d22-8013-15f5a8479b4a",
      "commit": "50d9800312b91fa3d3e0c87e3079e3164affba35",
      "outcome": "cleared",
      "summary": "All prior findings resolved. Verified submitted reply context and 18 captures. Minor task link styling remained.",
      "handoff": {
        "reason": "Completed fresh Factory sessions are separate from the resumable implementation route.",
        "findings": [
          "WS-1",
          "WS-2",
          "WS-3"
        ]
      },
      "timing": {
        "source": "clock",
        "durationMs": 93624,
        "evidence": "Factory d22af674-0336-47f0-8750-443dd0533a98 2026-12-16T19:29:36.422Z to 2026-12-16T19:31:10.046Z"
      },
      "elapsedMinutes": 1.5604
    },
    {
      "reviewerSession": "01a28057-aa0e-7910-b7f2-e5f394788583",
      "commit": "4e439a9fe8d8e387b7003b550accd7406d129f03",
      "outcome": "cleared",
      "scopeReason": "Review the late WS-4 plain-text task presentation fix and its regression assertion after the third turn.",
      "summary": "Confirmed plain-text task identifiers without links, the regression assertion and all 18 final captures.",
      "handoff": {
        "reason": "Completed fresh Factory sessions cannot resume on the primary implementation route.",
        "findings": [
          "WS-1",
          "WS-2",
          "WS-3",
          "WS-4"
        ]
      },
      "timing": {
        "source": "clock",
        "durationMs": 75036,
        "evidence": "Factory 6634fede-659a-4544-aa3c-4104f8eec5d6 2026-12-16T19:32:38.388Z to 2026-12-16T19:33:53.424Z"
      },
      "elapsedMinutes": 1.2506
    }
  ]
}
```
