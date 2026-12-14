# Image Editing product definition

Status: current, 2026-12-14; a Lasso Actions module since [#717](https://github.com/martonpaulo/ink-tools/issues/717). Scope and the reuse check behind it are in
[`../../../docs/plugin-scope.md`](../../../docs/plugin-scope.md#retouch).

## Contents

- [What it is](#what-it-is)
- [Who it is for](#who-it-is-for)
- [What it does](#what-it-does)
- [What it will never do](#what-it-will-never-do)
- [Limits the owner set](#limits-the-owner-set)
- [Measured edit times](#measured-edit-times)
- [The editor](#the-editor)
- [How it works](#how-it-works)

## What it is

Retouch is a Supernote plugin that edits a picture already on the page. You lasso the picture and
press its one lasso row, «Image Editing», which opens the editor on the picture with every edit as
a button; each tap replaces the picture in place ([#226](https://github.com/martonpaulo/ink-tools/issues/226)).

## Who it is for

A Supernote Manta owner who puts photos, screenshots and drawings in notes and finds them faded
or too dark on the 16-grey screen.

## What it does

- Enhance for e-ink, Lighter, Darker, Undo and Restore Original, each one tap
  ([#136](https://github.com/martonpaulo/supernote-tools/issues/136)).
- Rotate 90° clockwise, Mirror (left to right), Flip (top to bottom) and Invert, which turns a
  dark-mode screenshot into paper, each one tap
  ([#131](https://github.com/martonpaulo/supernote-tools/issues/131)).
- Trim the white margins, one tap, and Crop with the pen: tap Crop, draw a rectangle on the
  picture in the editor, tap Crop again; or draw it on the page and lasso both
  ([#132](https://github.com/martonpaulo/supernote-tools/issues/132)).
- Remove Background, which clears the border around the main object to transparent, and Make
  sticker, which puts the object on a white card, each one tap, and Erase with the pen: tap Erase,
  draw over the part to remove in the editor, tap Erase again, or draw on the page and lasso the
  picture and the marks; a band along each mark, and the inside of a mark that closes on itself,
  turns clear
  ([#134](https://github.com/martonpaulo/supernote-tools/issues/134)).
- Document, one tap: straighten a photographed page or whiteboard to an upright rectangle on a
  white background, cleaned to black and white. The page corners are found automatically; a photo
  with no clear page is cleaned without a warp, never distorted
  ([#137](https://github.com/martonpaulo/supernote-tools/issues/137)).
- Each edit is a button of the editor and a switch in Settings; the lasso menu holds one row,
  «Image Editing», never one per edit ([#226](https://github.com/martonpaulo/ink-tools/issues/226)).

## What it will never do

- Sliders for brightness, contrast or levels, or a live preview: every step costs one e-ink
  refresh ([#47](https://github.com/martonpaulo/supernote-tools/issues/47)).
- Scale a picture up.

## Limits the owner set

| Limit | Value | Set |
| :--- | :--- | :--- |
| Time of one edit | Within 2 s on the Manta, measured on the device; a longer one shows the plugin's «Working…» panel ([#103](https://github.com/martonpaulo/supernote-tools/issues/103)) | Owner, 2026-11-15 ([#136](https://github.com/martonpaulo/supernote-tools/issues/136)) |
| Picture width after Enhance | At most the page width, never scaled up | Owner, 2026-11-15 ([#136](https://github.com/martonpaulo/supernote-tools/issues/136)) |

## Measured edit times

Image Editing 0.1.0 beta 15 on the Manta, from the editor view's button to Retouch's own
`done in` log line, on the 960 x 870 px apple fixture (`MyStyle/Fixtures/fixture-photo-apple.png`)
([#145](https://github.com/martonpaulo/ink-tools/issues/145), 2026-11-25):

| Edit | Full width (976 x 886 on the page) | Small (400 x 362) |
| :--- | ---: | ---: |
| Enhance | 3750 ms | 1009 ms |
| Lighter | 2154 ms | 718 ms |
| Darker | 2100 ms | 736 ms |
| Undo | 1012 ms | 456 ms |
| Restore Original | 1165 ms | 495 ms |
| Trim | | 994 ms |
| Remove Background | | 910 ms |

Enhance, Lighter and Darker on a full-width picture passed the 2 s limit above only after the
one-pass edits and the fast PNG encoder ([#145](https://github.com/martonpaulo/ink-tools/issues/145)).
Image Editing 0.1.0 beta 16 on the Manta, 976 x 886 picture, editor view, 2026-11-26:

| Edit | Press to page | Phases (decode, edit, write) |
| :--- | ---: | :--- |
| Enhance | 941 ms | 43, 181, 32 ms |
| Lighter | 876 ms | 42, 138, 33 ms |
| Darker | 902 ms | 43, 139, 33 ms |
| Undo | 678 ms | |
| Restore Original | 683 ms | |
| Remove Background (200 x 133) | 611 to 706 ms | |

Every edit is within 2 s, so the «Working…» panel does not show for one. The note app shows the
gray PNG the new encoder writes, and the picture keeps its size (no smaller rect after Enhance).
The lasso menu holds one «Image Editing» row that opens the editor
([#226](https://github.com/martonpaulo/ink-tools/issues/226)), so no edit runs with no view;
previews and states live in the private `work/` folder
([#198](https://github.com/martonpaulo/ink-tools/issues/198)).

## The editor

Moved from the retired Image Editing plugin's guidance when it became a Lasso Actions module ([#717](https://github.com/martonpaulo/ink-tools/issues/717)).

**Built, device round pending** ([#136](https://github.com/martonpaulo/supernote-tools/issues/136)): lasso one picture on the page and press
**Image Editing**, the module's one lasso button ([#226](https://github.com/martonpaulo/ink-tools/issues/226), `src/image-editing/buttons.ts`), live for a lasso of
any data type, since a row for pictures alone stays grey when ink lies over the picture
([#522](https://github.com/martonpaulo/ink-tools/issues/522)), also a note
toolbar button the owner can pin, which with nothing lassoed shows ui-kit's Needs state
([#248](https://github.com/martonpaulo/ink-tools/issues/248)); its full view,
the editor (`src/image-editing/editor.ts`, `src/image-editing/EditorView.tsx`), shows the picture and every edit switched on in
Settings as a card of its tab, laid out as design 6.5 of [#672](https://github.com/martonpaulo/ink-tools/issues/672): Cancel and Done (**Apply** while the pen draws, [#843](https://github.com/martonpaulo/ink-tools/issues/843)) in the title bar, the
status line, the tabs **Adjust**, **Crop & Rotate**, **Cut Out** and **Style** beside ui-kit's
history pill (**Revert to Original**, **Undo**, **Redo**), and each option a fixed picture from
`assets/options/` (`src/image-editing/options.ts`) over its short label: **Enhance**, **Lighter**, **Darker**,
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
lasso held pen marks with the picture, they run at once through the shared `src/image-editing/guide.ts`, which
reads the marks, deletes them and lassoes the picture alone. **Styles** ([#133](https://github.com/martonpaulo/supernote-tools/issues/133)) opens its
grid over the editor: `src/image-editing/styles.ts` renders the picture in every style switched on into
`style-*.png` in its working folder, `src/image-editing/StylesGrid.tsx` shows them, a tap runs that style through
`runEdit`, and `styles.json` keeps the last style and the two options. Every edit works on the one
lassoed picture: the page-wide edits are gone ([#672](https://github.com/martonpaulo/ink-tools/issues/672)). Back or the title bar's Done
closes the editor and keeps the edited picture ([#204](https://github.com/martonpaulo/ink-tools/issues/204)). Settings
live in memory until [#40](https://github.com/martonpaulo/supernote-tools/issues/40)'s storage, as Lingo's do. While an edit runs the editor shows «Loading…» and waits
([#103](https://github.com/martonpaulo/ink-tools/issues/103)); an edit that changes nothing says why in the editor, and a missing
file permission is asked for when the editor opens (`src/image-editing/press.ts`, [#170](https://github.com/martonpaulo/ink-tools/issues/170)). On a 960 x 870
picture on the Manta, Enhance took 3926 ms, Restore Original 1274 ms and Document 2028 ms on a
1200 px photo (measured, 2026-11-17, [#214](https://github.com/martonpaulo/ink-tools/issues/214)); the other edits' times are still to come
([#145](https://github.com/martonpaulo/ink-tools/issues/145)).

## How it works

- Read: `generateLassoPreview` writes the lassoed area as a PNG, the only pixel read the host gives
  (`../../../docs/supernote.md`, [#130](https://github.com/martonpaulo/supernote-tools/issues/130)). The Java side crops its margin to the picture's rect.
- Edit: `native/com/retouch/image/Retouch.java`, plain Java, tested on the JVM
  (`npm run test:native`). It reuses `Decolor` and `EinkPixels` from `../../../packages/picture-search/native`.
- Write: `modifyPageElements` with the lassoed element and the new `picture.picturePath`
  (`src/image-editing/edit.ts`). An edit of a picture whose last state Retouch wrote, at the size the page shows,
  reads that state instead of a new lasso preview, and each `done in` line ends with the ms of each
  step of the press (`steps lasso, history, page, preview, native, modify, save, remove`,
  [#134](https://github.com/martonpaulo/ink-tools/issues/134)). Each PNG is encoded by `native/com/retouch/image/Png.java`, zlib's fastest
  level and gray for an opaque gray picture, not `Bitmap.compress` ([#145](https://github.com/martonpaulo/ink-tools/issues/145)); every edit logs its
  decode, edit and write times under the `Retouch` log tag, each line opening `Retouch:` in the shared `Lookup` log.
- Undo, Redo and Revert to Original: `src/image-editing/history.ts` keeps each picture's states as PNG files in the
  working folder, listed in `history.json`, found again by note, page and rect. Back at the
  original, the picture keeps only its original state, so the next edit reads it with no lasso
  preview ([#134](https://github.com/martonpaulo/ink-tools/issues/134)).
- Working folder: `work/` in the private plugin folder (`getPluginDirPath`), which Supernote
  Cloud sync does not upload ([#198](https://github.com/martonpaulo/ink-tools/issues/198)). An install empties it, so Undo forgets
  the pictures edited before an update. Once per session, after the first press, `src/image-editing/orphans.ts`
  removes the preview and state PNGs of Retouch's own naming that earlier builds left in
  `MyStyle/Retouch/`, and those in `work/` older than the session that the history does not name;
  it logs one `sweep:` line per folder ([#182](https://github.com/martonpaulo/ink-tools/issues/182)).
  After each press, after the editor's last read of a tap and at the editor's close, it also
  removes the host's picture copies at the root of `.data/plugin/` written since its first read
  that held a picture (found by their ms names, not by `picturePath`), only while `FILE:DELETE` is
  on Allow, and logs one `host copies:` line (`src/image-editing/hostCopies.ts`,
  [#641](https://github.com/martonpaulo/ink-tools/issues/641)).
- Remove Background and Make Sticker: `Retouch.backgroundMask` floods a plain ground from the
  frame's edge by tone; a textured ground (the edge hull covers 80 % of the frame, dark leaves on
  the beta 16 round) goes to `GraphCut.java`, a GrabCut-style minimum cut by texture and place,
  run at the 200 x 133 scale its constants were tuned on whatever the picture's size (a larger
  cut kept a leaf patch on a 1200 x 798 photo), tested on the device's own input and its 6 times upscale (`native-tests/fixtures/apple-on-leaves.png`, [#134](https://github.com/martonpaulo/ink-tools/issues/134)).
- Debug switch ([#134](https://github.com/martonpaulo/ink-tools/issues/134)): «Save Edit Input» in Settings › Developer Tools ([#766](https://github.com/martonpaulo/ink-tools/issues/766)), turned off with them, off by default and reset
  on restart, makes `RetouchModule` save each edit's lasso preview, the picture it edits and, for
  Remove Background and Make Sticker, the mask (black kept, white cleared) as
  `<edit>-<ms>-preview.png`, `-input.png` and `-mask.png` in
  `.data/plugin/inktools-lasso-actions/debug/`, which `adb shell` reads and Supernote Cloud does not
  sync (`src/image-editing/debug.ts`, [#367](https://github.com/martonpaulo/ink-tools/issues/367)). Every cutout logs its input's size, scale and alpha and gray stats
  (`Retouch.inputStats`, the `input` line), then the same stats of its result (the `result` line),
  under the `Retouch` log tag, each line opening `Retouch:` in the shared `Lookup` log ([#134](https://github.com/martonpaulo/ink-tools/issues/134)).
