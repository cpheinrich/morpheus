---
date: 2026-12-12
roadmap: MO-26-12-12-01.42.15
tags: [engineering, ios, qa]
---

Chris selected Hairline. The existing QA windows now display a centered 164 × 12-point
capsule with an 80-point line and a compact glass tray with individual glass controls.
The app host requests hidden persistent overlays for eligible signed-in accounts.
The centered launcher remains tappable along its visible edge. Existing keyboard,
placement, modal and access handling stays with the overlay controller.

On iOS 27.2 the hosted probe supplies synthetic content and an inert Live transport
to capture light and dark appearances, assess label contrast and exercise placement,
Live status, mute, exit, tab navigation, keyboard avoidance and denied access.
The earlier offscreen contrast probe sampled opaque private pill colors. ImageRenderer
cannot resolve native Liquid Glass, so appearance evidence comes from an actual
hosted app window.
