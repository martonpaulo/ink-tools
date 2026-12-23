# Ink Pages

A macOS app to read and edit `.note` notebook files for Supernote tablets on the Mac, without
breaking the format ([#48](https://github.com/martonpaulo/ink-tools/issues/48)). **Retired**: it gets no new feature, and a web version for macOS and Linux is in development ([#966](https://github.com/martonpaulo/ink-tools/issues/966)). The last beta stays available. It
opens a note and pages through it, and edits a note opened from the tablet. It runs on macOS 26 or
later, on Apple silicon or Intel ([#951](https://github.com/martonpaulo/ink-tools/issues/951)). To install it, see
[Install the Mac app](../../docs/install.md#install-the-mac-app).

## For developers

Homebrew installs the same notarized beta, and `brew upgrade` follows each new version
([#445](https://github.com/martonpaulo/ink-tools/issues/445)):

```bash
brew install --cask martonpaulo/tap/ink-pages
```

The cask was `note-editor` before; the tap records the rename, so `brew upgrade` moves an install of
the earlier name to Ink Pages ([#931](https://github.com/martonpaulo/ink-tools/issues/931)).

## The browser extension

It opens, shows and searches a `.note` file in Brave, on macOS and Linux ([#970](https://github.com/martonpaulo/ink-tools/issues/970)). It only reads the file. It asks
for one permission, `unlimitedStorage`, which shows no warning when it is installed, and reads no site. It is not published yet ([#974](https://github.com/martonpaulo/ink-tools/issues/974)).

It keeps a copy of each note it opened in Brave's storage for the extension, on this computer, and lists them on its first
screen with the space Brave counts ([#971](https://github.com/martonpaulo/ink-tools/issues/971)). There it keeps the words of each note for a search over all of them, the
edits that wait for a connection and the whole-note backups, within the limits of [#890](https://github.com/martonpaulo/ink-tools/issues/890). Save Backups… gives every
backup as files in one ZIP. Removing the extension from Brave removes all of it. Waiting edits leave when Brave starts or
a page opens; no connection exists yet ([#972](https://github.com/martonpaulo/ink-tools/issues/972)), so they wait.

The `unlimitedStorage` permission lets the copies grow with the disk. Measured in Brave 159 on Linux on 2026-12-23, on a
throwaway disk of 1.5 GB: without it, writing stopped at 60% of the disk with `QuotaExceededError`; with it, writing went on
until the disk was full. `navigator.storage` does not show this: `persisted()` answers `false` and `estimate()` a quota of
2 GB with and without it. [Chrome's documentation](https://developer.chrome.com/docs/extensions/develop/concepts/storage-and-cookies) says that it also keeps the data from being cleared when the disk is full;
that part was not measured.

The page may also call port 53318, where a paired tablet answers ([#972](https://github.com/martonpaulo/ink-tools/issues/972)). The manifest cannot name a home network, so
`tablet.js` refuses every other address before a request leaves. No screen pairs a tablet yet.

1. Build it on Linux x86_64 with Swift 6.4.4 and curl. The folder is `build/extension`:

   ```sh
   make extension
   ```

   With Podman instead of Swift, from the root of the repository:

   ```sh
   podman run --rm -v "$PWD:/src:z" -w /src/apps/ink-pages \
     swift:6.4.4-noble@sha256:e07ac763adda3fdc4ab1ae864b81310cfb4774d08528a8f34b1a26b6072e107f \
     bash -c "apt-get update && apt-get install -y make curl && make extension"
   ```

2. On a Mac, copy that folder over: the same one works on both.
3. Open `brave://extensions`, turn on Developer mode, choose Load unpacked, and pick the folder.
4. Choose the Ink Pages button in the toolbar, then Open Note… or drop a file on the page.

A page that needs text drawn, which only Apple systems can do yet ([#911](https://github.com/martonpaulo/ink-tools/issues/911)), says so instead of showing the page without it.

`make wasm-check`, which also needs Node 22 or later, compares its reader with the native one. The tests in Brave need a built folder, and open no window:

```sh
INK_PAGES_EXTENSION="$PWD/build/extension" node --test extension/test/browser.test.mjs
INK_PAGES_EXTENSION="$PWD/build/extension" node --test extension/test/storage.test.mjs
node --test extension/test/keep.test.mjs
```

`storage.test.mjs` stops the background worker in the middle of a save and of a send, against a stand-in tablet that
only its copy of the build holds, and opens Brave again on the same throwaway profile. Both search tests print the
time of a search over 5,000 notes; `INK_PAGES_PERF_TESTS=1` also holds it under 0.1 s.

## The app

- **Open a note.** File › Open, Open Recent, a drop on the Dock icon or on a notebook window.
- **Where a note lives.** The window's subtitle says it before the page number: «On Tablet»,
  «On Tablet · Read-Only», «Not on Tablet · Read-Only» or «On This Mac · Read-Only» (`NotePlace`,
  [#896](https://github.com/martonpaulo/ink-tools/issues/896)). Only a note opened from the tablet
  takes edits; an edit tried on another note shows a bar that says why. When two looks in a row do
  not find the note on the tablet, a bar says so, offers Save a Copy… and names how many edits the
  copy leaves out; nothing is sent after that.
- **Open from Tablet** (File menu, Shift-Command-O). It lists the tablet's notes through
  [`inkctl`](../../cli/inkctl/), copies the one you choose to
  `~/Library/Application Support/com.martonpaulo.inktools.inkpages/From Tablet/`, and opens
  the copy. Listing and copying pass `--read-only`, so they never change the tablet's file; an edit does, after a backup. It needs `inkctl` in
  `~/.local/bin` (its README), `/opt/homebrew/bin` or `/usr/local/bin`, and the tablet on its cable;
  without a connection to the tablet it says so, with Open File… for a note already on the Mac.
- **Settings › Tablet** (Ink Pages › Settings…, Command-comma). The five ways to reach the tablet,
  each with its status, needs, allows, speed, disk, memory and device-access level; «Connect with» pins one
  (Automatic picks the best available), and «Where edits are saved» picks the save place.
- **Page through it.** The page list beside the page, which scales to the window. The arrow keys,
  Page Up and Page Down turn pages; Home and End go to the first and last page; the Go menu names them.
- **Keyboard Shortcuts** (Help menu). Every shortcut in one window, grouped as the menus are, with
  the page keys no menu holds and a mode's keys under While Editing, each named for VoiceOver, read
  from the same tables the menus and keys read ([#521](https://github.com/martonpaulo/ink-tools/issues/521)).
- **Get Info** (Tools › Show Inspector, Command-I, or a Get Info button added with View › Customize
  Toolbar). The note's pages, file size, page size, orientation, templates, device and dates, read
  from the file; a fact the file does not hold reads Unknown ([#468](https://github.com/martonpaulo/ink-tools/issues/468)).
- **Export the ink as vectors.** File › Export as PDF… writes the note, and Export Page as
  SVG… the page in view: each stroke is the outline the tablet fills, over the page's template.
  The PDF holds the recognised words as invisible text at their place, so it can be searched and
  copied ([#364](https://github.com/martonpaulo/ink-tools/issues/364)); before the handwriting is
  read, it asks whether to export without them.
- **Export as Markdown.** File › Export as Markdown… writes each page's Headings as `#` lines by
  level, its text boxes and its recognised handwriting in reading order, pages apart by a `---`
  line, as `.md` or `.txt` from the save panel's File Format menu; pictures have no text and are
  left out, and it waits until the handwriting is read.
- **Share.** The toolbar's Share button and File › Share Note and Share Page send the note's file,
  or the page in view as PNG or PDF, to another app with the Mac's share menu.

Build and open it on a Mac with Xcode 26.6 or later:

```sh
make app
open "build/Ink Pages.app"
```

The build is signed with the Keychain's Developer ID Application certificate and stops without one;
only a CI test build may be ad hoc. `make install` replaces the app in `/Applications`, after it checks
that signature.

`make check` builds, lints and tests it; `make help` lists every target.

`make app` builds one app for both processors, and stops when a part of it lacks one or needs more
than macOS 26 (`scripts/verify-minimum-macos.sh`). The app has every feature on macOS 26 and on an
Intel Mac: it uses no interface of macOS 27 alone.

## Editing

A note opened from the tablet is edited; a note opened from a file stays read-only. Every edit goes
by the write path of [`AGENTS.md`](AGENTS.md#the-write-path).

- In the app, `EditSession` holds one note's edits, for a note opened from the tablet only: it draws
  the Mac's copy with every edit still on its way applied in order, so a refusal or an undo of a
  waiting edit only leaves that list; Edit › Undo and Redo follow `EditHistory`
  ([#328](https://github.com/martonpaulo/ink-tools/issues/328)) and show and announce the page they
  changed; an undo of an edit on its way is applied once the tablet answers, and what was written on
  the tablet since always stays, by [the write path's rule](AGENTS.md#the-write-path)
  ([#889](https://github.com/martonpaulo/ink-tools/issues/889)); File › Revert to Backup lists the
  note's backups, and a refusal shows its sentence in a bar over the pages; when an edit or a
  revert went to a conflict note instead, the bar's Open Conflict Note copies and opens that note
  in its own window ([#475](https://github.com/martonpaulo/ink-tools/issues/475)). When the tablet
  cannot be reached, no edit is taken back: the edits stay drawn and wait, one notice counts them
  with Save a Copy… and Discard Edits…, and they are sent in order once the tablet answers again
  ([#520](https://github.com/martonpaulo/ink-tools/issues/520)). Edits wait the same way while
  Import & Export is turned off on the tablet, with where to turn it on
  ([#695](https://github.com/martonpaulo/ink-tools/issues/695)). Page moves, by a drag
  in the page list or Edit › Move Page Up and Down, are the first edit
  ([#330](https://github.com/martonpaulo/ink-tools/issues/330)). The Mac writes the bytes of a
  page move and of Change Template…: while a release turns that writer off (registry item
  `notefile.writer-byte-edit`), both are refused and a sentence under the page list says why;
  every edit the tablet applies goes on ([#294](https://github.com/martonpaulo/ink-tools/issues/294)).
  While the note is open on the tablet, or the tablet sleeps with a note on screen, a page move and
  Change Template… wait in the queue, drawn, and the notice says how to close the note there; they
  are sent once it is closed. Revert to Backup is refused then, with the same step
  ([#316](https://github.com/martonpaulo/ink-tools/issues/316)).
- Pages are added and deleted by the helper ([#329](https://github.com/martonpaulo/ink-tools/issues/329)); the Mac draws them at once from
  `NotePreview`, an in-memory copy never written or sent. A deleted page's ink is only in the
  backup kept before its send, so its undo is that backup, by Revert to Backup's route B. Pages
  selected together in the page list are deleted as one edit, one request and one Undo. An added
  page is sent with its system template name (`PageTemplate`), without the screen suffix a page
  style carries in the file, which the tablet refuses. Insert Page… offers the tablet's own
  templates, system and custom, read each time its sheet opens (`inkctl note templates`,
  `TabletTemplates`, [#451](https://github.com/martonpaulo/ink-tools/issues/451)), else the note's
  own with why; a page on a template no page uses is drawn blank until the tablet's copy returns.
- Edit › Change Template…, also in the page list's menu, puts the selected pages or all pages on
  one of the tablet's templates, from the same list, as one edit and one Undo
  ([#337](https://github.com/martonpaulo/ink-tools/issues/337)). A page already on it is left
  out. It goes by route B, so it waits while the note is open on the tablet; the pages are
  drawn at once when another page stores the template. A change that would hide content
  (`HiddenContent`) or drop a PDF background asks first, naming the pages; Undo is the backup kept
  before the send.
- View › Keywords lists the note's keywords by page ([#346](https://github.com/martonpaulo/ink-tools/issues/346)): a click goes to its page,
  Delete or the row's menu removes it with the helper's `deleteKeyword`, and the field below adds a
  typed keyword to the page in view with `insertKeyword`; the list shows each one at once, and its
  undo is the backup kept before its send, so a lassoed keyword keeps its place.
- Edit › Find and Replace… (Option-Command-F) adds a Replace row to the find bar and finds only in
  typed text boxes, marking the whole box ([#344](https://github.com/martonpaulo/ink-tools/issues/344)).
  Replace changes the current match and moves to the next; Replace All sends one edit per box, each
  with its own Undo; a replacement that would empty a box is refused. Ink is never read or changed.
  The text box being typed is spell checked by the Mac, in the note's recognition language when the
  checker has it.
- Find in Note scrolls to each result, also on the page in view. After a change of the note the find
  keeps the result nearest to the one you were on and scrolls to it, but it does not take you away
  from another page, a box you are typing or a selection. The count names the pages that could not be
  read, «3 of 12, 2 pages not read», and the Mac reads them again at the next change or opening. The
  Contact Sheet marks the results on its pages and counts them beside the page number, and a page
  opens at its result ([#900](https://github.com/martonpaulo/ink-tools/issues/900)).
- The find bar's filter button, Look In, narrows the find, its symbol filled while it does, and the count names it, «1 of 2 in Headings» ([#359](https://github.com/martonpaulo/ink-tools/issues/359)): All Text, Keywords (a keyword's own
  text, marked by its lassoed box; a typed one goes to its page), Headings (the words inside a
  Heading's box) or Stars (pages with a five-star mark drawn with the pen, a `fiveStarsSignal`
  record that `NoteFile.starredPages()` reads); a note with none says «No Stars».
- A selection moves by a drag on it or the arrow keys, a run of nudges one request
  ([#325](https://github.com/martonpaulo/ink-tools/issues/325)); no Mac code writes strokes, so `LiftedInk` draws the move at once from the
  page's own pixels until the tablet's copy comes back. A drag with Command takes the selection out
  to another app instead, as the same PNG, PDF and text Edit › Copy gives, leaving it in place
  ([#517](https://github.com/martonpaulo/ink-tools/issues/517)); on a note from a file any drag
  takes it out.
- A resize, a rotation or a flip of a selection is one `ElementTransform`
  ([#326](https://github.com/martonpaulo/ink-tools/issues/326)): one matrix about the selection frame,
  kept on the page; strokes take the helper's `transformElements`, a text box its new rect and is
  never turned, a picture a new picture file at its new box; its undo is the backup kept before its
  send. The selection's handles resize it, Shift keeping the proportion, the knob above it rotates
  it, Shift by 15°, and Tools › Rotate Left, Rotate Right, Flip Horizontal and Flip Vertical, also
  VoiceOver actions, turn it. A change made before the tablet answers builds on the changes on
  their way (`ElementChain`), drawn from the ink the first of them lifted. A picture's new file is
  made from its own PNG in the Mac's copy, so ink over it stays on the page
  ([#447](https://github.com/martonpaulo/ink-tools/issues/447)), and a moved picture goes the
  same way; no element change of a page starts while a picture's change is on its way to it, as the
  tablet renumbers the page's elements.
- View › Show Style (Option-Command-I, as in Pages and Keynote) opens the Style inspector beside the pages
  ([#510](https://github.com/martonpaulo/ink-tools/issues/510)) and never moves the window: a window
  narrower than 900 points folds the page list for it, which stays folded after Hide Style until its
  button opens it; opening it while Style shows hides Style
  ([#655](https://github.com/martonpaulo/ink-tools/issues/655)). It is grouped as Keynote's Format ›
  Style: one line on the selection, then Stroke (Color, Width, Line) and Fill (None, Solid, Hatch
  with its direction, color and density). The pen tones and widths come from the registry item
  `pen.pen-tones-and-sizes`, the patterns and densities from `notefile.stroke-styles`. Color and
  Width show the value the selected strokes share, or «Mixed», and set it in place with the
  helper's `restyleElements`; the first such change of a window asks first, as the tablet's change
  in place clears its own undo history. The tablet has no dash or fill style, so a Line pattern
  sends the stroke's pieces (`StrokeStyle`) and deletes the stroke after them (Undo makes it solid
  again), and Add Fill sends
  lines inside each closed stroke (`ShapeFill`), both in one send. Text boxes and pictures stay as
  they are, and the Selection line counts them. Each change is drawn at once from the lifted ink
  and the new strokes; its undo is the backup kept before its send.
- Tools › Crop Image (Command-K), Trim Image Margins and Invert Image, also VoiceOver actions,
  edit a selected image in place ([#355](https://github.com/martonpaulo/ink-tools/issues/355)): the
  image's own pixels are read from the Mac's copy, changed by `PictureEdit` in the 16 screen greys and
  sent as a new picture file in its box, the same route as a rotation, so the undo is its backup.
  Crop mode keeps the image in place, dims the part cut away and shows eight handles, which the
  pointer drags or Tab and the arrow keys move by one image pixel (ten with Shift); its bar names
  the size kept, Return applies and Escape leaves the image unchanged. Trim Margins keeps the box
  of every pixel darker than the two lightest greys, and an image with no margin says so. Crop and
  Trim Margins take one image, Invert each selected image.
- Tools › Replace Image…, also a VoiceOver action, puts a PNG, a JPEG or a PDF's first page in the
  place of one selected image ([#358](https://github.com/martonpaulo/ink-tools/issues/358)): the
  file is turned to the 16 greys as an insert is, cut to the old image's aspect around its middle
  so it fills the same frame, never stretched, and sent on the same route as Crop; Undo is the
  backup.
- Tools › Remove Image Background… and Straighten Image…, also VoiceOver actions, take one selected
  image ([#357](https://github.com/martonpaulo/ink-tools/issues/357)): Vision finds the subject or
  the page in the Mac's copy (`ImageVision`), and a sheet shows the image before and after, side by
  side in the 16 greys. Apply sends the new image on the same route as Crop; Escape changes
  nothing. An image with no subject or no page, or a subject that fills it, says so and opens no
  sheet.
- Insert › Image…, Screenshot and Text Box, a picture dropped on a page and Paste send a picture
  or a typed text box as tablet elements ([#264](https://github.com/martonpaulo/ink-tools/issues/264)). A picture is converted to the 16 screen greys
  by Image Editing's Photo style (`MantaGreys`, through `ImageStyles`, the Swift twin of the
  tablet's conversion, [#356](https://github.com/martonpaulo/ink-tools/issues/356)) before the Mac draws or sends it; an insert's undo is the backup kept before it.
- A picture is placed on the page and sized in place, with no dialog
  ([#511](https://github.com/martonpaulo/ink-tools/issues/511)), as Preview and Freeform place an
  image: it lands where it was dropped, under the pointer for a paste, or in the middle of the page
  for Insert › Image… and Screenshot, at the default width, already in the 16 greys. A drag on it
  moves it within the page, and its eight handles size it, its aspect always kept (`PictureDraft`),
  never past the page's edge nor under a tenth of its width; Tab reaches a handle and the arrow keys
  move it, by 10 pixels with Shift. The bar below it, as crop mode's, names its width as a share of
  the page. Return, Insert, a click outside it or another tool sends it as one `insertPicture` at
  the box shown; Escape or Cancel drops it and sends nothing.
- The Text tool (the toolbar's Text, added with View › Customize Toolbar, or Insert › Text Box,
  Control-Command-T, as Preview's Text) types a text box in place on the page, with no dialog
  ([#509](https://github.com/martonpaulo/ink-tools/issues/509)): a click opens an empty box there
  and a drag sets its width; the text shows in the page's scale, Return makes a new line, and a
  small bar above the box sets the font size from the registry's list
  (`notefile.text-box-font-sizes`). A click outside the box, Command-Return, Done or another tool
  sends it as one `insertText` at its box; Escape cancels an empty box and an empty box is never
  sent. The tool stays on for the next box until Escape or another tool, and is off for a note
  that cannot take an edit.
- Edit › Edit Text Box, a double-click on a text box, a click on one with the Text tool or its
  VoiceOver action opens one text box in place, made on the tablet or on the Mac, with its text and
  font size read from the Mac's copy, or from its edit still on its way
  ([#264](https://github.com/martonpaulo/ink-tools/issues/264)). Sending it sends one `modifyElements`
  with the new `text` and `fontSize`, which the helper sets on that text box; the box keeps its
  place and width and takes the height of its lines, wrapped ones counted. The Mac draws the template where the old
  text was and the new text over it at once; Undo is the backup kept before the send.
- Insert › Shape draws a line, an arrow, a rectangle, a rounded rectangle, an ellipse, a triangle or
  a diamond by a drag on the page, Shift keeping it square or straight; a click puts it at its
  default size there and Return in the middle of the page, and Escape cancels
  ([#350](https://github.com/martonpaulo/ink-tools/issues/350)). `ShapeDrawing` makes each one the
  tablet's own geometry element (`HelperElement.geometry`, `GeometryShape`: a line, a polygon, a
  circle or an ellipse at angle 0), which the helper inserts as type 700
  ([#463](https://github.com/martonpaulo/ink-tools/issues/463)), in black at one width; the Mac draws
  it at once, and its undo is the backup kept before its send.
- Delete removes a selection by the helper's `deleteElements` ([#327](https://github.com/martonpaulo/ink-tools/issues/327)), drawn at once as the template
  where it was; its undo is the backup kept before its send.
- Cut, Copy and Paste ([#327](https://github.com/martonpaulo/ink-tools/issues/327)): `PageElement.content` reads what each element holds; `ElementClipping`,
  our own pasteboard type, places it at the pointer or in place, and a paste is one `insertElements`,
  strokes as strokes with a `PenTone`. Edit › Copy of a selection on a note from the tablet puts its
  elements beside the PNG, PDF and recognised text other apps read; Cut copies, then deletes; Edit ›
  Add to Clipboard (Shift-Command-C) gathers a selection after the elements already copied, from any
  page or note, as the tablet's Collection does. Paste puts them under the pointer when it is over a
  page, else in place on the current page, 40 pixels down and right of the elements it was copied
  from, kept on the page; the Mac draws them at once (`ClipDrawing`), and the undo is the backup
  kept before the send. A selection with a stroke whose pen colour is not a pen tone is copied as a
  picture only, and Cut then copies it and says why it deleted nothing.
- Edit › Duplicate (Command-D) puts a copy of the selection 40 pixels down and right of it, as one
  `insertElements` on the same page, leaving the pasteboard as it is
  ([#335](https://github.com/martonpaulo/ink-tools/issues/335)). The copy is selected once the
  tablet holds it, and Command-D pressed before that repeats the step from the copy on its way.
  Undo and Redo name it Duplicate; the undo is the backup kept before the send. A selection that
  only copies as a picture is not duplicated, and a sentence says why.
- Format › Heading 1 to Heading 4 makes the selection a tablet Heading by Device Link's `setHeading`,
  with the level of the tablet's own buttons: black, shadow, dark grey, light grey
  ([#345](https://github.com/martonpaulo/ink-tools/issues/345)). The Mac draws the band at once, and
  the undo is the backup kept before the send. It takes up to 64 strokes, shapes and text boxes, no
  image. Until the Heading reaches the tablet, which renumbers the page's elements, no other element
  of that page is changed.

## Memory

Every drawn page is a grey raster of one byte per pixel, 4.7 MB on the tablet's 1920 x 2560 pages. The
window keeps the pages in view and one on each side, and the pages of the last three moves of the view (a
zoom or a scroll), so a zoom never ends on a grey placeholder
([#564](https://github.com/martonpaulo/ink-tools/issues/564)). Measured with `PageImages.rasterBytes` and
`retainedExtraBytes` on a 54-page note:
- one page in view, moved by one page or zoomed in and out: 14 to 19 MB held, none of it extra, since the
  windows overlap;
- from the smallest zoom, with 12 pages in view, to one page: 66 MB at the most, then 42 MB beyond the
  window of the page shown, freed after three more moves of the view;
- thumbnails and the page list are small and stay on top of this.

Settings › Tablet states the 66 MB peak in the Memory row of each built connection mode. The screen for
every other feature's disk and memory is [#485](https://github.com/martonpaulo/ink-tools/issues/485);
until it exists, this section is where those numbers are stated.

## The reader

`NoteFormat/` is a Swift package that reads a `.note` file and draws each page in grey
([#261](https://github.com/martonpaulo/ink-tools/issues/261)). Its `note-render` command draws one
page to PNG, or compares it with a reference PNG:

```sh
cd NoteFormat
swift run note-render My.note --page 1 --out page1.png
swift run note-render My.note --page 1 --compare tablet-page1.png
```

`scripts/compare-snnote.sh [FOLDER]` compares, page by page, the elements `NoteFormat` reads with
the drawn records of [`snnote-swift`](https://github.com/altessa-s/snnote-swift) 1.0.0, cloned into
a scratch folder as a test oracle only, on the public samples or any folder of notes; it prints
counts and kind names, never content, and exits 1 on a difference
([#465](https://github.com/martonpaulo/ink-tools/issues/465)).

```sh
scripts/compare-snnote.sh
```

Independent. Not affiliated with or endorsed by Ratta. The reader is ported from
[supernote-tool](https://github.com/jya-dev/supernote-tool), Apache-2.0 ([NOTICE](NOTICE.md)).
