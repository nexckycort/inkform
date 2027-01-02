# Canvas performance

The renderer keeps one preview in flight and replaces pending work with the latest scene. Drafts use up to 460 pixels on the long edge. Settled previews use up to 1080 pixels, or 1800 when zoomed in. Export uses normalized project sources. Each worker's decoded image cache is capped at 80 MiB. SVG displays brush marks while Rust rasterizes the final mask.

## Repeatable measurements

1. Use release builds on the same device with the bundled 1024 × 1536 artwork. Repeat with a 3072-pixel image and a three-layer scene.
2. Measure cold start, gesture latency, dropped frames, peak memory and export time with Android Studio Profiler or Instruments. Record the device, OS version, thermal conditions, image dimensions, median and p95.
3. Move a light, change its depth, drag a layer and zoom in. Confirm that detail returns after each gesture. Check that ten exports do not retain ten image buffers.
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

## Local subject cutout

The Rust release engine ran on a Linux x86_64 host with three inference workers. A standalone probe used a zero-filled RGB tensor twice per process. Maximum resident memory was 66,812 KiB at 192 × 192, 84,160 KiB at 224 × 224 and 154,284 KiB at 320 × 320. These figures cover the probe process including inference, excluding the editor and full-resolution input and output buffers. The editor uses 192 × 192 for inference and samples the original layer when refining the edges.

A separate host check compared both brush actions on the same two illustrations and four photographs. It timed each native command once, from opening the source through saving the mask and preview, excluding import. The images ranged from 1400 × 933 to 1400 × 2100. AI cutout took 438–734 ms and color-based removal took 59–117 ms. These are host timings from a small sample. Device latency and peak memory require separate measurements on physical hardware.

On the API 37 Medium Phone emulator, the 420 × 420 three-layer test project used 132,813 KiB PSS before the first AI cutout and 135,121 KiB after it settled. The preceding release used 106,560 KiB before color removal and 103,946 KiB after it settled on the same project. These single samples use different actions across launches. They do not measure peak inference allocations or isolate the model's memory cost.

The signed universal APK grew from 43.3 MiB to 58.6 MiB. Both native libraries embed the model. The uncompressed ARM64 library grew from 2,408,344 to 10,007,504 bytes. The x86_64 library grew from 2,715,400 to 11,182,648 bytes. Store download sizes depend on the device and packaging.

## Depth lighting

On January 2, 2027 both release engines rendered the bundled 1024 × 1536 artwork with two lamps on the same Linux x86_64 host. Three alternating runs each took the median of 20 lamp positions after a warm-up render. The table shows the middle run. Other work on the host adds noise, mostly to settled renders.

| Render | Brightness relief | Depth lighting |
| --- | ---: | ---: |
| Gesture 307 × 460, scene lamps | 0.9 ms | 7.3 ms |
| Gesture 307 × 460, layer lamps | 7.5 ms | 10.4 ms |
| Settled 720 × 1080, scene lamps | 48.6 ms | 84.3 ms |
| Settled 720 × 1080, layer lamps | 63.4 ms | 74.2 ms |

The first lit render of an image also loads the model and estimates depth. It took 531 to 699 ms in four runs on this host. Peak memory of that process rose from 39 MB to 254 MB. The x86_64 library grew from 17.6 MB to 44.8 MB. Store download size remains unmeasured.

### Lamp gestures on a phone

On January 2, 2027 the release engines before and after this change rendered the same design on a Xiaomi 2107113SG with Android 14. A command line driver called the engine directly, so the times exclude the app, the bridge and the display. Gestures used every core. Settled renders ran on one Cortex-A78. The slow core is one Cortex-A55. Values are medians of 20 lamp positions.

| Render | Before | After |
| --- | ---: | ---: |
| Gesture 307 × 460, scene lamps | 14.7 ms | 6.5 ms |
| Gesture 307 × 460, layer lamps | 21.0 ms | 11.4 ms |
| Gesture 307 × 460, layer lamps, layer turned 15° | 22.5 ms | 17.8 ms |
| Gesture on the slow core, scene lamps | 73.5 ms | 38.5 ms |
| Gesture on the slow core, layer lamps | 105.7 ms | 54.5 ms |
| Settled 720 × 1080, scene lamps | 173.5 ms | 119.5 ms |
| Settled 720 × 1080, layer lamps | 128.2 ms | 79.9 ms |

Pixels of a row now share the light they read, and shadows reuse their step sizes. Every byte matched in 100 frames on the phone and 156 on a Linux x86_64 host. Peak memory stayed at 243 MB.

Splitting rows between threads was slower on the phone. Android moved the short tasks to slow cores, and layer gestures took 20 to 41 ms. Lamp rendering therefore stays on one thread.
