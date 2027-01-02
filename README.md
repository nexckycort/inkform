# Inkform

Inkform is a mobile tattoo editor for Android and iOS. Combine up to twelve images in one design, position the layers independently, and preview lighting, contrast, shadows and stencil effects. React Native handles the interface. A shared Rust engine composites the canvas on a worker thread.

## Combine your own images

1. Open **Studio** using the image-plus icon and choose **New from gallery**. Inkform keeps the previous design in the local library before switching. Change between [English and Spanish](docs/i18n.md) in this menu.
2. Choose **Layers → Add** for each additional illustration. Transparent PNGs let lower layers show through. The gallery can supply your own images. The bundled artwork is optional.
3. Select a layer, drag it on the canvas, then adjust its scale, rotation or opacity. Use the eye icon to check each element in isolation. Raise and lower change the stacking order.
4. Choose **Light** to position two colored lights for the whole composition or for a single layer. Choose **Color** to adjust that layer independently. **Style** offers contrast, graphite, black and stencil treatments. Hold the comparison control to see the original background.
5. **Export** offers opaque or transparent PNG, ink-only PNG, SVG and print-ready PDF. Imported images are normalized to a maximum long edge of 4096 pixels. The working design autosaves locally with up to 60 history entries.

## Studio

All editing runs on your device. No account, credits or server setup is required. Sharing, printing and transferring projects use the system destinations you choose.

- **Upscale** shows the target resolution before you confirm. It sharpens the visible composition and enlarges it up to 2×, with a maximum long edge of 4096 pixels. This combines visible layers into one image. Undo restores the original layers. Interpolation cannot recover missing detail.

- Open **Studio → Projects & clients** to save a version, duplicate a design, organize flash, add an appointment or prepare a quote. The [library guide](docs/library.md) covers local approvals and client history.
- Save or open an editable [project file](docs/portable.md) with source images, masks, lettering and undo history. Transfer files manually using the system file picker.
- **Add lettering** places text on a transparent layer. Select that layer and choose **Edit lettering** to change the font or words. See [native output](docs/output.md).
- **Brush → Mask** hides and reveals pixels on one layer. Choose [AI cutout](docs/local-cutout.md) to isolate a prominent subject locally. For plain backgrounds, use **Remove background**. For a specific object, paint it and choose **Keep object**. Color tolerance applies to the two color-based tools. Check fine lines before exporting.
- **Brush → Draw** provides pen, pencil and shading tips, with stylus pressure where available. Retouch a stencil on a separate correction layer. The stencil settings remain editable. Brush settings include smoothing, pressure response, stylus-only drawing and shareable presets.
- In **Layers** or **Wrap**, use two fingers to rotate and resize the active layer. Other tools use two fingers for viewport zoom.

## Organize, preview and share

- **Layers → Layer options** supports multiple selection, group movement, position locks, and seven blend modes. A reference stays visible for tracing but is excluded from artwork exports. Project files retain reference images.
- **Separate subject and background** runs the bundled U²-NetP model on the active layer. The resulting two layers share the original source and use complementary masks. This preserves previous masking. Moving the subject reveals a hole in the background. **Separate and rebuild background** also fills that hole with nearby texture. **Separate elements** splits a flash sheet into layers. See [skin, fill and separation](docs/skin-and-rebuild.md) and the [offline model review](docs/free-ai.md).
- **Studio → 3D body preview** applies the visible ink to an arm, forearm, thigh, calf, torso or neck. Drag to rotate it, move the design around the body, pick a skin tone or choose **360° sleeve**. **Share 360° video** creates an MP4 of a full turn on the device. Skia draws the textured geometry. These are generic models without physical measurements.
- **Studio → Import layered PSD** accepts 8-bit RGB raster documents with up to 12 layers and a 4096 px long edge. PSD export includes hidden artwork and omits references. Effects are rasterized per layer and can look different when recombined. Save a native project for editable adjustments.
- **History** can replay edits and share MP4 or animated PNG files. The recording uses up to 60 retained history entries through the selected version. It omits files marked as references anywhere in the retained history. Review the result before sharing.
- **Add lettering** supports local TTF and OTF files, tracking, curvature and warp. Keep the original font for future edits on another device.

