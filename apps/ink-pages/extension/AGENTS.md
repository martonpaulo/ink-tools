# Ink Pages browser extension: agent guidance

Scoped guidance for `apps/ink-pages/extension/`. Inherits the repository root `../../../AGENTS.md`; the rest of
[`../AGENTS.md`](../AGENTS.md) is about the retired macOS app. A `CLAUDE.md` symlink points at this file.

The parts ([#970](https://github.com/martonpaulo/ink-tools/issues/970)): the page (`page.html`, `page.css`, `page.js`), its words (`copy.js`), and the reader in a worker for each note
(`note-worker.js` in the page; `worker.js` and `reader.js` over `page-reader.wasm`, from `Sources/page-reader/`). No dependency and no build step but the WebAssembly.

What it keeps ([#971](https://github.com/martonpaulo/ink-tools/issues/971)): one IndexedDB database, `store.js`, version 1; `library.js` (notes, words, backups, Save Backups), `backups.js` (the limits of [#890](https://github.com/martonpaulo/ink-tools/issues/890)), `search.js` (`NoteSearch`'s rule), `zip.js`, `queue.js` (waiting edits) and `destinations.js` (the sending interface, one destination per route; empty until a connection lands).

- A change to the database's stores raises `VERSION` in `store.js` with an upgrade step and its test; the data is canonical, never a cache.
- An edit is kept, by its key, before anything is sent, and marked `sending` with its backup in one transaction; an edit in doubt is settled by `knows`, never sent again blindly ([#888](https://github.com/martonpaulo/ink-tools/issues/888)).
- The background worker holds nothing in memory: Brave stops it after 30 s. `storage.test.mjs` stops it in the middle of a save and of a send.

- No permission, host or request: `browser.test.mjs` fails on any of them. A new one needs its issue's decision.
- The page never parses a `.note` byte: a new fact comes from the reader. A page the reader cannot draw whole says so in its place, never a page with a part left out.
- A note is swapped in only once it opened, so a damaged file leaves the open note as it was.
- Design, states and keys: [`docs/design/ink-pages.md`](../../../docs/design/ink-pages.md#the-extension-page). Build and tests: [README](../README.md#the-browser-extension).
- Renders: every state, light and dark, at four widths, as the root `AGENTS.md` › Interface paths names them.
