# Portable projects and device sync

**Studio → Save project file** creates an unencrypted, editable `.inkform` document. It includes all images and masks used by any undo or redo step. Hidden and erased content can be recovered. Use a flattened export to show only the visible artwork. Portable files exclude the linked folder, client record and approval. Text, photographs and layer names can still identify people.

## Encrypted backups

In **Studio → Sync folder**, enter and confirm a unique passphrase of at least 12 characters. Choose **Save encrypted file** and select a destination. You can save on the device without linking a folder. Keep the passphrase separately. Inkform has no recovery service.

To restore, enter the original passphrase in **Sync folder** and choose **Open encrypted file**. Confirmation is only required for saving. Inkform validates the archive, assigns fresh local image IDs and saves the outgoing canvas as a recovery copy before switching. If restoration fails, check the passphrase and wait for the provider to finish transferring the file.

Encryption covers the archive, including the history and images. The provider can see the timestamped file name and size. Working files, local recovery copies and earlier unencrypted revisions remain separate and unchanged.

## Work on two devices

1. In **Sync folder**, choose a folder with read and write access. Select the same folder on the other device. Availability depends on Android's Storage Access Framework or the iOS Files provider. A local folder alone cannot sync across devices.
2. Enter and confirm a passphrase for **Save encrypted revision**. To save a plain copy, leave both fields empty and choose **Save unencrypted revision**. Keep the app open while it writes. Wait for the provider to transfer the file.
3. On the second device, select **Refresh**. Enter the passphrase for an encrypted revision or leave it empty for a plain revision. Select **Open in editor** beside the desired time or file name.
4. Save another revision to send edits back. Each save creates a new file. If two artists make changes, both files remain available. Inkform never automatically merges or opens remote revisions. Time order depends on device clocks.
5. **Disconnect** forgets the folder. Existing revisions stay with the provider. Use the system file manager to control sharing and remove old revisions.

## Optional automatic sync

After linking a folder, enter and confirm a passphrase and choose **Start automatic sync**. The current canvas and subsequent committed edits are backed up as encrypted revisions after 30 seconds without edits. Keep Inkform open. A change during a write schedules another revision. Local saving continues independently. The status in **Sync folder** reports writes to the provider, which may still need to transfer them.

The passphrase stays in memory for this canvas session. Choose **Stop automatic sync** to cancel pending writes. Changing projects, disconnecting, restarting the app or a write failure also ends the session. A write already underway can finish. After a failure, check storage and permissions and start again. Each revision includes all project sources, so monitor folder space.

## Format and limits

Encrypted files use the binary age format with an scrypt passphrase recipient. Inkform writes and accepts a maximum scrypt work factor of 16. The inner archive and plain documents begin with the eight bytes `INKFORM1`, followed by a little-endian unsigned 32-bit byte length and the UTF-8 project JSON. Unique source PNGs follow in lexicographic order of their project file names. Each PNG is preceded by its unsigned 32-bit little-endian length. The app validates the JSON before unpacking. It re-encodes images under generated names, with a 4096-pixel long-edge limit and regenerated previews. Existing source files remain untouched.

The reader and writer limit each project to 256 MiB including encryption overhead, 4 MiB of JSON and 256 million total source pixels across history. Save a flattened PNG for exceptionally large projects. Unknown versions, truncated images and invalid file references fail before replacing the active canvas.
