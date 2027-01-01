# Live tattoo preview

Open **Wrap → Live camera** with a finished design. Grant access to the rear camera. Tap a textured spot on the skin, or drag to place the center of the artwork. Set **Size**, **Angle** and **Opacity** for the current view. **Center** moves the design back to the middle and resets tracked rotation and zoom while retaining the slider settings. Turn **Track motion** off for manual placement. Closing returns to the editor without changing the scene or history.

Use even light and slow movements. The tracker follows translation, in-plane rotation and uniform scale around the anchor. It cannot estimate depth, body shape, physical dimensions or perspective. Wrap effects already present in the artwork remain fixed. Low contrast, repeating textures, rapid movement, occlusion and the edges of the camera image can break tracking. The preview holds the last accepted position, angle and size on loss. Tap a clearer spot to resume from that pose.

Choose **Share photo** to open the system share sheet with a still of the camera and overlay, without controls. Hold still during capture. This is a preview-resolution mockup. Use **Try on photo** in Wrap for an editable composition. Video recording is unavailable.

## Data and lifecycle

The editor passes a snapshot to the modal. The preview requests a local transparent, ink-only PNG from the engine, which removes paper white. The same operation can reduce pale ink. The camera uses a downsampled copy. The temporary design PNG is removed on dismissal, retry or completion of an abandoned export. An abrupt process exit can leave a design export in app storage.

Android uses Camera2 with a TextureView and a matching YUV stream. iOS uses an AVFoundation preview layer and a video data output. Both match 81 luminance samples from a 33 × 33 pixel reference. The search starts within 12 pixels of the last position on each axis, then refines translation, angle and scale together at two step sizes. Scale is limited to 0.5–2 times the pose at anchoring. The original samples stay fixed to limit drift. Normalized correlation compensates for brightness. Weak or ambiguous matches freeze motion and three consecutive misses end tracking. Invalid initial anchors and centers leaving the preview fail immediately. Rotation and view size changes update the aspect-fill mapping and restart the anchor.

Only status and capture results return to JavaScript. The native view handles movement, draws the design and stops the camera when detached or when the app leaves the foreground. Preview processing stays local and uses no microphone. Only **Share photo** creates a composite. iOS hands an in-memory image to the share sheet. Android grants temporary read access to a JPEG in app cache and schedules deletion after ten minutes so the receiving app has time to read it. If the process exits, the next preview clears expired captures. Inkform never adds a camera frame to the project or automatically saves it to Photos.

## Verification

Run `bun test apps/mobile/src/editor/live` to exercise session cancellation, cleanup and the C tracker with synthetic frames. For release checks use the same design on each device. Include a mid-range Android phone and a physical iPhone. Use an iPad for landscape testing because Inkform currently supports portrait on iPhone.

1. Deny access, close and reopen. Grant access in Settings, return and retry. Check that a device with no rear camera shows an error and the editor remains usable.
2. With networking off, open a design on white paper, then a transparent PNG. Check that skin shows through and the art has the correct aspect ratio and orientation. Verify dark ink and partial opacity.
3. Tap, drag, recenter and adjust all sliders. Move a textured target slowly in each direction, rotate it clockwise and counterclockwise and move it closer and farther away. Check that the artwork follows the same direction. Cover the anchor and confirm loss, then tap to resume. Disable tracking and move the camera.
4. Rotate through supported orientations, including a 180° turn. Check that the video stays upright and tracks a newly selected spot. Repeat after backgrounding and returning.
5. Share a still with a rotated, partially transparent design off center. Compare crop and placement with the preview in portrait and landscape. Repeat in manual mode and after loss. Cancel the share sheet and check that movement resumes.
6. Check that the camera indicator turns off on dismissal, app switch and screen lock. Close during startup and reopen repeatedly. Verify that no camera content appears in project history or the photo library. Check memory and frame timing using the [performance guide](performance.md).
