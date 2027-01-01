# On-device subject cutout

## Choose the right mask

Open **Layers**, select a visible photo or illustration, then open **Brush → Mask**. Apply or undo any unfinished strokes to reveal the automatic options.

- **AI cutout** finds a prominent subject on the selected layer, even against a varied background. Use it before placing a portrait, animal or illustration in a composition. The model may include clothing, omit thin lines or combine several subjects. It does not identify skin or infer what is behind the subject.
- **Remove background** follows connected colors from the edges. Try this first on uniform paper and fine tattoo flash. Adjust **Color tolerance** to control how much of the background it removes.
- **Keep object** starts from a mark you paint. It follows connected colors and uses the same tolerance control.

A cutout edits only the layer mask. Existing hidden areas stay hidden, and the source file does not change. Use **Hide** or **Reveal** to paint corrections, then **Apply mask**. **Undo** returns to the previous mask. **Clear mask** removes all masking on that layer. If the subject is ambiguous, try a manual selection or a different photograph.

For a cutout to use in another app, hide the other layers and choose **Export → PNG image → Transparent**. Paper export fills transparency with white.

## Implementation

The model runs on demand on the native command worker. The first request loads [U²-NetP](https://github.com/xuebinqin/U-2-Net) using [RTen](https://github.com/robertknight/rten). The Rust library embeds the weights in both platform builds. The model and the three-thread inference pool are reused. No network request, account, token or first-run download is required. Project files store the resulting mask and remain readable by other version 5 editors without the model.

The fully convolutional network runs on a 192 × 192 RGB sample. The upstream export declares 320 × 320 and computes resize targets from the input at runtime. Rust composites transparent samples against white, normalizes the input channels and checks the output dimensions and score range. It interpolates the first probability map using spatial and color distances at the original layer resolution. The result intersects the existing mask before saving. Uniform inputs and nearly empty results fail without committing an edit.

## Model provenance

- The [unmodified ONNX file](https://github.com/danielgatis/rembg/releases/download/v0.0.0/u2netp.onnx) is distributed by rembg. Its upstream [session configuration](https://github.com/danielgatis/rembg/blob/main/rembg/sessions/u2netp.py) identifies the download and normalization parameters.
- The file in `packages/graphics-rs/models/u2netp.onnx` contains 4,574,861 bytes. SHA-256 is `309c8469258dda742793dce0ebea8e6dd393174f89934733ecc8b14c76f4ddd8`.
- [Model and runtime notices](../apps/mobile/assets/ModelLicense.txt) ship with the app. Update the notices, source information, file digest and release checks together when changing models.
