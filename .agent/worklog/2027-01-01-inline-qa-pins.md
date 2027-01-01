---
date: 2027-01-01
roadmap: MO-27-01-01-00.16.52
tags: [engineering, web]
---

Moved editing and scope into the active card in production and local previews. Batch notes stay below the list. New submissions decline both deployment options even for restored drafts. Already submitted batches retain their original retry identity and receipt details.

Recreating the editor would drop focus on capture completion. Reuse the active row and refresh its metadata instead. Tests exposed a detached row on re-entry after saving. The active row now comes from the live list.

Checked typecheck, compile, pm index, complexity and the seven web QA unit suites (153 tests). Reviewed four-pin screenshots at 1440, 1024 and 390. Chromium and WebKit passed all six new placement cases.
