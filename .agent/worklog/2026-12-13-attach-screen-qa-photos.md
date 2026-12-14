---
date: 2026-12-13
roadmap: MO-26-12-13-18.53.54
tags: [engineering, ios, qa]
---

The system photo picker is opt-in through the host sender. Comment and batch fields keep up to
three protected context JPEGs apiece. The primary screenshot keeps its existing storage.
Batch photos go with the first report once. Stable IDs travel unchanged across send retries.

Initial review found that local file errors could freeze a report before its first transport call
and that a cancelled multi-selection could replay on return. The sender now checks files before
persisting a handoff or a report send marker. The picker clears its selection when it disappears.
