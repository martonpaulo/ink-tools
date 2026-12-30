# Notice

Ink Tools is copyright 2026 Marton Paulo and licensed under GPL-3.0-or-later: version 3 of the GNU
General Public License or, at your option, any later version ([LICENSE](LICENSE)).

The words of the website's pages, their pictures and their videos are under CC BY-NC-SA 4.0
([`site/LICENSE`](site/LICENSE)). A version already published keeps the license it was published
under. Each subproject keeps its own `NOTICE.md` for the third-party code it carries.

## Third-party parts and why each license fits

| Part | License | Why it fits | Full notice |
| :--- | :--- | :--- | :--- |
| Tabler Icons | MIT | MIT code may be part of a GPL work while its notice stays | [below](#tabler-icons) |
| emojilib | MIT | as above | [picture-search](packages/picture-search/NOTICE.md#openmoji-and-keyword-data), its terms [below](#mit-parts) |
| SuperFun word banks | MIT | as above | [puzzle-core](packages/puzzle-core/NOTICE.md#superfun-word-search-banks) |
| Snap 0.9.0 | MIT | as above; its later versions are CC BY-NC-SA 4.0, which a GPL program cannot contain, and are not used | [Smart Pen](plugins/smart-pen/NOTICE.md) |
| supernote-pic2note | MIT | as above | [native-build](packages/native-build/NOTICE.md#keplexsupernote-pic2note) |
| sncloud-swift | MIT | as above | [Brave extension trial](trials/brave-extension/NOTICE.md) |
| qrcode-generator | MIT | as above | [ui-kit](packages/ui-kit/NOTICE.md) |
| React, React Native and sn-plugin-lib, inside every plugin | MIT | as above | [below](#mit-parts) |
| Files copied from Workbench | MIT | as above | [below](#mit-parts) |
| supernote-tool, and the supernote-typescript sample notes (tests only) | Apache-2.0 | compatible with version 3 of the GPL, not with version 2 | [Ink Pages](apps/ink-pages/NOTICE.md#supernote-tool) |
| $Q point-cloud recognizer | New BSD | Code written from the paper's method, no code copied; BSD-3-Clause is compatible with the GPL while its notice stays | [ink-core](packages/ink-core/NOTICE.md#q-point-cloud-recognizer) |
| Unicode CLDR | Unicode-3.0 | permissive, while its notice stays | [sn-adapter](packages/sn-adapter/NOTICE.md#unicode-cldr) |
| SCOWL | its own permissive terms | permissive, while its notice stays | [puzzle-core](packages/puzzle-core/NOTICE.md#scowl-20201207) |
| Caveat, Literata, Figtree, Gabarito and EMS Readability | OFL-1.1 | a font may be bundled with any program and stays under its own license | `design/social-card/fonts/OFL-Caveat.txt`, `design/social-card/fonts/OFL-Literata.txt`, `design/fonts/OFL-Figtree.txt`, `design/fonts/OFL-Gabarito.txt`, [picture-search](packages/picture-search/NOTICE.md#stroke-font) |
| Openclipart drawing | CC0-1.0 | no condition | [below](#social-card) |
| CC-CEDICT, OpenMoji, and the Wiktionary samples (tests only) | CC-BY-SA-4.0 | Creative Commons lists version 3 of the GPL as [compatible, one way](https://creativecommons.org/compatible-licenses/) | [ink-core](packages/ink-core/NOTICE.md), [picture-search](packages/picture-search/NOTICE.md#openmoji-and-keyword-data) |
| Tatoeba word counts | CC-BY-2.0-FR | a data file beside the program, not combined with its code; it keeps its license and credit | [puzzle-core](packages/puzzle-core/NOTICE.md#tatoeba-sentences) |
| LDNOOBW word lists | CC-BY-4.0 | as Tatoeba | [puzzle-core](packages/puzzle-core/NOTICE.md#list-of-dirty-naughty-obscene-and-otherwise-bad-words) |
| Literata, Caveat and the Openclipart drawing on the website | OFL-1.1 and CC0-1.0 | as the fonts and the drawing above | [below](#website) |

adb and libusb are only named as tools; no package contains them.

## MIT parts

React and React Native:

```text
Copyright (c) Meta Platforms, Inc. and affiliates.
```

sn-plugin-lib:

```text
Copyright (c) 2025 xiaodong.xu
```

emojilib:

```text
Copyright (c) Mu-An Chiou
```

[Workbench](https://github.com/martonpaulo/workbench), from which these files are copied unchanged
(`bench-setup` compares them with their source, so they carry no note of their own):
`scripts/text_check.py`, `scripts/croqui_check.py`, `scripts/issue_links.py`, `scripts/dry_check.py`,
`scripts/live_build_check.py`, `scripts/sleep_guard.py`, `scripts/validate-site.sh`,
`scripts/version-site-assets.sh`, `scripts/render-download-count.sh`, `scripts/store_counts.py`, `scripts/lib/cli.sh`, `scripts/skd/`, `cli/inkctl/scripts/run_suites.sh`,
`cli/inkctl/.editorconfig`, `packages/ui-kit/renders/contrast-check.mjs`,
`apps/ink-pages/scripts/fail-on-warnings.sh`, `apps/ink-pages/scripts/lib/cli.sh`,
`apps/ink-pages/.swift-format` and `apps/ink-pages/.swiftlint.yml`:

```text
Copyright (c) 2026 Marton Paulo
```

Each is under the MIT License:

```text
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

## Tabler Icons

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

## Social card

The social card (`design/social-card/`, [#462](https://github.com/martonpaulo/ink-tools/issues/462))
carries three third-party files, all unchanged:

- `tureen.svg`: [Openclipart 185227 «tureen»](https://openclipart.org/detail/185227) by
  johnny_automatic, from Dorothy Daly's *Italian Cooking* (not in copyright), CC0 1.0.
- `fonts/caveat-latin-600-normal.woff2`: Caveat, copyright 2014 The Caveat Project Authors, SIL Open
  Font License 1.1 (`fonts/OFL-Caveat.txt`).
- `fonts/literata-latin-wght-normal.woff2`: Literata, variable weight, Latin letters, copyright 2017
  The Literata Project Authors, SIL Open Font License 1.1 (`fonts/OFL-Literata.txt`).

## Website

The home page ([#986](https://github.com/martonpaulo/ink-tools/issues/986)) serves three third-party
files from `site/`, all unchanged:

- `fonts/literata-latin-wght-normal.woff2`: Literata, variable weight, Latin letters, copyright 2017
  The Literata Project Authors, SIL Open Font License 1.1 (`fonts/OFL-Literata.txt`). The site library
  puts a copy inside `styles/accent.css`.
- `fonts/caveat-latin-600-normal.woff2`: Caveat, copyright 2014 The Caveat Project Authors, SIL Open
  Font License 1.1 (`fonts/OFL-Caveat.txt`).
- `pictures/tureen.svg`: the same Openclipart drawing as the social card's, CC0 1.0.

## Language packs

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
  wiktextract on [kaikki.org](https://kaikki.org), the
  dictionary words, their tags and the clues, `CC-BY-SA-4.0` (Creative Commons Attribution-ShareAlike
  4.0); the clues of a pack are shared under the same licence.
