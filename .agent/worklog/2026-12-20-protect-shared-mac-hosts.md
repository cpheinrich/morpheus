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

## CI correction and rollout

Full CI caught two startup instruction budget failures at 20,429 and 16,431 bytes.
Condensed three shared conventions without changing the limits or the reboot rule.
All 111 focused tests passed, including the agent instruction suite. Type checking,
compilation, complexity and PM index checks passed again.

The external dispatcher change merged separately. Its selected host published fresh
inventory after an idle restart. The installed selection function allowed one VM
at high load and both slots under a simulated low load. No Mac was rebooted.

## Independent review

The independent reviewer verified all eight blob pairs and confirmed that both compiled project templates render the reboot rule exactly once. The review cleared without findings or disagreement. The first turn required no fixes. Host deployment and the external dispatcher were outside this review.

The same reviewer cleared the CI correction without findings. They verified the three conventions retained their meaning, the reboot text was unchanged and both startup budgets passed at 19,916 and 15,916 bytes. They checked the generated output and source map and confirmed all 111 focused tests passed.

```morpheus-review
{
  "version": 2,
  "base": "c31bc88074f4b66cdfca9dec73c6fb6808f1fcd9",
  "reviewed": "0cbe91001407958823068a2831dd90029b6e4cd4",
  "covered": "4d0a7aef09cf1fd2f038e1f297a0c5f495cd1b49",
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
  "summary": "The independent reviewer verified all eight blob pairs and confirmed that both compiled project templates render the reboot rule exactly once. The review cleared without findings or disagreement. The first turn required no fixes. Host deployment and the external dispatcher were outside this review.",
  "contextRead": [
    "AGENTS.md",
    "hq/product/roadmap/MO-26-12-20-18.11.03-protect-shared-mac-hosts.md",
    "architecture.md",
    ".agent/worklog/2026-12-20-protect-shared-mac-hosts.md",
    "docs/runbooks/independent-review.md",
    "docs/runbooks/test-quality.md"
  ],
  "findings": [],
  "followUps": [
    {
      "reviewerSession": "/root/mac_reboot_review",
      "commit": "4d0a7aef09cf1fd2f038e1f297a0c5f495cd1b49",
      "outcome": "cleared",
      "elapsedMinutes": 1.05,
      "timing": {
        "source": "clock",
        "durationMs": 63000,
        "evidence": "Controller clock before invoking /root/mac_reboot_review for the follow-up at 2026-12-21T02:30:03Z. Reviewer reported completion at 2026-12-21T02:31:06Z."
      },
      "scopeReason": "Late CI correction for the two startup byte limits. Adding the reboot rule required condensing existing guidance to fit the unchanged budgets.",
      "summary": "The same reviewer cleared the CI correction without findings. They verified the three conventions retained their meaning, the reboot text was unchanged and both startup budgets passed at 19,916 and 15,916 bytes. They checked the generated output and source map and confirmed all 111 focused tests passed."
    }
  ]
}
```
