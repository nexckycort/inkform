# Portable projects and device sync

Choose **Studio → Save project file** to create an editable `.inkform` document. The document includes all images and masks used by any undo or redo step. Hidden and erased content can be recovered. Use a flattened export to show only the visible artwork. Portable files contain no access code, linked folder, client record or approval. Text, photographs and layer names may themselves contain personal information. Files are unencrypted.

## Work on two devices

1. Open **Studio → Sync folder** and choose a folder in a provider that supports read/write folder access. Select the same folder on the other device. Availability depends on Android's Storage Access Framework or the iOS Files provider. A local folder alone cannot sync across devices.
2. Choose **Save a revision** and confirm. Each save creates a uniquely named file. Keep the app open while it writes. Wait for the provider to transfer the file.
3. On the second device, open Sync folder and **Refresh**. Select a revision by time or file name. **Open in editor** validates the archive, remaps assets to fresh local IDs, and protects the outgoing working canvas before switching.
4. Save another revision to send edits back. If two artists make changes, both files remain available. The app does not merge them. The time order is based on device clocks.
5. **Disconnect** forgets the folder. Existing revisions stay with the provider. Use the system file manager to manage sharing and retention. If folder access is unavailable, transfer a single file using Save project file and Open project file.

## Format and limits

The file begins with the eight bytes `INKFORM1`, then a little-endian unsigned 32-bit byte length and the UTF-8 project JSON. Unique source PNGs follow in lexicographic order of their project file names. Each PNG is preceded by its unsigned 32-bit little-endian length. The app validates the JSON before unpacking. It re-encodes images under generated names, with a 4096-pixel long-edge limit and regenerated previews. Existing source files remain untouched.

The reader and writer limit each project to 256 MiB, 4 MiB of JSON and 256 million total source pixels across history. Save a flattened PNG for exceptionally large projects. Unknown versions, truncated images and invalid file references fail before replacing the active canvas.
