#!/usr/bin/env bash
set -euo pipefail

sudo xcode-select --switch /Applications/Xcode_27.2.app/Contents/Developer
xcodebuild -version
sdk=$(xcrun --sdk iphoneos --show-sdk-version)
echo "iOS SDK $sdk"
if [[ ! "$sdk" =~ ^[0-9]+(\.[0-9]+)*$ ]] || (( ${sdk%%.*} < 27 )); then
  echo "::error::Inkform requires iOS SDK 27 or later"
  exit 1
fi
