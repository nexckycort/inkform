# Portable projects

**Studio → Save project file** creates an unencrypted, editable `.inkform` document. It includes all images and masks used by any undo or redo step. Hidden and erased content can be recovered. Use a flattened export to show only the visible artwork. Portable files exclude client records and approvals. Text, photographs and layer names can still identify people.

To transfer a project, send the file using a trusted channel and choose **Studio → Open project file** on the receiving device. Changes stay local until you explicitly export another file.

## Older encrypted files

Before updating, open encrypted files with the original passphrase in an earlier version of Inkform and save each as a project file in a private location. The new version cannot open encrypted archives. It does not modify or delete files previously saved in external folders.

## Format and limits

Project files begin with the eight bytes `INKFORM1`, followed by a little-endian unsigned 32-bit byte length and the UTF-8 project JSON. Unique source PNGs follow in lexicographic order of their project file names. Each PNG is preceded by its unsigned 32-bit little-endian length. The app validates the JSON before unpacking. It re-encodes images under generated names, with a 4096-pixel long-edge limit and regenerated previews. Existing source files remain untouched.

The reader and writer limit each project to 256 MiB, 4 MiB of JSON and 256 million total source pixels across history. Save a flattened PNG for exceptionally large projects. Unknown versions, truncated images and invalid file references fail before replacing the active canvas.
