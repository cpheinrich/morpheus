---
name: sentry-bug-triage
description: Investigate bugs in Morpheus-managed apps with Sentry error reports, and capture important handled errors as nonfatal events in iOS apps. Use when diagnosing or fixing an app bug.
---

# Sentry bug triage

When investigating an app bug, identify its project, environment, release and approximate time.
Check the relevant Sentry issues and events through the connected Sentry MCP before settling on a
cause. Compare the event stack, frequency and affected releases with the reproduction and source.
Treat a matching event as evidence, not proof of the cause; report when no relevant event was found.

If the Sentry MCP is not connected or cannot access the relevant organization, tell the human
promptly and ask them to connect or grant it. Continue with available evidence, and say explicitly
that Sentry was not checked. Do not substitute an unrelated project's events.

For iOS apps, verify that the app actually initializes the Sentry SDK for the relevant build. If
it does not, notify the human and prompt them to set it up; do not imply that absence of events
means absence of failures.

When a bug investigation reveals an important handled error in an iOS app, add a nonfatal Sentry
capture at the point where the app handles it. Prefer the app's existing reporting wrapper. Include
the operation and a stable error category plus safe diagnostic context (such as stage and release).
Keep user identifiers, health information, private media, credentials and raw request bodies out
of the event. Avoid duplicate reporting of the same failure and routine expected conditions.
Keep the app's error handling and user-facing behavior intact unless the bug fix requires a change.
Add a focused test for the reporting boundary when practical, then verify an event reaches the
intended Sentry project in a safe test environment. If integration or access prevents that check,
state the exact verification gap.
