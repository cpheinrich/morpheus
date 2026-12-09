# Screen QA launcher scene tests

The SwiftPM test runner covers frame calculations and host reservations. This fixture launches
`ScreenQAHost` in a UIKit-managed scene and drives the production overlay windows through
XCTest screen taps. Its SDK adapters use a synthetic account and make no network requests.
The fixture window adds unequal horizontal insets to the portrait iPhone safe area.

From the Morpheus root, with XcodeGen installed and a portrait iPhone 17 Pro simulator available:

```sh
scene_dir="$(mktemp -d)"
cp packages/swift/ScreenQA/SceneTests/{Host.swift,LauncherSceneTests.swift,project.yml} "$scene_dir"
MORPHEUS_SCREEN_QA_ROOT="$PWD" xcodegen generate --spec "$scene_dir/project.yml"
xcodebuild test -project "$scene_dir/ScreenQASceneProbe.xcodeproj" -scheme ScreenQASceneProbe \
  -destination 'platform=iOS Simulator,name=iPhone 17 Pro,OS=26.5' \
  -derivedDataPath "$scene_dir/DerivedData" -resultBundlePath "$scene_dir/SceneTests.xcresult" \
  -parallel-testing-enabled NO CODE_SIGNING_ALLOWED=NO
xcrun xcresulttool get test-results summary --path "$scene_dir/SceneTests.xcresult"
xcrun xcresulttool export attachments --path "$scene_dir/SceneTests.xcresult" \
  --output-path "$scene_dir/attachments"
```
