# Editing in the Ink Pages extension against common web editors

Status: research for [#855](https://github.com/martonpaulo/ink-tools/issues/855), 2026-12-26. A reading of the
code, not a trial: the extension on `main` at `f1177c81`, its approved renders and its design page, compared with the
official documents of three common web editors. No row was tried in Brave: the computer of this study has Swift 6.3.2, and the
extension's WebAssembly build needs Swift 6.4.4 (`apps/ink-pages/scripts/lib/wasm.sh`), so the extension could not be
built here. Three issues the note waits for are still open: [#853](https://github.com/martonpaulo/ink-tools/issues/853),
[#327](https://github.com/martonpaulo/ink-tools/issues/327) and [#314](https://github.com/martonpaulo/ink-tools/issues/314)
(its code landed, its device lines are open).

Marks: **[code]** read in the extension or its core; **[design]** read in
[`docs/design/ink-pages.md`](../design/ink-pages.md#the-extension-page); **[official]** read in the compared editor's own
help or its in-app Help dialog.

## Contents

- [Answer in short](#answer-in-short)
- [Sources](#sources)
- [The table](#the-table)
- [Differences that stay, with their reasons](#differences-that-stay-with-their-reasons)
- [Outcomes](#outcomes)

## Answer in short

- **Select, move, delete, cut and undo already behave as in the three editors**: a click selects, Shift with a click
  adds or takes out, a click on empty paper and Escape clear, Control or Command with A selects all, the arrows nudge
  by 1 and Shift with an arrow by 10, Delete and Backspace remove, and Undo and Redo have the same three key forms.
- **Four common actions are missing**: a rectangle drawn on empty paper to select, resize by the selection's edges,
  Copy and Duplicate. Copy and Duplicate have issues; the rectangle and resize have none for the extension.
- **Typing is not on the page yet**: the core writes typed text in Roboto
  ([#976](https://github.com/martonpaulo/ink-tools/issues/976)), and the text box on the page is
  [#264](https://github.com/martonpaulo/ink-tools/issues/264) and [#853](https://github.com/martonpaulo/ink-tools/issues/853).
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
| Ink Pages: `apps/ink-pages/extension/page.js`, `undo.js`, `apps/ink-pages/Sources/InkPagesKit/ElementMove.swift` and `ElementTransform.swift`, [`docs/design/ink-pages.md`](../design/ink-pages.md#the-extension-page), the renders of `apps/ink-pages/extension/test/approved/` | what the extension does; `design/` holds no Ink Pages render, and the approved renders show no selection state |

## The table

«Same» means the extension does what the editors that document the action do. «—» means the pages read do not name
it, not that the editor lacks it. Control stands for Command on a Mac in every row.

| Action | Google Slides [official] | Figma [official] | Excalidraw [official] | Ink Pages extension | Verdict |
| --- | --- | --- | --- | --- | --- |
| Select one element | click | click | click | click; a click on what is selected keeps the group, so a drag moves all of it [code] | same |
| Add or take out one | — | Shift with a click | Shift with a click | Shift with a click [code] | same |
| Select by a rectangle | — | the marquee: press on empty canvas and drag | — (the Help dialog lists only its deep form, Control with a drag) | a press on empty paper clears and draws nothing [code] | **missing** |
| Select all | Control with A | — | Control with A | Control with A, on the page of the selection or in view [code] | same |
| Clear the selection | Control with Alt, then U, A | Esc, or a click on the canvas | — | Escape, a click on empty paper, the menu's Deselect [code] | same |
| Select the next element by keyboard | Tab, Shift with Tab | the keyboard box selection | — | none; [#916](https://github.com/martonpaulo/ink-tools/issues/916) | missing, has an issue |
| Move by a drag | drag | drag | drag | drag past 4 pixels; one edit when it ends [code] | same |
| Keep a drag on one axis | Shift with a move | — | — | Shift with a press toggles the element, so Shift with a drag moves nothing [code] | **missing** |
| Cancel a drag | — | — | — | Escape puts it back and sends nothing [code] | differs, kept |
| Nudge | arrows, one pixel; Shift with an arrow, a larger step | arrows, 1; Shift, 10 | — | arrows, one point of the view; Shift, 10 points [code] | same |
| Resize | drag a handle; Shift keeps the aspect; Control with Alt and B, I, J, K, W or 9 | drag an edge or a corner | — | none on the page; the core has `ElementTransform` from the retired app [code] | **missing** |
| Insert a text box and type | — (not in the shortcut list) | — | T, then click; Enter edits; Esc or Control with Enter finishes | not on the page: Insert lists Picture… alone [code] | missing, has issues |
| Delete | Delete | — | Delete | Delete, Backspace, the menu's Delete [code] | same |
| Cut | Control with X | — | Control with X | Control with X: a picture of the ink goes on the clipboard, then the selection leaves [code] | same |
| Copy | Control with C | Control with C | Control with C | no command and no key: Control with C does nothing [code] | **missing**, has an issue |
| Paste | Control with V | Control with V, in the view | Control with V | Control with V pastes a picture; text, and handwriting Ink Pages cut, are refused with one sentence [code] | differs, has an issue |
| Duplicate | Control with D, Control with a drag | Control with D, Alt with a drag | Control with D, Alt with a drag | none [code] | **missing**, has an issue |
| Undo | Control with Z | — | Control with Z | Control with Z, and the Undo button with the edit's name [code, design] | same |
| Redo | Control with Y, Control with Shift and Z | — | Control with Y, Control with Shift and Z | Control with Y, Control with Shift and Z, the Redo button [code] | same |
| Context menu | — | right click, Select layer | — | right click, the menu key and Shift with F10 open the Edit menu [code] | same |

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

- **Select by a rectangle**: [#1010](https://github.com/martonpaulo/ink-tools/issues/1010), «Select by drawing a rectangle on empty paper in the Ink Pages extension».
  A press on empty paper and a drag selects every element the rectangle touches on that page, as Figma's marquee; the
  core's `PageSelection` gives the rule, so the page writes none.
- **Resize**: [#1011](https://github.com/martonpaulo/ink-tools/issues/1011), «Resize a selection by its edges and corners in the Ink Pages extension». Handles on the
  selection's frame, Shift keeps the aspect as in Slides; the core's `ElementTransform` (from
  [#326](https://github.com/martonpaulo/ink-tools/issues/326)) gives the map, and the writer's part waits for
  [#911](https://github.com/martonpaulo/ink-tools/issues/911).
- **Keep a drag on one axis**: [#1012](https://github.com/martonpaulo/ink-tools/issues/1012), «Keep a drag on one axis with Shift in the Ink Pages extension». Today
  Shift with a press only toggles the element; Slides moves on one axis. The rule belongs in the core's `ElementMove`,
  and needs a Brave test on a built extension, so it is not fixed here.
- **Copy and Duplicate**: nothing to adopt: [#327](https://github.com/martonpaulo/ink-tools/issues/327) (Copy,
  Paste across pages) and [#335](https://github.com/martonpaulo/ink-tools/issues/335) (Duplicate) cover them. Their
  «Current behavior» says the extension has no selection, which [#898](https://github.com/martonpaulo/ink-tools/issues/898)
  changed; [#335](https://github.com/martonpaulo/ink-tools/issues/335) should name Control with D and Alt with a drag, the keys all three editors share.
- **Typing**: nothing to adopt: [#264](https://github.com/martonpaulo/ink-tools/issues/264),
  [#853](https://github.com/martonpaulo/ink-tools/issues/853) and [#854](https://github.com/martonpaulo/ink-tools/issues/854)
  hold the text box; Excalidraw's Enter to edit and Escape to finish is a reference for them.
- **Select the next element by keyboard**: nothing to adopt: [#916](https://github.com/martonpaulo/ink-tools/issues/916).
- **The trial in Brave** of [#855](https://github.com/martonpaulo/ink-tools/issues/855)'s first criterion: not done.
  It needs the extension built with Swift 6.4.4, and the three open issues above landed.
