# Import & Export

`relay` is this plugin's internal name, kept in its npm package and data folder; the folder is `device-link` ([#176](https://github.com/martonpaulo/supernote-tools/issues/176)); it was Device Transfer up to 0.1.0 beta 13 and Device Link from beta 14 until it was shown as Import & Export ([#718](https://github.com/martonpaulo/ink-tools/issues/718)), with the same `pluginID` and `pluginKey`, so the tablet updates it in place ([#369](https://github.com/martonpaulo/ink-tools/issues/369)).

A Supernote plugin: send the current page, or a lasso selection, as a picture to your iPhone or
your Mac over [LocalSend](https://localsend.org), with one tap; and receive a text or a picture
from them straight into the open note.

**Status: built, not yet tried on the device.** The work is tracked in
[#98](https://github.com/martonpaulo/supernote-tools/issues/98), and the receive half in [#49](https://github.com/martonpaulo/supernote-tools/issues/49).

## What it does

- «Send Page» in the note's sidebar: the current page as a PNG.
- «Send Selection» in the lasso toolbar: only the selection as a PNG.
- «Send Text» in the lasso toolbar: the lassoed handwriting, recognised as text, which you read
  before you tap a device or «Cancel»; LocalSend shows it on the iPhone or the Mac as a message.
- Each send lists the LocalSend devices found, the last one you picked first; one tap sends.
  Settings picks the device listed first.
- «Receive» in the note's sidebar: for two minutes the tablet shows up in LocalSend as
  «Supernote». The first text arrives as a selected text box, the first PNG or JPEG as a floating
  picture; move it where you want it.
- Send a scanned PDF the same way: a new note appears in the Note folder, named after the time
  (`Scan 2026-11-16 0905`), with one page per PDF page as the page's background, so you write on
  it. Up to 50 pages and 30 MB ([#143](https://github.com/martonpaulo/supernote-tools/issues/143)).
- Send a whole `.note` file the same way: it goes into the Note folder under its own name. A note
  of that name already there is kept, and the received one is saved as `Plan 2`, `Plan 3`…; the
  note open on the screen is refused, with the reason. Up to 30 MB
  ([#504](https://github.com/martonpaulo/ink-tools/issues/504)).
- «Send Note» in the note's sidebar: the open note's own `.note` file, whole, saved first
  ([#504](https://github.com/martonpaulo/ink-tools/issues/504)). Both note directions are declared
  with what each needs in `src/capability-table.json`.
- «Send File…» in the note's sidebar and on the Document app's toolbar: pick a file in the tablet's
  own file picker (PDF, PNG, JPEG, TXT, DOCX, EPUB or note), then the device; the file goes whole,
  under its own name, up to 30 MB. For a document with its handwriting, export it first from the
  Document app's ⋯ › Export, then send the PDF from `EXPORT`
  ([#761](https://github.com/martonpaulo/ink-tools/issues/761)).

- Settings › Connect an Account › Todoist for Account Sync: a QR code of Todoist's sign-in page;
  sign in on your phone, and Account Sync gets the connection with nothing typed on the tablet
  ([#770](https://github.com/martonpaulo/ink-tools/issues/770)). «Use an API Token Instead» shows the code of a one-time page on the tablet's Wi-Fi
  where you paste a Todoist token. The tablet takes one answer and stops after 5 minutes
  ([#714](https://github.com/martonpaulo/ink-tools/issues/714)).

## Send from the iPhone with one Shortcut

The Shortcut is ready-made: [Send to Supernote.shortcut](shortcuts/Send%20to%20Supernote.shortcut),
signed for anyone, built from [its source](shortcuts/Send%20to%20Supernote.plist)
([#49](https://github.com/martonpaulo/ink-tools/issues/49)).

1. Install LocalSend on the iPhone.
2. Open the `.shortcut` file on the iPhone and tap «Add Shortcut».
3. On the tablet, tap «Receive».
4. On the iPhone, share a text, a photo, a PDF or a `.note` file, pick «Send to Supernote», then
   LocalSend, then «Supernote».

The Shortcut shows in the Share Sheet for Text, Images, PDFs and Files. It converts an image to
JPEG (iPhone photos are HEIC, which the note does not take) and passes a text, a PDF, a `.note`
or any other file on as it is; the tablet refuses a kind it does not take. The PDF and `.note`
sends are not yet checked on a device
([#752](https://github.com/martonpaulo/ink-tools/issues/752)). LocalSend for iOS
has no Shortcuts action
([localsend#1074](https://github.com/localsend/localsend/issues/1074)), so the Shortcut ends in
the Share Sheet: the taps on LocalSend and on «Supernote» stay.

From the Mac, tap «Receive» and drop the text or the picture on «Supernote» in LocalSend.

## Built on

React Native + `sn-plugin-lib`, like `../lasso-actions`, with a native Java module for the network, as
`../ink-tools-probe` has.

The scaffold is copied from `../lasso-actions`, which took it from the removed Lingo plugin (same
runtime, build and release shape); `scripts/native-build.cjs` and its toolchain come from
`../ink-tools-probe`. No Notipal code is reused: the client and the receiver follow the LocalSend v2
protocol text.
