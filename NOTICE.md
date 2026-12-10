# Notice

Ink Tools is licensed under CC BY-NC-SA 4.0 ([LICENSE](LICENSE)). Each subproject keeps its own
`NOTICE.md` for the third-party code it carries.

Every Ink Tools icon on the tablet (the apps' launcher icons and every plugin's toolbar and button
icons) is drawn from [Tabler Icons](https://tabler.io/icons) 3.53.0, taken from the
[`@tabler/icons`](https://www.npmjs.com/package/@tabler/icons) npm package
([#271](https://github.com/martonpaulo/ink-tools/issues/271)). `design/icons/tabler.json` keeps the
outline glyphs used; `scripts/icons.py` places, scales and strokes them into
`plugins/*/assets/*.svg`, their PNGs and `apps/*/res/drawable/ic_launcher.xml`. Its licence:

```text
MIT License

Copyright (c) 2020-2026 Paweł Kuna

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

The social card (`design/social-card/`, [#462](https://github.com/martonpaulo/ink-tools/issues/462))
carries two third-party files, both unchanged:

- `tureen.svg`: [Openclipart 185227 «tureen»](https://openclipart.org/detail/185227) by
  johnny_automatic, from Dorothy Daly's *Italian Cooking* (not in copyright), CC0 1.0.
- `fonts/caveat-latin-600-normal.woff2`: Caveat, copyright 2014 The Caveat Project Authors, SIL Open
  Font License 1.1 (`fonts/OFL-Caveat.txt`).

The Puzzles language packs ([#802](https://github.com/martonpaulo/ink-tools/issues/802)), published as
GitHub Releases assets `packs-<version>`, are built by
`packages/puzzle-core/scripts/build_pack.py` from three sources; each pack's manifest names every
source file with its SHA-256 and licence. A pack keeps word counts, letters and short glosses, never
a whole sentence or entry:

- [Unicode CLDR](https://cldr.unicode.org/), the letters and folding of each language, `Unicode-3.0`
  (Unicode License v3).
- [Tatoeba](https://tatoeba.org), its contributors, the word frequencies, `CC-BY-2.0-FR`
  (Creative Commons Attribution 2.0 France).
- [Wiktionary](https://www.wiktionary.org/), its contributors, through
  [wiktextract](https://github.com/tatuylonen/wiktextract) on [kaikki.org](https://kaikki.org), the
  dictionary words, their tags and the clues, `CC-BY-SA-4.0` (Creative Commons Attribution-ShareAlike
  4.0); the clues of a pack are shared under the same licence.
