# Editing in the Ink Pages extension against common web editors

Status: research for [#855](https://github.com/martonpaulo/ink-tools/issues/855), 2026-12-26, tried on 2026-12-29.
Each row of the extension's column was tried in Brave 159.1.101.68 on Linux, headless, on the extension built from
`main` at `ac64b343`. The WebAssembly core was built in the `swift:6.4.4-noble` image under Podman, because the
computer has Swift 6.3.2 and the build needs 6.4.4 (`apps/ink-pages/scripts/lib/wasm.sh`). The page talked to the
stand-in connection of `apps/ink-pages/extension/test/fake-destination.js`, which keeps every edit waiting, so no
tablet was used. The trial opened the test samples `shapes-tablet`, `keywords-tablet` and `content` with the
helpers of `apps/ink-pages/extension/test/driver.mjs`, pressed real keys and mouse events over the DevTools
protocol, and read the selection, the waiting edits, the clipboard and the sentence the page says. Since the first
reading, [#1010](https://github.com/martonpaulo/ink-tools/issues/1010),
[#1011](https://github.com/martonpaulo/ink-tools/issues/1011), [#1012](https://github.com/martonpaulo/ink-tools/issues/1012)
and [#1018](https://github.com/martonpaulo/ink-tools/issues/1018) landed;
[#853](https://github.com/martonpaulo/ink-tools/issues/853) and [#327](https://github.com/martonpaulo/ink-tools/issues/327)
are still open, so their rows are tried as they are today.

Marks: **[tried]** done in Brave on the built extension; **[design]** read in
[`docs/design/ink-pages.md`](../design/ink-pages.md#the-extension-page); **[official]** read in the compared editor's own
help or its in-app Help dialog.

## Contents

- [Answer in short](#answer-in-short)
- [Sources](#sources)
- [The table](#the-table)
- [Differences that stay, with their reasons](#differences-that-stay-with-their-reasons)
- [Outcomes](#outcomes)

## Answer in short

- **Select, move, resize, delete, cut and undo behave as in the three editors**: a click selects, Shift with a click
  adds or takes out, a rectangle drawn on empty paper selects, a click on empty paper and Escape clear, Control or
  Command with A selects all, Shift keeps a drag on one axis, the arrows nudge, the handles resize, Delete and
  Backspace remove, and Undo and Redo have the same three key forms.
- **Two common actions are missing**: Copy and Duplicate. Control with C does nothing, and Alt with a drag moves the
  element instead of copying it. Both have issues.
- **Typing is not on the page yet**: Insert lists Picture… alone, and Enter on a text box opens no field. The core
  writes typed text in Roboto ([#976](https://github.com/martonpaulo/ink-tools/issues/976)); the text box on the page is
  [#264](https://github.com/martonpaulo/ink-tools/issues/264) and [#853](https://github.com/martonpaulo/ink-tools/issues/853).
- **Tab moves the focus out of the page** and selects nothing ([#916](https://github.com/martonpaulo/ink-tools/issues/916)).
- **Two differences stay on purpose**: Escape in the middle of a drag puts the selection back, and an edit leaves for
  the tablet as one request when the drag or the run of arrow presses ends.

## Sources

Each read on 2026-12-26. The pages were downloaded into a scratch folder and read as text; none of their code ran.

| Source | What it gave |
| --- | --- |
| Google Docs Editors Help, «Keyboard shortcuts for Google Slides», PC, <https://support.google.com/docs/answer/1696717> | the keys of Undo, Redo, Copy, Cut, Paste, Duplicate, Select all, Delete, nudge, Shift with a move, Shift with a resize, Tab to the next shape |
| Figma Learn, «Select layers and objects», <https://help.figma.com/hc/en-us/articles/360040449873> | Shift with a click, the selection marquee, Esc and a click on the canvas to clear |
| Figma Learn, «Adjust alignment, rotation, position, and dimensions», <https://help.figma.com/hc/en-us/articles/360039956914> | nudge of 1 and big nudge of 10, resize by a layer's edges and corners |
| Figma Learn, «Copy and paste objects», <https://help.figma.com/hc/en-us/articles/4409078832791> | Copy, Paste, Duplicate with Command or Control with D, and Option or Alt with a drag |
| Figma Learn, «Use Figma products with a keyboard», <https://help.figma.com/hc/en-us/articles/360040328653> | the keyboard box selection |
| Excalidraw's in-app Help dialog, `packages/excalidraw/components/HelpDialog.tsx` and `packages/excalidraw/locales/en.json` at commit `c2afe49b0c37eef1983e65fc6a4a15d873a1fd0c`, <https://github.com/excalidraw/excalidraw> | the keys of Delete, Cut, Copy, Paste, Select all, Shift with a click, Duplicate, Undo, Redo, and Enter and Esc in text |
| Ink Pages: the extension built from `main` at `ac64b343`, run in Brave 159.1.101.68 on 2026-12-29, and [`docs/design/ink-pages.md`](../design/ink-pages.md#the-extension-page) | what the extension does |

## The table

«Same» means the extension does what the editors that document the action do. «—» means the pages read do not name
it, not that the editor lacks it. Control stands for Command on a Mac in every row.

| Action | Google Slides [official] | Figma [official] | Excalidraw [official] | Ink Pages extension [tried] | Verdict |
| --- | --- | --- | --- | --- | --- |
| Select one element | click | click | click | a click selects one; the page says «1 element selected on page 1.» | same |
| Add or take out one | — | Shift with a click | Shift with a click | Shift with a click adds a second; again takes it out | same |
| Select by a rectangle | — | the marquee: press on empty canvas and drag | — (the Help dialog lists only its deep form, Control with a drag) | a drag on empty paper over two shapes selects both | same |
| Select all | Control with A | — | Control with A | Control with A selects the three elements of the page | same |
| Clear the selection | Control with Alt, then U, A | Esc, or a click on the canvas | — | a click on empty paper and Escape each clear it | same |
| Select the next element by keyboard | Tab, Shift with Tab | the keyboard box selection | — | Tab moves the focus out of the page; the selection stays; [#916](https://github.com/martonpaulo/ink-tools/issues/916) | missing, has an issue |
| Move by a drag | drag | drag | drag | a drag moves the element; one waiting edit, and Undo reads «Undo Move» | same |
| Keep a drag on one axis | Shift with a move | — | — | Shift held from the press moves it on one axis only | same |
| Cancel a drag | — | — | — | Escape during a drag puts it back, keeps the selection and sends nothing | differs, kept |
| Nudge | arrows, one pixel; Shift with an arrow, a larger step | arrows, 1; Shift, 10 | — | three Right arrows make one edit of 6 page pixels; Shift with Down one edit of 20 | same |
| Resize | drag a handle; Shift keeps the aspect; Control with Alt and B, I, J, K, W or 9 | drag an edge or a corner | — | eight handles; Shift with a corner drag keeps the aspect; Shift with Alt and an arrow, and the menu's Make Larger and Make Smaller, resize; one edit, «Undo Resize» | same |
| Insert a text box and type | — (not in the shortcut list) | — | T, then click; Enter edits; Esc or Control with Enter finishes | Insert lists Picture… alone; Enter on a text box opens no field | missing, has issues |
| Delete | Delete | — | Delete | Delete and Backspace each remove a stroke: «1 element removed from page 1. Undo brings it back.» | same |
| Cut | Control with X | — | Control with X | Control with X puts HTML and a PNG picture on the clipboard, then removes the stroke | same |
| Copy | Control with C | Control with C | Control with C | Control with C leaves the clipboard as it was, makes no edit and says nothing; the Edit menu has no Copy | **missing**, has an issue |
| Paste | Control with V | Control with V, in the view | Control with V | a picture pastes; text is refused: «Ink Pages cannot paste text on a page yet, so nothing changed.» | differs, has an issue |
| Duplicate | Control with D, Control with a drag | Control with D, Alt with a drag | Control with D, Alt with a drag | Control with D does nothing; Alt with a drag moves the element | **missing**, has an issue |
| Undo | Control with Z | — | Control with Z | Control with Z takes the waiting edit back; the Undo button names it, «Undo Delete» [tried, design] | same |
| Redo | Control with Y, Control with Shift and Z | — | Control with Y, Control with Shift and Z | Control with Y and Control with Shift and Z each bring it back | same |
| Context menu | — | right click, Select layer | — | a right click and Shift with F10 open the Edit menu | same |

## Differences that stay, with their reasons

- **Escape cancels a drag.** None of the three documents a key for it. In Ink Pages a drag is an edit that leaves for
  the tablet, and Escape never sends ([`docs/design/ink-pages.md` › Rules](../design/ink-pages.md#rules),
  [#898](https://github.com/martonpaulo/ink-tools/issues/898)). It adds a way out; it takes nothing away.
- **One edit when a drag or a run of nudges ends.** The editors save as they go. Ink Pages makes one request of the
  tablet per drag, and one per run of arrow presses 650 ms after the last one
  ([#996](https://github.com/martonpaulo/ink-tools/issues/996)), so the tablet's helper is not asked once per pixel.
  The page draws each step at once, so the person sees no difference.
- **Paste refuses text and its own cut handwriting for now.** The writer cannot yet add typed text from the page, and
  a cut keeps no elements to paste: both are the work of [#327](https://github.com/martonpaulo/ink-tools/issues/327)
  and [#264](https://github.com/martonpaulo/ink-tools/issues/264), and the refusal is one sentence that changes
  nothing ([#881](https://github.com/martonpaulo/ink-tools/issues/881)).
- **Undo can refuse.** When the tablet changed the note after the edit and the edit has no exact inverse, both copies
  stay ([#889](https://github.com/martonpaulo/ink-tools/issues/889)). The editors have one copy of the file, so they
  never meet this case.

## Outcomes

- **Select by a rectangle, Resize, Keep a drag on one axis**: landed in
  [#1010](https://github.com/martonpaulo/ink-tools/issues/1010), [#1011](https://github.com/martonpaulo/ink-tools/issues/1011),
  [#1018](https://github.com/martonpaulo/ink-tools/issues/1018) and [#1012](https://github.com/martonpaulo/ink-tools/issues/1012),
  each tried here and the same as the editors.
- **Copy and Duplicate**: nothing to adopt: [#327](https://github.com/martonpaulo/ink-tools/issues/327) (Copy,
  Paste across pages) and [#335](https://github.com/martonpaulo/ink-tools/issues/335) (Duplicate) cover them;
  [#335](https://github.com/martonpaulo/ink-tools/issues/335) has a comment with the trial: Control with D and Alt with
  a drag are the keys all three editors share, and Alt with a drag moves today.
- **Typing**: nothing to adopt: [#264](https://github.com/martonpaulo/ink-tools/issues/264),
  [#853](https://github.com/martonpaulo/ink-tools/issues/853), [#854](https://github.com/martonpaulo/ink-tools/issues/854)
  and [#976](https://github.com/martonpaulo/ink-tools/issues/976) hold the text box; Excalidraw's Enter to edit and
  Escape to finish is a reference for them.
- **Select the next element by keyboard**: nothing to adopt: [#916](https://github.com/martonpaulo/ink-tools/issues/916).
- **Delete of a shape**: nothing to adopt: the page refuses it with one sentence, «Ink Pages cannot delete a picture, a
  text box, a shape or ink under one yet, so nothing was removed.», the writer's limit that
  [#883](https://github.com/martonpaulo/ink-tools/issues/883) chose; none of the three editors documents this case.
