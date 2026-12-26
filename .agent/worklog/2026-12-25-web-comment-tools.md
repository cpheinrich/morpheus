---
date: 2026-12-25
roadmap: MO-26-12-25-20.57.40
tags: [engineering]
---

# Embedded comments

Support selected JPEG photos and optional dictation in the shared panel, clean up failed mounts and document bundling launch code with its host. Closes #902.

Clean WebKit and Chromium sessions could open the original panel. A failed on-demand script request left the old launcher in its generic error state. No browser console was available for the original report. Keep the module with the launcher and isolate optional tools. A user-selected photo is separate from automatic evidence.

Passed compile, typecheck, 100 focused tests and ten production fixture tests on Chromium and WebKit. Screenshots in /tmp/mq-snaps. Initial source test mistook the SVG namespace for a site address. Exempted only the SVG namespace.
