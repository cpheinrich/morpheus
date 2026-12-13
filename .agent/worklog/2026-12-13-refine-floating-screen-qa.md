---
date: 2026-12-13
roadmap: MO-26-12-13-00.22.58
tags: [engineering, ios, qa]
---

Remove the shared glass backing while keeping the individual controls in the
existing layout. Widen Exit's glass surface inside its current touch target and
use the word Exit. The existing placement touch surface uses a 10% adaptive tint
while armed. The saved image is captured from the app window.

Chris also removed the transient post-editor tip. Drop its view, published state,
and timer. The editor's existing draft cleanup still runs on dismissal, and
the + button remains available after saving.

The package appearance regression compares the same background in resting and
armed states in light and dark appearances. The hosted iPhone simulator fixture
exercises the rendered controls, navigation, keyboard, Live and placement states,
and saving a synthetic comment before starting the next one.
