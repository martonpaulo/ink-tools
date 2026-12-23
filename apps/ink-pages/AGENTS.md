# Ink Pages — agent guidance

Scoped guidance for `apps/ink-pages/`. Inherits the repository root `../../AGENTS.md`. A
`CLAUDE.md` symlink points at this file.

## What it is

A macOS app that reads and edits `.note` notebook files on the Mac without breaking the format,
like editing a PDF ([#48](https://github.com/martonpaulo/ink-tools/issues/48)). The scope is in
[`docs/plugin-scope.md` › Ink Pages](../../docs/plugin-scope.md#ink-pages);
the folder's place in the monorepo is in [`docs/architecture.md`](../../docs/architecture.md).
The reader and a read-only app exist ([#262](https://github.com/martonpaulo/ink-tools/issues/262)); the order is the Plan of [#48](https://github.com/martonpaulo/ink-tools/issues/48), with sub-issues [#261](https://github.com/martonpaulo/ink-tools/issues/261) to [#264](https://github.com/martonpaulo/ink-tools/issues/264).

## Scope

A computer editor for `.note` files (owner, 2026-11-26; several notes at once since 2026-12-02, [#519](https://github.com/martonpaulo/ink-tools/issues/519); the feature list is in
[`docs/plugin-scope.md` › Ink Pages](../../docs/plugin-scope.md#ink-pages)):

- Open a `.note` file on the Mac and show every page faithfully.
- Find and take content out: Mac OCR and the tablet's recognition, Find in Note, copy as text or
  image, and export (searchable PDF, Markdown) as getting the owner's own content out.
- Edit it without loss: select, move, resize, rotate, delete, copy and paste, pages, pictures,
  typed text boxes, Headings; later a pen and an eraser ([#514](https://github.com/martonpaulo/ink-tools/issues/514), [#513](https://github.com/martonpaulo/ink-tools/issues/513)). Screens and words: [`docs/design/ink-pages.md`](../../docs/design/ink-pages.md).
- The Mac shows, the tablet writes by default (the user may choose the Mac or Supernote Cloud, see The write path): every edit is a request that the tablet helper, a module of an
  existing plugin ([#304](https://github.com/martonpaulo/ink-tools/issues/304)), applies with the
  tablet's file API; the Mac pulls the note back and checks the untouched pages.
- Edit without waiting: the Mac draws each edit at once and sends it in the background, reads
  strokes from its own copy, sends only the targets, joins a run of edits into one request and
  redraws only the edited page; an edit kind slower than the write-path round's ceiling on a page
  of 500 or more strokes stays out of the first release.
- Mac OCR only reads and indexes: it never writes into the file. It reads at Vision's accurate
  level; on a Mac where that level fails it reads at the fast level and marks those words, which a
  later opening reads again ([#558](https://github.com/martonpaulo/ink-tools/issues/558)).
- Only Manta tones: the 16 screen greys and the pen colours of
  [`docs/supernote.md` › Greys and colours](../../docs/supernote.md#greys-and-colours). An inserted
  image is converted to Manta greys and shown as the tablet will show it; ink and text tools offer
  only the pen tones; no colour enters a note and no colour preview is shown.
- Besides route B's recorded exceptions (below), the Mac writes a note file in three cases: a new
  note, created on the tablet or on the Mac as the user picks
  ([#339](https://github.com/martonpaulo/ink-tools/issues/339)); a whole note sent either way
  ([#504](https://github.com/martonpaulo/ink-tools/issues/504)); and, later, Edit through Supernote
  Cloud, with real vector strokes and elements, never a page bitmap alone, after a backup
  ([#363](https://github.com/martonpaulo/ink-tools/issues/363)). Where an edit to an existing note is saved is the user's choice (below).
- Every owner decision of 2026-11-26, with its issue:
  [`docs/decisions.md` › Ink Notebook Editor scope of 2026-11-26](../../docs/decisions.md#ink-notebook-editor-scope-of-2026-11-26).

## Out of scope

- Sharing with other people, collaboration, comments, publishing.
- Managing To-Do, Calendar or Digest; a later Quick capture only sends to them (Todoist, Apple
  Calendar, and Telegram «Saved Messages» for Digest) and never writes the tablet's database.
- The Partner app or an own sync server; Supernote Cloud beyond the editor's own note files.

## First delivery: a faithful reader

1. Reuse, decided in [#261](https://github.com/martonpaulo/ink-tools/issues/261): `NoteFormat/` is a Swift port of
   `supernote-tool`'s reader (Apache-2.0, [NOTICE](NOTICE.md)). A Mac app cannot ship its Python
   runtime, and no Swift or macOS reader exists. Its page 1 of each public sample of
   `supernote-typescript` matched `supernote-tool`'s PNG pixel for pixel, but for the page white (255
   here, as `supernote-tool` gives). The sample with no `LAYERPROTOCOL` fails with a named error, as it
   fails in `supernote-tool`.
2. Test notebooks: `NoteFormat/Tests/NoteFormatTests/Fixtures/` holds notes the agent made on the
   tablet with `inkctl note new`, `note insert-page`, `note insert-text` and `note insert-picture`,
   each page beside the tablet's own PNG from `inkctl note png`. Handwriting from `Note/Tests/` is
   compared on the Mac only and never committed; never use the owner's own notebooks as fixtures.
3. Checked: every fixture page, and four handwriting pages, match the tablet's PNG to 0.003 % of
   pixels or less ([`docs/supernote.md` › Note file format](../../docs/supernote.md#note-file-format)).

## Name

The name is **Ink Pages** in every layer ([#931](https://github.com/martonpaulo/ink-tools/issues/931), owner, 2026-12-15),
brand-free, formerly Ink Notebook Editor ([#461](https://github.com/martonpaulo/ink-tools/issues/461)), then Note Editor. «Editor for Supernote notes» may appear
only in a description, never in the name, the bundle identifier or the icon
([`docs/decisions.md`](../../docs/decisions.md)). The code name is `InkPages`, the slug
`ink-pages` (folder, gate, cask), the bundle identifier `com.martonpaulo.inktools.inkpages`.
`LegacyNames` moves what a build under either earlier name kept, once, at launch: its Application Support
folders and its defaults; its Caches folder, only an index made again, goes to the Trash ([#650](https://github.com/martonpaulo/ink-tools/issues/650)). Code reaches
those folders only through `AppFolders`, which gives a test a temporary one (`AppFoldersTests`).
File › Open Recent starts empty after a rename: macOS keeps that list by bundle identifier and offers no public way to move it.

## The app

A SwiftPM macOS app on the owner's Swift app standard (`bench-project-standards`'s `swift-apps.md`),
with this folder as its root: `Package.swift`, `Makefile`, `Support/`, `scripts/` and the shared `.swiftlint.yml` and `.swift-format`, copied unchanged.

- macOS 26 and later, on Apple silicon and Intel ([#951](https://github.com/martonpaulo/ink-tools/issues/951), owner, 2026-12-22): only macOS 26 runs on an Intel Mac, and nothing here needs macOS 27. The code builds with Xcode 26.6 too, so an API of macOS 27 alone does not compile; one that is worth it needs a compile-time condition, an availability check and its form on macOS 26 named in the README.
- `Sources/InkPagesKit/`: pure logic, Foundation only, CoreGraphics in a `+Apple.swift` file
  (`scripts/validate.sh` checks it): page navigation, page fit, the zoom steps and fit rules
  ([#319](https://github.com/martonpaulo/ink-tools/issues/319)), the tablet listing, the `inkctl` client, the watch of a note opened from
  the tablet ([#315](https://github.com/martonpaulo/ink-tools/issues/315)) and `SyncRecord`, the syncs sent and received that the sync status derives from ([#448](https://github.com/martonpaulo/ink-tools/issues/448)).
- `Sources/InkPages/`: the SwiftUI app, `MainActor` by default. A read-only
  `DocumentGroup(viewing:)` of the imported type `com.martonpaulo.inktools.inkpages.note`,
  declared in `Support/Info.plist` with the role Viewer and the rank Default: Ink Pages is to be the Mac's default app for `.note` files, and for no other type
  (owner, 2026-12-12, [#841](https://github.com/martonpaulo/ink-tools/issues/841)). Supernote Partner claims the rank Owner, so beside it the person makes that choice.
  Every visible word is in `Copy/`, one `Copy+<Area>.swift` extension of `Copy` per area, a new area in a new file ([#693](https://github.com/martonpaulo/ink-tools/issues/693)); `make strings` refreshes `Support/Localizable.xcstrings`.
- Connection routes ([#496](https://github.com/martonpaulo/ink-tools/issues/496)): the tablet only through the `TabletRoute` adapters `TabletConnection` registers, listed in Settings › Tablet;
  Advanced mode uses `inkctl`, never ADB (owner, 2026-11-16), every read with `--read-only`, `files pull` with
  `--allow-notes`. Only the write path writes ([#313](https://github.com/martonpaulo/ink-tools/issues/313)).

## The write path

Every edit is one `TabletOperation` (`Sources/InkPagesKit/`): the note, the hash of the
Mac's copy it was made on, the page and the change. `WritePath.send` refuses it on another base,
keeps a backup of the copy (`NoteBackups`, the 10 newest per note in Application Support; 500 MB in total once [#890](https://github.com/martonpaulo/ink-tools/issues/890) lands), sends it,
pulls the note back and says when a page the edit did not touch changed too (`NoteDiff.untouchedChanged`, by page id): the edit is done and stays. A failure leaves the Mac's copy and keeps the backup.
Each edit keeps one key until it ends ([#888](https://github.com/martonpaulo/ink-tools/issues/888)): a lost answer is never a refusal, so the tablet's ledger is asked, then the note's bytes (`WritePathDelivery.swift`), and only an edit the note does not have is sent again; one nobody can tell ends «unknown», with a message. What the tablet wrote is read from counts, never from a sentence.

A file the Mac wrote replaces a note one way only, `WritePath.replaceNote` ([#891](https://github.com/martonpaulo/ink-tools/issues/891)): written beside the note, read back, compared, then swapped in one step while the note is still the one the Mac read; a note that changed meanwhile is read again and the edit made on it. A new destination conforms to `NoteDestination`, which has no call that writes straight over a note.
Before that, `NoteCheck` proves the file: every block of the note is in it byte for byte, and only the pages asked for differ. A note with a part the reader does not know is never written by the Mac.

- Where edits are saved, until [#903](https://github.com/martonpaulo/ink-tools/issues/903) saves a note back to where it was opened from (owner, 2026-12-15): Settings › Tablet, «Where edits are saved»: the tablet, the Mac or Supernote Cloud.
  The default is the tablet when it is connected, the Mac when none is. A backup is always made before writing; a note
  changed on both sides keeps both copies and says so ([#317](https://github.com/martonpaulo/ink-tools/issues/317)). Saving on the Mac needs
  the Mac `.note` writer ([#362](https://github.com/martonpaulo/ink-tools/issues/362)); until it exists the choice shows as unavailable
  with its reason. Each destination is a capability of the note-transport adapters ([#496](https://github.com/martonpaulo/ink-tools/issues/496)).
- Route T, the default while a tablet is connected: `inkctl note edit` hands the operations to the helper inside Device Link
  ([#312](https://github.com/martonpaulo/ink-tools/issues/312)), which applies them with the tablet's file API.
- Route B, saving on the Mac: any edit when the user picks it or no tablet is connected (generalized from the recorded exceptions, 2026-11-27); the measured cases below stay the proven ones, a page move and a template change each waiting in the queue while the note is open on the tablet, or the tablet sleeps with a note on screen, and sent once it is closed there, a restore refused then ([#316](https://github.com/martonpaulo/ink-tools/issues/316)):
  - a page move: `NoteWriter.movePage`, then `replaceNote`; [#263](https://github.com/martonpaulo/ink-tools/issues/263) measured every
    layer and element block byte-equal, and the tablet's save rewrites only page metadata, and it keeps the page's
    `PAGEID` as the tablet's own move does, where the file API's copy and delete gives a new one
    that breaks links to the page ([`docs/research/2026-11-editor-dependency-levels.md`](../../docs/research/2026-11-editor-dependency-levels.md));
  - Revert to Backup: the backup's own bytes through `replaceNote`, compared byte for byte.
  - a template change: a scratch page added last stores a template no other page has; the Mac points the pages
    at it, leaves it out (or the helper removes it on a failure) and replaces the note, keeping `PAGEID` ([#337](https://github.com/martonpaulo/ink-tools/issues/337), [`docs/supernote.md`](../../docs/supernote.md#note-file-format)).
  Firmware watch: [#318](https://github.com/martonpaulo/ink-tools/issues/318). The tablet's caches follow a pushed note at its next open, a push to an open note asks to reopen it, and the tablet never restores a pushed file from its backup, so `NoteBackups` is the way back ([#441](https://github.com/martonpaulo/ink-tools/issues/441), [`docs/supernote.md`](../../docs/supernote.md#files-and-sync)).
- Edit without waiting ([#314](https://github.com/martonpaulo/ink-tools/issues/314)): `BackgroundSender` queues each drawn edit and sends it in the
  background, one at a time; a run of nudges on the same elements is one request when it ends; a
  refusal gives back the editor's undo and a plain message; an edit in doubt stays out of the queue, frozen, and is settled
  before any other is sent ([#888](https://github.com/martonpaulo/ink-tools/issues/888)); after a send only the edited page is drawn again. No operation reads a page's elements on the tablet.
- A newer note on the tablet ([#317](https://github.com/martonpaulo/ink-tools/issues/317)): the first send of a run pulls the tablet's note; on
  a newer one, each edit is re-targeted from the copy it was made on (`BaseSnapshots`), a page by its
  `PAGEID` and an element by its box, found exactly once, and named by the number its record stores
  ([#471](https://github.com/martonpaulo/ink-tools/issues/471)). A target not found keeps both: that copy goes beside the note as
  `<name> conflict <date>.note` with the edits made on it, and the refusal bar opens it.
- Undo and Redo are aimed at the note their own edit left (`UndoLineage`), never at the newest copy; a backup replaces only that note, else it goes beside it ([#889](https://github.com/martonpaulo/ink-tools/issues/889)). Each edit, its drawing and its undo: [README › Editing](README.md#editing).
- `NoteWriter.drawPicture` and `drawText` stay measuring tools of [#263](https://github.com/martonpaulo/ink-tools/issues/263), never writers.

Differences from the standard, each for a reason:

- Not sandboxed: it starts `inkctl`, a program outside the bundle.
- No changelog, Sparkle or disk image yet; the app takes the standard's disk image and updates in [#925](https://github.com/martonpaulo/ink-tools/issues/925). Until then each version is a notarized ZIP on its GitHub prerelease and the cask `martonpaulo/tap/ink-pages` (`note-editor` before 0.1.0-beta.3), both written by `release-ink-pages.yml` ([#445](https://github.com/martonpaulo/ink-tools/issues/445)); Homebrew is the developer route, so user pages show only the download.

## Validation

The gate `ink-pages` (`gates.json`) runs `swift test` in `NoteFormat/`, then `make check CONFIGURATION=release` here, in CI on the
`xcode-27` runner (`.github/workflows/validate-ink-pages.yml`), which also runs the tests on macOS 26, Apple silicon and Intel, and opens the packaged app there. `ink-pages-core` runs `make core-test`, the tests of
`NoteFormat/` and `InkPagesKit` without the app, on Linux in CI (`validate-ink-pages-core.yml`, [#905](https://github.com/martonpaulo/ink-tools/issues/905)): there `PageDrawing` draws strokes and pictures with the portable drawing (`PortableDrawing`, `PortablePNG`, `Deflate`, [#973](https://github.com/martonpaulo/ink-tools/issues/973)), refuses a text with `textUnavailable` and a JPEG with `unsupportedPicture`, and a test that draws text is skipped by name (`PageDrawing.drawsText`). `ink-pages-wasm` runs `make wasm-check` on Linux in CI (`validate-ink-pages-wasm.yml`, [#969](https://github.com/martonpaulo/ink-tools/issues/969)): both modules as one WebAssembly file of at most 10 MB, with the native build's results on every sample note. They import `PortableFoundation`; a file that needs the whole `Foundation` joins `computerOnly` in `Package.swift`, outside that build. A reader change
keeps every parse and decode failure a `NoteFormatError`, never a blank page, and adds its test in `NoteFormat/Tests/`; it checks each address, length and index of a file before use, a failure names its page, and `DamagedCopiesTests` tries damaged copies of every fixture (`DAMAGED_COPIES=2000`, a release build: the long run, [#895](https://github.com/martonpaulo/ink-tools/issues/895)). An interface change lands with its renders: `RENDER_EVIDENCE=<dir> make renders`
draws every window state off screen, light and dark, at three sizes (`RENDERS=<test>`: one group).
