# Production web QA context

Deploy the server changes first. Keep existing routes on `parseWebQaBatch`
and the 3 MiB limit until their storage supports context. Enable the new panel
with `captureEvidence: "v2"` in `mountWebQa`. Boolean true still uses the
original contract. Finish outstanding retries before switching versions because
the browser keeps separate per-account tab storage for v2.

The mounted, visible panel samples once a second. It keeps the latest five
seconds in memory and clears history on hide, page exit or unmount. A pin
copies that window and the current state before the editor opens. An unfinished
frame includes a reason. Under storage pressure the panel can discard images
from editable history while keeping frame state. Pending submissions stay fixed.
Large pages get a synchronous compact pass with approximate offscreen spacing.
A render retry uses the original frozen viewport. Both passes reuse the same
private-area masking and modern-screenshot renderer.

Mark sensitive regions, closed shadow hosts and sensitive media with
`data-qa-private` before mounting. Use `data-qa-component` for a public component
name. Optional `contextHooks.state` and `contextHooks.configuration` return
flat objects with up to 16 public counters, flags or short enum tokens. Only
return explicitly reviewed values. Never pass user content, identities, URLs,
credentials, raw logs or the entire app store. Unmount on sign-out.

## Darwin writer and Mac client

Authenticate and authorize the account. Enforce `WEB_QA_V2_MAX_BODY_BYTES`
(14 MiB) while streaming the v2 request, then call `parseWebQaBatchV2` from
`morpheus-kit/qa/web/schema`. Normalize sensitive route segments in both
`path` and `context.screen`. Validate app-specific fields against a public
allowlist. Decode and verify images before serving them. Keep context and
image bytes in private per-pin storage outside the batch document, with the
same access and deletion policy as evidence. Deduplicate by account and batch
ID and return the existing receipt on retry. The host owns this integration.

Mac clients send the same comment envelope with an optional `context` object.
Use schemaVersion 1, a stable UUID id, ISO capturedAt, screen token, sections
and frames. Send target, configuration, state, timeline, diagnostics, device
and screenshot sections. Each has a status (captured, partial, unavailable,
unsupported, disabled or notApplicable), optional data up to 2048 serialized
characters and an optional short reason. Send at most five chronological
frames within the preceding 5000 ms. Each has ISO capturedAt, state and either
raw JPEG base64 (100,000 characters maximum, long edge up to 1024 pixels)
or a reason. Keep the pin screenshot in evidence. Validate representative
native payloads against `WebQaContext` before enabling submissions.
