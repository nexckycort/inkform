# Testing

Run these commands at the workspace root.

```sh
pnpm tc
pnpm test
pnpm lint:fix
pnpm fmt:fix
pnpm test:rust
cargo fmt --manifest-path packages/graphics-rs/Cargo.toml --check
```

Bun covers project validation, history, draft subscriptions, offline enlargement sizes and dependency cycles on both platforms. Rust tests cover composition, brush masks, perspective, lighting cache invalidation, persistence and PNG output.

## Device walkthrough

1. Import a background from the gallery. Add two transparent PNGs through Layers. Check that the original still shows through both cutouts.
2. Move and resize each layer separately. Toggle visibility and change the stacking order. Check that undo and redo restore the composition.
3. Move one light, choose a second color and adjust intensity. Confirm that each completed drag adds one history entry. Hold the comparison control to check the original.
4. In Light, drag each numbered light over the design from one side to the other, then move Depth from Front to Behind. Check that highlights change sides, the center of the light turns dark and the artwork stays fixed. Zoom in and confirm that the light follows the canvas. Hold the comparison control and confirm that the lights disappear. On white paper, place a light behind the subject and toggle Background. Check that the paper glows and darkens only while it is on, and that a stencil keeps its paper white. Repeat on a single layer, then apply a stencil. Reopen the app and inspect history.
5. Split by tone. Paint a selection, restore part of it, extract a layer and move it. Verify that pixels outside the selection are preserved.
6. Export the composition. Confirm the share sheet appears and cancel without sending. Save a local copy to check its dimensions when available.
7. Check gallery cancellation. Choose Studio → Upscale on a layered 1024 × 1536 design. Cancel and confirm the canvas is unchanged. Repeat and accept. Expect one 2048 × 3072 layer. Undo to recover the editable layers.

## Layer adjustments

- Start with a version 1 composition. Reopen it after upgrading and check the history, transparency, transforms and existing global lights.
- In Light, reset All, then apply Split to a single cutout. Move each light and verify pixels outside the cutout remain unchanged. Switch to a second layer and apply a different preset.
- In Color, change temperature, tint, saturation, exposure, contrast and hue. Drag a curve midpoint on the red channel. Verify the eye control bypasses grading only while held. Undo the curve change and redo it.
- Reopen the project and export it. The native tests compare a layered preview against a decoded PNG and cover partial alpha, hidden layers, and cache invalidation after local light edits.

## Stencil and transfer checks

1. Open an existing version 2 project with the original stencil. Confirm it opens as Classic and preserves history. Switch to Stencil and compare Fine, Bold and Portrait. Drag each control and check that undo returns to the previous value.
2. In Layers, try the design on a photo. Duplicate, reflect, reposition and center the copy. Undo back to the original editable layers. Verify that canceling the picker changes nothing.
3. Save a diameter by holding a brush shortcut. Switch tools, return to Brush and recall it.
4. In Print PDF, set a 35 cm width for the 1024 × 1536 sample with full margins. Expect a 35 × 52.5 cm image, 74 ppi warning and four A4 sheets. Toggle mirror. Switch to inches and back. Confirm the layout stays fixed. Share locally and cancel.
5. Trim a white 200 × 300 canvas with a 100 × 200 mark. At 12 cm wide, expect a 24 cm height. Return to the full canvas and expect 18 cm. The Rust tests cover trimming, empty ink bounds, invalid crops, orientation, page limits and image reuse.
6. For printer acceptance, measure the calibration bar and check that adjacent transfer sheets line up. Check for lost fine lines and excessive shading on thermal paper.

## Verification scope

Android release testing covered the editor on an API 37 emulator and multi-image composition on a physical Android 14 phone. The English release was also installed and opened on the emulator. Debug development encountered a Metro connectivity issue on the emulator. The standalone release includes its JavaScript bundle.

The iOS production JavaScript bundle and ARM64 Rust static libraries for device and simulator were built. Both archives expose `ink_command`, `ink_draw` and `ink_free`. A macOS runner built the signed IPA with EAS. The archive contains cc.evuo.inkform version 1.0, build 1. Physical iOS testing remains unverified.

