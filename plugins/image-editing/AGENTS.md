# Retouch — agent guidance

Scoped guidance for `plugins/image-editing/`. Inherits the repository root `../../AGENTS.md`; this file
holds only what is specific here. A `CLAUDE.md` symlink points at this file.

## Status

**Built, device round pending** ([#136](https://github.com/martonpaulo/supernote-tools/issues/136)): lasso one picture on the page and press
**Image Editing**, the plugin's one lasso button ([#226](https://github.com/martonpaulo/ink-tools/issues/226), `src/buttons.ts`), live for a lasso of
any data type, since a row for pictures alone stays grey when ink lies over the picture
([#522](https://github.com/martonpaulo/ink-tools/issues/522)), also a note
toolbar button the owner can pin, which with nothing lassoed shows ui-kit's Needs state
([#248](https://github.com/martonpaulo/ink-tools/issues/248)); its full view,
the editor (`src/editor.ts`, `src/EditorView.tsx`), shows the picture and every edit switched on in
Settings as a card of its tab, laid out as design 6.5 of [#672](https://github.com/martonpaulo/ink-tools/issues/672): Cancel and Done (**Apply** while the pen draws, [#843](https://github.com/martonpaulo/ink-tools/issues/843)) in the title bar, the
status line, the tabs **Adjust**, **Crop & Rotate**, **Cut Out** and **Style** beside ui-kit's
history pill (**Revert to Original**, **Undo**, **Redo**), and each option a fixed picture from
`assets/options/` (`src/options.ts`) over its short label: **Enhance**, **Lighter**, **Darker**,
**Invert Colors** ([#131](https://github.com/martonpaulo/supernote-tools/issues/131)), **Trim Margins** ([#132](https://github.com/martonpaulo/supernote-tools/issues/132)), **Rotate 90°**, **Flip ↔**, **Flip ↕**,
**Lift Subject**, **Make Sticker** ([#134](https://github.com/martonpaulo/ink-tools/issues/134)), **Scan Page** ([#137](https://github.com/martonpaulo/supernote-tools/issues/137)), the styles and **All Styles…**; a shortened
card is heard by its full name, the one Settings shows (owner, design 6.1). Cancel
asks after edits, then puts back the state of the open in one write (`seekStep`); Done keeps the
last state. A tap
lassoes the picture again by its rect, runs the same `pressEdit` a lasso row ran, with the view's
status line in place of the toast, and shows the picture again from a fresh lasso preview. The edit
takes the picture whose rect matches, within the registry's `frameTolerance`, out of whatever that
lasso holds; with ink or shapes in it, the pixels come from the state Image Editing put on the page,
else from the picture's own PNG in the saved note (`NotePictures.java` of plugin-files, registry
`notefile.picture-png`); a picture the saved note does not hold is refused with why, as is a deleted
picture or a turned page;
after such an edit the view shows the state it wrote, not a lasso preview with the ink drawn in
([#522](https://github.com/martonpaulo/ink-tools/issues/522)).
**Crop** ([#132](https://github.com/martonpaulo/ink-tools/issues/132)) and **Erase** ([#134](https://github.com/martonpaulo/ink-tools/issues/134)) take the pen in the editor: the marks
drawn over the preview, mapped to page pixels, go through `cropBox` and `eraseMarks`. A pen move
draws nothing; when the pen lifts, Crop shows the stroke's dots, and Erase shows the picture with
that stroke erased by the same Java erase, run on the shown image into a `<ms>-stroke.png`, one
refresh per stroke; the bar's **Apply** runs one page erase with every stroke, the pill's **Undo**
drops the last one and **Redo** draws it again, and the bar's **Cancel** drops them all ([#278](https://github.com/martonpaulo/ink-tools/issues/278)). The tabs and cards take their own height
first, and the picture keeps at least 30% of the screen ([#279](https://github.com/martonpaulo/ink-tools/issues/279)). When the
lasso held pen marks with the picture, they run at once through the shared `src/guide.ts`, which
reads the marks, deletes them and lassoes the picture alone. **Styles** ([#133](https://github.com/martonpaulo/supernote-tools/issues/133)) opens its
grid over the editor: `src/styles.ts` renders the picture in every style switched on into
`style-*.png` in its working folder, `src/StylesGrid.tsx` shows them, a tap runs that style through
`runEdit`, and `styles.json` keeps the last style and the two options. Every edit works on the one
lassoed picture: the page-wide edits are gone ([#672](https://github.com/martonpaulo/ink-tools/issues/672)). Back or the title bar's Done
closes the editor and keeps the edited picture ([#204](https://github.com/martonpaulo/ink-tools/issues/204)). Settings
live in memory until [#40](https://github.com/martonpaulo/supernote-tools/issues/40)'s storage, as Lingo's do. While an edit runs the editor shows «Loading…» and waits
([#103](https://github.com/martonpaulo/ink-tools/issues/103)); an edit that changes nothing says why in the editor, and a missing
file permission is asked for when the editor opens (`src/press.ts`, [#170](https://github.com/martonpaulo/ink-tools/issues/170)). On a 960 x 870
picture on the Manta, Enhance took 3926 ms, Restore Original 1274 ms and Document 2028 ms on a
1200 px photo (measured, 2026-11-17, [#214](https://github.com/martonpaulo/ink-tools/issues/214)); the other edits' times are still to come
([#145](https://github.com/martonpaulo/ink-tools/issues/145)).

## What it is

Edit a picture already on the page, readable on the 16-grey screen with one tap. Scope:
`../../docs/plugin-scope.md` › retouch; product definition and limits: [`docs/product.md`](docs/product.md).

## How it works

- Read: `generateLassoPreview` writes the lassoed area as a PNG, the only pixel read the host gives
  (`../../docs/supernote.md`, [#130](https://github.com/martonpaulo/supernote-tools/issues/130)). The Java side crops its margin to the picture's rect.
- Edit: `native/src/com/retouch/image/Retouch.java`, plain Java, tested on the JVM
  (`npm run test:native`). It reuses `Decolor` and `EinkPixels` from `../../packages/picture-search/native`.
- Write: `modifyPageElements` with the lassoed element and the new `picture.picturePath`
  (`src/edit.ts`). An edit of a picture whose last state Retouch wrote, at the size the page shows,
  reads that state instead of a new lasso preview, and each `done in` line ends with the ms of each
  step of the press (`steps lasso, history, page, preview, native, modify, save, remove`,
  [#134](https://github.com/martonpaulo/ink-tools/issues/134)). Each PNG is encoded by `native/src/com/retouch/image/Png.java`, zlib's fastest
  level and gray for an opaque gray picture, not `Bitmap.compress` ([#145](https://github.com/martonpaulo/ink-tools/issues/145)); every edit logs its
  decode, edit and write times under the `Retouch` log tag.
- Undo, Redo and Revert to Original: `src/history.ts` keeps each picture's states as PNG files in the
  working folder, listed in `history.json`, found again by note, page and rect. Back at the
  original, the picture keeps only its original state, so the next edit reads it with no lasso
  preview ([#134](https://github.com/martonpaulo/ink-tools/issues/134)).
- Working folder: `work/` in the private plugin folder (`getPluginDirPath`), which Supernote
  Cloud sync does not upload ([#198](https://github.com/martonpaulo/ink-tools/issues/198)). An install empties it, so Undo forgets
  the pictures edited before an update. Once per session, after the first press, `src/orphans.ts`
  removes the preview and state PNGs of Retouch's own naming that earlier builds left in
  `MyStyle/Retouch/`, and those in `work/` older than the session that the history does not name;
  it logs one `sweep:` line per folder ([#182](https://github.com/martonpaulo/ink-tools/issues/182)).
  After each press, after the editor's last read of a tap and at the editor's close, it also
  removes the host's picture copies at the root of `.data/plugin/` written since its first read
  that held a picture (found by their ms names, not by `picturePath`), only while `FILE:DELETE` is
  on Allow, and logs one `host copies:` line (`src/hostCopies.ts`,
  [#641](https://github.com/martonpaulo/ink-tools/issues/641)).
- Remove Background and Make Sticker: `Retouch.backgroundMask` floods a plain ground from the
  frame's edge by tone; a textured ground (the edge hull covers 80 % of the frame, dark leaves on
  the beta 16 round) goes to `GraphCut.java`, a GrabCut-style minimum cut by texture and place,
  run at the 200 x 133 scale its constants were tuned on whatever the picture's size (a larger
  cut kept a leaf patch on a 1200 x 798 photo), tested on the device's own input and its 6 times upscale (`native/tests/fixtures/apple-on-leaves.png`, [#134](https://github.com/martonpaulo/ink-tools/issues/134)).
- Debug switch ([#134](https://github.com/martonpaulo/ink-tools/issues/134)): «Save Edit Input» in Settings › Developer Tools ([#766](https://github.com/martonpaulo/ink-tools/issues/766)), turned off with them, off by default and reset
  on restart, makes `RetouchModule` save each edit's lasso preview, the picture it edits and, for
  Remove Background and Make Sticker, the mask (black kept, white cleared) as
  `<edit>-<ms>-preview.png`, `-input.png` and `-mask.png` in
  `.data/plugin/inktools-image-editing/debug/`, which `adb shell` reads and Supernote Cloud does not
  sync (`src/debug.ts`, [#367](https://github.com/martonpaulo/ink-tools/issues/367)). Every cutout logs its input's size, scale and alpha and gray stats
  (`Retouch.inputStats`, the `input` line), then the same stats of its result (the `result` line),
  under the `Retouch` log tag ([#134](https://github.com/martonpaulo/ink-tools/issues/134)).

## Rules

- No slider and no live preview: every step on e-ink costs a refresh. An edit is one tap.
- A new edit is one entry appended to the `edits` of the registry item `image-editing.styles`
  (`registry/items/image-editing.json`, which Note Editor reads too,
  [#356](https://github.com/martonpaulo/ink-tools/issues/356)), one place in `EDITOR_TABS` (or `HISTORY_EDITS`) of
  `src/editor.ts` and, for pixel work, one `Retouch.Edit`. Never a lasso button of its own: the
  lasso menu holds one Image Editing row ([#226](https://github.com/martonpaulo/ink-tools/issues/226)).
- A failure never writes on the page: it is logged, and the picture stays as it was.
- A missing `FILE:READ` or `FILE:WRITE` grant fails each edit at `getPageSize` with 1503 and
  nothing on the page ([#170](https://github.com/martonpaulo/supernote-tools/issues/170), `../../docs/supernote.md` › Plugins). So the editor
  checks both when it opens and each tap checks them again: one missing is asked for while the view
  shows. Removing its preview and state PNGs needs
  `FILE:DELETE` too ([#182](https://github.com/martonpaulo/supernote-tools/issues/182)).
- Keep React Native 0.79.2, React 19.0.0 and `sn-plugin-lib` 0.2.3 exact: PluginHost fixes them.
  Never change `pluginID`.
- Before an `sn-plugin-lib` call, read the recorded gotchas in `../../docs/research/plugin-brief/brief.md`.

## Reuse

Scaffold from the removed Lingo plugin ([#161](https://github.com/martonpaulo/ink-tools/issues/161)); native build from `../device-link/scripts/`; Java module names under Retouch's
own names through `Ink2PicFilesPackage` ([#142](https://github.com/martonpaulo/supernote-tools/issues/142)).
