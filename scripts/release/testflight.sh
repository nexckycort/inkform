#!/usr/bin/env bash
set -euo pipefail

umask 077
dir="$HOME/.appstoreconnect/private_keys"
mkdir -p "$dir"
trap 'rm -f "$dir/AuthKey_$ASC_KEY_ID.p8"' EXIT
printf '%s\n' "$ASC_API_KEY_P8" > "$dir/AuthKey_$ASC_KEY_ID.p8"
xcrun altool --upload-app --type ios --file "$RUNNER_TEMP/inkform.ipa" --apiKey "$ASC_KEY_ID" --apiIssuer "$ASC_ISSUER_ID"
