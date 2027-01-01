# Ink Pages — agent guidance

Scoped guidance for `apps/ink-pages/`. Inherits the repository root `../../AGENTS.md`. A
`CLAUDE.md` symlink points at this file.

## What it is

A browser extension that reads and edits `.note` notebook files on a computer without breaking the format,
like editing a PDF ([#965](https://github.com/martonpaulo/ink-tools/issues/965)), and the Swift core it runs as WebAssembly. The
scope is in [`docs/plugin-scope.md` › Ink Pages](../../docs/plugin-scope.md#ink-pages); the folder's
place in the monorepo is in [`docs/architecture.md`](../../docs/architecture.md).

- `NoteFormat/`: a Swift package that reads, draws and writes a `.note` file, with its command-line tools.
- `Sources/InkPagesKit/`: the rules, with no window and no file system of an app: the write path, its
  adapters' interfaces, undo, search, shapes and pictures.
- `Sources/page-reader/`: both modules as `page-reader.wasm` for the extension; `Sources/note-facts/` is the
  same facts from a command line, which the WebAssembly check compares.
- `extension/`: the browser extension, with its own [AGENTS.md](extension/AGENTS.md).

The macOS app that used this core is retired and its code has left ([#966](https://github.com/martonpaulo/ink-tools/issues/966), 2026-12-23). The signed tag
`retired/ink-pages-mac` is on the last commit that holds it: read it there, never copy it back whole. Some rules of
`InkPagesKit` were called by that app alone; [#965](https://github.com/martonpaulo/ink-tools/issues/965) says which the extension takes.

## Scope

- Open a `.note` file and show every page faithfully.
- Find and take content out: the tablet's recognition, Find in Note, copy and export of the owner's own content.
- Edit it without loss: select, move, resize, rotate, delete, copy and paste, pages, pictures,
  typed text boxes, Headings; later a pen and an eraser ([#514](https://github.com/martonpaulo/ink-tools/issues/514), [#513](https://github.com/martonpaulo/ink-tools/issues/513)). Screens and words: [`docs/design/ink-pages.md`](../../docs/design/ink-pages.md).
- The computer shows and the tablet writes by default: every edit is a request that Device Link's helper applies
  with the tablet's file API; the computer pulls the note back and checks the untouched pages.
- Edit without waiting: an edit is drawn at once and sent in the background, a run of edits is one request, and
  only the edited page is drawn again.
- Recognition only reads and indexes: it never writes into the file.
- Only Manta tones: the 16 screen grays and the pen colors of
  [`docs/supernote.md` › Grays and colors](../../docs/supernote.md#grays-and-colors). An inserted
  image is converted to Manta grays and shown as the tablet will show it; ink and text tools offer
  only the pen tones; no color enters a note and no color preview is shown.
- The owner's decisions of 2026-11-26, each with its issue:
  [`docs/decisions.md` › Ink Notebook Editor scope of 2026-11-26](../../docs/decisions.md#ink-notebook-editor-scope-of-2026-11-26).

## Out of scope

- Sharing with other people, collaboration, comments, publishing.
- Managing To-Do, Calendar or Digest; a later Quick capture only sends to them (Todoist, Apple
  Calendar, and Telegram «Saved Messages» for Digest) and never writes the tablet's database.
- The Partner app or an own sync server; Supernote Cloud beyond the editor's own note files.

## A faithful reader

1. Reuse, decided in [#261](https://github.com/martonpaulo/ink-tools/issues/261): `NoteFormat/` is a Swift port of
   `supernote-tool`'s reader (Apache-2.0, [NOTICE](NOTICE.md)). An app cannot ship its Python
   runtime, and no Swift reader existed. Its page 1 of each public sample of
   `supernote-typescript` matched `supernote-tool`'s PNG pixel for pixel, but for the page white (255
   here, as `supernote-tool` gives). The sample with no `LAYERPROTOCOL` fails with a named error, as it
   fails in `supernote-tool`.
2. Test notebooks: `NoteFormat/Tests/NoteFormatTests/Fixtures/` holds notes the agent made on the
   tablet with `inkctl note new`, `note insert-page`, `note insert-text` and `note insert-picture`,
   each page beside the tablet's own PNG from `inkctl note png`. Handwriting from `Note/Tests/` is
   compared on the computer only and never committed; never use the owner's own notebooks as fixtures.
3. Checked: every fixture page, and four handwriting pages, match the tablet's PNG to 0.003 % of
   pixels or less ([`docs/supernote.md` › Note file format](../../docs/supernote.md#note-file-format)).

## Name

The name is **Ink Pages** in every layer ([#931](https://github.com/martonpaulo/ink-tools/issues/931), owner, 2026-12-15),
brand-free, formerly Ink Notebook Editor ([#461](https://github.com/martonpaulo/ink-tools/issues/461)), then Note Editor. «Editor for Supernote notes» may appear
only in a description, never in the name or the icon ([`docs/decisions.md`](../../docs/decisions.md)). The code
name is `InkPages`, the slug `ink-pages` (folder, gates, site address).

## The core

A SwiftPM package on the owner's Swift standard (`bench-project-standards`'s `swift-apps.md`): `Package.swift`,
`Makefile`, `scripts/` and the shared `.swiftlint.yml` and `.swift-format`, copied unchanged.

- Both modules import `PortableFoundation`, never the whole `Foundation`, so they build as WebAssembly; `InkPagesKit`
  imports nothing else and has no `+Apple.swift` file, which no CI job would build (`scripts/validate.sh`, [#980](https://github.com/martonpaulo/ink-tools/issues/980)).
- The core knows no tool and no browser: a new place to save a note conforms to `NoteDestination`, and a new way to
  reach the tablet is a connection that gives the contract of `extension/connection.js`, one line of `extension/destinations.js` ([#903](https://github.com/martonpaulo/ink-tools/issues/903)). One that is off leaves the rest working.
- The rule `ink-pages-layers` of `scripts/boundaries.py` holds these borders ([#928](https://github.com/martonpaulo/ink-tools/issues/928)): `NoteFormat/` imports neither `InkPagesKit` nor the door and names no connection, the core names no browser, and a connection of the extension imports no other connection and no file of the page.

## The write path

Every edit is one `TabletOperation` (`Sources/InkPagesKit/`): the note, the hash of the
computer's copy it was made on, the page and the change. `WritePath.send` refuses it on another base,
keeps a backup of the copy (`NoteBackups`, the 10 newest per note; the extension also keeps its own within 500 MB in total, [#890](https://github.com/martonpaulo/ink-tools/issues/890)), sends it,
pulls the note back and says when a page the edit did not touch changed too (`NoteDiff.untouchedChanged`, by page id): the edit is done and stays. A failure leaves the computer's copy and keeps the backup.
Each edit keeps one key until it ends ([#888](https://github.com/martonpaulo/ink-tools/issues/888)): a lost answer is never a refusal, so the tablet's ledger is asked, then the note's bytes (`WritePathDelivery.swift`), and only an edit the note does not have is sent again; one nobody can tell ends «unknown», with a message. What the tablet wrote is read from counts, never from a sentence.

A file the computer wrote replaces a note one way only, `WritePath.replaceNote` ([#891](https://github.com/martonpaulo/ink-tools/issues/891)): written beside the note, read back, compared, then swapped in one step while the note is still the one that was read; a note that changed meanwhile is read again and the edit made on it. A new destination conforms to `NoteDestination`, which has no call that writes straight over a note.
Before that, `NoteCheck` proves the file: every block of the note is in it byte for byte, and only the pages asked for differ. A note with a part the reader does not know is never written by the computer. In the extension, the same steps are `save.js` and the check is the reader's `check`; a change to one side is made to the other.

- Route T, the default while a tablet is connected: Device Link's helper applies the operations with the tablet's file
  API ([#312](https://github.com/martonpaulo/ink-tools/issues/312)). The extension reaches it over Wi-Fi ([#972](https://github.com/martonpaulo/ink-tools/issues/972)), `inkctl note edit` over ADB. A move or a resize the extension sent
  is read back before it counts (`NoteCheck.inkMoved`): every other element of the page keeps its ink and its place,
  whatever its record number; else the note is put back through `save.js` and the edit refused ([#701](https://github.com/martonpaulo/ink-tools/issues/701)).
  A shape changed by its handles is a `deleteElements` of it, then an `insertElements` of its new `geometry` (the reader's `reshape`), read back by the reader's `reshaped` (`ShapeHandles.replaced` beside `inkMoved`); the shared writer names it `reshape` ([#352](https://github.com/martonpaulo/ink-tools/issues/352)).
- Route B, the whole file written by the computer: any edit when no tablet is connected, and these measured cases,
  each refused or waiting while the note is open on the tablet ([#316](https://github.com/martonpaulo/ink-tools/issues/316)):
  - a page move: `NoteWriter.movePage`, then `replaceNote`; [#263](https://github.com/martonpaulo/ink-tools/issues/263) measured every
    layer and element block byte-equal, and the tablet's save rewrites only page metadata, and it keeps the page's
    `PAGEID` as the tablet's own move does, where the file API's copy and delete gives a new one
    that breaks links to the page ([`docs/research/2026-11-editor-dependency-levels.md`](../../docs/research/2026-11-editor-dependency-levels.md));
  - a page added, duplicated or deleted, and a new empty note: `NoteWriter.addPage`, `duplicatePage`, `removePage` and `emptyNote`,
    each only new blocks and a new footer; a link into a deleted page is named first (`linksInto`), the last page stays, and a Manta
    landscape page or another model is refused ([#922](https://github.com/martonpaulo/ink-tools/issues/922)). The tablet's reading of them waits for its device check.
  - new pages with a PDF page or an image as their background: `NoteWriter.addPages`, each picture fitted to the page in the Manta's grays
    (`PageBackground.fitted`) and stored once as the tablet stores a custom template ([#340](https://github.com/martonpaulo/ink-tools/issues/340)); the tablet's reading waits for its device check.
    The reader's `fitBackground` gives each picture's fitted PNG, the preview, and only `addBackgrounds` of those PNGs, each checked (`PageBackground.Fitted`), writes a note, so a Cancel before it leaves the note as it was.
  - pages of another note, a join first: `NoteWriter.copyPages` copies each page with every block it names, its Headings, keywords
    and links, refuses notes of two page sizes or storages, a note and its own copy, and what `unmeasured` names (`PageTransferRefusal`),
    names a link that would lead to a page left behind (`linksLeaving`), and reads each copied page back against its source ([#338](https://github.com/martonpaulo/ink-tools/issues/338)). `NoteWriter.copyPage` takes one page of the other copy of a note changed on both sides as a new page of a new `PAGEID`, its links left as they were; `NoteDiff.differences` names the pages that differ between the two, with the kinds of change (the reader's `compare` and `takePage`, [#909](https://github.com/martonpaulo/ink-tools/issues/909)).
  - Revert to Backup: the backup's own bytes through `replaceNote`, compared byte for byte.
  - an erase, a lasso Delete or a partial erase of ink, a partial erase of a polygon, and a lasso move of one text box:
    `NoteWriter.change` leaves the marks firmware 3.32.46 leaves, measured on the owner's reference notes ([#911](https://github.com/martonpaulo/ink-tools/issues/911),
    [`docs/research/2026-11-note-format.md`](../../docs/research/2026-11-note-format.md#element-records)), and refuses with the missing measurement
    a new tone or text, a move of anything else, and a picture's, a text box's or a shape's erase or Delete.
  - a landscape Manta page of `ORIENTATION` 1090: `NoteWriter.addStrokes` and a whole erase or lasso Delete of ink, whose
    records store the page turned ([#923](https://github.com/martonpaulo/ink-tools/issues/923), [`docs/research/2026-11-note-format.md`](../../docs/research/2026-11-note-format.md#element-records)); a page of 1270,
    and a text box, a picture, a Heading, a keyword, a partial erase or a move on a landscape page, are refused by name.
  - a note of a tablet model the reader does not know (registry item `notefile.format-versions` › `models`) is read-only,
    and the page names its model: `NoteCheck.readOnlyReason`, the reader's `check` `unknownModel` ([#928](https://github.com/martonpaulo/ink-tools/issues/928)).
  - a note of another model than the Manta, the Nomad first: a whole erase or lasso Delete of ink only, and only as a copy
    (`NoteWriter.writesOnlyACopy`, owner 2026-12-15). The reader's `written` never replaces it, the queue sends it no edit
    (`copyOnly`), and Download a Copy holds its edits. No connection can put a new note beside it yet ([#923](https://github.com/martonpaulo/ink-tools/issues/923)).
  - a template change: a scratch page added last stores a template no other page has; the computer points the pages
    at it, leaves it out (or the helper removes it on a failure) and replaces the note, keeping `PAGEID` ([#337](https://github.com/martonpaulo/ink-tools/issues/337), [`docs/supernote.md`](../../docs/supernote.md#note-file-format)).
  Every write is read back before it counts (`NoteWriter.readBack`, `NoteCheck.misplaced`): each element it did not name keeps
  its box, its points in their order and its outline, and each new stroke reads back along its points.
  Firmware watch: [#318](https://github.com/martonpaulo/ink-tools/issues/318). The tablet's caches follow a pushed note at its next open, a push to an open note asks to reopen it, and the tablet never restores a pushed file from its backup, so `NoteBackups` is the way back ([#441](https://github.com/martonpaulo/ink-tools/issues/441), [`docs/supernote.md`](../../docs/supernote.md#files-and-sync)).
- Edit without waiting ([#314](https://github.com/martonpaulo/ink-tools/issues/314)): `BackgroundSender` queues each drawn edit and sends it in the
  background, one at a time; a run of nudges on the same elements is one request when it ends; a
  refusal gives back the editor's undo and a plain message; an edit in doubt stays out of the queue, frozen, and is settled
  before any other is sent ([#888](https://github.com/martonpaulo/ink-tools/issues/888)); after a send only the edited page is drawn again. No operation reads a page's elements on the tablet.
- A newer note on the tablet ([#317](https://github.com/martonpaulo/ink-tools/issues/317)): the first send of a run pulls the tablet's note; on
  a newer one, each edit is re-targeted from the copy it was made on (`BaseSnapshots`), a page by its
  `PAGEID` and an element by its box, found exactly once, and named by the number its record stores
  ([#471](https://github.com/martonpaulo/ink-tools/issues/471)). A target not found keeps both: that copy goes beside the note as
  `<name> conflict <date>.note` with the edits made on it.
- Undo and Redo are aimed at the note their own edit left (`UndoLineage`), never at the newest copy; a backup replaces only that note, else it goes beside it ([#889](https://github.com/martonpaulo/ink-tools/issues/889)).
- An edit over a limit of the helper (`registry/edit-requests.json`: operations, elements, a text's and a keyword's length, the request's bytes) is refused before it is sent, with the limit in the sentence: `TabletOperation.limitRefusal` in the core, `limitRefusal` of `extension/tablet.js` in the extension; both run every example of that file ([#894](https://github.com/martonpaulo/ink-tools/issues/894)).
- `NoteWriter.drawPicture` and `drawText` stay measuring tools of [#263](https://github.com/martonpaulo/ink-tools/issues/263), never writers.

## Validation

`ink-pages-core` runs `make check` on Linux in CI (`validate-ink-pages-core.yml`, [#905](https://github.com/martonpaulo/ink-tools/issues/905)): SwiftLint and swift-format, `scripts/validate.sh`, and the tests of `NoteFormat/` and
`InkPagesKit`. There `PageDrawing` draws strokes and pictures with the portable drawing (`PortableDrawing`, `PortablePNG`, `Deflate`, [#973](https://github.com/martonpaulo/ink-tools/issues/973)), text in Roboto, the tablet's font, by its measured layout (`TrueTypeFont`, `PortableText`, the font from `scripts/font_data.py`, [#976](https://github.com/martonpaulo/ink-tools/issues/976)),
and refuses a JPEG with `unsupportedPicture`. A `canImport(CoreGraphics)` branch, such as `PageDrawing`'s, is built on a Mac only; run `make core-test` there after a change to one.
`ink-pages-wasm` runs `make wasm-check` on Linux in CI (`validate-ink-pages-wasm.yml`, [#969](https://github.com/martonpaulo/ink-tools/issues/969)): both modules as one WebAssembly file of at most 10 MB, with the native build's results on every sample note. A reader change
keeps every parse and decode failure a `NoteFormatError`, never a blank page, and adds its test in `NoteFormat/Tests/`; it checks each address, length and index of a file before use, a failure names its page, and `DamagedCopiesTests` tries damaged copies of every fixture (`DAMAGED_COPIES=2000`, a release build: the long run, [#895](https://github.com/martonpaulo/ink-tools/issues/895)). An interface change of the extension lands with its renders (root `AGENTS.md` › Interface paths).
