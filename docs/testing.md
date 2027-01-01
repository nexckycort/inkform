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

Bun covers project validation, history, draft subscriptions, dependency cycles on both platforms and gateway behavior with a simulated provider. Rust tests cover composition, brush masks, perspective, lighting cache invalidation, persistence and PNG output.

## Device walkthrough

1. Import a background from the gallery. Add two transparent PNGs through Layers. Check that the original still shows through both cutouts.
2. Move and resize each layer separately. Toggle visibility and change the stacking order. Check that undo and redo restore the composition.
3. Move one light, choose a second color and adjust intensity. Confirm that each completed drag adds one history entry. Hold the comparison control to check the original.
4. In Angle, swap Left and Right and drag the sphere and canvas. Check that highlights and shadows change sides while the artwork stays fixed. Repeat on a single layer, then apply a stencil. Reopen the app and inspect history.
5. Split by tone. Paint a selection, restore part of it, extract a layer and move it. Verify that pixels outside the selection are preserved.
6. Export the composition. Confirm the share sheet appears and cancel without sending. Save a local copy to check its dimensions when available.
7. Check gallery cancellation. For the optional gateway use a private test account and explicit generation.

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

The iOS production JavaScript bundle and ARM64 Rust static libraries for device and simulator were built. Both archives expose `ink_command`, `ink_draw` and `ink_free`. A macOS runner built the signed IPA with EAS. The archive contains cc.evuo.inkform version 1.0, build 1. Physical iOS testing and live model generation remain unverified.

The January 2027 stencil update was checked in a release build on the Android API 37 emulator. The walkthrough covered portrait conversion, gallery placement, mirroring, duplication, undo, brush shortcut replacement, trimming, inch conversion and the system PDF share sheet. Opening export from Brush originally exposed its slider through the print controls. The native modal isolates touch input and the retest changed the measured artwork dimensions while leaving Brush untouched.

A four-page 35 × 52.5 cm A4 PDF was inspected with Poppler. The 50 mm guide spanned 50.1 mm including stroke edges at 254 dpi. This is a digital scale check. Physical thermal output remains unverified. For this update the iOS JavaScript bundle and ARM64 device and simulator static libraries were built, with full iOS app testing pending.

## Anatomical wrap

1. Open a version 3 composition. Check that Wrap starts flat for every layer and the stored design looks unchanged. Select Try on photo. Verify cancel leaves the current entry intact.
2. Choose a photo with a distinct tapered silhouette. Center the design over it and tap Auto fit. Check position, scale and angle. Undo and redo, then hold comparison to see the same placement flat.
3. Choose Arm, Leg, Shoulder and Back. Test both directions of Taper and Bend, and extreme Curvature and Roundness. Drag to move, then adjust scale, rotation and opacity. Verify that each gesture adds one entry and that editing a duplicate leaves its source untouched.
4. Try a uniform photograph. A failed fit should leave placement unchanged and offer manual controls. Hide the background and confirm that Auto fit is unavailable.
5. Reopen and export PNG and PDF. The projection should match the settled canvas. A photo mockup contains the background, so return to the original design for a flat transfer.

Rust tests exercise seven synthetic contours with known angles, both bend directions, blank inputs, independent profile components, partial alpha, reflection, bounds, preview and export. The automated fit tolerance is one degree for these controlled examples. Further testing on real body photos with complex backgrounds and on physical iOS devices remains open.
