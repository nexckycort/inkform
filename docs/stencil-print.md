# Stencil and print preparation

## From artwork to a transfer

1. Select **Style → Stencil** on the flat source artwork. Use **Fine** or **Bold** for general contours. **Portrait** smooths skin detail and weights the red channel, **Animal** retains short strokes, **Flower** emphasizes color boundaries, and **Sculpture** uses broader ridges. **Drawing** thresholds dark marks directly to avoid tracing both sides of an existing line. Choose the subject yourself.
2. Adjust detail, line weight and shadow dots. Under **Pattern**, choose **Solid**, **Dash** or **Dot**. Spacing follows traced strokes. At junctions and broken lines the pattern can restart. A preview uses a reduced image, so inspect the full output before printing.
3. Check the edges and mask stray marks. Keep the photo mockup separate from the transfer. Use Layer options to mark photos as references. The proof and transfer exclude them.

## Measure a section

Choose PDF or SVG and set the physical size. Tap two points on the preview to estimate the printed distance between them. A third tap starts another measurement. The distance follows changes in size, units and mirroring. Trimming margins or restoring the full canvas clears both points. Marks stay out of the export. For a proof sheet, the reading refers to the 100% copy. Touch precision and printer scaling affect the result. Verify critical measurements on paper.

## Calibrate a printer

1. In **Print PDF**, choose **No correction**. Print a sheet at 100% with page fitting disabled. Measure the distance between the centers of the two end ticks on the 50 mm guide.
2. Tap **Add printer**, enter a unique printer name and the measurement in millimeters, then save. Readings outside 40–60 mm usually indicate a paper or scaling mismatch. Check settings before repeating.
3. Select the saved profile whenever you open Export. Profiles stay on this device. **No correction** clears the selection and allows adding another printer. Select a profile and tap **Edit printer** to update or delete it. Select the matching device separately in the print dialog.
4. Print the corrected PDF with the same settings. Verify a known artwork dimension. The guide stays at 50 mm in the PDF so you can repeat the measurement. The preview ruler shows expected physical size. For example, a 48 mm reading produces a 125 mm PDF image for a 120 mm target. The same factor applies to target line width. Check sheet count after correction.

The correction assumes uniform scaling on both axes. It applies to printed and shared PDFs only. It cannot remove feed distortion or ink spread. The corrected PDF must still meet the engine's size and line width limits.

## Outputs

- **PNG** exports at project resolution. Choose Paper for an opaque background, Transparent for layer transparency or Ink only to remove white, including highlights.
- **SVG** traces dark areas as closed, filled paths with holes for white regions. It uses a luminance threshold of 128, preserves the pixel contours and assigns physical dimensions in millimeters. Complex traces over 16 MiB are rejected. Reduce detail or shadow dots and try again.
- **Print PDF** supports A4, Letter, A3, Legal and Tabloid. Set the desired width or height, choose whether to trim white margins and mirror for transfer, and check the sheet layout. Export a PDF or choose **Print now** to open the platform print dialog. Printer compatibility depends on the installed print service.
- **Separate** produces all outline sheets followed by registered fine detail and shadow sheets. A second low-detail contour pass identifies the strongest lines. Other strokes move to Details. A high-contrast drawing may have no lighter lines to put on this sheet. This option requires a Stencil style with shadow dots above zero. The 36-page limit includes all three passes. Align matching rows and columns by their registration marks.
- **Proofs** places 100%, 85% and 70% copies on one sheet, in order from left to right or top to bottom. If they do not fit, reduce the target size or increase paper size. Proofs use the combined artwork and original weight.
- **203 dpi** and **300 dpi** embed one-bit black-and-white artwork at the chosen thermal resolution. They preserve dark marks when reducing resolution, which can also join nearby lines. Check dense areas on paper. The 60-megapixel thermal limit applies before tiling.
- For stencil PDF and SVG output, a **target line width** replaces the weight slider for the final contour. Inkform thins contours and expands their centerlines to the nearest source pixel. The supported range is 1–32 pixels. The target is approximate on diagonals, intersections, heavy fills, and when printer resolution is lower than source resolution.

## Acceptance checks

Use full size or 100% print scale with no additional page fitting. Measure the 50 mm bar and inspect page seams against the 8 mm overlap. Check the same fine line, shaded portrait and solid drawing at both thermal resolutions. Compare separated marks against the combined print. Measure a straight line of known width and verify a multi-size proof against its intended dimensions.

Run `bun test packages/core/src/stencil.test.ts` and `cargo test --release --manifest-path packages/graphics-rs/Cargo.toml print` for saved settings, profile validation, digital geometry, path tracing, one-bit PDF resources and registered passes. Physical printer accuracy and device-specific scaling need hardware validation.

## Direct Bluetooth printing on Android

This experimental path targets Brother PJ-863 and PJ-883 only. Physical printer behavior remains unverified. Follow the [Brother raster command reference](https://download.brother.com/welcome/docp000660/cv_pj_eng_raster_130.pdf) and [PocketJet specifications](https://support.brother.com/g/s/es/htmldoc/mprint/pj800/uken/PDF/PDF.pdf#page=188) for device setup and supported protocols.

1. Pair the printer in Android settings using Bluetooth Classic. Keep its model name visible. Configure cut-sheet mode and load Letter thermal paper.
2. Choose **Print PDF**, **Letter**, **Artwork** and **300 dpi**. Use a single portrait sheet. Select the matching calibration profile or start with **No correction**.
3. Tap **Paired Bluetooth printers**. Allow nearby devices when asked. Inkform lists paired devices by model name and the last two address bytes. A name can be changed, so confirm the actual printer before tapping **Send**.
4. Check the paper before retrying. The app reports data delivery to the socket. It cannot confirm paper feed, ink coverage or print completion. Measure the guide and inspect orientation, edge clipping and fine lines.

Android renders the exported PDF locally at 300 dpi, centered in a 2464 × 3200 dot printable area. The app sends monochrome raster commands over SPP. No scanning, pairing, or address storage is performed by Inkform. For other printers, page layouts and iOS use **Print now** or **Share PDF**.

To test the byte stream without hardware, run the following from the repository root.

```sh
cd apps/mobile/modules/inkform-engine
kotlinc android/PocketJetRaster.kt tests/PocketJetRasterTest.kt -include-runtime -d /tmp/pocketjet.jar
java -jar /tmp/pocketjet.jar
```
