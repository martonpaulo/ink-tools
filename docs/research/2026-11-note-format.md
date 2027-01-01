# The note file format, element by element, for a Mac-written note

Status: research for [#362](https://github.com/martonpaulo/ink-tools/issues/362), 2026-11-26. It feeds
[#339](https://github.com/martonpaulo/ink-tools/issues/339) (a new note made on the Mac) and
[#363](https://github.com/martonpaulo/ink-tools/issues/363) (an edit through Supernote Cloud).
Firmware `Chauvet.E103.2610191001.2559`, note app `1.00.261015`, files `SN_FILE_VER_20260016`,
Manta (`N5`).

Marks: **[measured]** on notes the tablet wrote, read on the Mac; **[observed on the device]**
how the tablet's own note software behaves; **[community documentation]** a public source below,
not yet seen here; **[unknown]** not established.

## Contents

- [Answer in short](#answer-in-short)
- [The file](#the-file)
- [Element records](#element-records)
- [Per feature: how the tablet does it and how the editor does it](#per-feature-how-the-tablet-does-it-and-how-the-editor-does-it)
- [Links, measured on the Manta](#links-measured-on-the-manta)
- [The proof notes](#the-proof-notes)
- [Left to study](#left-to-study)
- [Sources](#sources)

## Answer in short

- A note written on the Mac from scratch, with no tablet bytes copied, is byte-equal to a new note
  the tablet makes, but for its two random IDs (3110 bytes, `minimal.note` below) [measured].
- A second Mac-written note with strokes of three pens in the four pen tones, a stroke on Layer 1,
  a Heading, a keyword, a text box, a picture and a grid template reads back through `NoteFormat`
  with every element, point and layer pixel equal to what was written [measured]. Whether the
  Manta opens, lassos and erases it waits for a device check.
- The tablet accepts a file when its type is `note`, its signature names a known version, it ends
  with `tail` and the footer address, and every footer entry but `DIRTY` points at a block that
  fits in the file [observed on the device]. No checksum covers a block, a page or the file
  [observed on the device].
- The tablet never removes a stroke record on erase, lasso delete, lasso move or Real-Time Text:
  it gives the record a negative trail status and stops drawing it [community documentation,
  measured]. `NoteFormat` now leaves such records out of a page's elements.

## The file

| Part | What it holds | Mark |
| :--- | :--- | :--- |
| Signature | `note`, then `SN_FILE_VER_20260016`, 24 bytes | measured |
| Blocks | a 4-byte little-endian length, then the bytes; an address `0` means absent | measured |
| End | `tail`, then the footer's address | measured |
| Header (`FILE_FEATURE`) | a new note: `FILE_TYPE`, `APPLY_EQUIPMENT` `N5`, `FINALOPERATION_PAGE`, `FINALOPERATION_LAYER`, `DEVICE_DPI`, `SOFT_DPI`, `FILE_PARSE_TYPE`, `RATTA_ETMD`, `FILE_ID`, `FILE_RECOGN_TYPE`, `FILE_RECOGN_LANGUAGE`, `HORIZONTAL_CHECK`, `IS_OLD_APPLY_EQUIPMENT`, `ANTIALIASING_CONVERT`, in this order; an edited note adds `MODULE_LABEL`, `APP_VERSION`, `PDFSTYLE`, `PDFSTYLEMD5`, `STYLEUSAGETYPE`, `HIGHLIGHTINFO` | measured |
| `FILE_ID`, `PAGEID` | `F` or `P`, the local time to the microsecond (20 digits), then 12 letters and digits | measured, observed on the device |
| Footer | `PAGE<n>`, then `TITLE_`, `KEYWORD_`, `LINKO_` and `LINKI_` entries, `COVER_0`, `DIRTY`, `FILE_FEATURE` and one `STYLE_<template>` entry per template used | measured |
| Page block | a new page: `PAGESTYLE`, `PAGESTYLEMD5`, `LAYERSEQ`, `PAGEID`, the five layer addresses, `TOTALPATH`, `THUMBNAILTYPE`, `RECOGNSTATUS`, `RECOGNTEXT`, `RECOGNFILE`, `LAYERINFO`, `RECOGNTYPE`, `RECOGNFILESTATUS`, `RECOGNLANGUAGE`, `ORIENTATION`, `PAGETEXTBOX`, `DISABLE`; an edited page also has `EXTERNALLINKINFO` and `IDTABLE` | measured |
| Template | the `STYLE_` block is the background's `RATTA_RLE` bitmap, which the page's `BGLAYER` points at too; white is 300 runs of 16384 transparent pixels | measured |
| Saving | the tablet appends each changed block and a new footer at the end, then rewrites `tail` and the footer address; earlier bytes stay until a compaction | observed on the device |

## Element records

`TOTALPATH` holds a count, then one length-prefixed record per element in drawing order, the last on
top. A record is a 208-byte head, then length-prefixed arrays and fixed sections, as
[supernote-typescript's format notes](https://github.com/philips/supernote-typescript/blob/52dde1ecb0735d76df56e33226e80045339feb06/plans/vector-format-spec.md)
lay out [community documentation, measured]. What this study adds on Manta files:

| Field | Pen stroke | Stroke the file API inserts | Text box | Picture | Heading band |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Kind name | `others` | `others` | `0000` | `bitmap` | `0001` |
| Document name | `superNoteNote` | `superNoteNote` | `name is not set` | `name is not set` | `name is not set` |
| Head words 12 to 24 | `10, 0, 32, -1` | `0, 32, 32, 0` | `0, 32, 32, 0` | `0, 32, 32, 0` | `0, 32, 32, 0` |
| Record class (head 40) | `5000` | `5000` | `0` | `0` | `0` |
| Operation number (section 1, second word) | `97` | `0` | `30` | `20` | `400` |
| Points | the pen path | the given path | the frame, 5 corners | the frame, 5 corners | 2 corners |
| Pressures, angles | per point | pressures `2000`, no angles | zero | zero | zero |
| Page size in section 4 | `1920, 2560` | `1920, 2560` | `1404, 1872` | `1404, 1872` | `1404, 1872` |
| Element type in section 4 | `0` | `0` | `5000000` | `2000000` | `1000254` (the band's style) |
| First text field | `none` | `none` | 20 comma-separated base64 fields | 20 fields | 20 fields |

- Pen strokes drawn by hand, per tool, on public Manta samples (`SN_FILE_VER_20260016`): needle pen
  `pen 10`, ink pen `16`, calligraphy pen `15`, marker `11`; all carry the head words `10, 0, 32, -1`,
  record class `5000`, a pressure and an angle per point, and 2 fill-direction entries. Tones: `0`,
  `157`, `201`, `254`; the marker stores its black as `1` and its dark gray as `158`. Erasers: the
  stroke eraser `pen 3`, color `255`, class `-2`, operation `601`; the area eraser `pen 9`, class
  `-4`, operation `603`; the eraser of the ink pen `pen 16`, color `255`, class `-1`, operation `602`.
  The lasso is `pen 4`, class `-5`, operation `604`, followed by a second record whose operation
  says what the selection did (`14` delete, `4` and `2` move or copy) [measured on community
  samples; the eraser `602` also on a test note of this project].
- The 20 fields of a text box, a picture or a Heading band: two zeros, the element type, a creation
  time or `none`, the rectangle twice (`x,y,width,height`), three `none`, `0`, the font size, `none`,
  the content (the text, or the PNG), the style (text) or the PNG again (picture), then `47` or
  `0`, `1`, `1`, `0`, `none` [measured].
- A text box also sets the page's `PAGETEXTBOX` to `1` and adds its rectangle to `DISABLE`, which
  keeps recognition out of it [measured, community documentation].
- What the Mac writer of [#649](https://github.com/martonpaulo/ink-tools/issues/649) proves, a
  picture and a Heading band byte for byte against the tablet's own records of the fixtures
  `elements-tablet.note`, `picture-tablet.note` and `headings-tablet.note` [measured]:
  - Head words: the width word is `100` for a text box, `0` for a picture and `1500` for a band; the
    page word is the page for a text box and a band, `0` for a picture. The box is the frame's left
    and top, then its right and bottom edge plus `228`, then `-1` where a stroke has `26`.
  - The frame's edge is one past its last pixel for a picture and its last pixel for a text box or
    a band. A text box's or a picture's points start at the bottom left and close the ring; a band
    stores its top right and bottom left, and its outline ring has four corners from the top left.
  - Points in screen units: down = y × 21632 / 2559 and in from the right = (1919 − x) × 16224 / 1919,
    rounded. The tablet's own text box points differ from this by one unit at most.
  - The ten bytes before the outline are nine zeros and a `1`. A band's record lists the element
    numbers of the strokes it covers there, after their count. That the tablet redraws their ink
    over the band from this list is inferred: the band of device round 13 named none and became a
    solid box.
  - A band is drawn into the main layer: its style `1BBBIII` gives the band tone `BBB` and the ink
    tone `III`; a band whose two tones are equal (`1000000`) is hatched instead, lines 3 pixels wide
    every 15, down to the left, none in the band's first column. Its `TITLE_` key is the page, then
    the top, the left, the height and the width, four digits each; its block's `TITLEBITMAP` is the
    covered ink as it was before the band.
  - A keyword has no record: its `KEYWORD_` key is the page and the top of its rectangle, and its
    block's `KEYWORDSITE` points at its text, the block before it.
- Points are stored down from the top and in from the right, in screen units: `21632` high and
  `16224` wide on a Manta page [measured].
- A landscape Manta page of `ORIENTATION` `1090` stores its records turned, in the page as it is drawn,
  2560 wide and 1920 high: the record's size in screen units at bytes 132 and 136 is `16224, 21632`,
  and its page size in section 4 is `2560, 1920`. Word for word, a stroke the file API wrote there differs
  from one on a portrait page in these two pairs and in its content (box and points) only; points are still
  down from the top and in from the right, at the same 8.45 units to a pixel. The strokes drawn with the pen
  on the public sample `layout-n5-20230015-horizontal-1090.note` store the same pairs [measured on
  `landscape-tablet.note` and that sample, [#923](https://github.com/martonpaulo/ink-tools/issues/923)].
  No note here holds an element on a page of `ORIENTATION` `1270`, nor a text box, a picture, a Heading, a
  shape or an eraser's record on a landscape page; the writer refuses each by name until one is measured.
- The public A6X samples (1404 x 1872 pages) store `11864, 15819` screen units, the same 8.45 to a pixel
  [measured on `blank-a6x-3.15.27-shapes-rtr.note`]. No Nomad note is in the repository.
- The outline the tablet keeps per stroke (rings of float points in page pixels) and a 16-byte
  `0xFF` entry per outline ring follow the arrays [measured]. The tablet makes the outline only
  when a stroke or element is created (by the pen, the lasso or the file API) and when it upgrades an
  old file; it does not make it again when it opens a note, and the lasso selects by the stored
  outline [observed on the device]. So a Mac-written stroke must carry its outline. The file API
  makes the outline for an element sent without one [observed on the device].
- Trail status, the first word after the five arrays that follow the points: `0` drawn; `-99`
  erased; `-16` deleted by the lasso or replaced by Real-Time Text; `-4` partly erased, its pieces
  follow as new records; `-3` moved, the moved copy is a later record (on firmware 3.32.46 the moved
  record leaves the block instead, as below) [community documentation;
  `-16` measured on `realtime-text-tablet.note`]; `-5` removed by an undo, or replaced by the fill
  tool [observed on the device; measured on test notes after undo rounds].
- The tablet's own erase and lasso Delete in the public Manta sample
  `erase-n5-20260016-all-mechanisms.note` (format `20260016`) [measured,
  [#911](https://github.com/martonpaulo/ink-tools/issues/911)]:
  - Each changed stroke keeps its record and its place in the block; only its trail status changes,
    to `-99` after the stroke eraser or the area eraser over the whole stroke, `-16` after the lasso's
    Delete.
  - One record per eraser gesture follows, numbered past every other: the eraser's path in the
    layout of a pen stroke, with the head words `10, 0, 32, -1`, the box's center between its
    corners, a pressure and an angle per point, the operation `601` (stroke eraser) or `603` (area
    eraser), then the count and the stored numbers of the strokes it erased in the words after the
    trail, the ten bytes before the outline nine zeros and a `1`, no outline ring and no ring end,
    and after the data the words `0, 3, 2, 0, 0, 0, 0, 0`.
  - A lasso Delete leaves two such records with the same loop: operation `604` naming nothing, then
    operation `14` naming the deleted strokes.
  - Every inked pixel of the sample's main layer lies inside a drawn stroke's outline or within 2
    pixels of it: 5,626 of 223,644 lie outside, nearly all light gray `254`.
- The same changes, and a partial erase, an erase on a shape and a lasso move, on the owner's
  reference notes of firmware 3.32.46 (format `20260016`, made with the real pen on 2026-12-15, one
  change per page; the notes stay private and only their byte layout is written here) [measured on
  2026-12-24, [#911](https://github.com/martonpaulo/ink-tools/issues/911)]. `NoteWriter.change`
  writes these marks:
  - A whole-stroke erase and a lasso Delete leave no mark: the stroke's record leaves the block,
    whose count drops by one, and no eraser or lasso record is left. Every other record keeps its
    bytes and its place. The public sample above keeps them instead; why the two differ is not
    known. On both pages the writer's element block equals the tablet's byte for byte, and its main
    layer the tablet's pixel for pixel.
  - The eraser's record (the default eraser): pen `16`, color `255`, width `2500`, role `-1`,
    operation `602`. It is the layout of the public sample's `601` record but for three things: the
    ten bytes before the outline are all zero, it holds one outline ring with its links, and one zero
    byte follows the words `0, 3, 2, 0, 0, 0, 0, 0`. Its names are the numbers of the records it cut,
    negative and in rising order, then the numbers of the pieces it left, in rising order: `-5, 8, 9`
    after one cut, `-5, -6, 9, 10, 11` after a gesture over two pieces.
  - The cut element keeps its record and its place; only its trail status changes, to `-4`.
  - Each piece left is a new record, placed right after the cut element with its other pieces in the
    order of their numbers. It is the cut element's record but for: the kind name `others` (a
    polygon's `GEO_polygon` too), its own box corners (the center words stay), no points and five
    empty arrays, the trail status `0` and its own number (the operation and the fixed words stay),
    its own outline rings and their links, the parent word, which is `-1` in every record that is no
    piece, set to the cut element's number, and the erasers' list, a count then numbers, empty in
    every record that is no piece, holding each eraser that cut it and its parent before. Every
    other byte stays, before and after.
  - A piece cut again leaves the block. Its pieces keep the first element as their parent and list
    every eraser so far (`4, 8`, then `4, 8, 12` on three gestures over one shape).
  - Numbers: the eraser takes the next number, its pieces the ones after it. The pieces are numbered
    in the reverse of the order a scan finds them, top row first, then left to right: the lower and
    the right piece first [measured on two gestures]. The tablet skipped one number between two
    gestures on the shape's page; what took it is not in the file.
  - The rings after the ten bytes: their count, each ring's point count and float points; then the
    count again and four signed words per ring: the next and the previous ring at its level, its
    first hole and its parent, `-1` for none, the layout of a traced contour tree. Measured with one
    ring, an outline with one hole (`-1, -1, 1, -1` then `-1, -1, -1, 0`), and with two holes on a
    public A6X sample of firmware 3.15. The tablet traces them on quarter pixels; the writer traces
    them on the pixels' corners.
  - The ink inside the eraser's outline leaves the layer: 151 of the 160 pixels that changed on one
    cut, the rest at its edge. The outline lies 2.8 to 10.1 pixels from the eraser's path, with the
    pen's pressure; the writer sweeps a fixed width, the registry's `eraserWidth` (12 pixels).
  - A lasso move of a text box: its record leaves its place, and a copy comes last with the box
    corners, the outline and the two frames of its data (fields 4 and 5) moved, every point moved by
    the same screen units, the operation `97` and the next number. Every other byte stays: the copy
    rebuilds byte for byte from the original. The page's `DISABLE` names the new frame in place of
    the old one. The frame's pixels move whole by the data frame's shift, and the old frame is clear.
    The writer's main layer equals the tablet's pixel for pixel and its `DISABLE` too; its points,
    box and outline differ by the tablet's fraction of a pixel: the tablet moves the points by the
    pen's own shift and the data frame by that shift rounded, one pixel apart on that page.
  - A shape's pieces have the shape's document name `name is not set` and the kind `others`. The
    reader tells them from a record of an unknown kind by their parent word and their empty points,
    and reads them as ink; the writer cuts them again as it cuts a stroke's pieces
    ([#993](https://github.com/martonpaulo/ink-tools/issues/993)).
  - Not in these notes: a new tone and a new text of a text box, a move of ink, a shape or a picture,
    and an erase or a Delete of a picture, a text box or a shape. The writer refuses them. All but the
    new tone and the move of ink are in the round of 2026-12-31, below.
- The writer's marks on the Manta of firmware `Chauvet.E103.2612031001.2605` (format `20260016`)
  [measured on 2026-12-27, [#911](https://github.com/martonpaulo/ink-tools/issues/911)]. `note-tool change` wrote a whole-stroke
  erase, a lasso Delete, a cut of ink and of a polygon and a moved text box into a test note made there
  with `inkctl`; the tablet opened it and showed each change, and drew nothing of what was removed.
  - The tablet's own lasso Delete on that note, then a save, keeps the deleted strokes' records (the
    reader hides them by their trail status) and adds one record: pen `4`, color `0`, width `200`, role
    `5000`, the ink's role, with the loop's box. The reader leaves out a record of the lasso's pen,
    whatever its role. Every record the writer wrote kept its bytes. The note is the fixture
    `lasso-delete-tablet.note`.
  - The lasso of this firmware has no row that changes a tone, and a touch on a text box opens no
    editing: the tablet's marks of a new tone and a new text stay unmeasured.
  - A lasso selection moves only under the real pen: a touch swipe, a slow touch swipe and a stylus
    swipe from `adb input` leave it in place.
- The marks of the round of 2026-12-31 and 2027-01-01, the same firmware, on elements inserted by Import
  & Export [measured, [#911](https://github.com/martonpaulo/ink-tools/issues/911)]:
  - A lasso move and resize with the pen, of a rectangle, an ellipse, a picture and a titled text box: the
    old record leaves the block, and the copy comes last with the next number, the operation `97` and the
    status `0`. A shape has its points, box, outline and width word scaled. A picture has its new frame in
    data field 4 and keeps the frame of the insert in field 5. A text box has both frames new, and its
    width word and font size scaled; its Heading band is a new record too, after it.
  - One pass of the pen eraser over a picture and a rectangle: the rectangle has the marks of an erase on a
    shape, above, and the picture's record does not change.
  - A new text of a text box: the old record leaves, and the new one has the next number, the operation
    `31`, a new creation time, the document name `name is not set`, the font's path in data field 11 and
    a height made to fit the text. The page's `DISABLE` names the new frame.
  - The lasso's Delete of a picture, a text box, a straight line and a polygon, then a save: each record
    stays with the status `-16`, and one record per Delete follows: pen `4`, color `0`, width `200`, role
    `5000`, operation `14`, the loop as five points. `DISABLE` loses the text box's frame.

## Per feature: how the tablet does it and how the editor does it

The editor's features: [`plugin-scope.md` › Ink Notebook Editor](../plugin-scope.md#ink-pages),
[#48](https://github.com/martonpaulo/ink-tools/issues/48) and [#332](https://github.com/martonpaulo/ink-tools/issues/332).
«Ours» is route T (the tablet's file API through the helper, [#313](https://github.com/martonpaulo/ink-tools/issues/313)) unless it says route B
(bytes the Mac writes).

| Feature | The tablet | Ours | Verdict | Mark | Issue |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Reading and drawing | draws a page from its layer bitmaps; can redraw them from the records | `NoteFormat` decodes the bitmaps; 0.003 % of pixels from the tablet's PNG | matches | measured | — |
| Elements of a page | draws only records whose trail status is not negative | read every record but erasers and Heading bands; now also leaves out a negative status | matched after the fix in this change | measured | [#362](https://github.com/martonpaulo/ink-tools/issues/362) |
| Page move | its own move keeps the `PAGEID`, renumbers the page in the `PAGE`, `TITLE_`, `KEYWORD_` and `LINKO_` footer keys, leaves each keyword block's `KEYWORDPAGE` as it was, and rewrites the header; the file API's move is a copy and a delete, so the page gets a new `PAGEID` | route B, `NoteWriter.movePage`: keeps every block and the `PAGEID`, renumbers `TITLE_`, `KEYWORD_`, `LINKO_` and `LINKI_` | matches but for `LINKI_` and the header | observed on the device, measured | [#442](https://github.com/martonpaulo/ink-tools/issues/442) |
| Page add, duplicate, delete | its own calls; a delete also removes the page's Headings, keywords and links | route T | matches | observed on the device | — |
| Strokes written on the Mac | records as above, with the outline the lasso uses | route B, `NoteWriter.addStrokes`: file-API records with an outline, after the page's own records and numbered past them, and the layer drawn from the same strokes; the four pen tones only, a portrait Manta page only; `note-tool stroke` writes a test page | matches the reader, and the study writer's record but for point rounding; the lasso and the eraser on the device wait for the device round | measured, observed on the device | [#648](https://github.com/martonpaulo/ink-tools/issues/648) |
| Eraser and lasso delete | keep the record, set its trail status, and add the tool's records | route T; route B, `NoteWriter.change`: the stroke eraser's and the lasso Delete's marks on ink, the layer drawn again without its ink; a picture, a text box, a shape and a partial erase refused; the reader hides them | matches the public Manta sample's records field for field; the tablet's lasso and eraser on the result wait for the device round | community documentation, measured | [#911](https://github.com/martonpaulo/ink-tools/issues/911) |
| Lasso move, resize, rotate, flip | marks the old record moved and writes a moved copy with new outline and shift rectangles | route T; route B refuses a move until the copy's record is measured | matches | community documentation | [#911](https://github.com/martonpaulo/ink-tools/issues/911) |
| Pictures | `bitmap` record with the PNG in its fields, pixels in the main layer | route T; the proof writer writes the same record | matches the reader; the device check confirms | measured | [#362](https://github.com/martonpaulo/ink-tools/issues/362) |
| Text boxes | `0000` record with text, font size and font path; the page shows the main layer's pixels, and the tablet draws the box again in its font when the box is edited or moved | route T; the proof writer writes the record and its own pixels | the Mac must draw the text in a font the tablet has, or the box changes look on its first edit | observed on the device, measured | [#362](https://github.com/martonpaulo/ink-tools/issues/362) |
| Headings | a `0001` band record and a footer `TITLE_` block with the picture of the ink under it | route T; the proof writer writes both | matches the reader; the device check confirms | measured | [#362](https://github.com/martonpaulo/ink-tools/issues/362) |
| Keywords | a footer `KEYWORD_` block and a block with the word; on a page move only the key's page changes | the proof writer writes both | matches | measured, observed on the device | — |
| Links | a `LINKO_` block per link on the page that holds the link: `LINKTYPE` `0` a page of this note, `1` another note, `2` another file, `4` a web address; `LINKFILE` the target in base64; `PAGEID` and `OBJPAGE` the target page; `LINKBITMAP` the picture of the linked ink ([Links, measured on the Manta](#links-measured-on-the-manta)) | not written | a link names its target by path, `FILE_ID` and `PAGEID`, so the Mac must keep all three | measured | [#347](https://github.com/martonpaulo/ink-tools/issues/347), [#348](https://github.com/martonpaulo/ink-tools/issues/348) |
| Templates | the page draws the template bitmap stored in the note (`STYLE_`, `BGLAYER`), not the tablet's template file | the proof writer draws its own grid under a built-in name | a Mac-drawn template must equal the tablet's own pixels, or the note shows the Mac's | measured | [#362](https://github.com/martonpaulo/ink-tools/issues/362) |
| PDF backgrounds | `user_pdf_` style, a PNG in the background layer, `PDFSTYLELIST` | read | matches | measured | — |
| Layers | `LAYER1` to `LAYER3` blocks, `LAYERINFO` and `LAYERSEQ`, the record's layer number | the proof writer writes Layer 1 | matches the reader | measured | — |
| Recognition | per page `RECOGNTEXT`, `RECOGNFILE`, their statuses and `IDTABLE` (each stroke number to its recognition id); the tablet sets the status when it edits the page | route B keeps the old blocks; the writer sets `RECOGNSTATUS` to 0 on a page whose ink it changes, so its old words are no longer read, and keeps the blocks | matches, if the tablet recognizes a status-0 page again (device round) | measured, observed on the device | [#440](https://github.com/martonpaulo/ink-tools/issues/440) |
| IDs and checks | random `FILE_ID` and `PAGEID`; per page a stroke number from 1; checks as in the answer above | the writer keeps IDs and makes new ones the same way | matches | measured, observed on the device | — |
| Backups | keeps its own copy of each note and puts it back when the file does not start with `note`; a thumbnail cache keyed by the note's inode, path and `FILE_ID` | 10 backups on the Mac ([#313](https://github.com/martonpaulo/ink-tools/issues/313)) | whether a pushed file leaves these stale [unknown] | observed on the device | [#441](https://github.com/martonpaulo/ink-tools/issues/441) |
| Conflicts | a sync conflict keeps a copy and offers a page-by-page merge matched by `PAGEID` | both copies kept ([#317](https://github.com/martonpaulo/ink-tools/issues/317)) | matches while the Mac keeps `PAGEID`s | observed on the device | — |
| Supernote Cloud | uploads and downloads whole files, checked by MD5 and size | not built ([#363](https://github.com/martonpaulo/ink-tools/issues/363)) | an upload must give the file's MD5 | observed on the device | [#363](https://github.com/martonpaulo/ink-tools/issues/363) |
| `DIRTY` | the count of page saves appended since the last compaction; above a limit that falls with the file's size the tablet compacts the note on open or close, which sets it back to `0` | a new Mac note writes `0`; each `NoteWriter` page append adds one | matches | observed on the device, measured | [#362](https://github.com/martonpaulo/ink-tools/issues/362) |
| Write path | appends changed blocks and a new footer | route T by default; route B appends the same way | matches | observed on the device, measured | — |

## Links, measured on the Manta

Made with the tablet's own lasso › Link on `Note/Tests/Links 347 2026-11-29.note`, three white
pages, one link of each target the dialog offers, then pulled and read on the Mac [measured, tablet
shift 35, 2026-11-29, [#347](https://github.com/martonpaulo/ink-tools/issues/347)]. The file is the
fixture `apps/note-editor/NoteFormat/Tests/NoteFormatTests/Fixtures/links-tablet.note`.

- Each link is one footer entry `LINKO_<page><top><left><height><width>`, each number in four
  digits, the page from 1 and the rest in page pixels: `LINKO_00010393029201710785` is a link on
  page 1 at x 292, y 393, 785 wide and 171 high. Its value is the address of the link's block.
- The block holds `LINKTYPE`, `LINKINOUT` (`0`), `LINKBITMAP` (the address of the ink's picture),
  `LINKSTYLE` (`20000000`), `LINKTIMESTAMP` (the creation time, `yyyyMMddHHmmss` and six more
  digits), `LINKRECT` and `LINKRECTORI` (`x,y,width,height`, the same four numbers as the key),
  `LINKPROTOCAL` (`RATTA_RLE`, the picture's encoding), `LINKFILE`, `LINKFILEID`, `PAGEID`,
  `OBJPAGE`, then `FONTSIZE`, `FONTPATH`, `FULLTEXT`, `SHOWTEXT` (all empty for a link on ink) and
  `ANTI`, `BOLD`, `ITALIC`.

| Dialog choice | `LINKTYPE` | `LINKFILE` (decoded) | `LINKFILEID` | `PAGEID` | `OBJPAGE` |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Another Page in Current File, page 3 | `0` | this note's full path, `/storage/emulated/0/Note/Tests/…` | this note's `FILE_ID` | page 3's `PAGEID` | `3` |
| Other Files, a note | `1` | the target note's full path | the target's `FILE_ID` | `none` | `0` |
| Other Files, a PDF in `EXPORT/` | `2` | the PDF's full path | `none` | `none` | `0` |
| Web Page | `4` | the address as typed (`example.com/ink-tools-347`, no scheme: the dialog accepts it) | `none` | `none` | `0` |

- No `LINKI_` entry was written by any of the four, in the note that holds the links or in the
  target note: the target note's bytes and date stayed the same after the link was made, after
  the target was opened and after page 3, the target of the page link, was edited and saved.
  What writes `LINKI_` stays [unknown].
- `OBJPAGE` counts from 1, as the key's page does; a link to a page holds both the page number and
  its `PAGEID`, so a page move must keep the `PAGEID` for the link to follow it.
- The dialog's «Select Page» tab in Other Files did not open a page list for a note: a tap on a note
  in the file list made the link at once, with no page (`OBJPAGE` `0`) [observed on the device].

## The proof notes

- Written by a throwaway tool kept out of the repository, from the layouts above; no byte of a
  tablet file is copied.
- `minimal.note`: one white page. Byte-equal to the tablet's new note `blank.note` (fixture) once
  both IDs are masked.
- `full.note`: two pages. Page 1: twelve strokes (needle pen 2 px, ink pen 4 px, marker 15 px, each
  in `#000000`, `#9D9D9D`, `#C9C9C9` and `#FEFEFE`), one stroke on Layer 1, a Heading of level 1
  with its band and its ink, a keyword over a stroke, a text box and a 400 x 300 picture. Page 2: a
  5 mm grid template and two strokes.
- Read back with `NoteFormat`: every element's kind, layer, box and point, the Heading, and every
  layer's pixels equal what was written. The device check (open, lasso, erase, recognition) is the
  open line of [#362](https://github.com/martonpaulo/ink-tools/issues/362).

## Left to study

1. The device check of `full.note`: opens, lassos and erases; that the Mac-written outline serves
   the lasso; how the text box, the grid template and the Heading look.
2. `LINKI_` on a page move and what the tablet rewrites in the header then
   ([#442](https://github.com/martonpaulo/ink-tools/issues/442)).
3. What writes a `LINKI_` entry: none of the four link kinds made on the Manta did.

## Sources

- [supernote-typescript](https://github.com/philips/supernote-typescript) at `52dde1ec`
  (Apache-2.0): the record layout and the trail status, facts only.
- [snlib](https://github.com/Walnut356/snlib) at `e576c18a` (no license: facts only) and
  walnut356's post [«Inspecting the Supernote .note format»](https://walnut356.github.io/posts/inspecting-the-supernote-note-format).
- [allenporter/supernote](https://github.com/allenporter/supernote) at `8414762a` (Apache-2.0):
  the header, footer, keyword, Heading and link blocks; its writer writes pictures of pages, not
  records.
- [supernote-tool](https://github.com/jya-dev/supernote-tool) at `c1019f1c` (Apache-2.0): the
  reader `NoteFormat` is ported from ([NOTICE](../../apps/ink-pages/NOTICE.md)).
