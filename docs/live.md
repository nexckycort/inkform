# Live tattoo preview

Open **Wrap → Live camera** with a finished design. Grant access to the rear camera. Tap a textured spot on the skin, or drag to place the center of the artwork. Set **Size**, **Angle** and **Opacity** for the current view. **Center** moves the design back to the middle. Turn **Track motion** off for manual placement. Closing returns to the editor without changing the scene or history.

Use even light, a steady distance and slow movements. The tracker follows translation around one point. It cannot estimate depth, body shape, physical dimensions, rotation or changes in scale. Wrap effects already present in the artwork remain fixed. Low contrast, repeating textures, rapid movement, occlusion and the edges of the camera image can break tracking. The preview holds the last position on loss. Tap a clearer spot to resume. For a saved mockup, use **Try on photo** in Wrap.

## Data and lifecycle

The editor passes a snapshot to the modal. The preview requests a local transparent, ink-only PNG from the engine, which removes paper white. The same operation can reduce pale ink. The camera uses a downsampled copy. The temporary design PNG is removed on dismissal, retry or completion of an abandoned export. An abrupt process exit can leave a design export in app storage.

Android uses Camera2 with a TextureView and a matching YUV stream. iOS uses an AVFoundation preview layer and a video data output. Both match 81 luminance samples from a 33 × 33 pixel region within 12 pixels of the last position on each axis. The match compensates for brightness and rejects weak or ambiguous results. Rotation and view size changes update the aspect-fill mapping and restart the anchor.

Only status changes cross into JavaScript. The native view handles movement, draws the design and stops the camera when detached or when the app leaves the foreground. Camera frames are neither written to disk nor sent over the network. This feature requests no microphone access and has no capture or sharing action.

## Verification

Run `bun test apps/mobile/src/editor/live` to exercise session cancellation, cleanup and the C tracker with synthetic frames. For release checks use the same design on each device. Include a mid-range Android phone and a physical iPhone. Use an iPad for landscape testing because Inkform currently supports portrait on iPhone.

1. Deny access, close and reopen. Grant access in Settings, return and retry. Check that a device with no rear camera shows an error and the editor remains usable.
2. With networking off, open a design on white paper, then a transparent PNG. Check that skin shows through and the art has the correct aspect ratio and orientation. Verify dark ink and partial opacity.
3. Tap, drag, recenter and adjust all sliders. Move a textured target slowly in each direction. Check that the artwork follows the same direction. Cover the anchor and confirm loss, then tap to resume. Disable tracking and move the camera.
4. Rotate through supported orientations, including a 180° turn. Check that the video stays upright and tracks a newly selected spot. Repeat after backgrounding and returning.
5. Check that the camera indicator turns off on dismissal, app switch and screen lock. Close during startup and reopen repeatedly. Verify that no camera content appears in project history or the photo library. Check memory and frame timing using the [performance guide](performance.md).
