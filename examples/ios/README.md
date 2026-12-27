# Try Screen QA in a SwiftUI app

From the Morpheus repository root, run this on a Mac with Xcode 27.2, the iOS
27.2 simulator runtime and [XcodeGen](https://github.com/yonaskolb/XcodeGen)
(tested with 2.48.0).

```sh
examples/ios/verify.sh
```

Xcode needs access to GitHub for the first package download. The app itself runs
offline. It uses a synthetic library, needs no signing team or Firebase account
and cannot upload comments. The send handler deliberately reports an offline error.

The script prints a temporary directory, generates a project there and installs
the [locked release](Package.resolved). It creates an iPhone 17 Pro simulator
and removes it on exit. Look for a passing UI test in **both** Debug and Release
and a successful unsigned archive. Open the two `.xcresult` bundles in Xcode
for screenshots. Delete the printed directory when done.

| Launch | Expected behavior |
|---|---|
| Default | Library opens with QA hidden. |
| Debug simulator with `--sample-qa` | Tap the bottom capsule to enter QA. Exit brings the launcher back. |
| Release with the same argument | Library opens with QA hidden. |

To try it by hand, open the generated `Sample.xcodeproj`, choose your own
simulator and add `--sample-qa` under **Edit Scheme → Run → Arguments**.

## Start your own target

1. Copy [project.yml](project.yml), [App](App/) and [UITests](UITests/) to an
   empty app directory. Change the bundle identifiers. Run `xcodegen generate`.
   Place this example’s `Package.resolved` under
   `Sample.xcodeproj/project.xcworkspace/xcshareddata/swiftpm/` before opening
   the project. Commit the app’s lock with the project.
2. Replace the library screen and the simulator fixture in [SampleApp.swift](App/SampleApp.swift).
   Get the account ID and permission to comment from the current session.
   Revoke access on sign-out. Keep the controller alive across screen changes.
3. Supply your own sender. Verify the caller and permission again on the server.
   Test a denied account and a real authorized send before enabling delivery.
   The sample tests only local eligibility and presentation.

See [Swift package adoption and updates](../../docs/swift-packages.md#consuming-and-changing-a-package)
for release pins and host customization. To update this example, update its
XcodeGen requirement as needed, resolve the generated project, copy its lock
back here and run the check again.
