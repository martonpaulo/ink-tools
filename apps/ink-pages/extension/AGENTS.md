# Ink Pages browser extension: agent guidance

Scoped guidance for `apps/ink-pages/extension/`. Inherits the repository root `../../../AGENTS.md`; the rest of
[`../AGENTS.md`](../AGENTS.md) is about the retired macOS app. A `CLAUDE.md` symlink points at this file.

The parts ([#970](https://github.com/martonpaulo/ink-tools/issues/970)): the page (`page.html`, `page.css`, `page.js`), its words (`copy.js`), and the reader in a worker for each note
(`note-worker.js` in the page; `worker.js` and `reader.js` over `page-reader.wasm`, from `Sources/page-reader/`). No dependency and no build step but the WebAssembly.

- No permission, host or request: `browser.test.mjs` fails on any of them. A new one needs its issue's decision.
- The page never parses a `.note` byte: a new fact comes from the reader. A page the reader cannot draw whole says so in its place, never a page with a part left out.
- A note is swapped in only once it opened, so a damaged file leaves the open note as it was.
- Design, states and keys: [`docs/design/ink-pages.md`](../../../docs/design/ink-pages.md#the-extension-page). Build and tests: [README](../README.md#the-browser-extension).
- Renders: every state, light and dark, at four widths, as the root `AGENTS.md` › Interface paths names them.
