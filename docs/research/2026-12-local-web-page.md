# Ink Pages as a local web page

Status: research of 2026-12-22 for [#965](https://github.com/martonpaulo/ink-tools/issues/965). The owner chooses the shape; nothing is built. The trial code was thrown away.

Marks: **[run]** done in this round, **[read]** in the code or a named source, **[inference]**.

Computers: a Mac with an M1 and macOS 27.3 and a laptop with Fedora 45 (x86-64). Browser: Brave with Chromium 159, headless, in throwaway profiles. Notes: this repository's fixtures, and two test notes made on the Manta and deleted.

## Recommendation

A small Swift program on each computer, over `NoteFormat` and `InkPagesKit` as they are, that serves the page to Brave on the loopback address. It can open as a window of its own (`--app`). No Electron and no Tauri.

- **The program turns the stored page into pixels; the browser shows them.** Neither the browser nor a Linux drawing library redraws the ink.
- **The tablet writes by default.** It works from Linux today. The computer writes strokes and pictures only once the portable drawing below lands, and text only once a font matches the tablet's.
- **First connection: a folder, for reading.** Then the cable. Wi-Fi, Supernote Cloud and plain USB each come after with their own proof.

## Who draws the page

A `.note` file already stores the pixels the tablet drew. `NoteFormat` decodes them with no drawing library.

| Way | Against the tablet | Verdict |
| :--- | :--- | :--- |
| Stored pixels, decoded by the program, put on a canvas | 11 of 11 pages on the Mac and 10 of 10 on Linux: no pixel differs by more than 16 greys **[run]** | use it |
| Browser fills the stroke outlines the note stores | 17 to 35 % of the ink's pixels differ on four pages of plain strokes and shapes, all within 1 pixel of the edge **[run]** | only for a preview, such as a drag |
| Browser draws a line through the stroke's points | 16 to 28 % differ on the same pages **[run]** | only for a preview |

- The first row compares with the tablet's own pictures. The other two compare with the ink layer the tablet stored.
- Headings, text boxes, pictures and erased ink are not in the strokes, so a page redrawn from strokes alone misses them **[run]**.
- Below 16 greys, up to 3.3 % of a page's pixels differ, as in the app today **[run]**.
- A page takes 4 ms to decode on the Mac and 19 ms on Linux. Fetching and showing it takes 30 to 220 ms **[run]**.
- The eleventh page has a custom template, stored as a PNG. Linux cannot read it until the portable drawing lands.

## Writing from Linux

### The tablet writes

`inkctl` ran on Linux against the Manta **[run]**. The cable was in the Mac: the Linux `adb` client used the Mac's `adb` server through a tunnel. So this proves `inkctl` on Linux, not a cable plugged into Linux.

- `status`, `files push`, `files pull`, `files stage`, `files swap` and `note edit` worked.
- `note edit` added a text box and a stroke to page 2. The other three pages kept every block byte for byte.
- A swap that named another base was refused, and nothing was replaced.
- Each command took 3 to 11 s through the tunnel. The edit itself took 0.2 s on the tablet.

| Edit | Who writes | Proof from Linux |
| :--- | :--- | :--- |
| Insert a text box or a stroke | tablet | **[run]** |
| Insert a picture or a shape; move, resize, rotate, delete, restyle; edit a text box; Heading; keyword; insert or remove a page | tablet | the same `note edit` request, **[read]** in `TabletOperation.swift`; not run from Linux |
| Move a page, change a template, Revert to Backup | computer | they need no drawing **[read]**; their tests pass on Linux **[run]**, no tablet round from there |
| Strokes and pictures with no tablet | computer | with the trial drawing below **[run]** |
| Text, Heading or keyword with no tablet | computer | not proven: stays off |

### The computer writes

On Linux 31 tests are skipped today because nothing draws (456 run) **[run]**. The trial replaced Core Graphics and ImageIO by about 170 lines of Swift and the system's zlib: a stroke's pixels, a PNG reader and writer, a picture's scaling.

- All 168 `NoteFormat` tests then ran. The only failures, in 9 tests, were «cannot draw a text». `testUntouchedPagesKeepTheirBytes` for strokes passed, and so did the comparisons with the tablet's pictures.
- Four strokes written on Linux went to the tablet by `files stage` and `files swap`. The tablet then edited that page and kept them; the other pages kept their bytes.
- The same strokes written on the Mac and on Linux differ in 0.11 % of the page's pixels.
- Text needs Helvetica, which Linux lacks, and a match with the tablet's own text. JPEG needs a decoder.

**A risk for both systems.** One note was renamed to `…_CONFLICT_….note` by the tablet right after a swap that followed an edit by less than a minute. A note left alone for 40 s was not ([device fact](../supernote.md#files-and-sync)). No byte was lost, but the note was gone from its name. The write path must look for it after a swap ([#891](https://github.com/martonpaulo/ink-tools/issues/891)).

## With no program: WebUSB and the File System Access API

| Point in Brave, Mac and Linux alike | Result |
| :--- | :--- |
| Open a folder or save a file (File System Access) | absent. Present only with the flag `FileSystemAccessAPI` **[run]** |
| WebUSB | present on a loopback page, with no device allowed **[run]** |
| The tablet through WebUSB | **open**: a headless browser shows no device chooser, and the tablet was left alone |

It also needs the write path and the cable's protocol again in JavaScript **[inference]**. Rejected: the flag alone is a reason.

## The guard

The trial server listened on `127.0.0.1` and checked `Host`, `Origin`, `Sec-Fetch-Site` and a token. A hostile page tried 11 ways to read or write: reads with and without cookies, writes by `fetch`, form and beacon, an image, a script, a frame, a WebSocket and an event stream.

| Hostile page | With the guard | Without it |
| :--- | :--- | :--- |
| Another site | all refused, 0 edits | 3 of its writes were done |
| Another port of `127.0.0.1` | all refused, 0 edits | 3 of its writes were done |
| A foreign name pointed at the local address | refused by `Host` | **it read the note** |
| A link from another site | refused | the page opened |

All **[run]**, with the same result on both systems. Also refused: a missing, second, foreign or port-less `Host`; `Origin: null` or another port; a write with no `Origin`; a missing or wrong token. The network address gave no connection.

What the trial changes in the first proposal:

- **No cookie.** Another port of `127.0.0.1` received the trial's `HttpOnly`, `SameSite=Strict` cookie: browsers do not separate cookies by port. The token goes in the address after `#`, then in a request header.
- **`same-site` is refused too**, not only `cross-site`: another local port counts as the same site.
- When the hostile page counted as public, the browser stopped it before the server saw anything. That is a second line: it did not stop the foreign name.
- Open point: the address that starts the browser holds the token, and other users of the computer can see a program's arguments **[inference]**. Make that token work once.

## Handwriting recognition

13 legible words on three public handwriting pages, the only ones among the fixtures **[run]**:

| Reader | Words right | A page |
| :--- | ---: | ---: |
| Apple Vision, accurate | 11 | not measured |
| Tesseract 5.5.5 (Portuguese, English, Spanish) | 2 | 0.2 to 0.3 s |

Tesseract read typed text boxes well, but no one needs that: the note stores their text. So the page searches **the words the tablet recognised**, typed text and keywords, and says when a page has none. On the Mac, Vision can stay as an extra behind the same port. A neural reader on Linux was not tried; the sample is too small to choose one.

## Language and parts

**Swift.** Reading is 3,447 lines and the rules 8,844, both tested on Linux. Another language means writing them again; the [language study](2026-12-note-editor-proposal.md#languages) found no gain a person sees.

| Part | Holds | Builds alone |
| :--- | :--- | :--- |
| `NoteFormat` | read, check and write a note | yes, today |
| `InkPagesKit` | the edits, the write path, backups, search | yes, today |
| Server | the guard, the addresses, the queue of edits | yes, tested with no browser |
| Page | HTML, CSS and JavaScript files, no framework and no build step | yes, against a fake server |
| Program | starts the server, opens the browser, ends after the last page | joins the parts |

| HTTP library | Packages it brings | Idle memory | Program on Linux |
| :--- | ---: | ---: | ---: |
| FlyingFox 0.29.0 (MIT) | 1 | 13 MB with the note reader | 61 MB |
| Hummingbird 2.29.0 (Apache-2.0) | 24 | 27 MB, answering «ok» only | 70 MB |
| Go's own, for scale | 0 | 5 MB, answering «ok» only | 6 MB |

- **FlyingFox** is enough. It is young (0.x), so it stays behind the server's own port.
- The trial server listened 2 to 5 ms after its start. It held 26 MB after 60 pages **[run]**. On the Mac the program is 3 MB.
- On Linux the program carries Swift's own libraries, and needs the system's `libcurl`. One built on Ubuntu 24.04 ran on Fedora 45 **[run]**.

## Page, Electron or a light shell

The same page with the same note, on Linux, in a private screen. Memory is the proportional share (PSS) of every process, without the 13 to 26 MB of the program **[run]**, three rounds:

| Screen | Memory | Page asked for after | To install |
| :--- | ---: | ---: | ---: |
| One more tab in an open Brave | 41 to 44 MB | 0.23 s | nothing |
| A Brave app window, Brave already open | 24 to 36 MB | 0.23 s | nothing |
| A Brave app window, Brave closed | 310 to 351 MB | 0.5 s | nothing |
| Tauri 2 (two rounds) | 208 to 215 MB | 0.6 s | 4 MB, and the system's WebKitGTK |
| Electron 45.8.2 | 288 to 321 MB | 0.4 to 0.5 s | 275 MB |

- **Page in Brave: recommended.** Brave is open anyway, so it costs far less than the others. One engine to test on both systems, updated by Brave. Its price is the guard above.
- **Tauri** can talk to the page with no open port. But it uses [WebKit on both systems](https://v2.tauri.app/reference/webview-versions/), in two builds that differ, adds Rust, and still needs the Swift program beside it.
- **Electron** gives one engine and no port too. It is a second browser to install, keep in memory and update for each security fix.
- Not run: any of these on the Mac, and «Install page as app» in Brave. An installed page belongs to one address and port **[inference]**, so it would need a fixed port. `--app` does not.
- The page does not know which shell shows it, so Tauri stays possible later.

## Still open

1. `inkctl` with the cable in a Linux computer, and over Wi-Fi.
2. The tablet through WebUSB, which changes nothing in the recommendation.
3. A font whose text matches the tablet's, before the computer writes text on Linux.
4. The conflict rename: when it happens, and with which sync turned on.