## Prepare an appointment

- **Style → Stencil** starts with Fine, Bold, Portrait, Animal, Flower, Sculpture or Drawing. Adjust detail, line weight, line pattern, spacing and shadow dots independently. Classic retains the previous stencil effect.
- **Layers → Try on photo** places a rendered copy of the visible design on a chosen photo. Drag, change opacity, mirror or adjust X and Y. Undo the placement to return to the editable composition. **Ink on skin** multiplies the layer into the underlying photo so white paper disappears. Use **Wrap** to follow the underlying surface.
- **Brush** remembers three diameter shortcuts during an editing session. Hold one to store the current size. Tap to recall it.
- **Export → Print PDF** accepts width or height in centimeters or inches. Choose **Trim margins** to size the detected artwork. Near-white pixels with all channels at least 248 count as paper. Check the proof for stray marks. Tap two points on the preview to measure a section. **Mirror transfer** reflects the entire design before tiling.
- Print the PDF on A4, Letter, A3, Legal or Tabloid at actual size (100%). Check that the guide measures 50 mm. Each page has a 12 mm margin. Align neighboring sheets using the marks in the 8 mm overlap. The layout supports up to 36 pages. A warning below 150 ppi prompts a check of the original detail.

See [print profiles, multi-size proofs, stroke widths and separated passes](docs/stencil-print.md) and [system printer compatibility](docs/output.md).

See the [review findings and feature comparison](docs/competitive-research.md) for the motivation and remaining gaps.

## Wrap a tattoo around a body part

1. Choose **Wrap → Try on photo** or add a design above an existing photo in Layers. Select the design thumbnail. Drag its center onto the part of the body you want to cover.
2. Choose **Arm**, **Leg**, **Shoulder**, **Back**, **Sleeve**, **Elbow** or **Knee** as a starting point. **Auto fit** samples the visible layers below the design. It looks for two contrasting edges around the center and estimates position, rotation, scale, taper and bend. Starting from Flat uses the Arm curvature.
3. Use **Shape** to control how the sides recede, which end narrows, how the centerline bends and how the surface rounds toward the ends. In **Placement**, refine scale, rotation and opacity. The long axis of the wrap follows layer rotation.
4. Hold the comparison button to see the same placement flat. **Flat** clears only the surface settings. Undo reverses an entire automatic fit in one step. PNG and PDF include the current projection and all visible non-reference layers.

The **Mesh** tab moves nine control points. **Joint** adjusts flex and pivot. **Skin** controls texture, faded ink and suppression of areas that differ from the center sample. This simulates appearance and cannot predict healing. Choose **Keep on skin** to hide ink over clothes, hair and background. Use **Auto skin mask** for nearby skin colors, or **Cover-up** to estimate coverage of existing ink. These controls use color and shading cues and can miss skin or include clothing. **Live camera** follows position, rotation, scale and tilt near a textured anchor. Share a still from the preview. See the [camera guide](docs/live.md).

Auto fit runs locally on a reduced image. Clear silhouettes work best. Clothing, shadows, other tattoos, a cropped limb or a busy background can confuse the edge detector. For a broad back or shoulder, start with the manual profile. This is a photo simulation. Keep the original flat artwork for stencil printing.

**Split** separates the visible composition by tone into ink, shadows and color. Use the brush to isolate or erase a manually painted region. Both operations merge visible layers first. History retains the previous editable composition.

Lighting uses an on-device depth estimate, so lamps shade the volume of the subject instead of its lines. See [depth lighting](docs/lighting.md). Older projects retain their saved perspective. Recovery of truly hidden surfaces is outside the current feature set.

## Light and color