The January 2027 stencil update was checked in a release build on the Android API 37 emulator. The walkthrough covered portrait conversion, gallery placement, mirroring, duplication, undo, brush shortcut replacement, trimming, inch conversion and the system PDF share sheet. Opening export from Brush originally exposed its slider through the print controls. The native modal isolates touch input and the retest changed the measured artwork dimensions while leaving Brush untouched.

A four-page 35 × 52.5 cm A4 PDF was inspected with Poppler. The 50 mm guide spanned 50.1 mm including stroke edges at 254 dpi. This is a digital scale check. Physical thermal output remains unverified. For this update the iOS JavaScript bundle and ARM64 device and simulator static libraries were built, with full iOS app testing pending.

## Anatomical wrap

1. Open a version 3 composition. Check that Wrap starts flat for every layer and the stored design looks unchanged. Select Try on photo. Verify cancel leaves the current entry intact.
2. Choose a photo with a distinct tapered silhouette. Center the design over it and tap Auto fit. Check position, scale and angle. Undo and redo, then hold comparison to see the same placement flat.
3. Choose Arm, Leg, Shoulder and Back. Test both directions of Taper and Bend, and extreme Curvature and Roundness. Drag to move, then adjust scale, rotation and opacity. Verify that each gesture adds one entry and that editing a duplicate leaves its source untouched.
4. Try a uniform photograph. A failed fit should leave placement unchanged and offer manual controls. Hide the background and confirm that Auto fit is unavailable.
5. Reopen and export PNG and PDF. The projection should match the settled canvas. A photo mockup contains the background, so return to the original design for a flat transfer.

Rust tests exercise seven synthetic contours with known angles, both bend directions, blank inputs, independent profile components, partial alpha, reflection, bounds, preview and export. The automated fit tolerance is one degree for these controlled examples. Further testing on real body photos with complex backgrounds and on physical iOS devices remains open.

## Studio and project format 5

The Android release walkthrough used an API 37 emulator and an existing version 4 photo composition. It retained both layers, restored Spanish on restart, saved and reopened a named library version, moved a mesh pin and undid the move. During camera startup the Android image decoder initially divided by zero. After initializing the sampling factor to one, the camera opened, reported a lost anchor on a featureless surface and allowed manual placement. Closing returned to the editor.

A second pass inserted lettering, changed its typeface, saved a revision through Android's folder picker and reopened it with all three layers. The 203 dpi thermal option opened the system print dialog with a one-page A4 PDF. The job was canceled before printing. In a 12 cm square preview, two taps half a width apart measured 6 cm. Mirroring preserved the reading and switching to inches displayed 2.36 in. The [project transfer](portable.md), [live camera](live.md), [library](library.md), [lettering](output.md) and [stencil](stencil-print.md) guides list the operating limits and follow-up checks.

On the emulator, removing the background affected the photo layer and undo removed its mask. A drawing appeared as a new history entry. The Rust transfer test interrupts a file at nine offsets, checks the receiving journal and directory after each failure and then recovers the complete file with its hidden lettering and mask.

Repeat on physical Android and iOS hardware with a pressure-sensitive pen. Check manual project transfer in both directions, including unavailable files and unsupported files. Compare tracking under motion and occlusion. Verify real thermal output.

## Product acceptance targets

These are targets for a field trial. Report the sample size and failures next to each measurement. Keep participant information and artwork outside source control.

| Target | Procedure |
| --- | --- |
| Prepare a standard stencil in under 30 seconds | Time from selecting an image to a correctly sized, shareable PDF. Report the median and slowest run across the same original images on each phone. |
| Sustain 60 fps on a mid-range phone | Use the [performance protocol](performance.md) and a 60 Hz screen. Measure new canvas frames separately from UI refreshes and include dropped frames and input latency. |
| At least 95% of transfers print to scale on the first attempt | Print 20 or more jobs across 203 and 300 dpi devices. Record the requested and measured lengths, page seams, driver, scaling settings and retries. Agree on acceptable deviation before printing. |
| Recover every saved project | Interrupt saves at different points. Restore from versions and portable files. Compare layer count, source images, masks, lettering, undo history and a rendered reference. Confirm rejected imports leave the working canvas intact. |
| At least 8 of 10 artists prefer Inkform | Compare anonymized, randomized results at the same size and resolution using the same printer. Include portraits, fine drawings, joints and full sleeves. Allow ties and record the reason for each choice. |

