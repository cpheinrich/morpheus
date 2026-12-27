#!/bin/bash
# Run the published product as a new app. Never modify an existing Xcode project or simulator.
set -euo pipefail
cd "$(dirname "$0")"
work=$(mktemp -d "${TMPDIR:-/tmp}/morpheus-sample.XXXXXXXX")
work=$(cd "$work" && pwd -P)
echo "Sample project, test results and unsigned archive in $work"
cp -R App UITests project.yml Package.resolved "$work/"
cd "$work"
xcodegen generate
pins=Sample.xcodeproj/project.xcworkspace/xcshareddata/swiftpm
mkdir -p "$pins"
cp Package.resolved "$pins/"
args=(-project Sample.xcodeproj -scheme Sample -derivedDataPath "$work/Build"
      -onlyUsePackageVersionsFromResolvedFile -jobs 4)
xcodebuild "${args[@]}" -resolvePackageDependencies

sim=$(xcrun simctl create "Screen QA sample $$" com.apple.CoreSimulator.SimDeviceType.iPhone-17-Pro \
    com.apple.CoreSimulator.SimRuntime.iOS-27-2)
trap 'xcrun simctl shutdown "$sim" >/dev/null 2>&1 || true; xcrun simctl delete "$sim"' EXIT
xcrun simctl boot "$sim"
for config in Debug Release; do
    xcodebuild "${args[@]}" -configuration "$config" -destination "platform=iOS Simulator,id=$sim" \
        -parallel-testing-enabled NO -resultBundlePath "$work/$config.xcresult" test
    passed=$(xcrun xcresulttool get test-results summary --path "$work/$config.xcresult" \
        | plutil -extract passedTests raw -)
    test "$passed" = 1 || { echo "Expected one passing $config test, got $passed" >&2; exit 1; }
done
xcodebuild "${args[@]}" -configuration Release -destination 'generic/platform=iOS' \
    -archivePath "$work/Sample.xcarchive" CODE_SIGNING_ALLOWED=NO archive
test -x Sample.xcarchive/Products/Applications/Sample.app/Sample
cmp Package.resolved "$pins/Package.resolved"
