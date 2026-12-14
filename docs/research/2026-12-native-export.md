# Starting the tablet's own Export from a plugin

Status: research for [#762](https://github.com/martonpaulo/ink-tools/issues/762), 2026-12-14. Read on
the Manta (`ro.product.board` `A5X2`), firmware `Chauvet.E103.2610191001.2559_release` (3.31.45), Note
app 1.00.261015, Document app 1.02.515, `sn-plugin-lib` 0.2.3. Vendor material stays in the session
scratch and never in the repository. Nothing was written on the tablet.

**Answer: no.** On this firmware a plugin cannot start the tablet's Export to make a PDF, for a note
or for a document. Both apps build the PDF only inside their own Export screen, and no service,
receiver, provider or intent leads to that code. The PDF route for
[#761](https://github.com/martonpaulo/ink-tools/issues/761) is Android's `PdfDocument` over page
images the plugin library already makes. For a note, those images come from the same drawing call the
tablet's PNG Export uses.

## Contents

- [Method](#method)
- [What a plugin can reach](#what-a-plugin-can-reach)
- [The four cases](#the-four-cases)
- [Firmware-update risk](#firmware-update-risk)
- [Recommendation for the Send view](#recommendation-for-the-send-view)

## Method

1. Listed the components the Note app (`com.ratta.supernote.note`) and the Document app
   (`com.supernote.document`) offer to other apps, with `dumpsys package` on the tablet [observed].
2. Read the device data of both apps for every path from such a component, or from a broadcast the
   app registers at run time, to the code that writes a file into `EXPORT/` [device data].
3. A plugin's native code runs in PluginHost as the system uid ([`docs/supernote.md`](../supernote.md)),
   so a permission or caller check would not stop it. The question was only whether a path exists
   outside the Export screen.

The Plan's probe step and its device run were skipped, as the Plan says, because step 2 found no
entry point to call.

## What a plugin can reach

| Entry point | What it does | PDF? |
| :--- | :--- | :--- |
| Note `RecognitionExportService` (action `com.ratta.supernote.recognition.exportservice`, exported, no permission) | Runs handwriting recognition over a list of note paths and saves the result inside each note; reports progress through a callback | No: it writes no file to `EXPORT/` [device data] |
| Note `RemoteService` (exported, Messenger) | Message 2 writes a TXT or DOCX of a note's recognised text to a given path; other messages run batch and lasso recognition | No: text only [device data] |
| Note `PluginRecognitionService`, `NoteForegroundService`, `PluginClientService`, `NoteService` | Pen recognition for plugins, a foreground keep-alive, and the plugin library's own calls | No [device data] |
| Note `NoteDataProvider`, `FileStateProvider` | Content providers with no `call` method | No [device data] |
| Document `SupernoteDocumentService` | Only starts a foreground notification; `onBind` returns nothing | No [device data] |
| Document `PluginRecognitionService`, `PluginClientService`, `NoteService` | The plugin library's own calls | No [device data] |
| Run-time broadcasts in both apps | None names export, PDF or share | No [device data] |
| `sn-plugin-lib` 0.2.3 | No export call; `getExportPath` only names the folder | No [official, SDK typings] |

The only remaining way is to drive the Export screen with synthetic taps, which a plugin's native code
can send ([`docs/supernote.md`](../supernote.md)). The Plan rejected it: it works on the owner's
screen and breaks on any layout change.

## The four cases

Each case answers the questions of [#762](https://github.com/martonpaulo/ink-tools/issues/762)'s Specify.

| Question | Note page | Whole note | Document page | Whole document |
| :--- | :--- | :--- | :--- | :--- |
| Can a plugin start the tablet's Export, and through which call? | No call [device data] | No call [device data] | No call [device data] | No call [device data] |
| Options the Export takes | Pages chosen in the screen; «Original» or «Vector» [device data] | Same | Original or vector, ink colour, all, annotated or chosen pages [documented, support.supernote.com] | Same |
| Where the file lands | Built in the hidden `.data/EXPORT/.export/` folder, then written to `EXPORT/`, a `(n)` added to the name on a clash [device data] | Same | `EXPORT/<document name>`, a `(n)` added on a clash [device data] | Same |
| Ready to send (finished file, known path and name) | Not reachable from a plugin | Not reachable | Not reachable | Not reachable |
| Time on the Manta | Not measured: no path to time | Not measured | Not measured | Not measured |

How the tablet itself builds the note PDF [device data]:

- «Original» draws each page image into Android's `PdfDocument`, 25 pages per part, then joins the parts.
  This is the same class [#761](https://github.com/martonpaulo/ink-tools/issues/761)'s fallback uses.
- «Vector» builds the PDF with the MuPDF library inside the Note app.
- The page images come from the note library's `exportNotePNG`. The plugin library's
  `PluginFileAPI.generateNotePng` calls the same function, so a page a plugin draws matches the
  tablet's own PNG Export [device data].

What the plugin library gives for a document page [device data]:

- `PluginDocAPI.generateCurrentDocImage(page, png, size, type)` draws the open document's page, and
  with `type` 1 its highlights and underlines. It does not draw the handwriting: that lives in the
  document's `.mark` file.
- `PluginFileAPI.generateMarkThumbnails(markPath, page, png, size)` draws that handwriting layer
  alone [official, SDK typings]. A plugin lays it over the page image to get the page with its
  handwriting; that composite is not yet tried on the tablet.

## Firmware-update risk

- Native Export: there is no path to break.
- The recommended route uses only public library calls (`generateNotePng`, `generateCurrentDocImage`,
  `generateMarkThumbnails`) and Android's `PdfDocument`. A break shows as a call whose
  `success` or `result` is false, or as a missing or empty PNG. [#761](https://github.com/martonpaulo/ink-tools/issues/761) reports that as a failed send
  and never sends a part-built PDF.
- A later firmware could add an export call to `sn-plugin-lib`. The check: read the library's
  release notes and typings for an export or PDF call when the dependency is updated.

## Recommendation for the Send view

Use Android `PdfDocument`, with one page per page image:

- for a note, from `generateNotePng`, saving the note first, as Send Page does;
- for a document, from `generateCurrentDocImage` with `generateMarkThumbnails` laid over it.

The handwriting is a picture, not vector; the tablet's own «Original» note PDF is built the same way.
