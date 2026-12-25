# Notice

Ink Pages is licensed under GPL-3.0-or-later, as the repository is ([LICENSE](../../LICENSE)). It
contains code ported from a third-party project and third-party data:

| Project | License | What it uses | Details |
| --- | --- | --- | --- |
| [supernote-tool](https://github.com/jya-dev/supernote-tool) (`supernotelib`) at commit `c1019f1c290ed5b586a9518978dbb78240b882d3` | Apache-2.0 | The `.note` parser, the RATTA_RLE decoder and the layer composition, ported to Swift | [below](#supernote-tool) |
| [Unicode CLDR](https://github.com/unicode-org/cldr-json) 49.0.0, the npm packages `cldr-core`, `cldr-misc-full` and `cldr-transforms` 49.0.0 | Unicode-3.0 | The language registry's Swift copy, `NoteFormat/Sources/NoteFormat/LanguageData.swift`: codes, grid letters and folding tables, written by `scripts/language_registry.py` ([#500](https://github.com/martonpaulo/ink-tools/issues/500)) | the language registry's pins, `registry/languages/sources.json` |
| [sncloud-swift](https://github.com/altessa-s/sncloud-swift) at commit `2012f7d7a1c686a25a096379e6f5cb9f162290d1`, through the trial in `trials/brave-extension` | MIT | The requests of Supernote Cloud's sign-in, list and download, and MD5, ported to JavaScript in `extension/cloud.js` and `extension/md5.js` ([#363](https://github.com/martonpaulo/ink-tools/issues/363)) | [below](#sncloud-swift) |
| [supernote-typescript](https://github.com/philips/supernote-typescript) at commit `52dde1ecb0735d76df56e33226e80045339feb06` | Apache-2.0 | 11 public sample notes, test fixtures only, never shipped | [below](#supernote-typescript) |

## supernote-tool

Copyright (c) 2020 jya. Licensed under the Apache License, Version 2.0; the license text is in
[`NoteFormat/LICENSE-supernote-tool.txt`](NoteFormat/LICENSE-supernote-tool.txt).

Ported, in `NoteFormat/Sources/NoteFormat/` ([#261](https://github.com/martonpaulo/ink-tools/issues/261)):

- `NoteFile.swift` from `supernotelib/parser.py` (`SupernoteXParser`) and `fileformat.py`: the
  signature and its known versions, the footer address, the `<KEY:VALUE>` metadata blocks, the page
  and layer blocks, the duplicated `MAINLAYER` name, and the page sizes.
- `RattaRLE.swift` from `supernotelib/decoder.py` (`RattaRleDecoder`, `RattaRleX2Decoder`) and
  `color.py`: the run-length rules, the colour codes and the grey palette.
- `PageImage.swift` from `supernotelib/converter.py` (`ImageConverter`): the layer order and
  visibility, the blank `style_white` background and the custom template picture.

Changed: written in Swift; grey output only; the old `SN_FILE_ASA_` format, pages without layers
and the `SN_ASA_COMPRESS` encoding are not read; a page without `LAYERINFO` shows every layer, where
`supernotelib` shows only `MARK` layers; the background's empty pixels stay white 255; a run past
the page's pixel count fails at once.

## Unicode CLDR

The licence of the CLDR data, as its repository has it:

```text
UNICODE LICENSE V3

COPYRIGHT AND PERMISSION NOTICE

Copyright © 2015-2024 Unicode, Inc.

NOTICE TO USER: Carefully read the following legal agreement. BY
DOWNLOADING, INSTALLING, COPYING OR OTHERWISE USING DATA FILES, AND/OR
SOFTWARE, YOU UNEQUIVOCALLY ACCEPT, AND AGREE TO BE BOUND BY, ALL OF THE
TERMS AND CONDITIONS OF THIS AGREEMENT. IF YOU DO NOT AGREE, DO NOT
DOWNLOAD, INSTALL, COPY, DISTRIBUTE OR USE THE DATA FILES OR SOFTWARE.

Permission is hereby granted, free of charge, to any person obtaining a
copy of data files and any associated documentation (the "Data Files") or
software and any associated documentation (the "Software") to deal in the
Data Files or Software without restriction, including without limitation
the rights to use, copy, modify, merge, publish, distribute, and/or sell
copies of the Data Files or Software, and to permit persons to whom the
Data Files or Software are furnished to do so, provided that either (a)
this copyright and permission notice appear with all copies of the Data
Files or Software, or (b) this copyright and permission notice appear in
associated Documentation.

THE DATA FILES AND SOFTWARE ARE PROVIDED "AS IS", WITHOUT WARRANTY OF ANY
KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF
MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT OF
THIRD PARTY RIGHTS.

IN NO EVENT SHALL THE COPYRIGHT HOLDER OR HOLDERS INCLUDED IN THIS NOTICE
BE LIABLE FOR ANY CLAIM, OR ANY SPECIAL INDIRECT OR CONSEQUENTIAL DAMAGES,
OR ANY DAMAGES WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS,
WHETHER IN AN ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION,
ARISING OUT OF OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THE DATA
FILES OR SOFTWARE.

Except as contained in this notice, the name of a copyright holder shall
not be used in advertising or otherwise to promote the sale, use or other
dealings in these Data Files or Software without prior written
authorization of the copyright holder.

SPDX-License-Identifier: Unicode-3.0
```

## sncloud-swift

Copyright (c) 2026 ALTESSA SOLUTIONS INC. Licensed under the MIT License, whose text is below.

Ported, in `extension/` ([#363](https://github.com/martonpaulo/ink-tools/issues/363)), from the trial's own port
in `trials/brave-extension/extension/` (`cloud.js`, `hash.js`):

- `cloud.js`: the salt, the sign-in with the password's digest, the code sent by email, the sign-out, the list
  of a folder, a note found by its path and its download, and the headers each call carries.
- `md5.js`: MD5 and the password's digest.

Changed: written for the extension's contract of connections; only the calls that reading needs; no retry;
the session kept in the extension's own database.

```text
MIT License

Copyright (c) 2026 ALTESSA SOLUTIONS INC.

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

## supernote-typescript

Sample notes by the contributors of `philips/supernote-typescript`, licensed under the Apache
License, Version 2.0, whose text is in
[`NoteFormat/LICENSE-supernote-tool.txt`](NoteFormat/LICENSE-supernote-tool.txt). Copied unchanged
from its `tests/input/` into `NoteFormat/Tests/NoteFormatTests/Fixtures/corpus/`, where
`CorpusTests` reads every page of each ([#465](https://github.com/martonpaulo/ink-tools/issues/465)).
They are test data only and are not part of the app.

## adb, for Advanced mode (not shipped yet)

No adb binary ships yet. When Advanced mode bundles one ([#498](https://github.com/martonpaulo/ink-tools/issues/498)), it is built from
AOSP source, never Google's platform-tools binary, whose SDK licence forbids redistribution; this
file then gets one row per part it links, and the bundle carries the licence and `NOTICE` texts,
libusb (LGPL-2.1) as its own dynamic library, and the list of changed files. The check and the
list: [`docs/research/2026-11-adb-bundling-licence.md`](../../docs/research/2026-11-adb-bundling-licence.md).
