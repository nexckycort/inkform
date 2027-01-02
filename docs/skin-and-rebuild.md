# Skin, fill and element separation

These tools run on the device. They need no account, download or network permission.

## Keep a tattoo on skin

Place a design over a photo, select the design and open **Wrap → Skin → Keep on skin**. The engine finds bare skin in the visible layers below the design and hides ink over clothes, hair, jewelry and background. The result is saved as a separate mask, so brush masks stay editable. Move the design freely. Choose **Find skin again** after moving the photo. **Clear** removes the skin mask.

The mask uses canvas coordinates and applies only while a visible layer sits below the design. A flat export of the design alone ignores it. Reset the canvas angle before detecting skin. Dense existing tattoos can leave soft gaps. Use the brush or **Auto skin mask** when the photo has no clear skin.

## Fill from surroundings

Open **Brush → Select**, paint the area and choose **Fill from surroundings**. The engine matches patches from the rest of the layer, then adjusts their tone to meet the edge. Use it for stray marks, small objects and plain skin or paper. Large areas that cross several objects can look invented. A filled lettering layer becomes an image. Undo restores the text.

**Layers → Layer options → Separate and rebuild background** cuts out the subject and fills the space it leaves. This is a plausible texture, and cannot recover what the subject was hiding.

## Separate elements

**Layers → Layer options → Separate elements** gives each unconnected mark its own layer, in reading order. It suits flash sheets on plain or transparent paper. The result is limited to eight elements and the twelve-layer total. Marks that touch count as one. Paint an area in **Select** to extract a connected part.

## Implementation

The skin model takes a 256 × 256 RGB sample and returns six classes. The engine adds the body and face skin probabilities and upsamples them using the color edges of the photo. Inference shares the RTen thread pool with subject cutout.

Fill uses PatchMatch over an image pyramid with a maximum working edge of 384 pixels. Costs include hue so similar brightness alone cannot match skin to a wall. A harmonic correction spreads the edge difference across the area. Final pixels come from the layer at its full resolution.

## Model provenance

- The source is [MediaPipe Selfie Multiclass](https://huggingface.co/litert-community/MediaPipe-ImageSegmenter-Selfie-Multiclass), published under Apache-2.0. The TFLite file has 16,371,837 bytes. SHA-256 is `c6748b1253a99067ef71f7e26ca71096cd449baefa8f101900ea23016507e0e0`.
- `scripts/models/skin.py` converts it to ONNX and stores the weights as per-channel 8-bit integers. This is a modification. `packages/graphics-rs/models/skin.onnx` has 4,246,167 bytes. SHA-256 is `af104f7f731aad083cda3a9038ab8df2144c8fc4a89c30d9d46331f90d58a36e`.
- On five local photos the converted model agreed with the source class on 98% or more of pixels. On the three with bare skin, skin overlap (IoU) was 0.983 to 0.998. This is a conversion check. It does not measure accuracy across people, lighting or cameras.
- The notice ships in [ModelLicense.txt](../apps/mobile/assets/ModelLicense.txt).
