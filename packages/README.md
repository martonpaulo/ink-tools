# Shared packages

Provider-agnostic building blocks the plugins share (layers in [docs/architecture.md](../docs/architecture.md)).

| Package | Owns |
| :--- | :--- |
| `sn-adapter` | Every Supernote call, in two tiers: the official `sn-plugin-lib` wrappers, and the internals as an updatable descriptor with the adapt-on/off probe ([#101](https://github.com/martonpaulo/supernote-tools/issues/101)), and in `native/` the Java that the plugins with native code compile, the Probe's revert of a dry insert by row id and the rule for whether an insert wrote a row, and the platform's language facts module (`languages/LanguagesModule.java`: each language's own name, ISO 639-3 code, plural and list from android.icu, which Lasso Actions and Puzzles register, [#500](https://github.com/martonpaulo/ink-tools/issues/500)), and the HTTP reading every listener of the plugins shares (`http/HttpRequests.java`: the request head, a bounded body and the local-peer rule, [#791](https://github.com/martonpaulo/ink-tools/issues/791)), with its JVM tests in `native-tests/`, run in the packages gate ([#254](https://github.com/martonpaulo/ink-tools/issues/254), [#213](https://github.com/martonpaulo/ink-tools/issues/213), [#217](https://github.com/martonpaulo/ink-tools/issues/217)) |
| `sync-core` | Diff, recurrence expansion, mapping and module orchestration; the sync state's format per mode and the outbox of Todoist writes, each sent once by its command id ([#765](https://github.com/martonpaulo/ink-tools/issues/765)); the field-by-field merge every two-way module uses, `src/merge.ts`, each module naming its fields ([#769](https://github.com/martonpaulo/ink-tools/issues/769)); the one scheduler of automatic passes, `src/scheduler.ts`: a background and a fast pace, one pass at a time, a backoff after errors and no pass offline, each plugin passing its pass, pace, timers and network check ([#764](https://github.com/martonpaulo/ink-tools/issues/764)) |
| `ink-core` | Handwrite, recognize, the lasso query and the placement on the page; the handwriting-to-text engine (the word rule, each word's text box and «Undo Conversion»), its own entry `@ink-tools/ink-core/conversion` ([#305](https://github.com/martonpaulo/ink-tools/issues/305)); the shared `DictionaryProvider` interface with its first source, Wiktionary definitions ([#115](https://github.com/martonpaulo/supernote-tools/issues/115)), the language pack's clue and translation tables as the offline definer and translator, `packDefiner`, given the checked pack text by the plugin ([#830](https://github.com/martonpaulo/ink-tools/issues/830)), Lingo's language-pair Settings model, the Moon letter reader in `src/moon/` (the $Q point-cloud recognizer over 26 synthetic templates, no dependency and no model file, [#1041](https://github.com/martonpaulo/ink-tools/issues/1041)), and the ZH input reader with its offline CC-CEDICT pinyin index ([#129](https://github.com/martonpaulo/supernote-tools/issues/129), [notice](ink-core/NOTICE.md)) |
| `picture-search` | The picture search core (the sources, the ranking, the measured order, `chooseLook`) its pure-Java pixel measures and the native image module in `native/`, with their JVM tests in `native-tests/`, the picture downloads and the «Insert best picture» flow, built on `plugin-files`, used by Lookup, with the OpenMoji index and its build script ([notice](picture-search/NOTICE.md)) ([#125](https://github.com/martonpaulo/supernote-tools/issues/125), [#142](https://github.com/martonpaulo/supernote-tools/issues/142)) |
| `plugin-files` | A plugin's own files and settings, with no picture code: its profile, the native files module's text and folder calls, its paths, the settings store, the run log, the Storage report with its free action over the places a plugin names ([#645](https://github.com/martonpaulo/ink-tools/issues/645)), the durable store, a versioned JSON file written whole or not at all ([#765](https://github.com/martonpaulo/ink-tools/issues/765)), the Developer Tools store and export, and Copy Diagnostics' text, built only from an allow-list of fields (need ids and states, run times and counts), never from log or account text ([#778](https://github.com/martonpaulo/ink-tools/issues/778)), and the native file module itself in `native/` with its JVM tests; picture-search builds on it ([#623](https://github.com/martonpaulo/ink-tools/issues/623)) |
| `native-build` | The light native build every plugin with native code shares: javac, D8 and aapt2 into `app.npk`, added to the plugin's `.snplg`; each plugin's `scripts/native-build.cjs` names its package class, its Java folders and its JVM tests ([#231](https://github.com/martonpaulo/ink-tools/issues/231)); the one JDK locator, `host-tools.cjs`, which each plugin's copy re-exports, and `package-tests.cjs`, which runs the shared packages' JVM tests in the packages gate (`npm run test:native`, [#254](https://github.com/martonpaulo/ink-tools/issues/254)) |
| `puzzle-core` | The Puzzles games' logic, shared by the Puzzles plugin and later Ink Pages: the seeded random source and the puzzle code, the exact-cover counter, and the generators with one solution and a difficulty rating for sudoku (4 x 4 to 16 x 16, with the human-style solver that rates it and gives the next step), nonogram, maze (rectangle and circle) and word search, and slitherlink (4 x 4 to 10 x 10, Loopy's method, with its page and its «Check» from the drawn edges, [#391](https://github.com/martonpaulo/ink-tools/issues/391)), and futoshiki (4 x 4 to 7 x 7, with its page, its edge signs and its «Check», [#390](https://github.com/martonpaulo/ink-tools/issues/390)), and jigsaw sudoku (nine regions from seeded swaps of the 3 x 3 boxes, its page and «Check» in `src/jigsaw-page.ts`, and the check and answer pictures every game of cells shares in `src/page/view.ts`, [#397](https://github.com/martonpaulo/ink-tools/issues/397)), and codeword in five languages, with its page, key and «Check» ([#399](https://github.com/martonpaulo/ink-tools/issues/399)), and calcudoku (4 x 4 to 9 x 9, with its page and «Check», [#388](https://github.com/martonpaulo/ink-tools/issues/388)), and hitori (5 x 5 to 12 x 12) with its page, its «Check» from the shading and its code ([#394](https://github.com/martonpaulo/ink-tools/issues/394)), and binairo (6 x 6 to 12 x 12, with its page and its «Check» from shaded and dotted cells, [#393](https://github.com/martonpaulo/ink-tools/issues/393)); pure TypeScript, no device call ([#380](https://github.com/martonpaulo/ink-tools/issues/380)); the page renderer in `src/page/`: a game page in the Manta's 16 grays (square, hex, triangle and dot lattices, regions, cages, outside and cell clues, icons, the 7, 10 and 15 mm presets, portrait or landscape, the side panel away from the writing hand, a footer) as PNG bytes for a `MyStyle/` page background, with Figtree's outlines for text and a golden image per primitive and preset ([#379](https://github.com/martonpaulo/ink-tools/issues/379)), and the pass-and-play boards in `src/page/boards.ts` (dots and boxes, gomoku, ultimate tic-tac-toe, each with a score area and a golden image, [#402](https://github.com/martonpaulo/ink-tools/issues/402)); and the word lists of EN, PT, ES, DE and FR with their themes, built from pinned sources by `puzzle-core/scripts/build_word_lists.py` ([notice](puzzle-core/NOTICE.md), [#381](https://github.com/martonpaulo/ink-tools/issues/381)); and the ink check in `src/check/`. It reads a hand-solved page from its strokes in page pixels: the cell each stroke is in, a dot, cross or shade, the edges and paths drawn, and the digits and letters through the host's recognizer, passed in, one call per row with a call per cell when the row's answer does not count its cells. It then names the wrong cells, never writing to the note; its tests use `inkctl ink write`'s own glyphs, written by `puzzle-core/scripts/inkctl_glyphs.py` ([#382](https://github.com/martonpaulo/ink-tools/issues/382)); and the games in `src/games/`, each a page and a «Check» over the parts above: Word search in EN, PT, ES, DE and FR, a theme of the band picked from the seed, its language in the puzzle code, a filler that never spells a word of `words/avoid.json`, and «Check» over straight strikes ([#385](https://github.com/martonpaulo/ink-tools/issues/385)); and the crossword with clues: 5 x 5 to 13 x 13 filled from the clue bank of each language in `puzzle-core/clues/`, written by us, with one solution proved by its solver, its page with the clues below the grid, and its «Check» over the ink check ([#400](https://github.com/martonpaulo/ink-tools/issues/400)); and the arrowword's clue banks, `puzzle-core/clues/arrowword-<lang>.json`, written by us, 2 to 6 letter words of each word list, each clue fitting half a 15 mm clue cell, offered to a player through `reviewedClueBank` only once the owner has reviewed that bank ([#454](https://github.com/martonpaulo/ink-tools/issues/454)); and Star Battle, with one or two stars per line, its human-style rating, its page and its «Check» from the ink ([#392](https://github.com/martonpaulo/ink-tools/issues/392)); and kakuro (its sums settled until the band's techniques finish them, its solution count by the exact-cover counter, its page with split clue cells and its «Check» in `src/kakuro-page.ts`, [#389](https://github.com/martonpaulo/ink-tools/issues/389)); and killer sudoku (9 x 9, from a bank `puzzle-core/scripts/killer-bank.cjs` digs, banded by the sudoku techniques and cage rules it needs ([#660](https://github.com/martonpaulo/ink-tools/issues/660)), with its page and «Check», [#387](https://github.com/martonpaulo/ink-tools/issues/387)) |
| `pack-store` | The one store of language packs in the shared folder ([#499](https://github.com/martonpaulo/ink-tools/issues/499)): the remote and installed catalogs (language, version, size, SHA-256, license), the download to a part file checked by size and hash before it is moved in and named in the catalog, the hash check before each use, the one reader of what a pack holds (`src/content.ts`, [#1050](https://github.com/martonpaulo/ink-tools/issues/1050)), and the download flow that shows the size first, shows a new version's size again and asks again on a metered network; what a download and a use need is declared in `src/requirements.json`, and the catalog URL, the store folder and every limit in `src/values.json`, which only this package names (gate `boundaries`, rule `pack`); pure TypeScript behind a host port, its tests in the packages gate, and Lasso Actions, which holds `INTERNET`, downloads ([#503](https://github.com/martonpaulo/ink-tools/issues/503)) |
| `base64` | The one encoder of bytes to base64 (RFC 4648, with padding): `toBase64`, which `puzzle-core` re-exports for a page PNG and `sync-core` calls for the CalDAV Basic credentials. Both read it from its folder, so no plugin maps another name; its tests run in the packages gate ([#535](https://github.com/martonpaulo/ink-tools/issues/535)) |
| `ui-kit` | The Settings look every plugin shares: tokens (set in `src/tokens.json` alone, which the Android apps read as Java through `android-tokens.cjs`, [#275](https://github.com/martonpaulo/ink-tools/issues/275)), shared styles, the `Button`, the size rule for tests ([#93](https://github.com/martonpaulo/supernote-tools/issues/93)), the «Loading…» strip of a no-view action ([#103](https://github.com/martonpaulo/ink-tools/issues/103)), the `ProgressBar` of a long task's step and count ([#675](https://github.com/martonpaulo/ink-tools/issues/675)), and the Back key hook of a full view ([#204](https://github.com/martonpaulo/ink-tools/issues/204)), and the `QrCode` of an address a phone opens, its own entry `@ink-tools/ui-kit/QrCode` on `qrcode-generator`, which every plugin installs as each type-checks ui-kit ([notice](ui-kit/NOTICE.md), [#714](https://github.com/martonpaulo/ink-tools/issues/714)) |

Run `npm install && npm run validate` here for `sn-adapter`'s internals tier, `sync-core`, `ink-core`, `puzzle-core`, `pack-store` and `base64`.

A plugin imports `ink-core` as `@ink-tools/ink-core`, mapped by `ink-core/plugin-config.js` in
its Metro and Jest configs and by `paths` in its `tsconfig.json`; the package holds no React Native
code and never imports `sn-plugin-lib`: the plugin passes its SDK calls in as a host port ([#109](https://github.com/martonpaulo/supernote-tools/issues/109)).

`sn-adapter` has two entries ([#101](https://github.com/martonpaulo/supernote-tools/issues/101)). `@ink-tools/sn-adapter` is the internals
tier (`src/internals/`): content providers, their tables and columns, all read from
`descriptor.json`, whose `fields` map our names to the device's columns, so a renamed column is a
descriptor update. `descriptor.json` is written from the registry of internals (`registry/items/`,
[#294](https://github.com/martonpaulo/ink-tools/issues/294)) by `scripts/registry.py --write`; never edit it by hand. `@ink-tools/sn-adapter/official` is the official tier (`src/official/`):
the only code that imports `sn-plugin-lib`, each call returning a `Result`. A plugin maps both with
`sn-adapter/plugin-config.js`; the official tier's `sn-plugin-lib` resolves from the plugin's
`node_modules`, so the plugin gates type-check it against the real SDK. Its own tests run in the
packages gate against `sn-adapter/testing/`: the SDK's Jest mock, a loose type stand-in and the
native module registry, which `packages/jest.config.js` and `tsconfig.base.json` map, and which
the renders' Jest maps too ([#142](https://github.com/martonpaulo/ink-tools/issues/142), [#288](https://github.com/martonpaulo/ink-tools/issues/288)). `scripts/boundaries.py` keeps every other folder off the SDK and the providers. A third entry, `@ink-tools/sn-adapter/actions`, is the action channel alone (`src/official/actions.ts`, also in the official tier): a plugin reads its `action.json` on a timer and runs the named action; `nativeTimers` gives that timer and Account Sync's automatic sync a native tick (`native/com/inktools/timer/TickModule.java`), since a JS timer stops while no view of the plugin shows, so inkctl runs a plugin's own action by command with no screen; Ink Tools Probe, which reads no other part of the official tier, maps only it ([#283](https://github.com/martonpaulo/ink-tools/issues/283)). The official tier's `foreground.ts` tells a plugin which app is in front: it reads the foreground file Ink Tools Helper writes in the shared folder through the plugin's own text reader, once (`readForeground`) or on its timers (`watchForeground`), and answers «not available» without Helper ([#771](https://github.com/martonpaulo/ink-tools/issues/771)); `SYSTEM_APPS` names the system apps a plugin waits for in front, from the registry ([#764](https://github.com/martonpaulo/ink-tools/issues/764)).

`picture-search` is wired the same way by `picture-search/plugin-config.js`, which also maps a deep
path (`@ink-tools/picture-search/rank`) for tests. Its Java keeps the package name
`com.inktools.files`, from the retired plugin it was written for, and is compiled by each plugin's
`scripts/native-build.cjs` that uses it, beside `plugin-files`' Java in the same package name:
`plugin-files/native/` holds the React Native file module and `FilesPackage`, which takes a
plugin's file module name in a subclass, as Smart Pen's `SmartPenFilesPackage` and Bridge's
`BridgeFilesPackage` do, Bridge reading and writing only its Settings file ([#40](https://github.com/martonpaulo/ink-tools/issues/40), [#623](https://github.com/martonpaulo/ink-tools/issues/623)).
picture-search's `Ink2PicFilesPackage` adds the image module and takes both names, as Lookup's
`LookupFilesPackage` does ([#142](https://github.com/martonpaulo/supernote-tools/issues/142)). Each package's JVM tests are listed in its
`plugin-config.js`. Its search tests (the sources, the ranking, the cache, with their recorded answers in
`picture-search/__tests__/fixtures/`) and its device tier's file store, image module and memory log
run in the packages gate, type-checked with Node's types, the last with the test profile of
`picture-search/testing/profile.ts`
([#142](https://github.com/martonpaulo/ink-tools/issues/142), owner D63 A); the measures run there too, and so do «Insert best picture», the
device search, the stored thumbnails, the picks rule, the settings store and the Java and
TypeScript twins and the insert, with the test copy and the in-memory picture store of
`picture-search/testing/insert.ts` and the test codec of `plugin-files/testing/settings.ts`. The
JVM tests run there as well ([#254](https://github.com/martonpaulo/ink-tools/issues/254)), with the tests that keep the core portable and each
tier on its own imports, and the package's DRY ratchet ([#288](https://github.com/martonpaulo/ink-tools/issues/288)); the plugin gates that use the
package type-check it and test their own bindings. Its insert tier
(`/insert`) holds «Insert best picture»: the cached search, the stored thumbnails, the measured
order, the insert and the no-view press guard; each plugin binds it to its own settings, copy and
stores.

`ui-kit` is React Native code, so it is not a workspace here. A plugin imports it as
`@ink-tools/ui-kit`, mapped by `ui-kit/plugin-config.js` in its Metro and Jest configs and by
`paths` in its `tsconfig.json`; Metro bundles it into the plugin's `.snplg` with the plugin's own
React. Its tests and lint run in the Account Sync gate, and the other plugin gates type-check it ([#93](https://github.com/martonpaulo/supernote-tools/issues/93)).
`ui-kit/renders/` holds the renders: every plugin's Settings and the kit's own views drawn as the
Manta shows them and checked against the e-ink rules, run with
`npm -C plugins/account-sync run renders` from Account Sync's `node_modules`
([#80](https://github.com/martonpaulo/ink-tools/issues/80), [#288](https://github.com/martonpaulo/ink-tools/issues/288)); `RENDER_EVIDENCE=<dir>` also writes the evidence
an interface change lands with, and `renders:windows` adds the Nomad's window and the Manta turned; the `renders` gate runs the Manta and then the turned window ([#597](https://github.com/martonpaulo/ink-tools/issues/597)).

`puzzle-core`'s word lists (about 270 kB each) are not exported from `index.ts` either: a plugin
bundles them only when it imports `src/words-data.ts` or one `words/<lang>.json`. Rebuild them with
`python3 puzzle-core/scripts/build_word_lists.py --cache <dir>`; `--check` fails when a committed
list differs, and `--refresh` takes Tatoeba's newer weekly export and records its SHA-256. The
packages gate runs the pipeline's own tests, not the download.

`puzzle-core`'s sudokus come from a bank, `src/sudoku-bank.ts` (16 dug puzzles per size and band,
about 35 kB): `generateSudoku` takes one entry by the seed and shows it with seeded digits, rows
and columns, so a hard 16 x 16 is ready in milliseconds on the tablet, where digging one took
seconds ([#380](https://github.com/martonpaulo/ink-tools/issues/380)). `puzzle-core/scripts/sudoku-bank.cjs`
rewrites the bank from `digSudoku` with fixed seeds, and `puzzle-core/scripts/profile.cjs` times
the pinned seeds; under `node --jitless`, the nearest Node gets to the tablet's engine with no
JIT. Both read a `tsc` build of `src`, as their headers show.

Kakuro, slitherlink, Bridges, binairo, star battle, hitori and Light Up keep a seed bank each, `src/<game>-bank.ts`
(24 puzzles per slow size and band, each kept with the seed it was made from, 25 to 65 kB a game):
`newKakuro`, `newSlitherlink`, `newBridges`, `newBinairo`, `newStarBattle`, `newHitori` and `newLightUp` give a new page the
entry its seed picks, named by the entry's
own seed, so its code still names the puzzle the live generator makes; every other size and band,
and every other code, is made live ([#552](https://github.com/martonpaulo/ink-tools/issues/552)).
`puzzle-core/scripts/seed-bank.cjs` rewrites a game's bank, and its header records which sizes and
bands it holds and why.

A page code keeps its puzzle for good: a change to a game's generation never changes what an older
code decodes to. A new generation gets a mark in the code's size token, as a nonogram drawn under
the blank rule carries `V2` (`NO-15X15V2-H-...`), and a code with no mark draws as before
([#384](https://github.com/martonpaulo/ink-tools/issues/384)). `__tests__/older-codes.test.ts` pins codes made before the seed banks, and
`__tests__/determinism.test.ts` pins one puzzle per game; a changed pin needs a new mark, never a
new value ([#561](https://github.com/martonpaulo/ink-tools/issues/561)).

A page in a note keeps the layout it was printed with: its background's name is its code and the
page layout, `SU-9-H-7K2Q9X-L2` (`placedPageCode`), and a name with no mark is a page of layout 1,
from before the page bar margin of [#553](https://github.com/martonpaulo/ink-tools/issues/553).
The Puzzles view opens a page inside `withPageLayout`, so «Check» reads the ink in the grid the
page printed ([#573](https://github.com/martonpaulo/ink-tools/issues/573)). A change that moves a grid on the page adds a version to `PAGE_LAYOUT` in
`src/page/layout.ts` and keeps the earlier ones.

Every tool that places text or a picture on a page takes the area above the note's page bar from
`ink-core`'s `PAGE_BAR_PX` and `writableSize`, and its test names the path
([#577](https://github.com/martonpaulo/ink-tools/issues/577)): `placeRect` (Word Lookup, Lasso Actions),
`textBoxFor` (Smart Pen's pen-up conversion), Device Link's received text and Puzzles' pictures.
`placeRect` and `freePlaceRect` (Device Link's received picture) place in `safeArea`, which also keeps
`SIDE_MARGIN_PX` clear of each side, past either toolbar band. Image Editing and
Smart Shapes only rewrite the person's own picture or stroke where it is.

`ink-core`'s pinyin index (3.4 MB) is not exported from `index.ts`, so a plugin bundles it only
when it imports `src/pinyin-data.ts` itself. `ink-core/scripts/build-pinyin-index.cjs` rebuilds it;
`--check` fails when the committed file differs ([#129](https://github.com/martonpaulo/supernote-tools/issues/129)).

Which gates run each package is written once, in the `rules` of [`gates.json`](../gates.json): the
package's folder maps to its gates there, and this page only says where its tests live.
