# Sourced by the archive and distribution steps (separate shells).
case "${APPLE_PLATFORM-iOS}" in
  iOS) destination=iOS; asc_platform=ios; device_platform=iphoneos ;;
  tvOS) destination=tvOS; asc_platform=tvos; device_platform=appletvos ;;
  *) echo 'platform must be iOS or tvOS' >&2; exit 1 ;;
esac

verify_device_platform() {
  if [[ "$(plutil -extract DTPlatformName raw -o - "$1/Info.plist")" != "$device_platform" ]]; then
    echo "Expected a $destination device build." >&2
    exit 1
  fi
}
