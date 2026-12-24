# Ink Pages browser extension: agent guidance

Scoped guidance for `apps/ink-pages/extension/`. Inherits the repository root `../../../AGENTS.md`; [`../AGENTS.md`](../AGENTS.md)
holds the rules of the core it runs. A `CLAUDE.md` symlink points at this file.

The parts ([#970](https://github.com/martonpaulo/ink-tools/issues/970)): the page (`page.html`, `page.css`, `page.js`), its words (`copy.js`), and the reader in a worker for each note
(`note-worker.js` in the page; `worker.js` and `reader.js` over `page-reader.wasm`, from `Sources/page-reader/`). No dependency and no build step but the WebAssembly.

What it keeps ([#971](https://github.com/martonpaulo/ink-tools/issues/971)): one IndexedDB database, `store.js`, version 2 (version 1 and the store `tablets`, [#972](https://github.com/martonpaulo/ink-tools/issues/972)); `library.js` (notes, words, stars, backups, Save Backups), `filters.js` (the library's filters, [#333](https://github.com/martonpaulo/ink-tools/issues/333)), `covers.js` (the pictures of first pages, kept by version in the origin private file system, never in the database), `backups.js` (the limits of [#890](https://github.com/martonpaulo/ink-tools/issues/890)), `search.js` (`NoteSearch`'s rule), `zip.js`, `queue.js` (waiting edits), `connection.js` (the one contract of every connection, [#903](https://github.com/martonpaulo/ink-tools/issues/903)) and `destinations.js` (the connections, one line each).

A whole note replaces one at its connection only through `save.js` ([#891](https://github.com/martonpaulo/ink-tools/issues/891)): backup, copy beside, read back, swap while the note is the one read, look again. A connection that saves whole notes adds `stage`, `swap` and `discard` to the contract of `connection.js`, and runs `test/save-contract.mjs` on itself, as `save.test.mjs` runs it on a fake. The reader's `check` keeps a note with a part it does not know read-only, and the page says why.

The tablet over Wi-Fi ([#972](https://github.com/martonpaulo/ink-tools/issues/972)): `tablet.js` is the protocol of Device Link's `BrowserLink.java` in Web Crypto, with nothing kept; `paired.js` keeps the pairing, two keys that cannot be exported, and the counter of each request before it leaves, and is the connection of the route `tablet`. The rules are in [`docs/security.md` › Ink Pages over Wi-Fi](../../../docs/security.md#ink-pages-over-wi-fi); `test/tablet.test.mjs` runs both against the real Java on 127.0.0.1, in Node and in Brave.

- A change to the database's stores raises `VERSION` in `store.js` with an upgrade step and its test; the data is canonical, never a cache.
- An edit is kept, by its key, before anything is sent, and marked `sending` with its backup in one transaction; an edit in doubt is settled by `knows`, never sent again blindly ([#888](https://github.com/martonpaulo/ink-tools/issues/888)).
- A connection is one file that gives the contract of `connection.js`, and one line of `destinations.js`; nothing else imports it, so one that is missing or off leaves the rest working. `test/contract.mjs` runs the same cases on each (`connection.test.mjs` names their rigs), and `connections.test.mjs` removes each in turn.
- The background worker holds nothing in memory: Brave stops it after 30 s. `storage.test.mjs` stops it in the middle of a save and of a send.

- One permission, `unlimitedStorage`, and one place to call, port 53318 (`connect-src 'self' http://*:53318`): `browser.test.mjs` and `tablet.test.mjs` fail on any other. A new one needs its issue's decision. The manifest cannot name a private network, so `post` in `tablet.js` holds every request to one.
- The store ([#974](https://github.com/martonpaulo/ink-tools/issues/974)): `store/listing.json` holds the store's text and one reason, with its issue, for each access of the manifest; `store/package.mjs` refuses any other, a site asked for at install, and code from outside the package. A connection's site goes in `optional_host_permissions` and is asked for when the person turns it on.
- The page never parses a `.note` byte: a new fact comes from the reader. A page the reader cannot draw whole says so in its place, never a page with a part left out.
- A note is swapped in only once it opened, so a damaged file leaves the open note as it was.
- Design, states and keys: [`docs/design/ink-pages.md`](../../../docs/design/ink-pages.md#the-extension-page). Build and tests: [README](../README.md#the-browser-extension).
- Renders: every state, light and dark, at four widths, as the root `AGENTS.md` › Interface paths names them. `make screens` ([#885](https://github.com/martonpaulo/ink-tools/issues/885)) measures them and compares the main ones with `test/approved/`; a new file of the extension gets its row in `test/screens.mjs`, and `screens.test.mjs` fails without it.
