---
roadmap: MO-26-12-24-17.25.47
---

# Local Google Secret Manager provider

The pointer opts into gcloud and selects one trust group. Offline status and list show metadata.
Access checks, text and temporary file injection, creation and rotation use explicit targets.
Existing Git companion projects retain their prior workflow. No CI or remote worker change.

Focused credential tests cover both providers, denied access, malformed input, binary data,
child status, cleanup and redirected writes. Typecheck and compilation passed. A local stub
served synthetic data to the installed gcloud CLI. The initial write stub omitted Google's
checksum acknowledgement and the CLI correctly rejected it. With that acknowledgement the
read, injection and rotation passed. The fixture uses no production values.