Use **Light → All** for the final composition or tap a numbered thumbnail to work on one layer. Studio, Front, Backlight, Split, Neon and Dusk each place two lights. Drag a numbered light over the design to move it. **Depth** takes the selected light from behind the subject to in front of it. A light behind the subject has a dark center. **Background** lets white paper receive light and shadow, which gives a backlight its glow. Turn it off to keep the paper white. Stencils and ink-only exports always keep it blank. Adjust color and intensity for each light. The power button switches off one light. Reset clears both lights on the selected target. Layer lights illuminate one layer and keep their place on the canvas when that layer moves. Global lighting runs after the layers have been combined.

**Color** edits the selected layer. Its three tabs provide the following adjustments.

| Tab | Controls |
| --- | --- |
| Balance | Temperature, green-to-magenta tint and saturation |
| Tone | Exposure from −2 to +2 EV, contrast and hue rotation up to 180° in either direction |
| Curves | RGB master curve and individual red, green and blue curves. Drag the three points vertically to adjust shadows, midtones and highlights. Linear resets one channel. |

Hold the eye in the Color panel to bypass only the current layer's color correction. Reset clears that layer's color settings while retaining its lights. Global monochrome styles can suppress layer colors. Use **Style → Original** to see them.

Version 5 adds masks, lettering, extended surface and stencil settings, and larger canvases. Version 4 anatomical settings remain intact. Opening versions 1 through 3 keeps every layer flat and preserves history, placement and the Classic stencil. Missing adjustments start neutral. Autosave upgrades the file. Earlier releases cannot edit the upgraded file.

## Get started

Install Git, Node 24, pnpm 12.21.0, Bun 1.5 and stable Rust with rustup. JavaScript tool versions are pinned in `mise.toml`. From a Git checkout, run the following command at the repository root.

```sh
pnpm install --frozen-lockfile
```

### Android

Use Linux or macOS with JDK 17, Android SDK 37, Build Tools 37.0.0, NDK 27.1.12297006 and CMake 3.22.1. Set `ANDROID_HOME` and add platform tools to your PATH.

```sh
rustup target add aarch64-linux-android x86_64-linux-android
cd apps/mobile/android
./gradlew :app:assembleRelease
```

Gradle runs Cargo for ARM64 and x86_64. The standalone APK is written to `app/build/outputs/apk/release/app-release.apk`. Local APK builds default to a development key. See [Mobile releases](docs/releases.md) for private signing, Expo credentials and store distribution. For development, run `pnpm start` and `pnpm android` in separate terminals from the repository root.

### iOS

On macOS, install Xcode, Ruby, Bundler and CocoaPods. The deployment target is iOS 15.1. Add `x86_64-apple-ios` for Intel simulators.

```sh
rustup target add aarch64-apple-ios aarch64-apple-ios-sim
cd apps/mobile
bundle install
(cd ios && bundle exec pod install)
cd ../..
pnpm ios
```

Xcode runs `scripts/ios-rust.sh` and links the static library. To install on an iPhone, open `apps/mobile/ios/Inkform.xcworkspace` and select a signing team.

## Repository layout

| Directory | Responsibility |
| --- | --- |
| `apps/mobile/src/editor` | Canvas, tools and gesture drafts |
| `apps/mobile/modules/inkform-engine` | TypeScript contract, Kotlin/JNI and Objective-C/C adapters |
| `packages/graphics-rs` | Composition, masks, project storage and PNG export |
| `packages/graphics-blood` | Unused experiment. Ignore it |
| `packages/core` | Scene model, Effect schemas, history and operations |
| `packages/theme` and `packages/i18n` | Interface tokens and language resources |

The workspace follows Trimo's pnpm layout, per-package lockfiles, Bun tests, Git hooks and local skills. Product-specific video skills are reference material. See the [attribution](docs/trimo-license.txt), [architecture decision](docs/adr/0001-shared-renderer.md), [test guide](docs/testing.md), [performance measurements](docs/performance.md) and [sample artwork prompt](apps/mobile/assets/illustration.md).
