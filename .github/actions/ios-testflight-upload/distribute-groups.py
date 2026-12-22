"""Assign an accepted, VALID build to the configured groups and handle Beta App Review."""

import base64
import json
import os
import subprocess
import sys
import time
import urllib.error
import urllib.request
from urllib.parse import quote

APPLE = "https://api.appstoreconnect.apple.com"
REQUEST_TIMEOUT_SECONDS = 20


def base64url(raw):
    return base64.urlsafe_b64encode(raw).rstrip(b"=")


def der_to_raw(signature):
    assert signature[0] == 0x30
    index = 2 if signature[1] < 0x80 else 2 + (signature[1] & 0x7F)
    parts = []
    for _ in range(2):
        assert signature[index] == 0x02
        length = signature[index + 1]
        parts.append(signature[index + 2:index + 2 + length].lstrip(b"\x00").rjust(32, b"\x00"))
        index += 2 + length
    return b"".join(parts)


def apple_token():
    now = int(time.time())
    header = base64url(json.dumps({"alg": "ES256", "kid": os.environ["ASC_KEY_ID"], "typ": "JWT"}).encode())
    payload = base64url(json.dumps({
        "iss": os.environ["ASC_ISSUER_ID"], "iat": now, "exp": now + 600, "aud": "appstoreconnect-v1"
    }).encode())
    signing_input = header + b"." + payload
    signature = subprocess.run(
        ["openssl", "dgst", "-sha256", "-sign", os.environ["ASC_PRIVATE_KEY_PATH"]],
        input=signing_input, capture_output=True, check=True,
    ).stdout
    return (signing_input + b"." + base64url(der_to_raw(signature))).decode()


def apple_request(path, body=None, *, timeout=REQUEST_TIMEOUT_SECONDS):
    deadline = time.monotonic() + timeout
    try:
        return _send(path, body, timeout)
    except urllib.error.HTTPError as error:
        if body is not None or error.code != 401 or deadline - time.monotonic() <= 1:
            raise
        # Issue a new token in a later second without extending this read's budget.
        time.sleep(1)
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            raise
        error.close()
    return _send(path, None, remaining)


def _send(path, body, timeout):
    request = urllib.request.Request(
        APPLE + path, data=json.dumps(body).encode() if body is not None else None,
        headers={"Authorization": "Bearer " + apple_token(), "Content-Type": "application/json"},
    )
    with urllib.request.urlopen(request, timeout=timeout) as response:
        return None if response.status == 204 else json.load(response)


def beta_readiness(request, build_id, timeout):
    path = "/v1/builds/" + quote(build_id, safe="") + "/buildBetaDetail"
    try:
        detail = request(path, timeout=timeout).get("data") or {}
    except urllib.error.HTTPError as error:
        if error.code != 404:
            raise
        return "UNKNOWN"
    return (detail.get("attributes") or {}).get("internalBuildState") or "UNKNOWN"


def wait_for_beta_readiness(request, build_id, deadline, interval):
    state = "UNKNOWN"
    while (remaining := deadline - time.time()) > 0:
        state = beta_readiness(request, build_id, min(REQUEST_TIMEOUT_SECONDS, remaining))
        remaining = deadline - time.time()
        if remaining <= 0:
            break
        if state in ("READY_FOR_BETA_TESTING", "IN_BETA_TESTING"):
            return
        print(f"Waiting for TestFlight beta readiness for {build_id} ({state}).", flush=True)
        time.sleep(min(interval, remaining))
    raise TimeoutError(f"Timed out waiting for TestFlight beta readiness for {build_id} ({state}).")


def group_holds_build(request, relationship, build_id):
    path = relationship + "?limit=200"
    for _ in range(10):
        page = request(path)
        if any(item["type"] == "builds" and item["id"] == build_id for item in page["data"]):
            return True
        next_url = page.get("links", {}).get("next")
        if not next_url:
            return False
        if not next_url.startswith(APPLE + relationship + "?"):
            raise ValueError("Unexpected TestFlight group membership continuation")
        path = next_url[len(APPLE):]
    raise ValueError("TestFlight group membership exceeds the readback limit")


def assign_group(request, app_id, group_id, build_id):
    group_path = "/v1/betaGroups/" + quote(group_id, safe="")
    group = request(group_path + "?include=app")["data"]
    app = group["relationships"]["app"]["data"]
    if group["id"] != group_id or (app["type"], app["id"]) != ("apps", app_id):
        raise ValueError("TestFlight group does not belong to the accepted build's app")
    relationship = group_path + "/relationships/builds"
    if group_holds_build(request, relationship, build_id):
        return
    request(relationship, {"data": [{"type": "builds", "id": build_id}]})
    if not group_holds_build(request, relationship, build_id):
        raise ValueError("App Store Connect did not confirm the TestFlight group assignment")


def own_review_state(request, build_id):
    try:
        review = request("/v1/builds/" + quote(build_id, safe="") + "/betaAppReviewSubmission").get("data")
        return review["attributes"].get("betaReviewState") if review else None
    except urllib.error.HTTPError:
        return None


def submit_beta_review(request, build_id):
    try:
        response = request("/v1/betaAppReviewSubmissions", {"data": {
            "type": "betaAppReviewSubmissions",
            "relationships": {"build": {"data": {"type": "builds", "id": build_id}}},
        }})
        return "submitted:" + str(response["data"]["attributes"].get("betaReviewState"))
    except urllib.error.HTTPError as error:
        body = error.read()
        existing = own_review_state(request, build_id)
        if existing:
            return "pending:this-build-" + str(existing)
        if b"ANOTHER_BUILD_IN_REVIEW" in body:
            return "pending:sibling-build-in-review"
        raise


def main():
    build_id = os.environ["ASC_DISTRIBUTION_BUILD_ID"]
    build = f"{os.environ['SCHEME_NAME']} {os.environ['MARKETING_VERSION']} ({os.environ['BUILD_NUMBER']})"
    group_input = os.environ["TESTFLIGHT_BETA_GROUP_IDS"].replace(",", "\n")
    groups = [item.strip() for item in group_input.splitlines() if item.strip()]
    wait_for_beta_readiness(
        apple_request, build_id, int(os.environ["ASC_DISTRIBUTION_DEADLINE"]),
        int(os.environ["PROCESSING_POLL_SECONDS"]),
    )
    for group_id in groups:
        assign_group(apple_request, os.environ["ASC_APP_ID"], group_id, build_id)
        print(f"Confirmed {build} in beta group {group_id}.")
    if os.environ.get("SUBMIT_FOR_BETA_REVIEW") == "true":
        print(f"Beta App Review for {build}: {submit_beta_review(apple_request, build_id)}.")


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, KeyError, subprocess.CalledProcessError) as error:
        print(f"TestFlight distribution failed: {error}", file=sys.stderr)
        sys.exit(1)
