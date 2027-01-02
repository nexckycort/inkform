# Depth lighting

Lamps light the volume of the artwork. Each lamp has a position across the canvas and a depth, `z`, from behind the subject at -1 to in front of it at 1. The engine estimates depth on the device. It needs no account, download or network permission.

The previous renderer treated brightness as height. Every hair and crack became a ridge with a different color on each side. Light now comes from a smooth depth map, so drawn lines cannot create edges of their own.

## Implementation

The first lit render of an image runs Depth Anything V2 Small at up to 392 pixels on the long edge. The model is released after each estimate. Depth, slopes and paper are cached in memory for the twelve most recent images. Moving a lamp reuses them and computes only direction, distance and soft shadows. Previews up to 460 pixels use half the depth resolution.

- Scene lamps use one depth map composed from the visible layers, with their placement and masks. Ink and blended layers follow the surface below.
- Layer lamps use the depth of that layer. Their positions belong to the canvas, so moving, turning or mirroring the layer changes how it is lit.
- White paper around flash and inside closed gaps acts as a wall behind the subject. It receives light, color and cast shadows, and glows around a lamp behind the subject. This applies when at least half of the border is white. White areas that stand out in depth from the paper around them belong to the subject.
- Turning off **Background** keeps that paper white. Stencils, transfers, ink layers, blended layers and ink-only exports never light it.
- A lamp behind the subject darkens the front and brightens raised silhouettes near it.
- If the model fails, the image is lit as a flat surface.

Skin detection and Auto fit ignore layer lamps, because dark or colored light hides the skin they look for.

Depth is an estimate. Flat graphics, crowded flash sheets and ambiguous drawings can produce soft or misplaced shadows. Shading already drawn in the artwork remains, so a new lamp cannot fully reverse strong painted light.

## Project format

Version 6 adds `z` to every lamp and `backdrop` to every scene. Older projects start with the background lit. Older projects keep the direction of each lamp and place it in front of the subject. Lit designs look different after the update because the renderer changed. Version 6 also stops earlier apps from opening projects with skin masks, which they would discard on save.

## Model provenance

- The source is `onnx/model_int8.onnx` from the [ONNX Community export](https://huggingface.co/onnx-community/depth-anything-v2-small) of [Depth Anything V2 Small](https://huggingface.co/depth-anything/Depth-Anything-V2-Small), published under Apache-2.0. The file has 27,258,801 bytes. SHA-256 is `01aa7a23de3f4a0ee1a2bb9997e6918104c85a9f95dea46d27b9b3fb0c6b9001`.
- `scripts/models/depth.py` converts its 79 integer convolutions and matrix products to floating point with the same 8-bit weights. This is a modification. RTen 0.24 pads integer convolutions with 0 instead of the input zero point, which framed the depth map. Its dynamic quantization also panics on x86 processors without AVX2. `packages/graphics-rs/models/depth-anything-v2-small.onnx` has 27,198,030 bytes. SHA-256 is `8d65ca846d4b2587f4eab3e373f9e656e2c18839628220fa588d876061f8e03e`.
- On two local images the converted model on RTen correlated 0.997 and 0.991 with the 32-bit reference. The unmodified file reached 0.774 and 0.886. This is a conversion check, not a measure of depth accuracy.
- The notice ships in [ModelLicense.txt](../apps/mobile/assets/ModelLicense.txt).
