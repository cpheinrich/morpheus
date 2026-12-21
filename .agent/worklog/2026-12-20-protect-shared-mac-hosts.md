---
roadmap: MO-26-12-20-18.11.03
tags: [engineering, devops]
---

An unattended restart exposed a dependency on the host's own remote access.
Added a recovery rule to Morpheus and the scaffold. Existing repositories keep their
instructions. The host setup template covers new machines, and existing machines
need the rule in their parent instructions. A focused scaffold test checks the rule.
The separate VM dispatcher owns local load admission so the shared workflow and
release controller stay unchanged.
