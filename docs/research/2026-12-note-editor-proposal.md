# Note Editor proposal: connections, other editors and languages

Status: research of 2026-12-15 for [#48](https://github.com/martonpaulo/ink-tools/issues/48). The decisions are in [`decisions.md`](../decisions.md).

Marks: **[measured]** on the Manta or the owner's Mac, **[source]** read in the named project, **[inference]**.

## Connections

| Connection | Install on the tablet | Note open on the tablet | Away from the tablet | Replaces the note |
| :--- | :--- | :--- | :--- | :--- |
| Supernote Cloud, sign-in in the app | no | close it first | yes | yes **[measured]** |
| Synced folder on the Mac | no | close it first | yes, at the next sync | yes |
| Import & Export plugin over Wi-Fi | once | edits it | no | yes |
| Plain USB (MTP) | no | close it first | no | yes **[measured]** |
| Browse & Access | no | close it first | no | no, it adds a copy **[measured]** |

### Plain USB

Firmware 3.32.46, Sideloading still on, `mtp-rs` 0.43.1 (MIT or Apache-2.0), synthetic notes in `Note/Tests/` **[measured]**:

- The Manta offers two USB services on the same cable: its file service (MTP) and the developer one (ADB).
- Connect 16 ms, read a 3 kB note 4 ms, write a new file beside it 71 ms. Then read back, delete the old file and rename.
- In one of two runs the rename answered with an unknown error and had worked. Check the result before a retry.
- The tablet opened both replaced notes. One was written by the Mac: four strokes, a text box, a picture and a Heading, each read back as a real element.
- With Sideloading off, four of four replacements worked (connect 13 to 18 ms, write beside 49 to 63 ms). Every rename answered with the error and had worked.
- Not measured: what happens when macOS's own camera service holds the device.

### Supernote Cloud

`altessa-s/sncloud-swift` (MIT, Swift) covers sign-in, files, uploads, change notices, to-do lists and digests **[source]**. It keeps a session token, not the password; the official service ends the session after about 30 days. The service is not official.

Run on the owner's account with a synthetic note in `Note/Tests/`, at commit `2012f7d7` **[measured]**:

- Sign-in works. A second upload to the same path replaces the note: the same identifier, no copy, and the download has the same bytes.
- The change reached the tablet in about 2 s with the note closed, and in 4 to 10 s with it open. The Note app then said «This note has been updated. Please reopen it.»
- A note saved on the tablet reached the cloud in 8 s.
- Not measured: ink not yet saved on the tablet when a cloud change arrives.

## Other editors

- `troussos/supernote-editor` (Windows, Apache-2.0) edits and writes `.note` files **[source]**. It changes the page's bitmap and clears the stroke and recognition data of that page, and text becomes ink. The Manta keeps typed text as an element, so its claim that the format has none does not hold here.
- Ideas worth taking: prove a file before replacing the old one; check that an unchanged note round-trips; warn when a field not seen before looks like an address; keep extra data in a file beside the note.
- No other packaged Mac app that edits a note's own elements was found.

## Languages

The same job in 13 languages on an M1 with 8 GB: decode one dense synthetic page, medians of at least 15 runs **[measured]**.

| Language | One page | To install |
| :--- | ---: | ---: |
| C, Rust | 2.14 ms | under 0.4 MB |
| Swift, fixed array | 2.38 ms | 0.08 MB |
| Zig | 2.68 ms | 0.27 MB |
| Go | 3.77 ms | 1.62 MB |
| Bun | 3.86 ms | 88.7 MB |
| Kotlin/Native | 4.58 ms | 0.47 MB |
| Dart | 6.39 ms | 5.78 MB |
| Swift, the app's decoder | 6.48 ms | 0.08 MB |
| Node | 7.18 ms | 145.8 MB |
| Python | 34.5 ms | 69.8 MB |
| Ruby | 69.0 ms | in macOS |
| Elixir | 91.2 ms | 14.4 MB |

C# took 2.14 ms as a native program, with a wide spread. With normal checks every language reported a damaged file clearly.

- **Swift** stays for the app and the core: another language gains nothing a person sees, and the code is tested against real pages ([#917](https://github.com/martonpaulo/ink-tools/issues/917)).
- **Rust** only for plain USB, where a library exists ([#918](https://github.com/martonpaulo/ink-tools/issues/918)). It is the first choice for the reader if the Swift core fails on Windows or the web when that matters.
- **TypeScript and Java** on the tablet, the only ones the vendor accepts. **Python** for `inkctl`, the owner's tool.
- **Elixir** restarts failed work best, but a queue on disk is needed in any language.

## System versions

A copy of the app built for macOS 26 with no source change, and so did MacDatePicker **[measured]**. Neither was run there.