## Local subject cutout

1. Install the release build with networking disabled. Open the sample, choose Brush → Mask and tap AI cutout without painting. The first use should need no downloads or credentials. Verify that a cutout leaves the layer's transform, lighting and color intact.
2. Compare the result with Remove background on the same starting layer. Use both a solid background and a complex scene. Compare the edges, hair, highlights and thin ink strokes at full resolution. Color tolerance applies only to the color selection tools.
3. Paint an area to hide and apply the mask. Run AI cutout. Hidden pixels must remain hidden. Undo once to return to the manually edited mask, then redo. Use Reveal to bring back fine detail, reopen the project and export a transparent PNG.
4. Hide the selected layer. The cutout action should be disabled. A solid image should leave the previous state untouched and suggest manual alternatives. Check that both the Android release and iOS app include ModelLicense.txt.

The Rust release suite executes the embedded model on the sample artwork, including a preexisting mask with hidden and partially visible pixels. It compares source bytes, mask dimensions and preview dimensions. It also checks that blank and hidden inputs create no files.

The signed Android release was installed over the offline editor on the API 37 emulator. The existing photo, design and text layers reopened. AI cutout produced a mask on the photo, undo disabled Clear mask and redo restored it. A Reveal stroke created a separate history entry. Undoing both edits restored all three original layers. Both APK and AAB contained identical model bytes in the ARM64 and x86_64 engine libraries. The APK had no Internet permission. The unsigned Xcode release job built the iOS app and checked its executable, embedded bundle and license. Physical iOS inference remains untested.

## Error reports and feedback

1. Build a release with a development key, `NEXO_KEY=pk_dev_… ./gradlew assembleRelease`. Open Studio and check that Help and feedback appears. Build without the key and check that it does not.
2. Send a suggestion online, then a problem report in airplane mode. Expect the queued message to arrive in Nexo after reconnecting.
3. Cause a failure and find it in the development environment of Nexo with its area, version, build number and device. Check that it contains no file locations or client details.
4. Turn off error reports, restart the app and check that the choice remains and that another failure is not sent.
5. End the process with `adb shell kill -SEGV <pid>` on an emulator with root. Open the app again and expect a `SIGSEGV` report with its build and stack. Repeat with error reports off and expect none.

The SDK repository tests the crash recorder. Bun tests run the installed SDK and check the requests, the limit per failure, recovery of pending reports and the saved choice.

## Skin, fill, elements and turntable

1. Place a design over a photo of a clothed person. Run Wrap → Skin → Keep on skin. Check that ink leaves clothes, hair and background. Move the design and confirm the mask stays with the photo. Undo and redo, clear the mask, then reopen and export.
2. Run Layer options → Separate and rebuild background. Hide the subject and inspect the fill. Separate a flash sheet and check that each unconnected mark becomes a layer.
3. In Brush → Select, paint across part of a line on plain paper and fill it. The paper must stay clean around the cut. Repeat on skin.
4. In 3D body preview, try each body and skin tone, move the design around the body and share the video. Check for a full turn without banding.

On January 2, 2027 this walkthrough ran in a release build on an Android 13 x86_64 emulator in English, with a partial check in Spanish. The APK requests no Internet permission. Keep on skin took under one second on that host. The 48-frame video took about two seconds. The emulated camera confirmed placement, angle, loss on a repeating pattern and the shared photo. The shared photo previously lost the aspect correction of the camera image. Tilt was checked only with synthetic frames, where C and Kotlin gave identical poses. Physical phones, iOS and low-end timing remain untested.

## Depth lighting

1. Import a portrait and a flash design on white paper. Apply Studio, Split and Neon. Zoom in on hair and fine lines. They must not gain colored edges, and the paper must stay white.
2. Drag a lamp from left to right. The lit side must follow it without stalls. Repeat on a low-end phone and record the first render separately.
3. Light a photo of a person, place a design over it and run Keep on skin. The result must match the unlit photo.
4. Open a project saved by an earlier version with lamps on. Check their direction, then save, reopen and export.

Rust tests cover lamp position, paper, colored edges, depth at the border and detection on a lit photo. The engine suite also passed on an Android 13 x86_64 emulator without AVX2. The app itself, physical phones and iOS remain untested.
