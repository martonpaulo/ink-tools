# Relay — agent guidance

Scoped guidance for `plugins/device-link/`. Inherits the repository root `../../AGENTS.md`; this file holds
only what is specific here. A `CLAUDE.md` symlink points at this file.

## Status

**Built, not yet on the device** ([#98](https://github.com/martonpaulo/supernote-tools/issues/98)): «Send Page» (sidebar) and «Send Selection» (lasso
toolbar) send a PNG to the LocalSend device picked from a list on each send ([#307](https://github.com/martonpaulo/ink-tools/issues/307): `findForSend`,
`src/send/pickSession.ts`, `src/PickDevice.tsx`; none found opens Settings' «No LocalSend device
found»), with a toast for a delivered item and the Error state for every failure ([#840](https://github.com/martonpaulo/ink-tools/issues/840); a failure is a typed `Outcome`, `src/send/sendPng.ts`). The list holds only the saved devices (`saved`, each receiver that took an item, the last used first), read with no search, and «Other Devices…», which searches and lists the ones not saved (`findOthers`, `otherReceivers`), and with none found goes back to the saved list under the line «No other device found»; with none saved, a send searches as before. Settings' «Saved Devices» removes one behind the host's confirm (`forget`), dropping its pin ([#670](https://github.com/martonpaulo/ink-tools/issues/670)). «Send Selection» then asks text or image
(`SelectionView`, `src/send/selectionKind.ts`): the recognized text in an editable preview, a
«Send as Image» switch that works at any time, text preselected for plain handwriting and image
for a shape, a picture, a text box or arrows ([#307](https://github.com/martonpaulo/ink-tools/issues/307)). `src/localsend/protocol.ts` owns the LocalSend v2 bodies and
answers; `src/send/sendPng.ts` the flow; `src/settings/device.ts` the pins, a fingerprint per alias
set on the first sent item and refused when it changes (`pinnedSend`), and the last pick, listed
first; `native/` the Java module `RelayLocalSend`
(discovery, the pinned POST, the settings file); the sn-adapter official tier gives `pageImage` and
`lassoImage`. Discovery announces by multicast and, for its window, serves `/register` with our
identity (`Discovery.listen`, refusing every offer), since LocalSend answers an announce there
first; each register body is one more answer for `parseAnnounce`. While a receive holds the port, its receiver hands the search each register body it takes (`Discovery.hearing`, [#642](https://github.com/martonpaulo/ink-tools/issues/642)). The Settings view has «Close»,
and Back does each view's exit (close, stop, cancel). Since 0.1.0 beta 10, each POST presents
the `Identity.java` certificate as our TLS client certificate, which LocalSend 1.18 requires (a
send without one met «certificate required» and read «not reachable»), and each step and outcome
is a `Relay: send:` log line. Since beta 12, each send first logs its target (`to <alias> at
<ip>:<port> over <protocol>`), and an offer that cannot connect looks for the receiver again by
its fingerprint (`findAgain`): found at a new address, it is saved there and offered once more.
A failed POST logs each exception's class and message, with its causes and no query string
(`PinnedClient.describe`); a receiver that now serves the other scheme (the iPhone with
«Encryption» off serves http) is found again the same way. A receiver over `http` is sent to through `PlainHttp.java`, a plain-socket HTTP/1.1 POST, as the host refuses cleartext to `HttpURLConnection` ([#637](https://github.com/martonpaulo/ink-tools/issues/637)). The last pick or a saved device a search finds
by its fingerprint under a new alias is saved under it (`renamed`), so a send and Settings show
the current name ([#98](https://github.com/martonpaulo/ink-tools/issues/98)).
On beta 10 every send went to the address saved a week before, which the Mac no longer held, while
discovery found it at its new one (measured on a beta 11 test build: the saved address failed in
its connect, the found one gave no answer within the 10 s limit). An offer the receiver took and did not answer is `NO_ANSWER`
(`PinnedClient.NoAnswer`, «did not accept in time»), never «not reachable»: LocalSend answers
`prepare-upload` only on the person's accept, so its window is `TIMEOUTS.prepareMs`, 60 s.
On beta 12 «Send Selection» reached the Mac's LocalSend 1.18.2 and arrived as a PNG of only the
selection (2026-11-25). Still to come in [#98](https://github.com/martonpaulo/supernote-tools/issues/98): «Send Page», the iPhone, Back reaching the view and an address field for a device
discovery cannot see. **Send File built, not yet on the device** ([#761](https://github.com/martonpaulo/ink-tools/issues/761)): «Send File…» (sidebar of a note and of the Document app) opens the tablet's picker (`pickToSend`, `src/send/sendPickedFile.ts`) on `SEND_SUFFIXES`, then the same list, pin and offer as «Send Note…»; the file goes in place under its own name, typed by its suffix (`offerType`), refused over `MAX_FILE_BYTES` before any offer. A tap in the list sends every capture but a selection at once: before [#761](https://github.com/martonpaulo/ink-tools/issues/761), «Send Note…» read the lasso there and sent the selection. To test on the device: whether the picker reaches `EXPORT/` and whether the view opens over the Document app.

**Receive half built, not yet on the device** ([#49](https://github.com/martonpaulo/supernote-tools/issues/49)): «Receive» (sidebar, a view) runs
`native/.../Receiver.java`, an HTTPS LocalSend v2 receiver with the v3 certificate of
`Identity.java`, for `RECEIVE_WINDOW_MS`; `src/localsend/protocol.ts` decides each offer
(`decideOffer`), `src/receive/receive.ts` places the item in the note; a second text on the same
page goes one line below the first. A text goes into the first free band of the page, past its
strokes, text boxes and pictures, `FRAME_CLEAR` beside each and ink-core's `lassoClearance` above and below, so the lasso frame the tablet draws, at least 180 px tall, keeps `PLACE_GAP` ([#684](https://github.com/martonpaulo/ink-tools/issues/684)) (`freeTextBox`, `ink-core`'s `freeRect` that Word Lookup uses,
[#199](https://github.com/martonpaulo/ink-tools/issues/199)), and is lassoed only when the whole page was read and nothing else is under it
([#168](https://github.com/martonpaulo/ink-tools/issues/168)'s rule, ink-core's `inkUnderRect`). On the tablet (2026-11-17, [#214](https://github.com/martonpaulo/ink-tools/issues/214)), an `application/zip` offer is
refused at `prepare-upload` with 403, and a received photo is lassoed for a plugin: Image Editing's
«Document» reached `modifyPageElements` on beta 7, where beta 6 got error 904 from
`getLassoElementTypeCounts`. Since 0.1.0 beta 8, a received picture is lassoed by its rect after
`insertImage`, the one rect the insert added to the page, under the same rule, because the host's
floating selection is no lasso for the plugin API and «Document» edited nothing on it; its file
stays until the next receive ([#196](https://github.com/martonpaulo/ink-tools/issues/196)). Since
beta 9, the page is read again every 250 ms for up to 3 s until the host commits the picture (on
beta 8 a read 120 ms after the insert held 0 elements), else the centered rect the host places it
at (`centredRect`, the picture's own size from its header, read by Relay's module's `imageSize`) is lassoed; on the tablet `Image.getSize` gave no size for a received PNG, so the picture went to the center over the writing and was not found (row 158, 2026-11-28, [inference] from the log; [#540](https://github.com/martonpaulo/ink-tools/issues/540)). Since [#540](https://github.com/martonpaulo/ink-tools/issues/540), a picture on a page read whole goes in as a Picture element at a free place (ink-core's `freePlaceRect`: the center when free, else the nearest place that crosses the fewest elements) and is lassoed there; `insertImage` is the fallback when that insert fails. A text is lassoed around the frame the host stored for its box (the one rect the insert added), as the rect asked for reached far below a short text on the tablet; each placed item is lassoed by its rect grown by `PLACE_GAP`, as its exact frame showed no lasso (row 158), and the log names the lasso's answer. The view's ×
and Back only close the view: the native receiver goes on, on its own thread, and takes every
item until `RECEIVE_WINDOW_MS` ends or «Stop» is pressed, each with its toast, and a tap on «Receive» shows the running
receive again ([#289](https://github.com/martonpaulo/ink-tools/issues/289); on 0.2.0 beta 1 the ×
stopped it and the next send met «connection refused»). Its waits tick on `DeviceLinkTicks`, as a
JS timer never fires with the view closed. Back reaches the view through sn-adapter's
`BackKeyModule`, registered as `DeviceLinkBack` ([#300](https://github.com/martonpaulo/ink-tools/issues/300)): on beta 1 Back went past the view and
closed the note behind it. Settings' «Receive in the Background» switch, off by default, starts
the same receiver at plugin start with no tap and no window end, until «Stop» or the switch turned
off (`src/receive/background.ts`, `runBackgroundReceive`). A background receive that ends by
«Stop» or a failure turns the switch off and tells an open Settings view; a failure also says why
in a toast. A stop sent while the receiver still starts is sent again once it is ready
(`stopReceiving` in `session.ts`), as the native start clears a stop queued before it. With no note open, a text or a picture waits in `tmp/pending.json`
(`src/receive/pending.ts`) and the next «Receive» tap or pen-up in a note places it ([#289](https://github.com/martonpaulo/ink-tools/issues/289)).
To test on the device: the switch after a plugin update, a Wi-Fi change while it is on, and its
battery cost.

**Send Text built, not yet on the device** ([#99](https://github.com/martonpaulo/ink-tools/issues/99)): «Send Text» (lasso toolbar, a view) reads the
lassoed handwriting with `ink-core`'s `readLassoQuery`, shows it with the devices found, one tap
each to send ([#307](https://github.com/martonpaulo/ink-tools/issues/307)), the title bar's × its one Cancel ([#526](https://github.com/martonpaulo/ink-tools/issues/526); `src/send/textSession.ts`, `TextView`), and offers it as one `text/plain` file whose
`preview` is the text (`textOffer`); a 204 is «sent», a 200 uploads the bytes
(`src/send/sendText.ts`). To test on the device: how the iOS and macOS LocalSend apps show it.

**PDF to note built, not yet on the device** ([#143](https://github.com/martonpaulo/supernote-tools/issues/143)): one `application/pdf` offer is
saved as `received-<session>.pdf`; `native/.../PdfPages.java` renders it with Android's
`PdfRenderer` to page-sized PNGs, and `src/receive/pdfNote.ts` creates the note in `Note/` with
`createNote` (page 1) and `insertNotePage` (each further page), then removes the PDF and the PNGs;
a failure also removes the note. A received PDF became `Note/Scan <yyyy-MM-dd> <HHmm>.note` in the
root `Note/` folder, not the open note's folder (measured, 2026-11-17, [#214](https://github.com/martonpaulo/ink-tools/issues/214)). To test on the device: whether `insertNotePage` takes a PNG path
as its template, its page index base, and whether the note keeps its backgrounds once the PNGs
are gone.

**Editor helper built, not yet on the device** ([#312](https://github.com/martonpaulo/ink-tools/issues/312)): Ink Pages' tablet
helper, the action `edit` of sn-adapter's action channel ([#283](https://github.com/martonpaulo/ink-tools/issues/283)), which ticks on
`DeviceLinkTicks` (`RelayPackage.java`) with no view open. inkctl's `note edit` writes `action.json`
and the pictures in `.data/plugin/inktools-device-link/` (`EDITOR_FOLDER`), read with
`RelayLocalSend.readText`. `src/editor/operations.ts` owns the operations and the named refusals;
on the open note the element calls are the open-note calls, and a modify or page change saves the
note first; on another note, the file API by path. A picture moves as a new picture from the file
the request names, then the old one deleted, as a modify draws it twice (`docs/supernote.md`). A shape is the tablet's own geometry element, type 700 (`straightLine`, a closed `GEO_polygon`, `GEO_circle` or `GEO_ellipse` at angle 0), inserted and moved by rect like a stroke; whether the file API takes it on a closed note waits for the device round ([#463](https://github.com/martonpaulo/ink-tools/issues/463)). `transformElements` maps strokes through one matrix, their points, outline and box, for a resize, a rotation or a flip, and refuses a picture, a text box or a stroke it takes off the page ([#326](https://github.com/martonpaulo/ink-tools/issues/326)). `restyleElements` sets a pen tone (`PEN_TONES`), a thickness (`THICKNESS`) or both on strokes and shapes in place through a modify, which clears the tablet's own undo history on the open note, and refuses a text box or a picture ([#510](https://github.com/martonpaulo/ink-tools/issues/510)). `insertKeyword` (1 to 100 characters on one line) and `deleteKeyword` (a page's keyword by its index) go by path with the tablet's `insertKeyWord` and `deleteKeyWord`, the open note too after a save; the index counts from 0 in the note's footer order, and a delete reads the page's keywords before and after, refusing an index past the last one and a delete that left the keyword, as the tablet answers both as a success ([#346](https://github.com/martonpaulo/ink-tools/issues/346)). `setHeading` makes the named elements a Heading of level 1 to 4 (sn-adapter's `headingStyle`, the map of Lasso Actions' buttons), or 0 to remove it: on the open note at the page on screen only, as the tablet titles a lasso of their union rect ([#345](https://github.com/martonpaulo/ink-tools/issues/345)). `readElement` answers one element's type, layer, number and a text box's style fields, writing nothing ([#404](https://github.com/martonpaulo/ink-tools/issues/404)). Before any write, a read of each named element refuses what it can foretell (a picture moved without its file, a transform of a non-stroke), with nothing written; a host failure on operation N names operations 1 to N-1 as written in its message and `detail.written` ([#470](https://github.com/martonpaulo/ink-tools/issues/470)). `src/editor/penGate.ts` holds each edit while
the pen is on the page, at most 20 s. The action `save-note` (`src/editor/save.ts`) saves the open
note, which inkctl asks before it opens another note ([#426](https://github.com/martonpaulo/ink-tools/issues/426)). The action `templates` (`src/editor/templates.ts`) lists the tablet's page templates for the
editor's Insert Page, the system ones by name and the PNGs straight in `MyStyle/` by full path,
which `insertPage` also takes ([#451](https://github.com/martonpaulo/ink-tools/issues/451)). The action `current` (`src/editor/current.ts`) answers the open note and its page from 0, for the editor's Follow Tablet ([#320](https://github.com/martonpaulo/ink-tools/issues/320)). `insertElements` and `modifyElements` take an optional target `layer`, 0 to 3: the open-note calls' `layer` argument, and by path each element's `layerNum`, whether the file API follows it waiting for the device round ([#334](https://github.com/martonpaulo/ink-tools/issues/334)). To test on the device: each operation with the screen
untouched, whether a picture element takes a path in that folder, and a stroke's `setRange` move.
A text element and a text modify take an optional style, `bold`, `italic`, `align` and `font` (a .ttf or .otf in `EDITOR_FOLDER`),
on the element itself, passed to sn-adapter's `TextBox` fields; a nested `style` object is refused, since it was dropped unread; the tablet shows bold, italic and alignment (`docs/supernote.md` › Note file format). A text element's `heading`, 1 to 4, makes the box a Heading in the same `insertElements`: refused before any write unless the note is open at that page on screen, then the box's rect is lassoed and titled as `setHeading` does, and the answer says `numsMoved` ([#404](https://github.com/martonpaulo/ink-tools/issues/404)). An edit may carry an id, `edit` ([#888](https://github.com/martonpaulo/ink-tools/issues/888)): `src/editor/ledger.ts` keeps the last 50 ids and their answers in `edits.json` in the private folder, so a repeat gets the saved answer and is never applied twice; a repeat whose first run never ended is refused as `edit-unknown`, and an id that cannot be saved as `ledger-failed`, with nothing written. With no note open the file calls answer 118 or never answer, so a read before any write, bounded by `NOTE_READ_MS`, refuses the edit as `no-note-open`, and the same id runs once a note is open ([#878](https://github.com/martonpaulo/ink-tools/issues/878)). Every result and named refusal counts `written` whole operations and says `partial` when the failed one wrote a part. The action `edit-result` answers an id's state: `done`, `refused`, `started`, `none` or `no-ledger`.

**Ink Pages over Device Link built, not yet on the device** ([#493](https://github.com/martonpaulo/ink-tools/issues/493)): the receiver also takes
one offer of `EDITOR_FILE_TYPE` whose `preview` is Ink Pages' request (`src/receive/remote.ts`), and
the answer's body is the reply, so the user path needs no adb and opens only the LocalSend port. A Mac
pairs once: `pair` shows a six-digit code on the tablet for 2 minutes, from the receiver's random offer
token; `pair` with that code, from the same LocalSend fingerprint, answers a random grant, kept in
`pairing.json`; one try per code. `edit` runs the helper's action `edit` with a 5 s pen wait
(`EDIT_PEN_MS`, below `RelayModule.DECIDE_MS`), and `pull` sends the whole note back to the paired Mac's
own LocalSend receiver, pinned to its fingerprint. Every other request from an unpaired device is a 403.
Ink Pages' adapter is still to come. **Ink Pages' extension over Wi-Fi** ([#972](https://github.com/martonpaulo/ink-tools/issues/972); pairing, a pull and an edit from Brave passed on the Manta, 2026-12-23): while a receive runs, `native/.../BrowserLink.java` also serves plain HTTP on `BrowserLink.PORT` (53318), and a paired browser extension gets each answer in the body of its own request. The pairing (ECDH, then the six-digit code proven bit by bit), the AES-GCM of every request and answer, the counter against replay, the `Origin` and `Host` checks and every bound are Java's (`docs/security.md` › Ink Pages over Wi-Fi); `RelayModule` hands each code, pairing end and decrypted request to the receive loop as an arrival, and `src/receive/browser.ts` answers `pull`, `page` (the action `current`), `edit` (the same action and ledger as `remote.ts`, refused 409 `changed` when the note's SHA-256 is not the copy's `base`), `edit-result`, `forget` and a whole-note save ([#994](https://github.com/martonpaulo/ink-tools/issues/994)). The code shows only as the receive's toast, which closes the Receive view ([#977](https://github.com/martonpaulo/ink-tools/issues/977)). The pairings are `browser-pairings.txt` in the private folder, at most 4. The LocalSend route of [#493](https://github.com/martonpaulo/ink-tools/issues/493) is unchanged. Device test: the port while a receive runs in the background, and a Wi-Fi change.

## What it is

Send the current page, or a lasso selection, as a PNG to an iPhone or a Mac running LocalSend on
the same network, receive a text or a picture from them into the open note, and turn a received
PDF into a new note with its pages as backgrounds. Settings › Connect an Account connects Todoist for Account Sync from the phone by OAuth, or a pasted token, through one listener (`src/handover/`, `Handover.java`; [#770](https://github.com/martonpaulo/ink-tools/issues/770); rules in `../../docs/security.md` › Tokens sent from the phone), and Google Calendar by OAuth only, in a build whose `src/handover/googleWebClient.ts` the prerelease workflow wrote from `GOOGLE_WEB_CLIENT`; the committed file stays `null` and that build says Google is unavailable ([#788](https://github.com/martonpaulo/ink-tools/issues/788)). Layers: `../../docs/architecture.md`.

## Rules

- The network half is native Java, as Probe's listener is: `fetch` cannot reach a receiver, since
  cleartext fails and HTTPS meets a self-signed certificate (`../../docs/supernote.md` › Plugins).
- A receiver's certificate is accepted only when its SHA-256 equals the fingerprint it announced;
  never a trust-all manager. Send only to a private IPv4 address (`isPrivateAddress`).
- Every multicast or HTTP answer is untrusted: parse it in `src/localsend/protocol.ts`, within
  `MAX_ANSWER_BYTES`, and drop an unknown shape.
- Relay's own certificate is X.509 v3 (`Identity.java`): iOS LocalSend refuses v1 with
  `UnsupportedCertVersion`; a stored certificate that is not v3 is replaced. Its fingerprint is
  the tablet's identity both ways, and it is our TLS client certificate on every send, for any
  authority the receiver names (`Identity.clientKeyManagers`, `../../docs/supernote.md` ›
  Plugins); one certificate per install.
- The receiver serves only private IPv4 peers, within `Receiver.MAX_JSON_BYTES` and
  `MAX_FILE_BYTES`, and names a received file from its type, never the sender's file name.
- Log no image content, text, token or session id; only steps, status codes, timings and the
  toast line (`sendLog`).
- Permissions: `INTERNET`, `FILE:READ`, `FILE:WRITE` and `FILE:DELETE` (the text copy beside a note, shared storage, is removed only with it, and a refusal of it stops nothing: the copy stays, the line says so and where, the refusal is remembered in `settings.json` so the host's «Unable to Delete Files» dialog shows once, and no delete is tried without the permission, [#593](https://github.com/martonpaulo/ink-tools/issues/593)); `scripts/plugin-config.test.cjs` checks them.
  `src/permissions.ts` asks for each one before the first file, note or network call of a tap and
  when Settings opens, and a refusal, on a send or a receive, holds the Needs state that names it ([#163](https://github.com/martonpaulo/supernote-tools/issues/163), [#428](https://github.com/martonpaulo/ink-tools/issues/428), [#438](https://github.com/martonpaulo/ink-tools/issues/438)); `__tests__/permissions.test.tsx`
  checks that every declared permission is asked. `src/needs.ts` declares what «Receive in the Background» needs through ui-kit's shared checkers ([#866](https://github.com/martonpaulo/ink-tools/issues/866)): Network, File read and File write; one the host refused when `ensurePermissions` asked (kept in memory) is the switch's status line while it is on, read as Settings opens.
- Relay writes only in its private folder (`getPluginDirPath`): the settings (`settingsPath`), and
  the sent PNGs, received files and PDF pages in `tempDir`. A shared path such as
  `/storage/emulated/0/Relay/` is outside PluginHost's whitelist ([#164](https://github.com/martonpaulo/supernote-tools/issues/164)). A native delete goes
  through `TextFiles.delete`, which never throws, so every promise settles.
- Each path of the module's file, picture and PDF methods passes `RelayPaths.check`: the shared root or the plugin's private folder, from the registry's `pluginhost.file-sandbox`, with no `..`; else it rejects `BAD_PATH` or `OUTSIDE_ROOTS` ([#302](https://github.com/martonpaulo/ink-tools/issues/302), owner D179 A).
- Keep React Native 0.79.2, React 19.0.0 and `sn-plugin-lib` 0.2.3 exact: PluginHost fixes them.
  Never change `pluginID`.
- Before an `sn-plugin-lib` call, read the recorded gotchas in `../../docs/research/plugin-brief/brief.md`. A pairing's code and end ([#977](https://github.com/martonpaulo/ink-tools/issues/977)) go to `src/receive/pairingNotice.ts`, never `onItem`'s toast: the Receive view shows the code for `PAIR_CODE_MS`, opens itself in the background, and comes before Settings. Not yet on the device.
