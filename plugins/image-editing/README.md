# Image Editing

On the tablet this plugin is called **Image Editing**; `retouch` stays its internal name, and the folder is `image-editing` ([#176](https://github.com/martonpaulo/ink-tools/issues/176)).

A Supernote plugin: lasso a picture on the page and make it readable on e-ink with one tap.

Lasso a picture and press **Image Editing**, its one row in the lasso menu. The editor opens on
the picture, with every edit below it as a button; each tap changes the picture on the page and
shows it again. Back or **Close** closes the editor and keeps the edited picture
([#226](https://github.com/martonpaulo/ink-tools/issues/226)).

**Status: built, device round pending** — see [#136](https://github.com/martonpaulo/supernote-tools/issues/136).

## What it does

- **Enhance**: grey that keeps colour contrast, a gamma step, sharpen and the 16 greys of the
  screen. A picture wider than the page is scaled down to the page width, never up.
- **Lighter** and **Darker**: one fixed gamma step each tap.
- The editor ([#672](https://github.com/martonpaulo/ink-tools/issues/672)): **Cancel** and **Done** in the title bar, the picture, a status line that
  says what each edit did and how to take it back, the tabs **Adjust**, **Crop & Rotate**,
  **Cut Out** and **Style** beside **Revert**, **Undo** and **Redo**, and the open tab's options,
  each a small picture of its effect. Cancel asks first after edits, then puts back the picture as
  it was when the editor opened; Done and Back keep it.
- **Undo**, **Redo** and **Revert to Original**: back one edit, forward again, or back to the
  picture as it was before Retouch; Revert is one more step, so Undo takes it back. A new edit after
  Undo drops what Redo could bring back.
- **Rotate 90°** clockwise, **Flip Horizontal** (left to right), **Flip Vertical** (top to bottom),
  and **Invert Colors**, which turns a dark-mode screenshot into paper and keeps colour.
- **Trim Margins**: cuts the white or clear margins around the picture, which keeps its place on
  the page.
- **Crop**: press Crop in the editor, draw the area to keep on the picture with the pen, and press
  **Apply**. The picture keeps only the area inside it, in its place on the page. Undo brings the whole
  picture back.
- **Erase**: press Erase in the editor, write over the part to remove with the pen, or circle it,
  and press Apply. A band along each mark, and the inside of a circle, becomes clear, so the page
  shows through. In both pen modes Undo and Redo act on the strokes and Cancel drops them all.
- Crop and Erase also take marks drawn on the page: draw them over the picture, lasso the picture
  and the marks together, press Image Editing, then Crop or Erase; the marks are erased.
- **Styles** opens a grid of the picture in every style at once: Photo (16 greys), Line Art,
  Black and White, Dither, Clean Dither (Atkinson) and Poster (four flat greys). Tap one to use it. **White to Transparent**
  lets the page template show through, and **Thicker Lines** widens Line Art's strokes. The style
  you chose last comes first next time.
- Each edit is a button of the editor and a switch in the plugin's Settings.
- Each style is a switch in Settings too; with every style off, the Styles button goes.

## Built on

React Native + `sn-plugin-lib`, like `../lasso-actions`, with a native Java module built by
`scripts/native-build.cjs`. The grey and e-ink steps come from `../../packages/picture-search`.

```bash
npm ci
npm run validate   # lint, types, Jest and the JVM tests
npm run build      # build/outputs/Retouch.snplg, with the Android SDK the toolchain script finds
```
