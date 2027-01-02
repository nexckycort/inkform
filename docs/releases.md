# Mobile releases

Inkform uses native Android and iOS projects. Both platforms use the identifier `cc.evuo.inkform`. Expo Application Services (EAS) manages signing credentials and build numbers. The runners compile React Native and Rust locally. No Expo prebuild or over-the-air updates are required.

All iOS workflows select Xcode 27.2 on the `xcode-27` runner. Before distribution, the release workflow also checks the signed app for iOS SDK 27 or later and Xcode 27 or later. This does not raise the minimum supported iOS version.

## Check iOS without distribution credentials

Run **iOS build check** manually in GitHub Actions to link an unsigned release app for a generic iOS device. The job checks for the executable and embedded JavaScript bundle. It uses no signing credentials, leaves the EAS build number unchanged and does not upload an artifact.

## Build and distribute

Run **Mobile release** in GitHub Actions on main and choose Android, iOS or both. Leave submission off to check a build. The build stops if the repository variable `NEXO_KEY` is missing or its value does not end up in the JavaScript bundle. Builds and uploads are also recorded in [Nexo](adr/0002-error-reports-and-feedback.md). Each successful build keeps a signed artifact for 14 days. EAS increments the version code or build number even for a build that is never submitted.

For internal testing only, select Android and enable both submission and **Limit Google Play submission to internal testing**. This leaves the production track untouched.

With the default track selection, enable submission to publish the same Android bundle to internal testing and production in one Play edit and to upload the iOS archive to TestFlight. Pushing a tag matching `mobile/v*` also requests both submissions. Before tagging, check the commit, both store records, release notes, countries and any pending changes in Play Console. A commit can send other pending changes for review. Google and Apple control processing and approval.

For a new app, create the first release in Play Console and create the App Store Connect record before enabling submission. TestFlight upload does not submit an App Store production version.

## Credentials

- Use `eas credentials` in `apps/mobile` to manage the Android upload certificate, iOS distribution certificate and App Store provisioning profile. Keep local backups private. Play App Signing manages the certificate used on devices receiving Play builds.
- Store `EXPO_TOKEN`, `ASC_KEY_ID`, `ASC_ISSUER_ID` and `ASC_API_KEY_P8` in GitHub Actions secrets. The Apple API key is used only in the TestFlight step.
- Run `scripts/release/google-oidc.sh PROJECT_ID` with the owner of a dedicated Google Cloud project to set up federation. The script is specific to the original repository and owner IDs. Store its two outputs in the repository variables `PLAY_WORKLOAD_IDENTITY_PROVIDER` and `PLAY_SERVICE_ACCOUNT`.
- In Play Console grant the service account access to Inkform only. Enable releases to testing tracks and production. A manual Android build on main verifies access by reading the internal track in a temporary edit and discarding it.
- Keep the release job and workflow files protected. Only the isolated Play job requests a short-lived Android Publisher access token. It runs no application dependency installation or build scripts.

## Local Android testing

For local release signing set `INKFORM_KEYSTORE`, `INKFORM_KEY_ALIAS`, `INKFORM_STORE_PASSWORD` and `INKFORM_KEY_PASSWORD` before running Gradle. Without these variables, local APK builds use the development key. The Play bundle task rejects the development signing configuration. A locally signed APK may require a separate install from the version signed by Play. Save artwork before uninstalling an app.

## Store materials

English metadata lives under `apps/mobile/store`. Keep Play release notes under 500 characters per language. Render the launcher mark and feature graphic with the following commands.

```sh
mkdir -p dist/store
cp apps/mobile/store/google-play/icon.png dist/store/icon.png
rsvg-convert apps/mobile/store/google-play/feature.svg -o dist/store/feature.png
```

## Store links

Use the static Cloudflare Pages site for the public listing.

| Language | Marketing and support | Privacy policy |
| --- | --- | --- |
| English | [Inkform](https://inkform.evuo.cc/en/) | [Privacy](https://inkform.evuo.cc/privacy/) |
| Spanish | [Inkform](https://inkform.evuo.cc/) | [Privacy](https://inkform.evuo.cc/privacidad/) |

The previous [GitHub Pages URL](https://nexckycort.github.io/inkform/privacy.html) remains available for existing listings. See the [landing guide](../apps/landing/README.md) for publishing and translation instructions.

## Initial iOS App Store release

The **Mobile release** workflow uploads the signed binary only. Run **Verify App Store release** to inspect processing, rights and availability. The initial setup workflow targets the Inkform 0.1.0 draft, Mexico Spanish storefront and free distribution outside France and mainland China. It changes pricing and age rating. Keep private review contact details out of the repository.

1. Run **App Store screenshots** on the release source. Inspect both simulator PNGs in the artifact before choosing `screenshots` and the capture run ID in **Manage App Store release**.
   Choose `walkthrough` in **App Store screenshots** to record `scripts/release/walkthrough.yaml` on an iPhone simulator. Set `app-run` to an earlier run to skip the build. App Review asks for a physical device, so always identify this video as a simulator recording.
2. Select `attach` and enter the processed iOS build number. Confirm export compliance, content rights, privacy responses, age rating, pricing and territory availability in App Store Connect. The app declares no non-exempt encryption in Info.plist. Reassess this declaration when adding encryption or changing dependencies.
3. Select `submit` with the same iOS build number to request review. The initial release is set to publish automatically after approval. Confirm the resulting review state.

## Resolve a native crash

Android frames look like `libinkform.so+0x5f2035`. Take the AAB with the version code in the report's `build` tag, from the workflow artifact or Play Console, and extract the symbols for the device's ABI from `BUNDLE-METADATA/com.android.tools.build.debugsymbols`. Then run `llvm-symbolizer` from the NDK:

```sh
llvm-symbolizer -f -C --obj=arm64-v8a/libinkform.so.sym 0x5f2035
```
