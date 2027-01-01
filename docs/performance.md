# Canvas performance

The renderer keeps one preview in flight and replaces pending work with the latest scene. Drafts use up to 460 pixels on the long edge. Settled previews use up to 1080 pixels, or 1800 when zoomed in. Export uses normalized project sources. Each worker's decoded image cache is capped at 80 MiB. SVG displays brush marks while Rust rasterizes the final mask.

## Repeatable measurements

1. Use release builds on the same device with the bundled 1024 × 1536 artwork. Repeat with a 3072-pixel image and a three-layer scene.
2. Measure cold start, gesture latency, dropped frames, peak memory and export time with Android Studio Profiler or Instruments. Record the device, OS version, thermal conditions, image dimensions, median and p95.
3. Move a light, switch light angles, drag a layer and zoom in. Confirm that detail returns after each gesture. Check that ten exports do not retain ten image buffers.
4. Repeat after each change. From `packages/graphics-rs`, run `cargo test --release render_illustration -- --nocapture` to measure warm CPU composition separately.

## Initial Android observations

Both release builds ran on the same x86_64 Medium Phone API 37 emulator with a 1080 × 2400 display. Starting from history entry 02 with studio lighting, eight alternating drags ran between (127, 1892) and (296, 2036) with a 180 ms pause. The sample includes new `dumpsys gfxinfo com.inkform framestats` records with zero flags. Duration spans IntendedVsync to FrameCompleted. Final PSS came from `dumpsys meminfo`.

| Build | Recorded frames | Median | p95 | Final PSS |
| --- | ---: | ---: | ---: | ---: |
| Initial | 61 | 152.9 ms | 200.9 ms | 94.8 MiB |
| Cached relief and scoped subscriptions | 66 | 66.9 ms | 100.3 ms | 91.5 MiB |

Every recorded frame exceeded the 16.7 ms budget for 60 Hz. The host was under memory pressure and each build ran once. These times include the graphics queue. They cannot establish touch-to-display latency or physical phone performance.

The engine previously recalculated relief on every light movement. It now reuses relief until scene geometry or content changes. Transient React updates are limited to the canvas and active controls. On the development host, 25 warm 307 × 460 renders of the same artwork went from 108.46 ms to 14.28 ms total. A Rust test compares output with the export path and verifies that moving a layer invalidates cached relief.

## Xiaomi light angle

The signed Android 1.0 (1) release ran on a Xiaomi 2107113SG running Android 14. With the bundled Aurora illustration, Split lighting on layer 1 and the Angle panel open, six alternating horizontal drags moved the first light across the sphere. Each drag covered 225 screen pixels in 750 ms.

The Android frame statistics sample spanned 9.545 seconds including pauses between gestures. The device reported 298 rendered frames and 3 missed deadlines (1.0%). Process PSS immediately after the sample was 341,074 KiB. This single run measures UI frame deadlines, not the time to render each new image or a sustained frame rate. It is not comparable to the emulator measurements above.

## Anatomical wrap

The Android release was sampled on the API 37 x86_64 Medium Phone emulator. All runs used the bundled 1024 × 1536 Aurora project with Studio lighting and the Original style. Each run used six alternating swipes from (444, 788) to (620, 858) with 220 ms pauses. Frame statistics were reset before each run, then collected immediately afterward along with process PSS.

| Surface and panel | Frames | Missed deadlines | Worst frame | PSS (KiB) |
| --- | ---: | ---: | ---: | ---: |
| Previous release, Layers | 38 | 18 | 51.4 ms | 123006 |
| Arm, Wrap before scoping subscriptions | 40 | 20 | 50.3 ms | 95975 |
| Arm, Wrap with scoped subscriptions | 41 | 20 | 50.3 ms | 97360 |
| Flat, Layers with scoped subscriptions | 42 | 23 | 66.9 ms | 93800 |

A separate pair of runs during compilation missed 32 of 39 flat frames and 28 of 41 wrapped frames. Host load and short samples limit interpretation. The scoped controls avoid reacting to unrelated position updates. The measurements do not establish a speedup or sustained 60 Hz. Physical device profiling and touch-to-display latency remain open.
