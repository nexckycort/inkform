#!/usr/bin/env bash
# Prints the newest available iOS simulator whose name matches a pattern. Older runtimes hang on CI.
set -euo pipefail

# A fresh runner lists no simulators until CoreSimulator finishes creating them.
for _ in {1..45}; do
  udid=$(xcrun simctl list devices available -j | jq -r --arg name "$1" '[.devices | to_entries[] | select(.key | test("iOS-[0-9]")) | (.key | capture("iOS-(?<v>[0-9-]+)$").v | split("-") | map(tonumber)) as $version | .value[] | select(.name | test($name)) | {udid, name, $version}] | max_by(.version) | select(.) | .udid') || true
  if [[ -n "$udid" ]]; then
    echo "$udid"
    exit
  fi
  sleep 4
done
echo "::error::No simulator matches $1" >&2
exit 1
