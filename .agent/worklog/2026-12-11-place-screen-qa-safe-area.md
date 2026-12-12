---
date: 2026-12-11
roadmap: MO-26-12-11-16.59.48
tags: [engineering, ios, qa]
---

Screen QA's idle launcher and active toolbar now share the window's bottom band. The launcher
occupies the right corner. The toolbar gives each control its own padded surface and replaces
the launcher while QA is active. Placement captures taps without dimming the app.
The shared package removes the old tab anchor and keeps the public modifier as a no-op for
consumers on the old integration. A docked keyboard lifts the overlay clear of a typical
keyboard accessory row, and compact windows can wrap controls.

The iPhone 17 Pro package suite recorded 100 passes and two skips for tests that need an
app scene. The focused layout and appearance tests were repeated after adjusting the control
spacing. A separate app-hosted fixture exercised actual taps and frames on the simulator with
eligible and denied accounts, a sheet, and a keyboard. The fixture uses synthetic data.

Type checking, the 25 focused manifest and pin tests, compile, roadmap index and the
changed-function complexity check passed. Evo owns the release adoption and physical proof.

The first review caught unreachable upper pixels on the painted controls and a collision with
tab hit targets on short insets. The overlay now trims only the transparent upper margin.
A layout with no usable bottom strip, or a toolbar that wraps, floats higher to keep the
bottom app actions reachable. The focused hosted regression taps the visible top of the
launcher on an iPhone 17e and exercises the idle and active tab route on an iPhone SE.
