#!/usr/bin/env bash
# Records a simulator. App Review asks for a physical device, so never present this video as one.
set -euo pipefail

app=$1
out=$2
root=$(cd "$(dirname "$0")/../.." && pwd)
mkdir -p "$out"

curl -fsSL -o "$RUNNER_TEMP/maestro.zip" \
  https://github.com/mobile-dev-inc/maestro/releases/download/cli-2.14.0/maestro.zip
echo "$MAESTRO_SHA256  $RUNNER_TEMP/maestro.zip" | shasum -a 256 -c
unzip -q "$RUNNER_TEMP/maestro.zip" -d "$RUNNER_TEMP"

runtime=$(xcrun simctl list runtimes available -j | jq -er '[.runtimes[] | select(.platform == "iOS")] | max_by(.version | split(".") | map(tonumber)) | .identifier')
udid=$(xcrun simctl list devices available -j | jq -er --arg runtime "$runtime" '[.devices[$runtime][] | select(.name | test("^iPhone [0-9]+ Pro$"))][0].udid')
echo "Recording on $runtime"
xcrun simctl boot "$udid"
xcrun simctl bootstatus "$udid" -b
xcrun simctl install "$udid" "$app"
xcrun simctl addmedia "$udid" "$root/apps/mobile/assets/aurora.png"

xcrun simctl io "$udid" recordVideo --codec h264 --force "$out/simulator.mp4" &
recorder=$!
status=0
"$RUNNER_TEMP/maestro/bin/maestro" --device "$udid" test --debug-output "$out/debug" --flatten-debug-output \
  "$root/scripts/release/walkthrough.yaml" || status=$?
sleep 2
kill -INT "$recorder"
wait "$recorder" || true
exit "$status"
