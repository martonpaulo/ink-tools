# Lasso Actions — agent guidance

Scoped guidance for `plugins/lasso-actions/`. Inherits the repository root `../../AGENTS.md`; this file holds
only what is specific here. A `CLAUDE.md` symlink points at this file.

## Modules

Lasso Actions is Word Lookup renamed ([#306](https://github.com/martonpaulo/ink-tools/issues/306)): it keeps the `pluginID` `t2obvupqt3edmnrr` and the
`pluginKey` `Lookup` (also `package.json` and `app.json` `name`, the log prefix and `MyStyle/Lookup`),
so the tablet updates it in place and its private folder keeps its `settings.json`. `src/modules.ts`
is the module table; a module that is off registers no button (`moduleStates`, `activeLookup` for
Lookup's own switches). Lookup, Headings and Merge are built, each in its own folder under `src/` (`src/headings/`, `src/merge/`), with button ids of its own (Headings from 2000, its four retired level ids 2000 to 2003 never reused and «Make Heading…» at 2009, then Merge at 2008, which skips the ids of the removed Collection and «Convert to Text», and «Undo Merge» at 2010). The Collection module was removed, not hidden ([#741](https://github.com/martonpaulo/ink-tools/issues/741)): a settings file with its `modules.collection` switch keeps it as an unknown module's, and its `collection` key is ignored. Merge's «Merge Into Picture» ([#712](https://github.com/martonpaulo/ink-tools/issues/712)) replaces the lassoed elements by one picture of the lasso preview, deleted by number and inserted in one `batchUpdatePageElements`; its rules are in `src/merge/run.ts` and `src/merge/merge.ts`, and its first device round (2026-12-14, `docs/supernote.md`) found no template in the preview and that the tablet's own Undo does not bring the originals back. So «Undo Merge», a lasso row on the merged picture, which stays lassoed, puts the last merge's originals back in its place in one `batchUpdatePageElements` (`src/merge/undo.ts`): Merge keeps them in memory as its lasso read gave them, and each original picture takes the host copy that read left in `.data/plugin/` ([#641](https://github.com/martonpaulo/ink-tools/issues/641)), the only readable file of it; those copies are removed with sn-adapter's `removeHostCopiesSince` once the merge cannot be undone (after the undo, at the next merge, or at once when the merge did not write). Break Apart ([#848](https://github.com/martonpaulo/ink-tools/issues/848), `src/breakApart/`, off in a new install, owner D204) has «Break Apart» at 2011 and «Undo Break Apart» at 2012, lasso rows for every kind: the picture the last merge made becomes that merge's originals, taking Merge's record (so «Undo Merge» then has nothing), any other picture is traced and a text box drawn as strokes (`strokes.ts`), a lasso of strokes and shapes alone (a sticker, a pasted block) is already its parts and changes nothing, and a heading, link or digest asks first; the undo replaces the press's newest-numbered parts by the pieces it kept, as «Undo Merge» does. Restyle ([#877](https://github.com/martonpaulo/ink-tools/issues/877), `src/restyle/`, off in a new install) has «Restyle…» at 2013: its press reads the lasso with no view, as «Make Heading…» does, and opens `src/ui/RestyleScreen.tsx`, a panel on the half of the screen away from the lasso over a transparent view, with «Gray» (the four pen tones) and «Line Width», both the registry item `pen.pen-tones-and-sizes` Ink Pages reads too; its «Restyle» changes the strokes' and shapes' pens in place with `modifyPageElements` and, for several elements, lassoes the kept rect again and runs Merge's `merge` with the element count, so a rect lasso that took a neighbour merges nothing. A lasso «Convert to Text» was removed for the tablet's own «Recognize as Text», which gives the same text box ([#609](https://github.com/martonpaulo/ink-tools/issues/609)); a settings file that still has its `convert` switch keeps it as an unknown module's.
The settings file is `{version: 2, modules, lookup}` (`src/settings.ts`); Word Lookup's file, with no `modules` key, is read whole as `lookup` and written once in the new shape at start-up; a module switch a newer build wrote is kept.

## Headings

One lasso row, «Make Heading…» ([#820](https://github.com/martonpaulo/ink-tools/issues/820), owner D199 A), replaced the four rows «Heading 1» to «Heading 4» ([#252](https://github.com/martonpaulo/ink-tools/issues/252)): `src/headings/menu.ts` reads the lasso, the page size and the lassoed elements with no view, as «Choose Image…» does, keeps them and opens `src/ui/HeadingScreen.tsx`, «Typed Text» or «Ink» (remembered as `headings.form`; a lassoed text box shows one line in its place) over the four levels; a tap makes the heading under the «Loading…» strip, shown at once, whose end closes the view, and × or Back change nothing. The tap reads the lasso again and lassoes the kept rect only when it is gone. «Ink» takes the native title path below with the strokes. `src/headings/levels.ts` maps each level
to a native title style (1 black, 2 mid gray by the SDK's `lightGrey`, 3 light gray by its `darkGrey`, the names measured the other way round on the Manta, 4 shadow, the hatch, [#1029](https://github.com/martonpaulo/ink-tools/issues/1029)) and places the heading on
its own line at the leading margin (`HEADING_MARGIN`, ink-core's `SIDE_MARGIN_PX`, clear of
the note toolbar's band on either side, [#577](https://github.com/martonpaulo/ink-tools/issues/577)), at the size Settings › «Heading Size» names, saved as
`headings.size` and read at each press (owner D90): «Own Size», the default, keeps the
handwriting's width; «Full Width» puts the lasso box on both margins, clear of the toolbar bands
([#577](https://github.com/martonpaulo/ink-tools/issues/577)), its ink inside by `LASSO_SPACE` (device round 12). `resizeLassoRect` scales the strokes to the rect it gets,
and a title's box is its strokes' box (device round 7). With «Typed Text», lassoed strokes become typed text ([#755](https://github.com/martonpaulo/ink-tools/issues/755)): `typedHeading` reads their words in the tablet's language, removes them, writes a bold box of `headingBox` (`HEADING_FONT_SIZES` 64, 56, 48, 40 px; «Full Width» the writing width) and lassoes and titles it; no words changes nothing. A lassoed text box keeps the native path: `src/headings/run.ts` reads the lasso and the page size together, sets the title through
sn-adapter's `setLassoTitle`, lassoes its strokes again, then moves them with `resizeLassoRect`: a
move sent before the title in the same press was lost (device round 9). A failed title changes
nothing; a failed move keeps the title and says so. The default order is move first with a 300 ms wait (`MOVE_FIRST_DEFAULT_WAIT_MS`, warm presses 703 to 725 ms on the Manta); an override with no Settings row, `headings.moveFirstWaitMs` (0 to
1000), set by `inkctl plugin action lasso-actions settings --set headings.moveFirstWaitMs=250` (`null` clears it; `src/actions.ts`, read from `action.json` in `.data/plugin/inktools-lasso-actions/` on the native timer, since adb cannot write the private folder), runs the other order: move, wait that long on lasso reads
(no timer, which does not fire with the view closed), then title, with no second lasso; its done
line ends `move first (reads, move, wait, title)`, so a device round times both orders.

## Image Editing

The Image Editing plugin became this module ([#717](https://github.com/martonpaulo/ink-tools/issues/717), owner option B of [#716](https://github.com/martonpaulo/ink-tools/issues/716)): its code is `src/image-editing/`, its pixel Java `native/com/retouch/image/` (module `LassoActionsRetouch`, registered by `LookupFilesPackage`, JVM tests in `native-tests/` by `npm run test:native`), its log lines open `Retouch:` under the `Retouch` tag. Its two buttons, «Image Editing…» on the lasso menu (300, `picture` need) and the note toolbar (301), share one icon and open the editor in the full view (`index.js`); Settings opened while the editor is open closes it first (`leaveImageEditing`). Its sections follow the editor's tabs in Settings while `modules.imageEditing` is on, a beta 34 file with no switch reading it on; its edit switches live in memory ([#40](https://github.com/martonpaulo/supernote-tools/issues/40)); its Storage places follow Lasso Actions' own. How the editor works, its limits and times: [`docs/image-editing.md`](docs/image-editing.md).

- No slider and no live preview: an edit is one tap. A new edit is one entry of the registry item `image-editing.styles` (`registry/items/image-editing.json`, read by Ink Pages too, [#356](https://github.com/martonpaulo/ink-tools/issues/356)), one place in `EDITOR_TABS` or `HISTORY_EDITS` of `src/image-editing/editor.ts` and, for pixel work, one `Retouch.Edit`; never a lasso row of its own ([#226](https://github.com/martonpaulo/ink-tools/issues/226)).
- A failure never writes on the page: it is logged, and the picture stays as it was. A missing `FILE:READ` or `FILE:WRITE` fails an edit at `getPageSize` with 1503, so the editor checks both when it opens and at each tap ([#170](https://github.com/martonpaulo/supernote-tools/issues/170)). `src/needs.ts` declares them through ui-kit's shared checkers ([#866](https://github.com/martonpaulo/ink-tools/issues/866)): one the host refused when a press asked (kept in memory) is Image Editing's status line in Settings while it is on. Lookup's packs keep pack-store's download-time Needs, as Lookup runs offline on the packs it holds; a definition press with no pack shows its own Needs state ([#830](https://github.com/martonpaulo/ink-tools/issues/830)).

## Lookup

**Lasso buttons** over a Settings view ([#110](https://github.com/martonpaulo/supernote-tools/issues/110), [#111](https://github.com/martonpaulo/supernote-tools/issues/111), [#115](https://github.com/martonpaulo/supernote-tools/issues/115)), built to `Lookup.snplg`
with its native `app.npk`; the device round of the picture buttons is still open. The picture
search, pixel measures, file store, settings store and «Insert best picture» flow are
`../../packages/picture-search` ([#125](https://github.com/martonpaulo/supernote-tools/issues/125), [#142](https://github.com/martonpaulo/supernote-tools/issues/142)); the retired plugin's library and picks
were not carried over (D40 B). Its search lab is `lab/` ([#63](https://github.com/martonpaulo/ink-tools/issues/63), [#288](https://github.com/martonpaulo/ink-tools/issues/288)).
Button names follow the wording of Supernote's own lasso menu, a verb and a noun in title case
(owner, [#167](https://github.com/martonpaulo/supernote-tools/issues/167)). `src/modes.ts` owns the two picture modes, «Insert Sticker» (illustration, its own button) and Photos (photo, a «Choose Image» tab only, [#754](https://github.com/martonpaulo/ink-tools/issues/754)): button ids from
1000, the retired «Insert Image» id 1001 never reused, Settings keys and search style, with the measured split `keepMode` in the shared package
([#111](https://github.com/martonpaulo/supernote-tools/issues/111)). `src/pictures.ts` runs each as a no-view press over picture-search's shared
«Insert best picture» flow, with the mode's sources and style; only the mode's measured tiles stay,
and a press that inserts nothing writes its sentence below the word. A written line searches the longest trailing word group that is a Wikipedia article, else its last word (picture-search's `resolvePhrase`, one request), and the picture goes below those words, their share of the lasso by characters (`wordsRect`, [#18](https://github.com/martonpaulo/ink-tools/issues/18)). Pictures go to
`pictures/` of the private plugin folder, out of Supernote file sync, and are reused from there
through `pictures.json` (`src/library.ts`, [#23](https://github.com/martonpaulo/ink-tools/issues/23)); a failed insert from there is tried once from
`MyStyle/Lookup/pictures`, and Settings names the old synced folders still holding files, never one
that holds a picture `pictures.json` lists ([#219](https://github.com/martonpaulo/ink-tools/issues/219)). They
go in at the owner's one small size, 200 px, below the word; Settings
keeps only Picture sources and Data saver for pictures, which `modeSearchSettings` reads
([#105](https://github.com/martonpaulo/ink-tools/issues/105)).
«Insert Sticker» pastes a sticker made of pen strokes, since the tablet refuses a picture as a
sticker (error 205, owner D62 A, [#35](https://github.com/martonpaulo/ink-tools/issues/35)): picture-search's `insert/strokes.ts` takes the
outlines of a Commons SVG original, else traces the prepared picture's ink mask (`readInkMask`),
within a 600-point budget, and `insert/sticker.ts` writes them through `convertElement2Sticker`
and pastes it with `pasteStickerAt` (`src/stickerPaste.ts`, the paste and its waits measured for the removed Collection), moved to the place a picture takes below the word;
a failure inserts the picture. Its device round is open.
«Insert Definition» ([#115](https://github.com/martonpaulo/supernote-tools/issues/115)), moved here from the retired picture plugin: `src/definition.ts` reads the lasso,
defines it in pt then es through `src/dictionaries.ts` and inserts a 640 px text box below the word,
with no view. The installed language pack answers first, offline, its glosses credited to Wiktionary
(ink-core's `packDefiner` over pack-store's `openPack`, bound in `src/packHost.ts`'s `packOpener`, [#830](https://github.com/martonpaulo/ink-tools/issues/830)); when nothing answered and a
language had no pack, the press holds ui-kit's Needs state with the reason and the download step in
Settings › Language Packs, and writes nothing. The packs hold no translation table, so translation stays online. «Insert Summary» ([#114](https://github.com/martonpaulo/ink-tools/issues/114)): `src/summary.ts` reads the lasso, asks ink-core's
Wikipedia extract (`summarizeFirst`, pt then es, 3 sentences) through `src/dictionaries.ts` and
inserts the article title, the summary and «(Wikipedia)» in the same box; on by default, its id
`FIRST_BUTTON_ID + 100`, clear of the translation ids; its device round is open. «Choose Image» ([#156](https://github.com/martonpaulo/supernote-tools/issues/156), owner D19 A): `src/choose.ts` reads the lasso, keeps the
word and its place, and opens the view on `src/ui/ChooseScreen.tsx`, which lists one mode at a
time («Illustrations», «Photos») through the same `modeDeps` flow and inserts the tapped tile at
the kept place; its search words start as the lassoed word and can be edited, and ui-kit's `Pager` turns the pages without wrapping ([#673](https://github.com/martonpaulo/ink-tools/issues/673)); its device round is open. One «Translate Español → Português» button per direction
([#174](https://github.com/martonpaulo/supernote-tools/issues/174), moved here from the retiring Lingo plugin by [#158](https://github.com/martonpaulo/supernote-tools/issues/158)): `src/modes.ts`'s `TRANSLATIONS`
gives each direction of ink-core's `ALL_DIRECTIONS` its id after «Choose Image»; `src/translation.ts`
reads the lasso, translates it in that one direction through ink-core's shared flow (`translateAll`:
Wiktionary, then Apertium for PT-ES; a ZH input through the pinyin index) and inserts the line in
the same 640 px box below the word as the definition (`src/textBox.ts`); its device round is open.
Each button follows its Settings switch (`src/buttons.ts`); the switches live in `settings.json`
in the private plugin folder, moved once from `MyStyle/Lookup/`
([#22](https://github.com/martonpaulo/ink-tools/issues/22), plugin-files' settings store) (`src/settings.ts`) with the `directions` map, the picture modes on
by default, the definition off, the summary on, ES→PT, ZH→PT and PT→ZH on, PT→ES off. With a My Languages file, Settings shows, and the plugin registers, only the directions whose two languages it lists, with a note saying so; no file, or a read that fails, leaves every direction to its switch, and a hidden direction keeps its switch (`isListed` in `src/buttons.ts`, [#726](https://github.com/martonpaulo/ink-tools/issues/726)). `src/profile.ts`
is Lookup's entry into picture-search's file store and insert tier ([#142](https://github.com/martonpaulo/supernote-tools/issues/142)): folder
`MyStyle/Lookup`, native modules `LookupFiles` and `LookupImage`, registered by
`native/com/lookup/files/LookupFilesPackage.java`, which `scripts/native-build.cjs` compiles with the
package's Java into `app.npk`.
The page read for the free band stops at its 1.5 s budget: on a 540-stroke page beta 24 read 68 of
540 elements and inserted at today's place; on a page of 24 elements the read took 395 ms and the
insert went in the free band (measured, 2026-11-17, [#214](https://github.com/martonpaulo/ink-tools/issues/214), [#221](https://github.com/martonpaulo/ink-tools/issues/221)).

## What it is

Write a word, lasso it, insert a picture, a photo, a short definition or a translation. It is the evolution of
the retired picture plugin and the planned definition mode. Scope and pains: `../../docs/plugin-scope.md`
(section `lookup`). Layers: `../../docs/architecture.md`.

## Rules

- `lookup` is a new plugin with its own `pluginID`, never the retired picture plugin renamed (owner
  D40, [#110](https://github.com/martonpaulo/supernote-tools/issues/110), `../../docs/decisions.md`).
- Each direct insert mode (illustration, photo, text) is its own lasso button, chosen before the
  search, never a toggle after it. The «Choose Image» screen is the one exception: behind its one
  button it may switch between its Illustrations and Photos tabs (owner, [#156](https://github.com/martonpaulo/supernote-tools/issues/156)).
- An insert goes into free space, never over the writing below the word ([#152](https://github.com/martonpaulo/supernote-tools/issues/152)). After a
  picture insert, the picture stays lassoed so the person picks the next step from the lasso
  menu: «Choose Image» to change it, or Image Editing to edit it; Lookup never opens Image Editing
  by itself. It lassoes only when no other element crosses the picture's rect, since the rect
  lasso also takes the ink under it ([#168](https://github.com/martonpaulo/supernote-tools/issues/168), owner, `../../docs/decisions.md`).
- Every no-view button runs under the shared «Loading…» strip (`src/working.ts`, index.js,
  [#103](https://github.com/martonpaulo/ink-tools/issues/103)); a press that opens Lookup's own view calls `showOwnView`, which hands the view over.
  «Make Heading…» opens its own view, and its tap shows the strip at once ([#820](https://github.com/martonpaulo/ink-tools/issues/820)).
- Every button uses a lasso read only through ink-core's `checkLookup`: the recognized words, and
  a rect on the page. A pasted selection's local rect places nothing and shows a toast ([#165](https://github.com/martonpaulo/ink-tools/issues/165));
  a recognition with no letter searches nothing and writes that the handwriting could not be read
  ([#166](https://github.com/martonpaulo/ink-tools/issues/166)).
- The definition and translation back-end is the shared `DictionaryProvider` in `ink-core`, built
  only in `src/dictionaries.ts`. Feature code never names a concrete source.
- Translation has no automatic direction: one button per direction, each with its own switch
  (owner, [#174](https://github.com/martonpaulo/supernote-tools/issues/174)); a new pair is one row of ink-core's `PAIRS`, which adds its two
  directions with no change here except its two icons.
- Each lasso button registers its own icon, distinct in silhouette ([#107](https://github.com/martonpaulo/ink-tools/issues/107)): `assets/<name>.svg`
  and its 96 x 96 PNG (owner D43 A) are written by `python3 scripts/icons.py` from
  `design/icons/icons.json` in the Supernote's native outline style ([#271](https://github.com/martonpaulo/ink-tools/issues/271)); each file is named once
  in `src/icons.ts`; `__tests__/icons.test.ts` fails for a button with no icon, such as a new direction's.
  `design/icons/sheet.png` shows every Ink Tools icon side by side.
- Permissions: `plugin.permission.INTERNET` for the dictionary and the picture sources,
  `plugin.permission.FILE:READ` for the lasso calls ([#115](https://github.com/martonpaulo/supernote-tools/issues/115)) and `plugin.permission.FILE:WRITE`
  for the settings file and the prepared pictures ([#142](https://github.com/martonpaulo/supernote-tools/issues/142)), `plugin.permission.FILE:DELETE` for the host copies a
  merge's (Restyle's too) or Break Apart's lasso read leaves ([#712](https://github.com/martonpaulo/ink-tools/issues/712)); add another only with its first call
  ([#83](https://github.com/martonpaulo/supernote-tools/issues/83) is the same rule for Bridge).
- Every file, settings and insert call goes through `src/profile.ts`, which sets Lookup's
  PluginProfile first; never import `@ink-tools/picture-search/storage` or `/insert` elsewhere.
- Keep React Native 0.79.2, React 19.0.0 and `sn-plugin-lib` 0.2.3 exact: PluginHost fixes them.
  Never change `pluginID`.
- Before an `sn-plugin-lib` call, read the recorded gotchas in `../../docs/research/plugin-brief/brief.md`.

## Reuse

Scaffold copied from `../lingo`, which took it from `../account-sync` and the first plugin (same runtime,
build and release shape).
