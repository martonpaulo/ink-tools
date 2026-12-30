# Ink Pages

A browser extension to read and edit `.note` notebook files for Supernote tablets on a computer, without
breaking the format ([#965](https://github.com/martonpaulo/ink-tools/issues/965)). It runs in Brave, on macOS and Linux. It is in
development: it is not published yet ([#974](https://github.com/martonpaulo/ink-tools/issues/974)).

The retired Mac app of the same name is no longer in this repository ([#966](https://github.com/martonpaulo/ink-tools/issues/966)). Its source stays at
the tag [`retired/ink-pages-mac`](https://github.com/martonpaulo/ink-tools/tree/retired/ink-pages-mac/apps/ink-pages).

## The browser extension

It opens, shows and searches a `.note` file in Brave, on macOS and Linux ([#970](https://github.com/martonpaulo/ink-tools/issues/970)). It never changes the
file you open. It asks for two permissions when it is installed, `unlimitedStorage` and `declarativeNetRequestWithHostAccess`, which show no warning, and reads no site. Supernote Cloud's sites are optional: Brave asks for them only when you sign in to Supernote Cloud in Settings ([#363](https://github.com/martonpaulo/ink-tools/issues/363)), and the second permission only removes the `Origin` header of Ink Pages' own requests to that site, which the cloud refuses otherwise. Notes from Supernote Cloud open for reading only, until saving there exists.

It keeps a copy of each note it opened in Brave's storage for the extension, on this computer, and lists them on its first
screen with the space Brave counts ([#971](https://github.com/martonpaulo/ink-tools/issues/971)), each with a picture of its first page, a star, and filters by name, star and date ([#333](https://github.com/martonpaulo/ink-tools/issues/333)). There it keeps the words of each note for a search over all of them, the
edits that wait for a connection and the whole-note backups, within the limits of [#890](https://github.com/martonpaulo/ink-tools/issues/890). Save Backups… gives every
backup as files in one ZIP. Removing the extension from Brave removes all of it. Waiting edits leave when Brave starts or
a page opens, once a tablet is paired ([#972](https://github.com/martonpaulo/ink-tools/issues/972)).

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

   With Podman instead of Swift, from the root of the repository. The image has no Node, so the second
   mount lends it this computer's Node 22 or later, which `make wasm-check` needs; `make extension` needs none.
   `label=disable` lets the image read the folder on Fedora without relabelling it, as `:z` would:

   ```sh
   podman run --rm --security-opt label=disable -v "$PWD:/src" \
     -v "$(readlink -f "$(command -v node)"):/usr/local/bin/node:ro" -w /src/apps/ink-pages \
     swift:6.4.4-noble@sha256:e07ac763adda3fdc4ab1ae864b81310cfb4774d08528a8f34b1a26b6072e107f \
     bash -c "apt-get update && apt-get install -y make curl && make extension wasm-check"
   ```

2. On a Mac, copy that folder over: the same one works on both.
3. Open `brave://extensions`, turn on Developer mode, choose Load unpacked, and pick the folder.
4. Choose the Ink Pages button in the toolbar, then Open Note… or drop a file on the page.

A page with typed text shows whole, with the text the tablet drew; writing a new text box in the browser is still open ([#976](https://github.com/martonpaulo/ink-tools/issues/976)).

`make wasm-check`, which also needs Node 22 or later, compares its reader with the native one. The tests in Brave need a built folder, and open no window:

```sh
INK_PAGES_EXTENSION="$PWD/build/extension" node --test extension/test/browser.test.mjs
INK_PAGES_EXTENSION="$PWD/build/extension" node --test extension/test/storage.test.mjs
INK_PAGES_EXTENSION="$PWD/build/extension" node --test extension/test/connections.test.mjs
INK_PAGES_EXTENSION="$PWD/build/extension" node --test extension/test/aim.test.mjs
INK_PAGES_EXTENSION="$PWD/build/extension" node --test extension/test/editing.test.mjs
INK_PAGES_EXTENSION="$PWD/build/extension" node --test extension/test/download.test.mjs
INK_PAGES_EXTENSION="$PWD/build/extension" node --test extension/test/export.test.mjs
INK_PAGES_EXTENSION="$PWD/build/extension" node --test extension/test/select.test.mjs
INK_PAGES_EXTENSION="$PWD/build/extension" node --test extension/test/drawn.test.mjs
INK_PAGES_EXTENSION="$PWD/build/extension" node --test extension/test/insert.test.mjs
INK_PAGES_EXTENSION="$PWD/build/extension" node --test extension/test/cloud.test.mjs
node --test extension/test/keep.test.mjs
node --test extension/test/connection.test.mjs
node --test extension/test/sync.test.mjs
```

`connection.test.mjs` runs the same cases on every connection and on a fake one: read, save, a note changed
meanwhile, a lost connection, a refusal and an answer nobody can tell ([#903](https://github.com/martonpaulo/ink-tools/issues/903)). The paired tablet runs
them against Device Link's real Java where `javac` is. `connections.test.mjs` takes each connection out of a copy
of the build in turn, and the page still opens a note and keeps its edits.

`extension/test/tablet-timing.mjs` times moves sent to a tablet, warm and cold, and prints the time of each step
of each send ([#530](https://github.com/martonpaulo/ink-tools/issues/530)). It runs outside the gates, in a Brave
profile of its own that it deletes. It pairs with the code of Device Link's Receive view, and forgets the pairing at the end:

```sh
INK_PAGES_EXTENSION="$PWD/build/extension" node extension/test/tablet-timing.mjs <tablet address> "Note/Tests/<name>.note" 10 10
```

`make screens` draws the screens off screen in that Brave, measures each one at four widths for cut text, overlap
and sideways scroll, and compares the main ones, light and dark, with the pictures in `extension/test/approved/`
([#885](https://github.com/martonpaulo/ink-tools/issues/885)). `SINCE=<revision>` draws only the screens the files
changed since then can change, and says which and why; `extension/test/screens.mjs` holds that table. The pictures
are equal on every computer only with the Brave version that `approved.json` names and the repository's fonts:
`scripts/brave.sh` installs that Brave in the Swift image above, as CI does. After a change you mean, approve the new
pictures and look at each one:

```sh
RENDER_EVIDENCE="$(mktemp -d)" INK_PAGES_EXTENSION="$PWD/build/extension" node extension/test/renders.mjs --approve
```

`storage.test.mjs` stops the background worker in the middle of a save and of a send, against a stand-in tablet that
only its copy of the build holds, and opens Brave again on the same throwaway profile. Both search tests print the
time of a search over 5,000 notes; `INK_PAGES_PERF_TESTS=1` also holds it under 0.1 s.

`select.test.mjs` selects, moves and right-clicks on a page in Brave, against the same stand-in: a drag makes one edit,
Escape makes none, a command uses the page of the selection, and the context menu holds the bar's commands and works by
keyboard ([#898](https://github.com/martonpaulo/ink-tools/issues/898)). A text box moved by a drag or an arrow key is drawn
with the same pixels where it lands, and a press that moves less than 4 pixels only selects it ([#853](https://github.com/martonpaulo/ink-tools/issues/853)).

`smooth.test.mjs` scrolls and zooms the 54-page sample and drags a selection: the page's thread copies no pixels into a
page and runs no reader, as the worker makes each page's picture, and a drag asks for no drawing of its page, as the
selection's ink and template are drawn when it shows. It prints each frame and the time to a drag's first movement;
`INK_PAGES_PERF_TESTS=1` also holds a scroll and a zoom to one late frame at most and the first movement under 0.1 s
([#852](https://github.com/martonpaulo/ink-tools/issues/852)).

`aim.test.mjs` aims every page and element of every sample note back at itself, and keeps an edit's target in the
queue until it is sent: the edit reaches its own page, and one whose page or element is gone is not sent ([#892](https://github.com/martonpaulo/ink-tools/issues/892)).

`drawn.test.mjs` makes edits on a sample note against a stand-in tablet that writes them with the core's writer: each is
drawn within 100 ms, with the time printed; a refused one leaves the page as it was, with its sentence and Try Again; the
drawing is the same before and after the send; Undo and Redo work on a waiting and on a sent edit, and an Undo after a
change on the tablet keeps that change; the backups a history needs stay when the space fills ([#314](https://github.com/martonpaulo/ink-tools/issues/314), [#890](https://github.com/martonpaulo/ink-tools/issues/890)).

`download.test.mjs` writes the edits waiting into a copy of a sample note, names those the writer cannot make, and
clicks Download a Copy in Brave: the file, the kept copy and the queue stay as they were ([#887](https://github.com/martonpaulo/ink-tools/issues/887)).

### The store package

`make package` builds the extension, checks it, and writes `build/package/ink-pages-<version>.zip`
([#974](https://github.com/martonpaulo/ink-tools/issues/974)). It writes nothing when the manifest asks for an access that has no reason in
[`extension/store/listing.json`](extension/store/listing.json), or when a file brings code from outside the package. That
file also holds the text of the store's page. The screenshots, off screen:

```sh
RENDER_EVIDENCE="$(mktemp -d)" INK_PAGES_EXTENSION="$PWD/build/extension" node extension/test/renders.mjs --store
```

## The core

`Sources/InkPagesKit/` holds the rules: what an edit is, how it is sent and undone, search, shapes and pictures.
`NoteFormat/` reads and draws a note. Both build on Linux and macOS, and as WebAssembly for the extension.

```sh
make check
```

It lints, checks the invariants and tests both modules. It needs Swift 6.4.4 and SwiftLint; `make help` lists every target.

## The reader

`NoteFormat/` is a Swift package that reads a `.note` file and draws each page in gray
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
