---
date: 2026-12-09
roadmap: MO-26-12-09-08.50.15
tags: [engineering, ios, qa]
---

The user confirmed one round button to the left of the tabs and a compact bar directly above
that row while QA is active. The shared package extends the existing overlay windows with an
anchor from the host's bottom navigation. It removes the Move button, position persistence,
and the old access prompt. App UI stays available through the existing touch routing.

Factory run `7da548bc-8e9b-474e-84d7-65cf54020756` returned the verified private patch using
Codex Standard on MacBook Pro slot 2. The worker verified package and host scene behavior in
an iPhone 17e simulator, including keyboard, sheets, a camera fixture, and accessibility size.
The controller integrated the previously merged manual Batch ID, then reduced the visible
bar from 52 to 42 points with the 44-point action hit areas intact. The 46-point toolbar
layout stops 6 points above the app's row. Native tests and visual proof cover the integrated
candidate before review.

Evo's downstream change owns the single signed iPhone safe-area check using an offline QA
fixture. The rollout starts with Evo, then applies to the other current package consumers.
