# Offline AI for Inkform

Update, January 2, 2027: Selfie Multiclass now ships for still photos in an 8-bit form of 4.2 MB. See [skin, fill and separation](skin-and-rebuild.md). The review below predates that work.

Keep [U²-NetP for subject cutout](local-cutout.md). For tattoo placement, test **MediaPipe Selfie Multiclass on a still photo** first. Intersect body-skin confidence with the user’s selection and allow brush corrections. The smaller binary Selfie model includes clothes. For [live preview](live.md), keep local patch tracking and test Pose Lite as an optional hint when enough of the body is visible.

Local inference needs no API account or per-image server payment. Budget for app size, native integration, device testing, memory, battery and time spent correcting mistakes. The figures below come from publishers or the checked-in asset. No Inkform device benchmarks were run for this review. File sizes exclude runtimes and working memory.

## Code and model rights

Check the exact artifact before commercial distribution. A repository license can leave the status of separate downloads unclear. “Verify” means the sources below do not explicitly resolve redistribution for the named weights. It does not imply a ban.

| Candidate | Code | Evidence for weights |
| --- | --- | --- |
| MediaPipe Selfie | [Apache-2.0](https://github.com/google-ai-edge/mediapipe) | Google links cards for [Square](https://huggingface.co/litert-community/MediaPipe-ImageSegmenter-Selfie-Square) and [Multiclass](https://huggingface.co/litert-community/MediaPipe-ImageSegmenter-Selfie-Multiclass). Both state Apache-2.0 and identify files by digest. |
| MediaPipe Pose | [Apache-2.0](https://github.com/google-ai-edge/mediapipe) | [Pose Landmarker Lite](https://huggingface.co/litert-community/MediaPipe-PoseLandmarker-Lite) identifies the two-model bundle as Apache-2.0. |
| Depth Anything V2 Small | [Apache-2.0](https://github.com/DepthAnything/Depth-Anything-V2) | The [authors](https://github.com/DepthAnything/Depth-Anything-V2#license) explicitly cover Small under Apache-2.0. Base, Large and Giant are CC-BY-NC-4.0. Exclude them from commercial builds. |
| MobileSAM v1 | [Apache-2.0](https://github.com/ChaoningZhang/MobileSAM) | The repository includes [mobile_sam.pt](https://github.com/ChaoningZhang/MobileSAM/tree/master/weights). No separate weight terms identified. Verify coverage of the checkpoint and inherited components. |
| MODNet | [Apache-2.0](https://github.com/ZHKKKe/MODNet#license) | The authors explicitly include models and demos in the Apache-2.0 grant, excluding GIFs in doc/gif. |
| Real-ESRGAN | [BSD-3-Clause](https://github.com/xinntao/Real-ESRGAN) | Verify coverage of the selected [release weights](https://github.com/xinntao/Real-ESRGAN/blob/master/docs/model_zoo.md), including realesr-general-x4v3. Review any face enhancer separately. |
| U²-NetP | [Apache-2.0](https://github.com/xuebinqin/U-2-Net) | The authors link an external PyTorch checkpoint. Inkform ships a [rembg ONNX conversion](https://github.com/danielgatis/rembg/blob/main/rembg/sessions/u2netp.py). Verify the original grant and conversion provenance alongside the [shipped notices](../apps/mobile/assets/ModelLicense.txt). |

Record the source URL, revision, digest, grant, conversion steps and modifications for each binary. Preserve applicable copyright, license, disclaimer and attribution notices. Check runtime dependencies separately.

## Placement and occlusion

- [MediaPipe Image Segmenter](https://ai.google.dev/edge/mediapipe/solutions/vision/image_segmenter) supports bundled TFLite assets on Android and iOS. Square and Multiclass both take 256 × 256 inputs. Square is about 250 KB and predicts a person silhouette. Multiclass is 16.37 MB and distinguishes body skin, face skin, hair and clothing among six classes. Google reports Pixel 6 CPU/GPU latency of 33.46/35.15 ms for Square and 217.76/71.24 ms for Multiclass. At 30 fps the whole frame has 33.3 ms. Run masks asynchronously on selected frames or stills. Test cropped limbs, sleeves, existing ink and mixed lighting. A skin label alone cannot tell which overlapping arm should receive ink.
- [Pose Landmarker Lite](https://ai.google.dev/edge/mediapipe/solutions/vision/pose_landmarker) uses a 5.78 MB FP16 task bundle. Run the native detector and landmark tracker for one person. Use elbow and wrist visibility to decide whether to suggest a forearm axis from the 33 landmarks. Reject uncertain or cropped joints. Joint positions cannot establish skin curvature or print dimensions.
- [Depth Anything V2 Small](https://huggingface.co/depth-anything/Depth-Anything-V2-Small/tree/main) has 24.8 million parameters and a 99.2 MB checkpoint. Try [Apple’s Core ML conversion](https://huggingface.co/apple/coreml-depth-anything-v2-small) on iOS and validate a matching Android conversion against the [reference implementation](https://github.com/DepthAnything/Depth-Anything-V2). Cache relative depth per still for broad shading or overlap cues. Smooth forearms may have weak depth gradients. Never derive circumference or stencil scale from this output.

## Selection and enlargement

- **U²-NetP** already runs in Rust through RTen on a 192 × 192 sample. The embedded file is 4,574,861 bytes. Reuse its editable mask for a prominent subject. Saliency can merge objects or lose thin strokes. Prefer connected background removal for clean paper.
- **MobileSAM** adds point or box prompts when saliency picks the wrong object. The [authors](https://github.com/ChaoningZhang/MobileSAM) report 9.66 million parameters (about 39 MB of FP32 values) and 12 ms on a GPU. That timing gives no phone guarantee. The [ONNX exporter](https://github.com/ChaoningZhang/MobileSAM/blob/master/scripts/export_onnx_model.py) takes image embeddings. Deploy the encoder too, cache its output per source and rerun only the decoder for taps. Measure first-tap delay separately. Expect brush cleanup around fine outlines.
- **MODNet** estimates soft portrait alpha for hair and translucent edges. Try the [project’s ONNX conversion](https://github.com/ZHKKKe/MODNet/tree/master/onnx) on demand if portrait edges justify a second cutout model. The [paper’s 67 fps](https://arxiv.org/abs/2011.11961) used a GTX 1080 Ti. Benchmark mobile memory and latency independently. It does not isolate bare skin or arbitrary tattoo designs.
- **Real-ESRGAN** can improve mockups but may invent texture, close gaps or alter lettering. Try the [compact general x4v3 variant](https://github.com/xinntao/Real-ESRGAN/blob/master/docs/model_zoo.md) and compare native overlapping tiles with the [reference](https://github.com/xinntao/Real-ESRGAN). A 2048 × 2048 input at 4× produces 8192 × 8192 pixels, or 256 MiB for one RGBA8 output alone. Cap dimensions, inspect seams and allow cancellation. Keep stencil and print output on original sources by default.

## Trial and release checks

1. Bundle pinned assets for first-launch airplane mode. Load lazily on a native worker, reuse sessions, coalesce requests and discard stale results. Keep frames and tensors out of JavaScript. Test operator support and numerical parity before choosing a runtime.
2. Use local synthetic or licensed fixtures. Send no artwork, frames, embeddings or masks to external services. Compare the same designs before and after in release builds on low-end and mid-range Android devices and physical iPhones using the [performance guide](performance.md).
3. Measure installed size delta, cold start, warm p50/p95 latency, peak memory, dropped frames and sustained heat. Compare CPU and accelerated paths. Check leakage onto clothes, missed skin across skin tones, drift, edge corrections and changes to fine gaps or lettering. Compare correction time against manual editing.
4. Disable suggestions on failure or low confidence. Commit only accepted edits, preserve undo and export from project sources. Ship only if editing time improves without degrading canvas response or print fidelity.
