---
name: sentry-bug-triage
description: Investigate bugs and performance regressions in Morpheus-managed apps with Sentry, and capture important handled iOS errors as nonfatal events. Use when diagnosing or fixing an app bug or performance issue.
---

# Sentry bug and performance triage

Identify the deployable app or service, Sentry project, environment, release, and time window.
For a bug, check relevant Sentry issues and events through the connected MCP; compare stack,
frequency, and affected releases with the reproduction and source. For a performance issue,
inspect Sentry traces and spans, latency distribution, and affected releases before settling on
a bottleneck. Sampling limits what a negative search proves. Treat telemetry as evidence, not
proof of cause.

Use the installed Sentry agent plugin's `sentry-debug-issue` and `sentry-instrument` skills
when they fit. The vendor plugin belongs in each agent installation; this Morpheus skill supplies
the shared trigger and policy. Follow current Sentry platform docs and tailor SDK initialization,
signals, release and symbol or source-map uploads, sampling, and privacy to the actual codebase.
Do not copy another app's DSN or enable broad capture by default.

If the Sentry MCP is missing, disconnected, or cannot access the relevant organization, tell the
human promptly and prompt them to connect or grant it. Continue with available evidence and say
explicitly that Sentry was not checked. Do not substitute an unrelated project's events.

Verify that the app or service initializes its Sentry SDK for the relevant build. If it does not,
notify the human and prompt them to set it up; absence of events does not mean absence of failure.
For iOS, check crash, hang, performance, release, and dSYM evidence in the affected distribution.

When a bug investigation reveals an important handled error in an iOS app, add a nonfatal Sentry
capture at the point where the app handles it. Prefer the app's existing reporting wrapper. Include
the operation and a stable error category plus safe diagnostic context (such as stage and release).
Keep direct identifiers, health information, private media, credentials, raw requests, AI inputs
and outputs, and free text out of events and spans. Follow the project's policy for pseudonymous
IDs. Avoid duplicate reporting of the same failure and routine expected conditions.
Keep the app's error handling and user-facing behavior intact unless the bug fix requires a change.
Add a focused test for the reporting boundary when practical, then verify an event reaches the
intended Sentry project in a safe test environment. If integration or access prevents that check,
state the exact verification gap.
