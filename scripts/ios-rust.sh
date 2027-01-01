#!/bin/bash
set -euo pipefail
export PATH="$HOME/.cargo/bin:$PATH"
cd "$SRCROOT/../../../packages/graphics-rs"
libs=()
for arch in $ARCHS; do
  case "$PLATFORM_NAME-$arch" in
    iphoneos-arm64) target=aarch64-apple-ios ;;
    iphonesimulator-arm64) target=aarch64-apple-ios-sim ;;
    iphonesimulator-x86_64) target=x86_64-apple-ios ;;
    *) echo "Unsupported target: $PLATFORM_NAME-$arch"; exit 1 ;;
  esac
  env -u SDKROOT -u CFLAGS -u LDFLAGS cargo rustc --release --locked --target "$target" --lib --crate-type staticlib
  libs+=("target/$target/release/libinkform.a")
done
xcrun lipo -create "${libs[@]}" -output "$BUILT_PRODUCTS_DIR/libinkform.a"
