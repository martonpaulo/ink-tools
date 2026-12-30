# Notice

`ink-core` is licensed under GPL-3.0-or-later, as the repository is ([LICENSE](../../LICENSE)). It ships third-party data:

| Project | License | What `ink-core` uses | Details |
| --- | --- | --- | --- |
| [CC-CEDICT](https://cc-cedict.org/wiki/) of 2026-01-04, from the npm tarball `cc-cedict` 1.1.1 | CC-BY-SA-4.0 | Simplified words and their pinyin, in the shipped pinyin index | [below](#cc-cedict) |
| [Unicode CLDR](https://github.com/unicode-org/cldr-json) 49.0.0, the npm packages `cldr-core`, `cldr-misc-full` and `cldr-transforms` 49.0.0 | Unicode-3.0 | The language registry's copy, `src/languages.generated.ts`: codes, grid letters and folding tables, written by `scripts/language_registry.py` ([#500](https://github.com/martonpaulo/ink-tools/issues/500)) | the language registry's pins, `registry/languages/sources.json` |
| [$Q point-cloud recognizer](https://depts.washington.edu/acelab/proj/dollar/qdollar.html) (Vatavu, Anthony and Wobbrock, 2018) | New BSD | The method only, written again in TypeScript in `src/moon/qcloud.ts` for the Moon letters ([#1041](https://github.com/martonpaulo/ink-tools/issues/1041)) | [below](#q-point-cloud-recognizer) |
| [Wiktionary](https://www.wiktionary.org/) pages pt «maçã», «苹果» and «manga», es «manzana» and «aprovechar» | CC-BY-SA-4.0 | Test fixtures only, never shipped | [below](#wiktionary-test-fixtures) |

## CC-CEDICT

`src/data/pinyin-index.json` is built by `scripts/build-pinyin-index.cjs` from
`https://registry.npmjs.org/cc-cedict/-/cc-cedict-1.1.1.tgz`, pinned to its SHA-256 in the script
([#129](https://github.com/martonpaulo/supernote-tools/issues/129)). The tarball's code is MIT; its
`data/simplified.js` is CC-CEDICT by MDBG and the CC-CEDICT contributors, CC BY-SA 4.0
(<https://creativecommons.org/licenses/by-sa/4.0/>). Taken: each simplified word made only of
Chinese characters, and its readings. Changed: readings lowercased, tones kept as digits, `u:`
written `v`, grouped by their toneless spelling and ranked; the English definitions left out. The
index, as an adaptation of this data, is under CC BY-SA 4.0 too. A plugin that imports
`src/pinyin-data.ts` ships the index and lists it in its own `NOTICE.md`.

## Wiktionary test fixtures

`__tests__/fixtures/wiktionary-pt-recorded.json`, `wiktionary-es-recorded.json` and
`wiktionary-zh-recorded.json` are the MediaWiki `action=parse` answers for pt.wiktionary «maçã»
(revision 3188657), es.wiktionary «manzana» (revision 6383798) and pt.wiktionary «苹果» (revision
3019617), recorded unchanged on 2026-11-16 ([#115](https://github.com/martonpaulo/supernote-tools/issues/115), [#127](https://github.com/martonpaulo/ink-tools/issues/127)). The text is by the Wiktionary
contributors under CC BY-SA 4.0 (<https://creativecommons.org/licenses/by-sa/4.0/>); the page
history names them.

`wiktionary-pt-manga-recorded.json` and `wiktionary-es-aprovechar-recorded.json` hold pt.wiktionary
«manga» (revision 3238687) and es.wiktionary «aprovechar» (revision 6427832), recorded on 2026-11-17 in
a cloud session ([#127](https://github.com/martonpaulo/ink-tools/issues/127)). `api.php` answered HTTP 429 there,
so the wikitext is the unchanged `index.php?action=raw&oldid=<revision>` answer and the page id the
`rest.php/v1/page/<title>/bare` answer, wrapped in the `action=parse` shape (`title`, `pageid`, `revid`,
`redirects`, `wikitext`) the code reads. The fixtures are only read by tests and are not part of any plugin build.

## $Q point-cloud recognizer

`src/moon/qcloud.ts` follows the $Q method of Radu-Daniel Vatavu, Lisa Anthony and Jacob O. Wobbrock
(*Gestures as point clouds: a $P recognizer for user interface prototypes*, 2012, and *$Q: a
super-quick, articulation-invariant stroke-gesture recognizer*, 2018). Their reference code is under
the New BSD license, shown below; this file is written again from the method and copies none of it.

```text
Copyright (c) 2018, Radu-Daniel Vatavu, Lisa Anthony and Jacob O. Wobbrock. All rights reserved.

Redistribution and use in source and binary forms, with or without modification, are permitted
provided that the following conditions are met: redistributions of source code retain the above
copyright notice, this list of conditions and the following disclaimer; redistributions in binary
form reproduce it in the documentation or other materials provided with the distribution; neither
the names of the authors nor the names of the contributors may be used to endorse or promote
products derived from this software without specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND ANY EXPRESS OR
IMPLIED WARRANTIES ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDERS BE LIABLE FOR ANY
DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY OR CONSEQUENTIAL DAMAGES ARISING IN ANY WAY OUT
OF THE USE OF THIS SOFTWARE.
```
