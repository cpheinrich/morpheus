---
date: 2026-12-30
roadmap: MO-26-12-30-02.24.56
tags: [engineering]
summary: "Add opt-in private guidance to the local Context server."
---

The optional owner binding selects canonical local clones. Personal records never enter
the project index. The kit provides the model, editor, Firestore transactions and private
curation commands. Feedback references a result shown in this process. No collaborator
access or automatic preference from usage alone.

Focused verification covers migration, owner edits, stale and repeated updates, undo,
growth limits, feedback receipt binding, privacy and the existing Context MCP. 28 tests
passed, along with typecheck, lint, compile, PM index and complexity. The first editor
port exceeded the complexity limit. Split the card, filter, review and undo logic.
A loaded-host run exposed the fixed polling window for the final index publication.
Wait for the actual outstanding build before assertion and cleanup. The existing
unbound MCP tests explicitly isolate the local owner setting. Synthetic editor captures
cover desktop and phone in both themes outside any consumer authentication shell.

## Independent review

Independent review found four substantive defects in destination selection, enrollment discovery, undo and ownership. The author addressed all four, including the affected editor states and aligned request size handling with the consumer. The reviewer cleared the implementation and set a test condition. A mutation check proved that the corrected test detects the missing guard.

32 focused tests, lint, compilation and typecheck passed. Complexity passed with one advisory for the transaction that commits checkpoints and retains undo alongside each revision. Keeping these writes atomic avoids a second site for coordinating the same state.

```morpheus-review
{
  "version": 2,
  "base": "9d8c9db1878a4dfea31675a152b63c2aaf70de43",
  "reviewed": "bf6e311f019bfefa06808c456b7246dee408111b",
  "covered": "2dbe2919183b7c06af2a987fc9e2fac858d2bc6b",
  "authorSession": "01a2baca-8db1-75b0-a395-91f5d6162b58",
  "reviewerSession": "/root/kit_review",
  "risk": "high",
  "elapsedMinutes": 1.7833333333333334,
  "timing": {
    "source": "clock",
    "durationMs": 107000,
    "evidence": "Parent UTC clock before /root/kit_review invocation at 2026-12-30T10:35:09Z through reviewer UTC completion reading 2026-12-30T10:36:56Z."
  },
  "outcome": "complete",
  "summary": "Independent review found four substantive defects in destination selection, enrollment discovery, undo and ownership. The author addressed all four, including the affected editor states and aligned request size handling with the consumer. The reviewer cleared the implementation and set a test condition. A mutation check proved that the corrected test detects the missing guard.",
  "contextRead": [
    "AGENTS.md",
    ".agent/context-core.md",
    ".agent/decisions.md",
    ".agent/worklog/2026-12-30-private-twin-guidance.md",
    "hq/product/roadmap/MO-26-12-30-02.24.56-private-twin-guidance.md",
    "architecture.md",
    ".agent/worklog/2026-11-08-expose-context-mcp.md",
    ".agent/worklog/2026-11-10-orient-reviewers-context.md",
    "docs/runbooks/digital-twin.md",
    "docs/runbooks/context-search.md",
    "docs/runbooks/independent-review.md",
    "docs/runbooks/test-quality.md",
    "docs/runbooks/hq-product-design.md"
  ],
  "findings": [
    {
      "id": "TWIN-1",
      "description": "A prepared batch could cross Firebase destinations or follow an emulator override.",
      "response": "Reject emulator configuration before constructing Firestore and compare the prepared project ID before apply.",
      "paths": [
        "src/twin/curator.ts"
      ],
      "severity": "substantive",
      "disposition": "fixed"
    },
    {
      "id": "TWIN-2",
      "description": "A quiet run erased undo before another save.",
      "response": "Carry forward reversible IDs only for the same revision. Test both undo and intervening saves.",
      "paths": [
        "src/twin/store.ts",
        "src/twin/editor.tsx"
      ],
      "severity": "substantive",
      "disposition": "fixed"
    },
    {
      "id": "TWIN-3",
      "description": "Unenrolled checkouts saw tools and an invitation to use them.",
      "response": "Gate registration and the hint by local clone or registered worktree, and recheck before serving data.",
      "paths": [
        "src/twin/mcp.ts",
        "src/context-search/mcp.ts"
      ],
      "severity": "substantive",
      "disposition": "fixed"
    },
    {
      "id": "TWIN-4",
      "description": "An unchanged explicit owner save left automatic management enabled.",
      "response": "Explicitly mark the saved row as owner managed and verify its sibling retains agent management in the consumer.",
      "paths": [
        "src/twin/editor.tsx",
        "src/twin/store.ts"
      ],
      "severity": "substantive",
      "disposition": "fixed"
    },
    {
      "id": "TWIN-5",
      "description": "The destination test could pass with a malformed batch even if the guard was removed.",
      "response": "Completed the fixture and checked its parsed value.",
      "paths": [
        "tests/twin-curator.test.ts"
      ],
      "condition": {
        "paths": [
          "tests/twin-curator.test.ts"
        ],
        "evidence": "Add missed, reviewed, questions and changes. Check real schema acceptance. Remove only the comparison and observe the database spy fail, restore and run focused tests."
      },
      "conditionMet": "batchSchema.parse returned the fixture. Without the project comparison the database spy observed one call and failed at line 66. Restored production file verified by git diff --exit-code. All nine focused tests passed.",
      "severity": "substantive",
      "disposition": "fixed"
    }
  ],
  "followUps": [
    {
      "reviewerSession": "/root/kit_review",
      "commit": "535ea5a08c8e2fde6180076c4136693db31295de",
      "outcome": "cleared",
      "elapsedMinutes": 0.9833333333333333,
      "timing": {
        "source": "clock",
        "durationMs": 59000,
        "evidence": "Parent UTC clock before /root/kit_review invocation at 2026-12-30T10:38:46Z through reviewer UTC completion reading 2026-12-30T10:39:45Z."
      },
      "summary": "TWIN-1 through TWIN-4 cleared. TWIN-5 condition limited to the test fixture, schema acceptance, targeted mutation and focused tests."
    }
  ]
}
```

