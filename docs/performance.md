# Canvas performance

The renderer keeps one preview in flight and replaces pending work with the latest scene. Drafts use up to 460 pixels on the long edge. Settled previews use up to 1080 pixels, or 1800 when zoomed in. Export uses normalized project sources. Each worker's decoded image cache is capped at 80 MiB. SVG displays brush marks while Rust rasterizes the final mask.

## Repeatable measurements

1. Use release builds on the same device with the bundled 1024 × 1536 artwork. Repeat with a 3072-pixel image and a three-layer scene.
2. Measure cold start, gesture latency, dropped frames, peak memory and export time with Android Studio Profiler or Instruments. Record the device, OS version, thermal conditions, image dimensions, median and p95.
3. Move a light, tilt the image, drag a layer and zoom in. Confirm that detail returns after each gesture. Check that ten exports do not retain ten image buffers.
4. Repeat after each change. From `packages/graphics-rs`, run `cargo test --release render_illustration -- --nocapture` to measure warm CPU composition separately.

## Initial Android observations

Both release builds ran on the same x86_64 Medium Phone API 37 emulator with a 1080 × 2400 display. Starting from history entry 02 with studio lighting, eight alternating drags ran between (127, 1892) and (296, 2036) with a 180 ms pause. The sample includes new `dumpsys gfxinfo com.inkform framestats` records with zero flags. Duration spans IntendedVsync to FrameCompleted. Final PSS came from `dumpsys meminfo`.

| Build | Recorded frames | Median | p95 | Final PSS |
| --- | ---: | ---: | ---: | ---: |
| Initial | 61 | 152.9 ms | 200.9 ms | 94.8 MiB |
| Cached relief and scoped subscriptions | 66 | 66.9 ms | 100.3 ms | 91.5 MiB |

Every recorded frame exceeded the 16.7 ms budget for 60 Hz. The host was under memory pressure and each build ran once. These times include the graphics queue. They cannot establish touch-to-display latency or physical phone performance.

The engine previously recalculated relief on every light movement. It now reuses relief until scene geometry or content changes. Transient React updates are limited to the canvas and active controls. On the development host, 25 warm 307 × 460 renders of the same artwork went from 108.46 ms to 14.28 ms total. A Rust test compares output with the export path and verifies that moving a layer invalidates cached relief.
