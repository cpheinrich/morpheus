# Shared Swift packages

Morpheus publishes native code that several apps share as Swift package products. SwiftPM reads a
dependency's manifest only from the repository root, so the root `Package.swift` declares every
product, and all products share this repository's SemVer release tags.
[SwiftPM package model](https://docs.swift.org/latest/documentation/packagemanagerdocs/introducingpackages/)

| Product | Source | Tests |
|---|---|---|
| [`MorpheusSubscriptions`](#subscription-status) | `packages/swift/Subscriptions/Sources/MorpheusSubscriptions` | `packages/swift/Subscriptions/Tests/MorpheusSubscriptionsTests` |
| `MorpheusQAEvidence` | `packages/swift/ScreenQA/Sources/MorpheusQAEvidence` | `packages/swift/ScreenQA/Tests/MorpheusQAEvidenceTests` |
| `MorpheusScreenQA` | `packages/swift/ScreenQA/Sources/MorpheusScreenQA` | `packages/swift/ScreenQA/Tests/MorpheusScreenQATests` |

## Package boundary

- **Opt-in products.** Each product has its own source and tests under `packages/swift/<Feature>/`.
  Apps select the products they link. The deployment minimum, Swift tools version, and release
  tags apply to the whole manifest.
- **Apple frameworks only.** The manifest declares no package dependencies, so a Morpheus pin
  never adds third-party code to a consumer's `Package.resolved`. A dependency would be an
  architecture decision, recorded before it lands, and CI would then require a committed
  `Package.resolved` beside the manifest.
- **One toolchain contract.** Swift tools 6.2, Swift 5 language mode, iOS 18 and macOS 14 minimums, and the same
  `swiftSettings` for every target: main-actor default isolation and the upcoming features listed
  in the manifest.
- **Generic code only.** Package source, tests and fixtures carry no app identifiers, private
  data or credentials; app-specific configuration stays in the app.

## Native HQ consumers

The minimums apply to the package. Check platform support per product.
`MorpheusSubscriptions` and `MorpheusQAEvidence` build on macOS and iOS.
Run `swift build --target MorpheusQAEvidence` to check the portable collector.
Use `QAHistory` for a single foreground QA session. Start with the authenticated UID,
feed authorized window images and bounded state at one-second intervals, and reset
on logout, suspension or exit. Freeze the preceding five seconds with `pin`.
The iOS host enables this when `ScreenQAConfiguration.finalize` is configured.
The callback receives the ordered report IDs and optional pin contexts after report
uploads. Upload private evidence and commit the submission marker idempotently before
returning. Throw to retain the draft for retry. Keep authorization checks in the host.
 `MorpheusScreenQA` uses
UIKit and stays iOS-only. On a Mac run `swift build --target MorpheusSubscriptions`
from the repository root. Test the full package on an iOS simulator.
For new cross-platform products, check both destinations and add the Mac
target to this list. Keep iOS-only dependencies out of Mac targets.

Follow the [HQ placement convention](../architecture.md#native-and-delegated-hqs).
Compare real host use cases before extracting a shared view. Account policy,
provider SDKs, project menus and deployment belong in the consuming apps.

## Extracting a product from an app

1. Read the existing app implementation and its tests. Identify the behavior another app can use
   and the app settings, services, and data it needs. Use the existing
   `morpheus-swift-packages` skill to route shared changes to Morpheus.
2. Move the reusable behavior and its regression tests into
   `packages/swift/<Feature>/Sources/Morpheus<Feature>/` and
   `packages/swift/<Feature>/Tests/Morpheus<Feature>Tests/`. In the root [`Package.swift`](../Package.swift),
   register a library product and its source and test targets with the shared `swiftSettings`.
   Use Screen QA as the example. Keep the public API small and expose configuration or callbacks
   where apps have different requirements.
3. Keep SDK setup, app identity, credentials, and environment selection in the host app.
   `ScreenQAConfiguration.send` shows the pattern. The package handles the comment flow and calls
   the uploader supplied by each app. For a subscription feature, shared code could use StoreKit
   and call an app-supplied backend sync function. The app would supply its product IDs and Firebase
   setup, and the backend would verify purchases and own the entitlement records. For auth, shared
   code could manage sign-in state while each app supplies the sign-in operations backed by its
   configured Firebase Auth client. If a product needs a direct SDK dependency, record the
   architecture decision, commit the root `Package.resolved`, and check existing consumers'
   resolution and iOS requirements.
4. Test the package with synthetic inputs and stubbed service calls. Cover the app's real service
   integration in its own tests, using Firebase emulators for Auth, Firestore, and rules where
   applicable. Check that [native CI](#continuous-integration) runs the new product's tests and the
   existing suites. After the shared release, [adopt it explicitly](#consuming-and-changing-a-package)
   in the originating app, remove the duplicated implementation, and rerun the app's affected flow.

## Schemes and adding a product

Use the **Morpheus-Package** scheme to test all products, including in the private
validation caller for revisions with this manifest. Older single-product revisions
use `MorpheusScreenQA`. Individual product schemes are useful for build checks.
The package name is display-only for remote consumers, which identify the
dependency by its URL (`morpheus`). The existing Screen QA library name is unchanged.

When adding another product, update `tests/swift-packages.test.ts` and
`tests/workflows.test.ts` alongside the manifest and CI caller.

Verify the scheme with `xcodebuild -list` from the repository root. On the first multi-product run,
open the exported `Results/tests.json` and confirm that each product's suite actually executed.
The total test count can be green while one product is missing from the selected scheme.

## Continuous integration

`.github/workflows/swift-packages.yml` calls the reusable `ios-ci.yml` with `swift-package: true`
and the repository root as its working directory. The package uses the same Xcode selection,
simulator ownership, locked build-for-testing/test-without-building split, retries and evidence
as an app; xcodebuild opens the manifest instead of a project. It runs Xcode 27.2 on an
iOS 26.5 simulator, on runners carrying the `xcode-27.2` label, and needs no secrets.

The direct Mac lane runs once the repository is private and enrolled on the Mac pool. It covers
pushes to `main` and same-repository pull requests that affect the package or native workflow.
While Morpheus is public, the Mac pool enrolls only the private validation repository for this
lane. A maintainer starts its thin workflow against an exact reviewed Morpheus commit. The
private caller pins this reusable workflow and passes the public repository and source SHA to it,
then the maintainer records the result on the corresponding Morpheus pull request. The Mac
registers its one-job runner in the private caller's repository using its existing on-host login.
Public forks have no route to that runner through their workflow definitions.

### Reading a package run's test result

Xcode prints separate summaries for XCTest and Swift Testing. The step “Report Swift package test
count” reads the combined `Results/summary.json`, writes the executed, failed and skipped counts
to the job summary, and fails the job when no test ran. Record that count and the artifact's
`tested-sha.txt` when validating a release.

The appearance tests attach light and dark Review and Exit glyphs to the result bundle.
The offscreen render checks the text against a known background. Capture the appearance of
native Liquid Glass from an app-hosted iOS test, where it can sample the actual background.
To export the test attachments locally:

```sh
qa_results="$(mktemp -d)"
xcodebuild test -scheme Morpheus-Package \
  -destination 'platform=iOS Simulator,name=iPhone 17 Pro' -resultBundlePath "$qa_results/Tests.xcresult"
xcrun xcresulttool get test-results summary --path "$qa_results/Tests.xcresult"
xcrun xcresulttool export attachments \
  --path "$qa_results/Tests.xcresult" --output-path "$qa_results/attachments"
```

## Subscription status

`MorpheusSubscriptions` and `morpheus-kit/subscriptions` share [timing cases](../packages/swift/Subscriptions/Tests/MorpheusSubscriptionsTests/cases.json).
They decide whether **one** verified period is active at an explicit instant.
The Swift product uses Foundation. The TypeScript timing functions use Unix milliseconds.
Neither reads the clock, fetches account data or performs writes.

| Input | Swift | TypeScript |
|---|---|---|
| Verified transaction and matching renewal, without a provider override | `SubscriptionStatus.transaction` | `subscriptionStatus` |
| Validated stored status and dates at read time | `status.effective` | `effectiveSubscriptionStatus` |
| Does that status grant access? | `status.grantsAccess` | `grantsSubscriptionAccess` |

For example, at the exact paid expiration time, retry with a future grace
deadline grants access until that deadline. The following calls both return
`grace_period` on the wire.

```swift
import Foundation
import MorpheusSubscriptions

let now = Date(timeIntervalSince1970: 1_800_000_000)
let status = SubscriptionStatus.transaction(
    expiresAt: now, revoked: false, inBillingRetry: true,
    graceExpiresAt: now.addingTimeInterval(60), now: now)
```

```ts
import { subscriptionStatus } from "morpheus-kit/subscriptions";

const now = 1_800_000_000_000;
const status = subscriptionStatus({
  expiresAtMs: now, revoked: false, inBillingRetry: true, graceExpiresAtMs: now + 60_000,
}, now);
```

A revocation wins over all dates. A transaction still in retry after grace
ends reports `billing_retry`. A stored grant that runs out of time reports
`expired`. A future date alone cannot reopen a denied record. Only `active`
and `grace_period` grant access.

Keep signature verification, bundle and environment checks, account binding,
catalog and subscription grouping, explicit provider status overrides and storage
validation in the host. Use the clock rules only after those checks. A client
displaying a paid state does not authorize a server action. Update the Swift
pin only after a release contains this product. Compare old and new results
before switching callers. To roll back, restore the previous host mapping
and dependency lock. There is no data migration.

### Server ledger ordering

Use `selectSubscriptionPeriod(existing, incoming, signedAt)` from
`morpheus-kit/subscriptions` on the server after validation. Supply the
current `{ period, lastSignedAt }` or `null` and an incoming period for the
same subscription, owner and environment. Each period has a transaction ID
(`transactionId`) and optional `purchasedAt`, `expiresAt` and `revokedAt`.
Omit missing fields. Use UTC `Date.toISOString()` strings for these dates and
both signing times. Compare signing times from the provider, never arrival times.

- `stale` means an older signature. Ignore that statement even if it names
  a different transaction. Equal times are eligible for processing.
- A matching ID updates the current period. Omission of `revokedAt` clears
  a previous refund, while omitted purchase and expiry dates are retained.
- For different IDs the later purchase wins, even when a short trial
  replaces a longer plan. For missing or tied starts, compare expiry,
  falling back on each side to purchase time and then the Unix epoch.
  A tie keeps the current period.
- `historical` retains the current period. The host can still process a
  current provider status attached to a refund of an earlier period.

The result selects one period. Verify signatures and ownership first,
handle replay by event ID, recheck concurrent updates and apply the host’s
storage rules before writing. The selector neither grants access nor writes data.

## Consuming and changing a package

For a first iPhone target, run the [offline SwiftUI example](../examples/ios/).
It uses a published release, tests who sees the Screen QA launcher in Debug and
Release, and builds an unsigned archive. The sample needs no service account.

Declare `https://github.com/cpheinrich/morpheus` in the app's `Package.swift` or Xcode package
reference with a release version requirement. Link the selected library product to the app target,
resolve dependencies with the app's toolchain, and commit the resulting `Package.resolved`.

Wrap the app in `ScreenQAHost` and lay out its navigation and presentations normally.
The host supplies the current account and eligibility through `ScreenQAConfiguration`.

```swift
ScreenQAHost(controller: screenQA, configuration: configuration) {
    screen
}
```

Screen QA opens from a centered glass capsule with a thin line in the bottom safe area.
Set `configuration.fadesLauncherOnHide = true` to fade the idle handle over 0.2 seconds
when setting `showsLauncher` to false. It stops accepting touches immediately.
Reduce Motion, loss of access and the default configuration hide it immediately.
The launcher gives way to individually spaced glass controls, including a labeled Exit.
On iOS 26 and later these surfaces use native Liquid Glass. Older hosts use system
material. For an eligible signed-in account the host requests that iOS hide persistent system
overlays, including the Home indicator. iOS controls when the indicator appears and retains the
Home gesture. An ineligible host uses the default system preference.

Both QA states float above app presentations and move above a docked keyboard. A wrapped
toolbar or a window without enough bottom inset floats higher to leave room for app navigation.
Hosts without a bottom navigation row can set `alignsControlsToBottom: true` on
`ScreenQAConfiguration` to keep both states at the bottom even with a short inset or a
wrapped toolbar. A docked keyboard still takes precedence.
The overlay passes touches through outside the QA controls, except during pin placement or
while a QA sheet or prompt is open. A subtle tint marks when the next tap will place a pin.

Remove `screenQABottomNavigation()` and any app padding used to make room for QA. The old
modifier remains a source-compatible no-op, like `screenQAReserveLauncherRow`.
`screenQAActiveToolbarHeight` and `screenQAInactiveLauncherTrailingInset` stay zero.

Screen QA shows a batch Notes field in Review by default. Pass `showsBatchNotes: false` to
`ScreenQAConfiguration` when the host cannot store those notes.

#### Unsaved pin recovery

A placed pin is written to the account's protected draft folder before the editor opens: the
original JPEG as `<pin id>.jpg` and a `pendingDraft` entry (pin metadata, frozen diagnostics and
editor text) in `pending.json`. Each edit rewrites the manifest atomically with complete file
protection, and the folder stays excluded from backup. Opening a saved, unsent comment from Review
stores the same kind of draft, marked `editsSavedComment`, while no other draft is pending.
There is one pending draft per account. While it exists, the pin button reopens it rather than
placing a new pin.

- Backgrounding, Cancel and swipe-down dismissal keep a new pin, including an image-only pin.
  Dismissal clears an unchanged edit when it has no pending accessory work.
- After a relaunch, opening QA mode reopens the draft as **Unsaved comment** or **Unsaved edit**,
  with the original screenshot and a notice that it stays on this device until Save or Discard.
- Save turns a new pin into a saved comment with the same ID and screenshot, or replaces the saved
  comment's text, in one manifest write. Nothing uploads until Send. **Discard comment** removes a
  new pin's screenshot. **Discard changes** keeps the saved comment as it was. Both remove the
  draft's accessory files. Review opens an unsaved edit with **Discard changes** and its
  confirmation, never the new-pin copy.
- An unsaved edit must be saved or discarded before its existing comment can be sent. Review
  links to the unsaved edit. A successful Send moves a separate new pin to the next batch.
  Discarding the session or choosing Discard drafts on exit removes the local session. An
  account switch closes the editor and loads the selected account's drafts.
- Only a read that fails because the manifest or its folder does not exist loads as a new, empty
  account. Every other read error, including a permission or Data Protection denial that also
  hides the file from an existence check, means the storage is temporarily unreadable. The session
  then sets `draftStorageUnavailable`, keeps the files, and refuses draft, Notes and comment writes.
  The `protectedDataDidBecomeAvailable` notification, or the same account ID passed to
  `useAccount` again, reloads the original draft before any write.
- Older manifests without `pendingDraft` still load, as do drafts stored without the optional
  `revision`, `editsSavedComment` and `cancelledOperationIDs` keys. Older builds ignore the key and leave the
  draft's JPEG unused in the folder. A corrupt or truncated manifest loads as an empty draft,
  as before.

#### Draft accessory

`ScreenQAConfiguration(draftAccessory:)` takes `(ScreenQADraftAccessoryContext) -> AnyView`. It
replaces `dictation` in the comment editor for a pending draft. Review notes keep `dictation`.
The context has the same `text`, `isBusy` and `endEditing` values as Dictation, plus:

| Member | Contract |
|---|---|
| `scope` | `ownerID` (configured account ID), `draftID` (the comment ID), `fieldID` (`"comment"`) and `draftRevision` identify the editor draft. A new edit of the same saved comment has a new revision. `batchID` is informational because sending other comments can move a new pin to another batch. |
| `text` | The scope's draft text. It reads and writes only this owner, draft and revision. After an account switch, Save, Discard or a reopened edit it reads `""` and ignores writes. The editor's own text binding is scoped the same way. |
| `artifactDirectory` | `accessories/<draftID>/<draftRevision>/` in the account folder. It is protected, excluded from backup, and the same after relaunch. A queued recording keeps its files through recovery until the transcript commits. Each recovery editor gets a fresh scope even when the artifact directory is reused. Otherwise the package deletes files on Save, Discard, comment removal, session discard and exit discard. A new edit of the same saved comment starts with an empty directory. |
| `pendingOperations` | Operation IDs begun and not yet resolved, including after relaunch |
| `begin(operationID:)` | Persists an unresolved operation. Save fails with `accessoryPending` until it is committed or cancelled, or the tester discards the draft. Replaying `begin` for a cancelled ID throws `accessoryOperationUnknown`. |
| `commit(text:operationID:)` | Appends text for a begun operation and records the ID in the same atomic write. It returns `.inserted`, or `.alreadyApplied` for a replay. A cancelled or unknown operation is rejected. |
| `cancel(operationID:)` | Resolves an operation without text and records the cancellation in the draft for the life of that revision, including across relaunches. Each operation ID is single use: once cancelled, neither `begin` nor `commit` accepts it. Cancelling an applied ID changes nothing. |

Host ledger protocol for a crash-safe insert:

1. Begin the operation, then store the result and its operation ID in `artifactDirectory`.
2. Call `commit`.
3. Clear the ledger only after `commit` returns. After a relaunch, replay any remaining ledger
   entry. `.alreadyApplied` means the text was committed before the crash.

On a write failure or `storageUnavailable`, keep the ledger for a retry after access returns.
`wrongAccount` and `draftUnavailable` end the callback's scope, and `accessoryOperationUnknown` ends
that operation. A missing `artifactDirectory` is not proof of disposal on its own: while protected
storage is unavailable, files can be unreadable or hidden. Decide from the callback's error.

Cleanup is best effort after the manifest write that disposes a draft. If the app stops before the
accessory files are deleted, the next load of that account removes the UUID-named accessory folders
of any draft ID other than the pending draft or queued recordings, and the pending draft's UUID-named folders for other
revisions. Saved comments and the pending draft keep their JPEGs. Entries without a UUID name
directly in the account folder, `accessories/` or the pending draft's ID folder are left alone. The host owns recording, device failures and transcription.

#### Text limits

Pass `ScreenQATextLimits` to `ScreenQAConfiguration.textLimits` to match the backend. A host
can set `commentMaximumUTF8Bytes`, `commentMaximumUnicodeScalars`, and
`notesMaximumUTF8Bytes`. The defaults keep the original 5,000-character comment rule and the
2,000-UTF-16-unit notes clip.

The package checks each configured limit against trimmed text. On Save, an oversized comment
stays in its editable draft with the original screenshot. On Send, the package checks saved
comments before recording an upload attempt, so an oversized unsent comment from an earlier
build can still be edited. Text keeps its exact Unicode representation, including when an edit
uses a canonically equivalent form with a different scalar count. The error explains the active limit. The separate handoff uses
`maximumMessageBytes`.

For manually pinned iOS comments, Send All dismisses Review, waits for saved clips and locks
new pins until upload finishes. A failed transcription blocks the batch until you retry or
edit it and send again. On success the active host copies the batch ID once. The alert title
emphasizes the clipboard confirmation. Background completion waits for the app to become active.

For new integrations pass the project's roadmap prefix from `morpheus.json` and a durable
reservation callback. The full session UUID remains the sender and handoff identifier.

```swift
let references = ScreenQABatchReferences(projectPrefix: "DW") { account, sessionID, candidate in
    try await registry.reserve(account: account, sessionID: sessionID, candidate: candidate)
}
let session = ScreenCommentSession(appName: "Example", batchReferences: references)
```

The host owns the authenticated registry. In one transaction return any existing binding for
the account and UUID, otherwise claim the proposed ID only if unused project-wide and store
both directions. Return nil only for a collision. Throw on other failures. A candidate such as
`DW-QA-A7B` uses three uppercase letters or digits (46,656 possibilities). The package tries
up to eight candidates per Send before asking for a retry. It reserves before uploading,
so an unissued candidate never appears in Review or on the clipboard. The registry must
return the same binding after a lost response, partial upload or relaunch. Never recycle IDs.
Look up the exact receipt in that registry, check access and fetch all pins by full UUID.

Apps without a registry retain the legacy Review and receipt format. Existing references such
as `QA-1ABC23EF-45DE` remain searchable by the first two groups of the stored session UUID.
No backfill is needed. Keep this lookup available when adopting short IDs.

Use `ScreenQADictationControl` for both comments and notes. Pass the microphone phase,
start and stop actions and optionally elapsed seconds. The control supplies the red waveform,
clock, stop button, reduced motion support and transcription progress. The host owns microphone
permission, capture, account checks and service credentials. In the pin editor register
`screenQADictationSave(phase:finish:)` with the sole pending accessory operation ID (if any) and distinct recording and transcribing phases, otherwise
nil. Finish stops capture and returns a repeatable async operation yielding only the transcript.
Transfer any existing `ScreenQAClip` to share a request started by Stop. Do not cancel transferred
work on disappearance or write to the old editor binding. The session appends the result to
the matching pin, preserving pin order. Legacy accessories keep their busy behavior.

iOS grants limited background execution for dictation and upload. Host senders must be
idempotent. If iOS terminates the process, reopen Review to retry. An unfinished pin stays
blocked, and only hosts that persist their own audio can recover the recording after relaunch.

Host-owned review screens can use `ScreenQAReviewNotes` with their own title, prompt, accessibility
identifier, theme, and draft binding. Pass the existing optional `ScreenQAConfiguration.Dictation`
accessory and a busy binding. The caller can use that binding to disable submission during dictation.
Editable comments and notes always reserve the lower left for photos and lower right for dictation.
Missing controls show setup alerts without requesting permissions or changing text. Supply a
`dictation` accessory (or a scoped `draftAccessory` for durable drafts) to record and transcribe.
For OpenAI transcription, keep the API key on the host’s server. The package cannot inspect that
key. A supplied accessory owns its own service errors. Photo attachment needs a photo sender,
independent of transcription. Read-only notes hide input actions.
Standalone `ScreenQAReviewNotes` has no public photo binding and always shows photo setup help
when editable. The built-in durable editor and batch Notes can use the configured photo sender.

### Photos attached to Screen Comments

Set `ScreenQAConfiguration.sendWithPhotos` to offer the system Photos picker in the durable
comment editor and in batch Notes. The sender receives the pinned screenshot separately.
`ScreenQAAttachedPhotos.comment` belongs to the report. Its `batch` images travel with the
first report in the batch, so the host can store them once. Use the stable attachment IDs on
retry, and return success only after all images and the report have been stored.

Each field accepts three photos. The picker turns them into bounded JPEGs without original
camera metadata. The draft keeps the JPEG files in the account's protected store. Editing and
discarding use the same commit rules as comment text. Hosts that provide only `send` keep their
existing editor and transport.

### Retrying a partial upload

Review counts a comment as saved when the host sender returns successfully. On failure
the footer shows the error and the affected comment number beside Retry. Retry skips
saved reports. If a slow send is still running, Check progress rejoins it. Once all reports
are saved, Review shows a finishing or handoff message until the batch completes.

### Pausing batch handoff

Set `ScreenQABatchHandoff.allowsNewHandoffs` to false to keep the switch visible but disabled
for available hosts once there are comments to send. Ordinary sends continue and a handoff
already saved with a draft can still be retried. Pass an empty `detail` to omit the switch’s
description.

### Live Screen QA

Pass `liveSession: ScreenQALiveSessionConfiguration(...)` to `ScreenQAConfiguration` to offer a
phone button in the active QA toolbar. `liveSession` defaults to `nil`. Set `isAvailable` on the
live configuration from current host eligibility. Rebuild `ScreenQAConfiguration` as the account,
route, foreground, or eligibility changes. Keep `ScreenQAHost` mounted above the navigation stack
so the call can continue across screens. Existing pin, Review, and Send All actions remain in the
toolbar. Screen sampling pauses while placing a pin or showing the QA editor, Review, or exit prompt.

```swift
import AVFAudio

var liveQA = ScreenQALiveSessionConfiguration(
    isAvailable: mayStartLiveQA,
    capture: { screenName, _ in screenName == "Account" ? .exclude : .allow },
    start: { request in
        let call = try await service.connect(id: request.id, accountID: request.accountID, event: request.event)
        return ScreenQALiveTransport(
            connection: call.connectionUpdates,
            send: { frame in try await call.send(frame) },
            setMuted: { muted, event in try await call.setMuted(muted, event: event) },
            end: { event in await call.end(event: event) })
    })
liveQA.canStart = { await AVAudioApplication.requestRecordPermission() }
```

`service` and `call` in this example belong to the host. The shared package handles the UI,
capture, and lifecycle. The host handles authorization, permissions, audio, diagnostics, transport,
and storage. Keep `isAvailable` tied to account eligibility and set `NSMicrophoneUsageDescription`
in the app. Use `ScreenQAConfiguration.isForeground` for the host's foreground state. The optional
`canStart` callback awaits permission and returns true when granted or false when denied. After
approval, the same tap can connect once the original window and scene are active and the account
is still eligible. Backgrounding, leaving QA mode, losing the host view, and changes to account or
eligibility discard the pending start. Keep `canStart` limited to authorization and open the
transport and audio in `start`. Hosts that handle authorization elsewhere can omit `canStart` and
offer Live when ready. Scene deactivation cancels a connection attempt. An established call
keeps its transport across temporary foreground inactivity, including system prompts and periods
of reconnection. Screen sampling resumes with a fresh sample only when the original scene is active
and the host reports `isForeground` again.

`start` receives a package-generated UUID and the active account ID. Return a transport
when the call is ready, initially unmuted, or throw. A throwing start cleans up any resources it
opened. If cancellation races with a successful start, the package ends the returned transport
without starting capture. An optional connection stream reports `.reconnecting` while the host
reconnects, `.live` on recovery, and `.failed` for a terminal failure. An absent stream or a stream
that simply finishes leaves the last connection state in effect.

`setMuted` returns when the microphone is in the requested state. An error ends the call and offers
retry. `end` is called once per returned transport on user stop, QA mode exit, account change,
loss of eligibility or the original window, scene backgrounding or disconnect, removal of the host,
or terminal failure. The host should
stop audio and fence late sends or mute completions at the start of `end`. These operations can
overlap during cancellation, and an account switch can happen before cleanup completes.

The capture policy runs on the main actor with the current `screenName` and window size in points.
`.exclude` skips capture for that route, `.mask([CGRect])` fills those top-left-origin window
rectangles with opaque black before comparison or encoding, and `.allow` captures the window.
Invalid masks skip the frame. Include every sensitive region or exclude the route. The source is
the foreground host window, with QA chrome housed in a separate window. It samples at 2 Hz and
offers the first successful render immediately. Subsequent material changes begin uploads at least
one second apart. One in-flight upload and one latest pending frame bound backpressure. When screen
sampling pauses for scene inactivity, the package clears the pending frame and cancels the in-flight
upload task. The host's `send` implementation should honor task cancellation before committing a
frame. Throw from
`send` when the receiver has not accepted the frame. The next eligible sample compares against the
last successful frame, and a later successful send restores the Live status.

`ScreenQALiveFrame` contains JPEG bytes, pixel width and height, and a `ScreenQALiveEvent`. The JPEG
has a 1,024-pixel longest-edge limit and a 350,000-byte limit. Start, frames, mute, and end carry
the same event fields. Serialize `capturedAt` (`Date`) as a UTC instant, for example ISO 8601 with
`Z`. `elapsedMilliseconds` is monotonic from the start request. `sequence` starts at 1 and records
event creation order per session. Suppressed or replaced captures can leave gaps, and async mute
and frame delivery can arrive out of sequence. Use the session UUID and sequence as the event key.

#### Numbered live pins

Set `enablesPins: true` in `ScreenQALiveSessionConfiguration` before starting the call. While
Live is connected, a 0.55-second press on the foreground app window captures the screen at that
point. On a button, an eligible stationary hold places a pin and consumes that press. A short
tap still activates the button. An accepted press plays one light haptic and briefly shows the
numbered QA badge. The badge scales up around the pressed point and shrinks around that same
point after 20 seconds. It disappears immediately when the original screen, target, capture
eligibility, or call goes away. Reduce Motion disables scaling. The badge uses the accessibility
identifier `screenQALivePin-<number>`. The manual QA editor still opens from the toolbar's pin action.

`ScreenQALiveFrame.pin` is `ScreenQALivePin?`. Its `number` is an `Int` starting at 1 per call
and capped at 9,999. `pinX` and `pinY` are `Double` values in `[0, 1]`, measured from the
top-left of the uploaded JPEG. `screenID` is a `String` from the configured `screenName`.
Use stable non-personal route identifiers and update them as navigation changes, including
routes that reuse the same UIKit view. `elementClass` is a `String?` with a UIKit target class.
Strings are trimmed and bounded to 120 UTF-16 units. Unicode control, format, surrogate,
private-use and unassigned characters invalidate the field. Empty or invalid screen names
decline placement. Target identifiers, view labels and values, and view hierarchy data are
omitted. The original `frame.event` carries the instant and sequence of the press.

The masked JPEG and annotation travel in the same frame through `send`. A pin over a mask
or an excluded route is declined. The class is omitted if its target intersects a mask.
For queued pins, the capture policy is rechecked using the original screen name and window
size. Navigation can dismiss the badge while the allowed frame is still queued. Manual
placement, QA sheets, a foreground interruption, or loss of ownership cancels applicable pin
work. Honor task cancellation in `send` before committing the frame.

Up to eight annotated frames can wait or upload at once. They retain press order and bypass
ordinary duplicate detection and pacing. During an active call, a busy ordinary send keeps its
slot, then queued pins take priority. The phone button stops new captures and gives accepted pins
up to one second to upload before ending a normal hang-up. Eligibility loss still ends the call
immediately. A full queue, reconnection, or unavailable capture declines new presses without
a badge, haptic, or number. A failed encode or throwing send drops that frame and its number
remains used. The session does not replay sends the host already attempted.

A behavior change that more than one app would share is made here, not in the app: claim a
Morpheus roadmap item and open a pull request, or, without write access, file a sanitized issue and
link it from the app's item. The app updates its pin after a tagged release contains the change.
The `morpheus-swift-packages` skill (`morpheus skills guide morpheus-swift-packages`) is the
step-by-step procedure that agents in every project follow.

### Updating an Xcode pin during iOS work

A consumer can opt in by committing `.morpheus/swift-pin.json` at its repository root.

```json
{
  "project": "apps/ios/App.xcodeproj",
  "scheme": "App",
  "autoUpdateOnIosTaskStart": true
}
```

Use `morpheus pm claim <ID> --ios` to start an iOS roadmap task. The check runs after the branch
has been claimed and bound, in the clean task worktree. A prepared worktree still needs its
normal second claim. Setting `autoUpdateOnIosTaskStart` to `false` or omitting it skips automatic
updates. The app still uses its committed pin.

Choose **Up to Next Major Version** in Xcode (`from` in XcodeGen). A minimum of 0.8.1
allows stable releases from 0.8.1 up to but excluding 1.0.0. Commit `Package.resolved`.
For multiple projects add `additionalProjects`, an array of objects containing `project` and
`scheme`, to the same profile. Each project updates independently under the same switch.

The updater selects the newest compatible stable Git tag, asks Xcode to resolve it in scratch
space, verifies the annotated tag’s commit and leaves all other pins alone. A current pin is a
no-op. If lookup or resolution fails, the claim is usable and the package files stay intact.

Use the `morpheus-swift-pin` composite action after checkout in PR CI. It fails if the project
declaration, lockfile and pinned tag commit disagree, or a range-based project is behind
the latest compatible stable tag. Legacy exact requirements keep the advisory for new tags.
Run `morpheus ios swift-pin check` on resume and before pushing for review so CI is the backstop.

The owner of a claimed iOS PR is authorized to update the pin during review, including when CI
finds a missed update. Commit pending task edits first. If the declaration and lockfile already
disagree or the pinned tag moved, recover a known-good pair without discarding unrelated edits.
From the repository root, run `morpheus ios swift-pin update`. Include changed lockfiles and any changed declarations
in the same PR, record the bump, rerun the affected tests and have the final candidate reviewed.

### Recovering authenticated Screen QA transcription

Wrap each immutable audio request in `transcribeScreenQAClip(isCurrentOwner:attempt:)`.
The attempt receives false first. Map only HTTP 401 to
`ScreenQAAuthenticationError.unauthorized`. A second attempt receives true and must
force a new credential for the original owner. Recheck the owner after awaiting
credentials and before transmitting audio. Propagate a second rejection unchanged
so Review can explain why the saved comment needs attention. Permission denials,
rate limits, and ambiguous transport failures should keep their original errors.
