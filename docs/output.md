# Lettering and PDF printing

## Add lettering

Open Lettering and enter a name or phrase. Choose Script, Hand, Serif, Mono, Heavy or Narrow. Insert line breaks for up to four centered lines. The input limit is 80 UTF-16 code units, so some characters count twice. The white background in the preview shows contrast. The layer itself is transparent around the letters.

Adjust **Curve** to arch the lettering upward or downward. **Tracking** changes the space between letters. **Warp** stretches the center and compresses the edges, or does the reverse. **Reset lettering** returns the three controls to zero and keeps the words and font.

Choose **Import font** for a TTF or OTF file up to 16 MiB. Inkform keeps a local copy for future designs. A transferred project preserves the rendered lettering and a fingerprint of the font. To edit the text on another device, import the same font there or select a replacement.

Check the spelling before choosing Add lettering. Inkform saves a PNG with the chosen appearance. Move, resize, rotate or mirror it like another image layer. Select the layer and choose **Edit lettering** to update the words or typeface while keeping placement, color and light. Editing clears an existing mask, since letter shape and source dimensions can change. Undo restores the previous text and mask. Use separate layers to mix fonts. Font availability, fallback glyphs and spacing can vary by device. Check accents, joins, descenders and fine strokes at the intended print size.

## Print a PDF

1. Select the PDF paper size and design dimensions. Check the automatic orientation in the export preview. Check whether the transfer needs mirroring. Enable mirroring only once across the app and printer.
2. For a thermal printer, match the PDF resolution to the printer when using the 203 or 300 dpi option. Confirm the paper size is supported. A thermal export controls the artwork in the PDF. System printing needs an Android print service or AirPrint support on iOS.
3. Open system printing and choose the printer. Check paper, orientation, page count and single-sided output. Choose actual size or 100% when available and disable automatic scaling. The service can override page settings.
4. Print one test page and measure the 50 mm guide. If it differs, check paper and scaling before continuing. Align the marks on tiled pages with 8 mm of overlap.

Inkform passes the original PDF to the system. If a thermal printer only accepts jobs from its manufacturer's app, use Share PDF and open the file in a compatible app. For the Android PocketJet beta, see [direct Bluetooth printing](stencil-print.md#direct-bluetooth-printing-on-android).

## Native contract

- `NativeModules.InkOutput.localFonts()` lists the names and SHA-256 identifiers of imported fonts. `importFont()` opens a system file picker and resolves with the identifier or null on cancellation.
- `NativeModules.InkOutput.lettering(text, font, tracking, curve, warp, preview)` takes a platform font name or `local:<identifier>`. The three adjustments range from −1 to 1. A native worker lays out the text within 3072 × 1536 px at full size or a quarter of those dimensions for previews. Rust bends and stretches the image, expanding the transparent bounds to fit the result. The promise resolves with a local image URI for previews or `{ file, width, height }` for a saved layer. The editor queues only the latest pending preview and commits once on submission.
- Call `await NativeModules.InkOutput.print(path)` with the absolute PDF path from the engine export, without a URL scheme. Dismiss the export modal before presenting the iOS print controller. Keep the exported file available while the system is using it. The promise resolves to null when the print interface opens. Later cancellation, service errors and physical completion are handled by the system. Invalid files and presentation failures reject the promise.

## Acceptance checks

- Try all six fonts with a short name, accented letters and four lines. Verify blank input and five lines cannot be added. Check that a word matching an interface label stays unchanged when the app language changes.
- Import a font, restart, and reuse it. Try a damaged file and cancel the picker. Move each adjustment to both extremes, check the outer strokes and reset. Transfer the project and verify that reimporting the same file under another name restores editing.
- Place lettering over a photo, then undo, redo, reopen and export. Confirm that the photo shows through between strokes, only one history entry was added and the saved layer retains the selected appearance.
- Open portrait and landscape PDFs, a tiled PDF and a thermal PDF in the system print dialog. Check that page count and orientation match the export. Cancel and reopen. Verify scale with a physical printer before using the transfer.
