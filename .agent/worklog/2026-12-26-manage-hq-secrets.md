---
roadmap: MO-26-12-26-12.41.34
tags: [engineering, devops]
---

# Single-owner HQ secrets

Added an optional shared catalog, server handler and React editor. Agent commands
use the signed-in operator's Google identity. Catalog revision checks and pinned
versions keep partially staged fields out of commands. Private enrollments are
shared by linked worktrees. Existing Git and static Google pointers still work.

Used synthetic browser inputs through the compiled handler against a separate
Google test catalog and invoked the CLI in a disposable Git checkout. Verified
exact text and file bytes, file mode, cleanup, project filtering, rotation, deletion
and restoration. This test used a local host adapter. Deployed authentication
and private migration belong to the consuming host. The initial complexity check
flagged the editor. Split form, fields, rows and catalog operations before review.
