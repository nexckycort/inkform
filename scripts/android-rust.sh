#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/../packages/graphics-rs"
ndk="${ANDROID_NDK_HOME:-${ANDROID_HOME}/ndk/27.1.12297006}"
case "$(uname -s)" in
 Darwin) host=darwin-x86_64 ;;
 Linux) host=linux-x86_64 ;;
 *) echo "Use Linux or macOS" >&2; exit 1 ;;
esac
for abi in "${@}"; do
  case "$abi" in
    arm64-v8a) target=aarch64-linux-android; key=AARCH64_LINUX_ANDROID ;;
    x86_64) target=x86_64-linux-android; key=X86_64_LINUX_ANDROID ;;
    *) echo "Unsupported ABI: $abi" >&2; exit 1 ;;
  esac
  export "CARGO_TARGET_${key}_LINKER=$ndk/toolchains/llvm/prebuilt/$host/bin/${target}24-clang"
  export RUSTFLAGS="-C link-arg=-Wl,-z,max-page-size=16384"
  cargo build --locked --release --target "$target" -j 4
  dest="../../apps/mobile/android/app/build/generated/rust/$abi"
  mkdir -p "$dest"
  cp "target/$target/release/libinkform.so" "$dest/"
done
