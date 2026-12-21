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

## Independent review

The independent reviewer verified all eight blob pairs and confirmed that both compiled project templates render the reboot rule exactly once. The review cleared without findings or disagreement. No fixes or second turn were needed. Host deployment and the external dispatcher were outside this review.

```morpheus-review
{
  "version": 2,
  "base": "c31bc88074f4b66cdfca9dec73c6fb6808f1fcd9",
  "reviewed": "0cbe91001407958823068a2831dd90029b6e4cd4",
  "covered": "0cbe91001407958823068a2831dd90029b6e4cd4",
  "authorSession": "01a295b9-a378-7061-a7e8-61d24812ff1a",
  "reviewerSession": "/root/mac_reboot_review",
  "risk": "normal",
  "elapsedMinutes": 2.1333333333333333,
  "timing": {
    "source": "clock",
    "durationMs": 128000,
    "evidence": "Controller clock immediately before invoking /root/mac_reboot_review at 2026-12-21T02:19:12Z and on receipt of its initial result at 2026-12-21T02:21:20Z."
  },
  "outcome": "complete",
  "summary": "The independent reviewer verified all eight blob pairs and confirmed that both compiled project templates render the reboot rule exactly once. The review cleared without findings or disagreement. No fixes or second turn were needed. Host deployment and the external dispatcher were outside this review.",
  "contextRead": [
    "AGENTS.md",
    "hq/product/roadmap/MO-26-12-20-18.11.03-protect-shared-mac-hosts.md",
    "architecture.md",
    ".agent/worklog/2026-12-20-protect-shared-mac-hosts.md",
    "docs/runbooks/independent-review.md",
    "docs/runbooks/test-quality.md"
  ],
  "findings": []
}
```
