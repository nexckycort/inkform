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

## Verification scope

Android release testing covered the editor on an API 37 emulator and multi-image composition on a physical Android 14 phone. The English release was also installed and opened on the emulator. Debug development encountered a Metro connectivity issue on the emulator. The standalone release includes its JavaScript bundle.

The iOS production JavaScript bundle and ARM64 Rust static libraries for device and simulator were built. Both archives expose `ink_command`, `ink_draw` and `ink_free`. A macOS runner built the signed IPA with EAS. The archive contains cc.evuo.inkform version 1.0, build 1. Physical iOS testing and live model generation remain unverified.
