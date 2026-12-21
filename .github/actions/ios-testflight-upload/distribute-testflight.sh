#!/bin/bash
# Runs only after the acceptance artifact is durable. No signing credentials enter here.
set -Eeuo pipefail
set +x
umask 077
source "$GITHUB_ACTION_PATH/platform.sh"
ASC_CLI="${ASC_CLI:-asccli}"
PROCESSING_TIMEOUT_SECONDS="${PROCESSING_TIMEOUT_SECONDS:-1200}"
PROCESSING_POLL_SECONDS="${PROCESSING_POLL_SECONDS:-30}"
upload_id="${UPLOAD_ID:?Missing confirmed upload id}"
: "${MARKETING_VERSION:?Missing accepted version}" "${BUILD_NUMBER:?Missing accepted build number}"
RELEASE_TEMP_DIRECTORY="$(mktemp -d "$RUNNER_TEMP/ios-testflight-distribution.XXXXXX")"
AUTHENTICATION_KEY_PATH="$RELEASE_TEMP_DIRECTORY/AuthKey.p8"
cleanup() { rm -f "$AUTHENTICATION_KEY_PATH"; rmdir "$RELEASE_TEMP_DIRECTORY"; }
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
printf '%s' "$ASC_API_KEY_P8_BASE64" | /usr/bin/base64 --decode > "$AUTHENTICATION_KEY_PATH"
unset ASC_API_KEY_P8_BASE64
export ASC_KEY_ID="$ASC_API_KEY_ID"
export ASC_ISSUER_ID="$ASC_API_KEY_ISSUER_ID"
export ASC_PRIVATE_KEY_PATH="$AUTHENTICATION_KEY_PATH"
source "$GITHUB_ACTION_PATH/asc-helpers.sh"
processing_deadline=$(($(date '+%s') + PROCESSING_TIMEOUT_SECONDS))
processed_build_id=""
while [[ -z "$processed_build_id" ]]; do
  upload_status_json=""
  if upload_status_json="$(
    run_asccli builds uploads get \
      --upload-id "$upload_id" \
      --output json
  )"; then
    upload_state="$(json_value "$upload_status_json" "data.0.state" || json_value "$upload_status_json" "data.state" || true)"
    if [[ "$upload_state" == "FAILED" ]]; then
      upload_error_code="$(json_value "$upload_status_json" "data.0.errors.0.code" || json_value "$upload_status_json" "data.errors.0.code" || true)"
      upload_error_description="$(json_value "$upload_status_json" "data.0.errors.0.description" || json_value "$upload_status_json" "data.errors.0.description" || true)"
      echo "App Store Connect failed processing $SCHEME_NAME $MARKETING_VERSION ($BUILD_NUMBER): ${upload_error_code:-unknown error}: ${upload_error_description:-No description returned.}" >&2
      exit 1
    fi
  else
    echo "App Store Connect upload-status lookup failed; retrying until the processing deadline." >&2
  fi

  builds_json=""
  if builds_json="$(
    run_asccli builds list \
      --app-id "$ASC_APP_ID" \
      --platform "$asc_platform" \
      --version "$MARKETING_VERSION" \
      --limit 200 \
      --output json
  )"; then
    build_index=0
    while candidate_id="$(json_value "$builds_json" "data.$build_index.id")"; do
      candidate_number="$(json_value "$builds_json" "data.$build_index.buildNumber")"
      if [[ "$candidate_number" == "$BUILD_NUMBER" ]]; then
        processing_state="$(json_value "$builds_json" "data.$build_index.processingState")"
        case "$processing_state" in
          VALID) processed_build_id="$candidate_id" ;;
          PROCESSING) echo "$SCHEME_NAME $MARKETING_VERSION ($BUILD_NUMBER) is still processing." ;;
          *)
            echo "$SCHEME_NAME $MARKETING_VERSION ($BUILD_NUMBER) entered terminal state $processing_state." >&2
            exit 1
            ;;
        esac
        break
      fi
      build_index=$((build_index + 1))
    done
  else
    echo "App Store Connect build lookup failed; retrying until the processing deadline." >&2
  fi

  [[ -n "$processed_build_id" ]] && break
  if [[ "$(date '+%s')" -ge "$processing_deadline" ]]; then
    echo "Timed out waiting for $SCHEME_NAME $MARKETING_VERSION ($BUILD_NUMBER) to finish processing." >&2
    exit 1
  fi
  sleep "$PROCESSING_POLL_SECONDS"
done

ASC_DISTRIBUTION_BUILD_ID="$processed_build_id" \
  ASC_DISTRIBUTION_DEADLINE="$processing_deadline" \
  PROCESSING_POLL_SECONDS="$PROCESSING_POLL_SECONDS" \
  /usr/bin/python3 -I -S -B "$GITHUB_ACTION_PATH/distribute-groups.py"
