# `src/cd-v3`

Shared, side-effect-free CD V3 decisions exported as `morpheus-kit/cd-v3`. Consumers pin exact
commits, so the signed bytes in `signing.ts` are a wire contract: changing them breaks issued
signatures. Keep provider calls, persistence and dispatch with the host. This is not V2 (`src/cd`).
Guide: [`docs/cd-v3-runtime.md`](../../docs/cd-v3-runtime.md).
