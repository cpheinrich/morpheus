---
roadmap: MO-26-12-31-00.00.04
tags: [engineering]
---

# Fade the idle Screen QA launcher

Full-screen hosts can hide their own controls with an animation, but a separate
launcher window previously vanished at once. Use UIKit's existing opacity animation
and disable hit testing and accessibility immediately. A reveal during the animation
restores alpha so the old completion cannot hide the launcher. Keep the default
immediate and respect Reduce Motion. No new dependencies.

The graph bootstrap found an incompatible running generation. Inspected the
pinned host, gesture coordinator and layout tests directly. Checked typecheck,
compile, pm index and complexity. Focused the simulator run on ScreenQAHostLayoutTests
for overlay visibility, touch routing and presentation geometry.

The package runner has no connected scene. The initial scene requirement failed,
so used a standalone window for the transition test. The focused Swift Testing
run passed on iPhone 17 Pro (26.5), with the two existing scene-only tests skipped.
