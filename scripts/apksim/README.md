# Inkform on APKsim

Use Docker on Linux x86_64, JDK 24 or 25 (set JAVA_HOME), ImageMagick 7 and an x86_64 release APK. Run from the repository root.

```sh
scripts/apksim/build.sh
scripts/apksim/check.sh apps/mobile/android/app/build/outputs/apk/release/app-release.apk
```

Use the local image `inkform-apksim:local` for other APKsim commands. The check launches the sample artwork in portrait and landscape tablet windows and a phone. It prints the temporary report location. Inspect the seven tool buttons on the right of the tablets and along the bottom of the phone. The check fails if the red sun is missing or rendered blue. Update the color fixture if the initial artwork changes.

APKsim 0.112.0 on this host reads raw ARGB_8888 bitmap storage as BGRA. InkCanvas submits premultiplied RGBA for Android. The JVM agent converts that disposable preview buffer immediately before its bitmap copy. This is scoped to InkCanvas in this Docker image. No APK changes, image export conversions or screen-wide filters are involved. Recheck the stock image before upgrading. Remove the agent if the simulator handles Android pixel order itself.

Use AOSP or hardware for final verification of printing, cameras, Bluetooth, GPU rendering and performance. A successful smoke test only verifies the initial editor.
