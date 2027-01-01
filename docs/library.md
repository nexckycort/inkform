# Project library

## Working with designs

The editor autosaves one working canvas. Open Library and choose **Save current canvas** to keep a named version with its complete undo and redo history. On existing projects, **Save canvas as new version** uses the current editor canvas and starts with the selected version's details. **Edit details** uses the artwork in the selected version. Both actions create another version in the same project. **Duplicate** starts a separate project and clears client, notes, financial, appointment, collection, category, tags and approval fields.

**Open in editor** validates the chosen version and saves a recovery copy of the outgoing canvas unless an identical saved snapshot already exists. If either operation fails the canvas stays in place. Later edits affect the working canvas until explicitly saved. Deleting a version removes its details and approval. The previous version becomes current if the latest version is deleted.

## Clients and flash

- Give a design a flash collection name to include it in **Flash**. Add an optional category and comma-separated tags. Each field accepts up to 120 characters. Saving trims labels and removes empty and duplicate tags, ignoring case. Tags and categories alone keep a design private. Search Flash by name, collection, placement, category or tag. Choose one category and one tag to narrow the results together. Tap a selected filter again or choose **All** to clear it. The catalog and appointment schedule use the latest version of each project.
- Enter an optional appointment in local time using `YYYY-MM-DD HH:mm`. **Appointments** sorts by date. Open the saved version and choose **Export calendar event** to share an offline iCalendar file through the system share sheet. Import the file in a compatible calendar or save it locally. It contains a one-hour event titled Inkform at the entered wall-clock time, a version-based identifier and a creation timestamp. Client details, notes, prices and artwork stay out of the file. The calendar app controls imports and any sync. After rescheduling or deleting a version, update the external event separately.
- Enter budget, quote and deposit using a three-letter currency code and up to two decimal places. The default is USD. The app computes outstanding balance and any excess over budget using integer hundredths. It does not process payments.
- **Client history** matches contact details after trimming and ignoring case. Records without a contact match by client name among other records without a contact. Supply distinct contacts for clients with the same name. Previous versions remain accessible in this view.
- **Present to client** shows the saved preview, design name, placement, appointment and quote. It omits contact information, private notes, budget and budget warnings. The back button returns to the artist's view, so keep control of the device. Tap a detail to zoom in 2× or tap again to fit. Use **White background** to check transparent areas and **Mirror preview** to inspect orientation. These controls only change the preview. Approval requires a loaded, fitted, unmirrored preview, a typed name and a confirmation. One name and device timestamp are stored per version. Approval records are local and do not verify identity.

## Integration

Core exports `library.ts` through its index. The engine decoders include `library: libraryDecoder` in `project-file.ts`. Rust dispatches `"library" => return library::command(root, &req),` before parsing single-scene commands. The editor mounts the library from the Studio menu. The modal calls `load(next: Studio)` followed by `close()` when opening a version. The editor owns autosave.

Call `run('library', args)` with one of these actions. Each response includes the requested `action` in addition to the fields below.

| Action | Additional fields | Returned fields |
| --- | --- | --- |
| list | none | items, skipped |
| save | data (Studio), details (ProjectDetails), optional parent (version ID) or recover (boolean) | item |
| open | id | item, data |
| approve | id, signer | item |
| delete | id | none |

Optional `category` and `tags` strings in the version details keep older format 1 records readable. Each `LibraryItem` has a unique decimal string `id`, project `series`, numeric `revision`, millisecond `created`, `details` and nullable `approval`. The revisions are numbered from the highest remaining revision in the series. Use IDs for references. A save with `recover: true` reuses an existing identical Studio snapshot regardless of its name. Opening passes the stored data through `decodeStudio` for validation and migration. Supported versions are 1 through 5, with dimensions up to 4096 px. An older version stays intact on disk.

## Storage and verification

The engine writes a new directory next to its final location, then renames it into `library/<id>/`. It contains `record.json`, `studio.json` and a composited `preview.png` with a maximum edge of 640 px. Approval atomically replaces only the record. Listing reads metadata and skips unknown or corrupt records, reporting their count. The root `studio.json` remains independent. All versions share the source and mask PNGs in the studio root. Keep all these assets when backing up the library, including images referenced only from undo, redo or hidden layers. Deletion conservatively retains source files even if they have become unused.

Run `bun test packages/core/src/library.test.ts apps/mobile/src/editor/library-preview.test.ts` and `pnpm test:rust -- library::tests`. For device checks, save two named versions of a masked canvas, reopen an older version, redo a masked edit, duplicate the design and delete the original version. Check recovery, search, flash and appointments after restarting. Verify that private notes and budget are absent from presentation, approval stays with its version and a failed preview cannot be approved. Check that zooming and mirroring disable approval, then fit and restore the original orientation. Combine category and tag filters on a collection. Export an appointment in airplane mode, check its time and duration in a calendar, and cancel a second export. Repeat with a screen reader and the keyboard open in landscape.
