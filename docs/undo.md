# Undo

Which Ink Tools actions can be undone, and how ([#849](https://github.com/martonpaulo/ink-tools/issues/849)). The
rule is in [`plugin-scope.md` › Rules for every feature](plugin-scope.md#rules-for-every-feature); this page maps
every action against it. `scripts/undo_map.py` fails, in the `docs` gate, when a feature of `docs/tools.json` or an
edit command of Ink Pages has no row here, or when a cell says «unknown».

Columns: **Tablet's Undo** is the Undo of the Note app after the action; **Own undo** is the tool's own way back;
**Evidence** is a test, a measurement with its date, or the device step that checks it (the steps are in the
State comment of [#849](https://github.com/martonpaulo/ink-tools/issues/849), and land here with their date). A
feature that is Coming soon is mapped before it ships, so its rule is met when it lands.

## Contents

- [Tablet plugins](#tablet-plugins)
- [Ink Pages](#ink-pages)
- [Apps and the command line](#apps-and-the-command-line)
- [Gaps](#gaps)

## Tablet plugins

| Action | Key | What it changes | Tablet's Undo | Own undo | Evidence |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Smart Pen › Smart Shapes | - | replaces the drawn stroke by a shape | no: one Undo removed the clean circle and did not bring the drawn stroke back, so the page was empty (observed, owner's pen, Manta, 2026-12-22) | none | [#253](https://github.com/martonpaulo/ink-tools/issues/253), `plugins/smart-pen/src/modules/shapes/snap.ts` |
| Smart Pen › Real-Time Text | - | replaces each word's strokes by typed text | to check | «Undo Conversion» | device step 2 |
| Smart Pen › Undo Conversion | - | brings the last converted word back as handwriting | to check | is itself the way back | device step 2 |
| Smart Pen › Gestures | - | nothing of the page: picks a pen, the eraser or the lasso, or turns the page | exempt: changes no data | not needed | Coming soon |
| Smart Pen › Table | - | inserts the lines of a table | yes, in one step (measured, Manta, 2027-01-01) | none planned | Coming soon |
| Lasso Actions › Lookup | - | inserts a sticker, a photo, a definition, a summary, a translation or the corrected Esperanto | it takes the insert out, and it also hides the lassoed word: the strokes stay in the file, but the page no longer shows them until a lasso around their place draws them again (measured, Manta, 2027-01-01: a sticker, a definition and a translation) | none | [#1015](https://github.com/martonpaulo/ink-tools/issues/1015), [`supernote.md`](supernote.md) › Plugins |
| Lasso Actions › Headings | - | removes the lassoed handwriting and writes a heading | yes, in three steps: the band, the typed text, then the handwriting comes back (measured, Manta, 2027-01-01) | none | `plugins/lasso-actions/src/headings/run.ts` |
| Lasso Actions › Enhance | - | changes a picture | to check | Undo, Redo and Revert to Original | `plugins/lasso-actions/src/image-editing/history.ts` ([#672](https://github.com/martonpaulo/ink-tools/issues/672)); Coming soon |
| Lasso Actions › Crop | - | changes a picture | to check | Undo, Redo and Revert to Original | the same history; Coming soon |
| Lasso Actions › Erase | - | changes a picture | to check | Undo, Redo and Revert to Original | the same history; Coming soon |
| Lasso Actions › Remove Background | - | changes a picture | to check | Undo, Redo and Revert to Original | the same history; Coming soon |
| Lasso Actions › Make Sticker | - | changes a picture | to check | Undo, Redo and Revert to Original | the same history; Coming soon |
| Lasso Actions › Document | - | changes a picture | to check | Undo, Redo and Revert to Original | the same history; Coming soon |
| Lasso Actions › To Hanzi and To Pinyin | - | replaces handwriting by text | to check when it ships | none planned | Coming soon |
| Lasso Actions › Break Apart | - | replaces a merged picture by its original elements, and a picture or a text box by strokes | to check | «Undo Break Apart» puts the last press's pieces back in place of its parts, as «Undo Merge» does | `plugins/lasso-actions/src/breakApart/strokes.ts`, [#848](https://github.com/martonpaulo/ink-tools/issues/848); Coming soon |
| Lasso Actions › Merge into Picture | - | replaces the lassoed elements by one picture | no: it changed nothing on the page and opened another page (measured, Manta, 2026-12-14) | «Undo Merge» put back all 13 elements, 0 pixels changed (measured, Manta, 2026-12-14) | [`supernote.md`](supernote.md) › Merge, [#712](https://github.com/martonpaulo/ink-tools/issues/712) |
| Lasso Actions › Daily Review | - | adds a review page | to check when it ships | none planned | Coming soon |
| Lasso Actions › Ask AI | - | nothing of the page: shows an answer | exempt: changes no data | not needed | Coming soon |
| Send & Insert › Send Page | - | nothing: a copy leaves | exempt: a send to another device changes no data here | not needed | the code reads only |
| Send & Insert › Send Selection | - | nothing: a copy leaves | exempt: a send | not needed | the code reads only |
| Send & Insert › Send Note | - | nothing: a copy leaves | exempt: a send | not needed | the code reads only |
| Send & Insert › Send File | - | nothing: a copy leaves | exempt: a send | not needed | the code reads only |
| Send & Insert › Receive | - | inserts text, a picture or a PDF page into the open note | no: the Undo button stays gray (measured, Manta, 2027-01-01) | none | [#1014](https://github.com/martonpaulo/ink-tools/issues/1014) |
| Send & Insert › Insert Picture | - | inserts a picture on the open page | no: the Undo button stays gray (measured, Manta, 2027-01-01) | none | [#1014](https://github.com/martonpaulo/ink-tools/issues/1014) |
| Send & Insert › Insert PDF Page | - | inserts a PDF page's picture on the open page | no: the Undo button stays gray (measured, Manta, 2027-01-01) | none | [#1014](https://github.com/martonpaulo/ink-tools/issues/1014) |
| Send & Insert › Add Page to Note | - | adds a page to a note | no: the Undo button stays gray (measured, Manta, 2027-01-01) | none | [#1014](https://github.com/martonpaulo/ink-tools/issues/1014) |
| Send & Insert › Editor helper | - | writes Ink Pages' edits into the tablet's note | no: an insert of ink, text or a picture and a delete leave the Undo button gray (measured, Manta, 2027-01-01); an insert on 2026-12-16 had left a step; a move is to check | Ink Pages' Undo and Redo, below | [`supernote.md`](supernote.md), [#888](https://github.com/martonpaulo/ink-tools/issues/888) |
| Send & Insert › Share Sheet | - | nothing on a page: a file arrives on the tablet | exempt: a file received, deleted in the File Manager | not needed | Coming soon |
| Account Sync › To-Do | - | the tablet's To-Do and the Todoist account, both ways | exempt: a sync mirrors an outside account | the change is undone where it was made, and the next pass carries it | the owner's exemption, to approve |
| Account Sync › Connect by QR Code | - | stores the account's sign-in | exempt: Log Out takes it back | Log Out | Account Sync › Settings |
| Account Sync › Automatic sync | - | when a pass runs | exempt: a sync mirrors an outside account | the setting itself | the owner's exemption, to approve |
| Account Sync › Calendar | - | the tablet's Calendar and the Google or iCloud calendar, both ways | exempt: a sync mirrors an outside account | the change is undone where it was made | the owner's exemption, to approve |
| Account Sync › Digest | - | the tablet's Digest and Telegram «Saved Messages» | exempt: a sync mirrors an outside account | the change is undone where it was made | Coming soon |
| Puzzles › New game | - | adds a page with a grid | to check when it ships | none planned | Coming soon |
| Puzzles › Show solution | - | nothing of the page: shows the answer over the plugin | exempt: changes no data | not needed | Coming soon |
| Puzzles › Check | - | nothing of the page: marks wrong cells over it | exempt: changes no data | not needed | Coming soon |
| Ink Tools Probe › Run Command | - | runs a test command of `inkctl` | exempt: a developer tool, on `Note/Tests/` only | not needed | [`AGENTS.md`](../AGENTS.md) › Project process rules |
| Ink Tools Probe › Probes | - | runs an experiment for a test | exempt: a developer tool, never released | not needed | the same |

## Ink Pages

Every edit of the extension is undone by its own Undo, which the core's `EditHistory` orders and its `UndoChoice`
answers: a waiting edit leaves the queue, a sent one gets its exact inverse, and one with none gets its backup
back while the note is the one the edit left, else both copies stay ([#314](https://github.com/martonpaulo/ink-tools/issues/314), [#889](https://github.com/martonpaulo/ink-tools/issues/889)). The Key is the command's name in `COMMANDS` or `INSERTS` of `extension/page.js`.

| Action | Key | What it changes | Tablet's Undo | Own undo | Evidence |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Ink Pages › Cut | `cut` | removes the selection, which goes to the clipboard as a picture | no: the helper writes it, which leaves no Undo step (measured, Manta, 2027-01-01) | Undo | `extension/test/drawn.test.mjs`; device step 7 |
| Ink Pages › Copy | `copy` | nothing of the note: the selection goes to the clipboard | exempt: changes no data | not needed | `extension/test/select.test.mjs` |
| Ink Pages › Duplicate | `duplicate` | inserts the selection once more on its page, the same edit as a paste | to check | Undo takes the copy back | `extension/test/select.test.mjs`; device step 7 |
| Ink Pages › Paste of ink | - | inserts what Ink Pages cut or copied, as one edit ([#327](https://github.com/martonpaulo/ink-tools/issues/327)) | no: the helper writes it, which leaves no Undo step (measured, Manta, 2027-01-01) | Undo takes it back | `extension/test/select.test.mjs`; device step 7 |
| Ink Pages › Delete | `delete` | removes the selection | no: the helper writes it, which leaves no Undo step (measured, Manta, 2027-01-01) | Undo | `extension/test/drawn.test.mjs`; device step 7 |
| Ink Pages › Convert to Text | `convertText` | puts a text box in the place of the selection, or under it with the ink kept, as one edit ([#342](https://github.com/martonpaulo/ink-tools/issues/342)) | to check | Undo brings the ink back, or takes the text box back | `extension/test/select.test.mjs`; device step 7 |
| Ink Pages › Move Left | `moveLeft` | moves the selection one step | to check | Undo, a move back | `extension/test/drawn.test.mjs`; device step 7 |
| Ink Pages › Move Right | `moveRight` | moves the selection one step | to check | Undo, a move back | the same |
| Ink Pages › Move Up | `moveUp` | moves the selection one step | to check | Undo, a move back | the same |
| Ink Pages › Move Down | `moveDown` | moves the selection one step | to check | Undo, a move back | the same |
| Ink Pages › Select All | `selectAll` | nothing of the note | exempt: changes no data | not needed | the page's code |
| Ink Pages › Deselect | `deselect` | nothing of the note | exempt: changes no data | not needed | the page's code |
| Ink Pages › Turn Page | `turnPage` | turns one page between portrait and landscape, its content in place: the computer replaces the whole note ([#341](https://github.com/martonpaulo/ink-tools/issues/341)) | to check | Undo puts the note as it was back, from its backup | `extension/test/turn.test.mjs`; the device check of [#341](https://github.com/martonpaulo/ink-tools/issues/341) |
| Ink Pages › Insert Picture | `picture` | inserts a picture; a paste and a drop make the same edit | no: the helper writes it, which leaves no Undo step (measured, Manta, 2027-01-01) | Undo takes it back | `extension/test/insert.test.mjs`; device step 7 |
| Ink Pages › Pages with Background | `backgrounds` | adds one page for each picture picked, the picture as its background: the computer replaces the whole note ([#340](https://github.com/martonpaulo/ink-tools/issues/340)) | to check | Undo puts the note as it was back, from its backup; Cancel before Add changes nothing | `extension/test/backgrounds.test.mjs`; the device check of [#340](https://github.com/martonpaulo/ink-tools/issues/340) |
| Ink Pages › Drag | - | moves the selection | to check | Undo, a move back | `extension/test/select.test.mjs`, `drawn.test.mjs` |
| Ink Pages › Read Notes | - | nothing of the note: a copy is kept in the browser | exempt: changes no data | Remove from the library | `extension/test/keep.test.mjs` |
| Ink Pages › Edit Notes | - | the edits above | as above | Undo and Redo | as above |
| Ink Pages › Install from a Page | - | installs the extension | exempt: the browser removes it | not needed | Coming soon |
| Ink Pages › Remove a kept note | - | removes its copy, its words and its backups from the browser; the file stays | exempt: asks first and says what leaves | none | `extension/test/keep.test.mjs` |

## Apps and the command line

| Action | Key | What it changes | Tablet's Undo | Own undo | Evidence |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Handwriting Language › Switch Language | - | the tablet's handwriting language | exempt: not a page edit | the same switch, back | `apps/handwriting-language/` tests |
| Ink Tools Control › Control | - | what each command asks | exempt: a developer tool | not needed | [`cli/inkctl/AGENTS.md`](../cli/inkctl/AGENTS.md) |
| Ink Tools Control › Plugins | - | installs, enables and removes plugins | exempt: a developer tool | the opposite command | the same |
| Ink Tools Control › Notes and ink | - | writes test notes and ink, only under `Note/Tests/` | exempt: a developer tool, on test notes only (owner, 2026-12-13) | none | the same |
| Ink Tools Control › Firmware watch | - | nothing: it reads | exempt: changes no data | not needed | the same |
| Ink Tools Helper › Plugin settings | - | the plugin settings `inkctl` asks for | exempt: a developer tool | the opposite command | the same |
| Ink Tools Helper › Firmware watch | - | nothing: it reads | exempt: changes no data | not needed | the same |

## Gaps

Each action that breaks the rule has its own issue:

- Smart Pen › Smart Shapes: no own undo, the tablet's Undo does not bring the stroke back, and the fallback delete by number clears the tablet's undo history ([#253](https://github.com/martonpaulo/ink-tools/issues/253)).
- Send & Insert › Receive, Insert Picture, Insert PDF Page and Add Page to Note: no own undo, and the tablet's Undo does not reverse them ([#1014](https://github.com/martonpaulo/ink-tools/issues/1014)).
- Lasso Actions › Lookup: no own undo; the tablet's Undo takes the insert out but hides the lassoed word ([#1015](https://github.com/martonpaulo/ink-tools/issues/1015)).
- Ink Pages › Delete, Cut and Insert Picture: their own Undo fails while the note is open on the tablet ([#1051](https://github.com/martonpaulo/ink-tools/issues/1051)).
