# The Supernote's own interface, measured

Status: research for the Image Editing editor, 2026-12-03. One agent-driven pass over the owner's
Manta (firmware `Chauvet.E103.2610191001.2559_release`, 1920 x 2560 px, about 11.8 px per mm),
with screen captures read at full resolution. It covers the Note app, the Document reader,
Settings, Search, Calendar, the top panel, the keyboard and the official Sticker plugin. Every
size is in device pixels. Photos: private page https://claude.ai/artifact/GqhZY23wowK9f4czysfHHK (private: photos of the device screens)

Marks, as in [`../supernote.md`](../supernote.md): **[measured]** on the tablet; **[inference]**
reasoned, not run. Every fact below is **[measured]** unless it says otherwise.

## Contents

- [What the screens share](#what-the-screens-share)
- [Tabs and view switchers](#tabs-and-view-switchers)
- [Segmented and selected states](#segmented-and-selected-states)
- [Toolbars and button rows](#toolbars-and-button-rows)
- [Icon style](#icon-style)
- [Thumbnails and grids](#thumbnails-and-grids)
- [Popovers and sheets](#popovers-and-sheets)
- [Dialogs and confirm buttons](#dialogs-and-confirm-buttons)
- [Disabled states](#disabled-states)
- [Status and messages](#status-and-messages)
- [Typography sizes](#typography-sizes)
- [Spacing and margins](#spacing-and-margins)
- [Corner radii and borders](#corner-radii-and-borders)
- [Strongest ideas for the editor](#strongest-ideas-for-the-editor)
- [Not covered](#not-covered)

## What the screens share

- Black on white only: no color, no shadow. Depth and state come from border weight, dotted
  versus solid lines, and black fills.
- One sans family in regular and bold.
- A state never moves or hides an item: a selected or disabled item keeps its place and size.

## Tabs and view switchers

- Document reader side panel: five equal tab cells of 255 px across a 1293 px panel, 136 px
  tall; icon about 52 px tall with a 4 to 5 px stroke, label below.
- The selected tab gets an 8 px black bar along the full cell width at its bottom; no fill and
  no weight change. Short 2 px vertical separators, about 38 px tall, sit between tabs, and a
  2 px rule closes the bar.
- Note template picker: text tabs aligned right; the selected word is underlined by a 7 px bar
  as wide as the word.
- Calendar view switcher: four 64 px icons; the selected view is the same glyph drawn filled.
- Idea for our plugins: equal tab cells, icon over label, an 8 px bar under the selected tab.

## Segmented and selected states

- Pen popover option circles (type, size, color): 102 px across on a 150 px pitch. Not
  selected: a dotted 1 to 2 px outline. Selected: a solid 7 px ring.
- Export format tiles: 149 x 149 px, 105 px apart. Not selected: a dotted 2 px square border.
  Selected: a solid 7 px border with about 8 px corners.
- Picture choices (Settings › Gestures › Writing Posture): cards about 272 x 362 px; border
  2 to 3 px, or 5 to 6 px when selected, plus a 48 px radio 48 px below each card (4 to 5 px
  ring, 24 px dot). The state shows twice, on the card and on the radio.
- Choice list (Settings › Font Size): 164 px rows; the chosen row ends in a 61 px filled circle
  with a white check.
- Search format chips: the selected chip is a 65 px tall black pill with white text; formats
  that cannot apply are gray text.
- Idea for our plugins: mark the selected option card by stroke weight (dotted 2 px off, solid
  7 px on), never by a gray fill alone.

## Toolbars and button rows

- Note side toolbar: a 116 px band; each cell 116 x 141 px with a 63 px icon; 1 px separators,
  62 px wide, between groups. A small filled triangle in a cell's lower right corner marks a
  tool with options; a second press on the selected tool opens them.
- Lasso toolbar: 936 x 114 px, 2 px border, rounded corners, icons on a 117 px pitch, 2 px
  vertical separators between groups.
- Page selection mode: a 135 px black bar of white icon-over-label actions; actions that do
  not apply stay in place in gray.
- Main Toolbar editor footer: three equal buttons, 447 x 94 px, 37 px apart: «Cancel» and
  «Restore Defaults» outlined, «Done» filled; «Done» stays gray until something changes.
- Calendar floating toolbar: a pill with a 2 px border; Undo and Redo stacked in one cell.
- Layers popover: a row of five icon actions (add, rename, up, down, delete) above the list.
- Idea for our plugins: Revert, Undo and Redo in fixed places, grayed when they cannot run.

## Icon style

- Toolbar icons: 63 px boxes, outline drawings with 4 to 6 px strokes and round ends; the pen
  tools are solid shapes. This matches the 64 px, 4 px stroke Note icons recorded in
  [`../supernote.md`](../supernote.md#plugins).
- The selected tool: a 5 px black box with about 12 px corners filling the whole cell.
- A disabled icon is the same drawing in gray; the Document reader and the Calendar draw an
  Undo or Redo that cannot run as a hatched, dotted outline.
- Labels go under icons only where there is room (tabs, the selection bar).
- Idea for our plugins: 4 px outline icons in a 64 px box; dim an action, never remove it.

## Thumbnails and grids

- Manage Pages: thumbnails 380 x 507 px with a 2 px border, three columns on a 620 px pitch,
  label below. The current page gets an extra 7 px frame 12 px outside the thumbnail.
- Selection mode: a 68 px checkbox 23 px inside each thumbnail's top left corner; empty with a
  4 px border, chosen filled black with a white check. A line under the title counts the
  selection («Total 7 pages (2 selected)»).
- Template picker: four columns of picture, name and a star; paged with a pager, not scrolled.
- Sticker picker: four columns of unframed pictures with captions; the chosen category in the
  left list gets a 5 px box.
- Idea for our plugins: one thumbnail size in a fixed grid, the chosen one marked by an outer
  frame offset from the picture.

## Popovers and sheets

- A popover is white with a 2 px black border and about 12 px corners, no shadow.
- Header 133 px with a bold centered title and a 1 px rule; an optional icon at its right.
- A dot on the source button and a 5 px stub tie the popover to it; two stacked parts are
  joined the same way.
- Menu rows 141 px with a 63 px icon; 2 px rules between groups, inset 1 px rules inside one.
- Inner margin 61 px. A long list shows a pill-shaped scroll handle instead of a bar.
- Idea for our plugins: fine settings in a bordered popover with a pointer to its card.

## Dialogs and confirm buttons

- Rename dialog: 1280 px wide, 2 px border, about 8 px corners; header 180 px with a 2 px rule;
  text field 1118 x 102 px with a clear button.
- Buttons 231 x 86 px, 2 px border, about 4 px corners, 61 px apart, aligned right with an
  81 px inner margin. The confirming button is rightmost and filled black; «Cancel» is outlined.
- A destructive confirm names the verb on its button («Erase») and states the loss in one
  sentence («Erase all the content on the current layer?»).
- Idea for our plugins: confirm Revert with a filled «Revert» button and one sentence.

## Disabled states

- One gray, 153 to 157 (`#999` to `#9D9D9D`), for text and icon, on white and on the black
  selection bar alike.
- A disabled filled button becomes a `#999` fill with white text and no border.
- Settings that depend on a switch go gray below it while it is off, so the reason stays in
  view.
- Idea for our plugins: keep Undo and Redo visible and gray them when there is no history.

## Status and messages

- Top panel status: a bold line («App Data Sync Completed») over a regular line with the time,
  dashed rules between items.
- Manage Pages info strip: a 133 px band under the title with the position, the count and the
  next gesture («Current page 1/7 (Long press to edit)»), closed by a 2 px rule.
- Empty states: a large outline icon, a bold title, one or two lines of help that draw the
  toolbar icon inline.
- No short-lived toast showed in this pass; messages that matter stay on screen.
- Idea for our plugins: a one-line status strip under the editor title.

## Typography sizes

- Text box heights: screen title 63 px; row label 54 px; popover row and value 47 px; help text
  41 px; captions and versions 35 px.
- Titles centered in their bar, labels left, values right before a chevron.
- Idea for our plugins: three sizes only (54 px labels, 47 px values, 41 px help), bold for
  the title and the selected value.

## Spacing and margins

- Settings navigation: 551 px wide, 147 px rows with dotted 1 px rules; the selected row has a
  9 px black bar on its right edge.
- Settings content: 51 px insets, 164 px rows with 2 px rules; a switch is 140 x 70 px with
  the word ON or OFF before it.
- Note toolbar band and page bar: both 116 px.
- Popover inner margin 61 px, dialog inner margin 81 px, option pitch 150 px.
- Idea for our plugins: 116 or 141 px rows and a 61 px inner margin in the bottom panel.

## Corner radii and borders

- Borders: 2 px by default, 1 px for inner rules, dotted for an unselected choice, 5 to 8 px
  for the selected one.
- Corners: popovers and the selected tool about 12 px; dialogs and selected tiles about 8 px;
  buttons about 4 px; bars, tabs, thumbnails and rows square.
- Fully round: option circles, chips, switches, the floating toolbar, the scroll handle.
- Idea for our plugins: square option cards at rest; about 8 px corners with the thick border
  when selected.

## Strongest ideas for the editor

1. Mark the selected option card by stroke weight: dotted 2 px when off, solid 7 px with about
   8 px corners when on.
2. For picture options, show the state on the card border and on a radio under it.
3. Equal tab cells, icon over label, an 8 px bar under the selected tab, 2 px separators.
4. Revert, Undo and Redo always visible in fixed places, gray (`#9D9D9D`) when they cannot run.
5. A footer of equal outlined buttons with one filled primary at the right that stays gray
   until there is a change.
6. Confirm Revert with a filled «Revert» button, never «OK», and one sentence on the loss.
7. A one-line status strip under the title: what is selected, how many, the next press.
8. Fine settings in a 2 px bordered popover with 12 px corners and a pointer to its card.
9. Option thumbnails at one size in a fixed grid; the current one framed 12 px outside.
10. Rows of 116 or 141 px, 63 px icons with 4 px strokes and a 61 px inner margin, in line
    with the native bars.
11. ON or OFF written beside every switch; no fill as the only cue.

## Not covered

Digest, Inbox, Mail, the browser and the Files list and grid views were not reached in this
pass: the sidebar that opens Files answers only a finger on the side strip, as
[`../supernote.md`](../supernote.md#plugins) records. No short-lived toast was caught.
