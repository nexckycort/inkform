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

# A fresh runner lists no simulators until CoreSimulator finishes creating them.
for _ in {1..45}; do
  read -r udid runtime < <(xcrun simctl list devices available -j | jq -r '[.devices | to_entries[] | select(.key | test("iOS-[0-9]")) | .key as $runtime | (.key | capture("iOS-(?<v>[0-9-]+)$").v | split("-") | map(tonumber)) as $version | .value[] | select(.name | test("^iPhone [0-9]+ Pro$")) | {udid, $runtime, $version}] | max_by(.version) | select(.) | "\(.udid) \(.runtime)"') || true
  [[ -n "${udid:-}" ]] && break
  sleep 4
done
[[ -n "${udid:-}" ]] || { echo "::error::No iPhone simulator"; exit 1; }
echo "Recording on $runtime"
xcrun simctl boot "$udid"
xcrun simctl bootstatus "$udid" -b
xcrun simctl install "$udid" "$app"
xcrun simctl addmedia "$udid" "$root/apps/mobile/assets/aurora.png"

# Without job control, bash makes background commands ignore the SIGINT that ends the recording.
set -m
xcrun simctl io "$udid" recordVideo --codec h264 --force "$out/simulator.mp4" &
recorder=$!
set +m
status=0
"$RUNNER_TEMP/maestro/bin/maestro" --device "$udid" test --debug-output "$out/debug" --flatten-debug-output \
  "$root/scripts/release/walkthrough.yaml" || status=$?
sleep 2
kill -INT "$recorder"
for _ in {1..30}; do
  kill -0 "$recorder" 2>/dev/null || break
  sleep 1
done
if kill -9 "$recorder" 2>/dev/null; then
  echo "::error::The recording did not stop"
  exit 1
fi
exit "$status"
