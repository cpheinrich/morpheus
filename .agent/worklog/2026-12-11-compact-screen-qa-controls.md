---
date: 2026-12-11
roadmap: MO-26-12-11-17.38.02
tags: [engineering, ios, qa]
---

The tester asked for the bottom controls to be about a fifth shorter and for a wider
rounded rectangular launcher inset from the right edge. The launcher has a 40 × 22-point
visible surface in a 52 × 44-point control frame. Its trailing control inset is 20 points.
Manual toolbar pills are 22 points tall, with the taller two-line Live capsule at
27 points. All visible surfaces keep their touch routing and the app tab row stays fixed.

Focused native layout and light/dark appearance tests run on iOS 27.2. The hosted iPhone
17e fixture taps the painted launcher edge, switches tabs in QA, opens a host keyboard,
and exits back to the launcher. Evo will verify the exact patch tag on a wired iPhone.
