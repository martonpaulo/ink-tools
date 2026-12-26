# A sidebar button that shows its state

Status: research for [#614](https://github.com/martonpaulo/ink-tools/issues/614), 2026-11-29. Two
agent-driven device rounds on the owner's Manta (firmware `Chauvet.E103.2610191001.2559_release`).
They used throwaway Ink Tools Probe builds from `main` `b3c38276` (2026-11-29, early) and
`a123db04` (later), never landed. The test button was id 310, «State Test», `showType` 0, on
`NOTE`. Icon A was Probe's `command.png` (a `>_` prompt) and icon B its `icon.png` (a stethoscope).
Each state was read in the note's Plugins list, where a sidebar button shows as one row: the icon,
then the name.

Marks, as in [`../supernote.md`](../supernote.md): **[measured]** on the tablet; **[inference]**
reasoned, not run.

## Answer in short

- **Way to use: unregister the button, then register it again with the other icon.** The open
  Plugins list redraws at once with the new icon and the same name, in about 20 ms of calls. The
  list scrolls back to its top when that happens [measured].
- **`modifyButtonRes` does not change what the person sees.** It answers `true` and the host stores
  the new icon, name or colors. But the row kept the old icon and name: with the list open, after
  the list was closed and opened again, and after the note was closed and opened again [measured].
- **No native outline exists for a plugin row.** The list draws every plugin row the same way.
  `bgColor` and `color` (numbers) are taken by both `registerButton` and `modifyButtonRes` and
  change nothing on screen. Colors given as strings block the call for 120 s [measured]. So the on
  state must be drawn inside the icon itself.
- `setButtonState(id, false)` removes the button from the list and from the floating toolbar's
  shortcuts. It is not an «off» look [measured, round 1].
- A reinstall of the plugin removes its runtime-registered buttons. The plugin must register them
  again at start [measured, round 1].

## Runs

| Run | Call | Answer | What the Plugins list shows |
| --- | --- | --- | --- |
| 1 | `registerButton(1, ['NOTE'], {id 310, «State Test», icon A})` | `true`, 10 ms | a row «State Test» with icon A, after Run Command [measured] |
| 2 | `modifyButtonRes({id 310, «State Test On», icon B})`, list open | `true`, 9 ms | unchanged: icon A, «State Test» |
| 3 | the same, list closed and opened again | — | unchanged |
| 4 | the same, note closed and opened again | — | unchanged |
| 5 | `unregisterButton(310)` then `registerButton` with icon B, list open | `true` 6 ms, `true` 13 ms | the list redraws at once and scrolls to its top; the row shows icon B and «State Test» |
| 6 | `modifyButtonRes` with `bgColor: 0, color: 16777215` | `true`, 10 ms | unchanged (the same pixels as run 5) |
| 7 | unregister, then register with `bgColor: 0, color: 16777215` | `true`, `true` | icon B on the usual white row; the colors are not drawn |

The rows' crops are `v1row.png` to `v6row.png` in the lane's scratch evidence
(`.scratch/ink-tools-lane-tablet27-20261129/ev/`).

## For the follow-up

- **Button name:** keep the one fixed name the plugin shows today (for Smart Pen, «Real-Time Text»).
  Re-registering with the same name keeps the row in place.
- **Plain icon:** the current icon, unchanged.
- **On icon:** the same glyph inside a rounded square outline, the way the native toolbar marks the
  chosen tool ([`2026-11-tap-gestures.md`](2026-11-tap-gestures.md)). Draw it into the PNG,
  because the host draws no outline or color. There is no «off» label.
- **Switch:** `unregisterButton(id)`, then `registerButton(1, ['NOTE'], {id, name, icon})`, each time
  the mode changes. Expect the open list to jump to its top [measured]. The floating toolbar shortcut
  is removed and added again with it [measured, round 1].
