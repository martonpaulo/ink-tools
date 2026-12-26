# Why the first Real-Time Text word came back with no text

Status: research for [#610](https://github.com/martonpaulo/ink-tools/issues/610), 2026-11-29. One
agent-driven device round on the owner's Manta (firmware `Chauvet.E103.2610191001.2559_release`),
with Smart Pen as installed from `main` `d4e1180f`. Real-Time Text was on, and each three-word line
was a pen tape played through Smart Pen's own pen listeners (`inkctl ink replay`). A throwaway Ink
Tools Probe build (`main` `a123db04`, never landed) called `recognizeElements` on the owner's own
strokes from card A27 (a copy of `Timing 2026-11-26.note`).

Marks, as in [`../supernote.md`](../supernote.md): **[measured]** on the tablet; **[inference]**
reasoned, not run.

## Answer in short

- **The first call is not the cause.** In four replayed runs of a three-word line, the first word was
  always recognized and converted: right after Real-Time Text was switched on (after a plugin host
  restart), on the same page again, after a page change, and with a pen dot before the line
  [measured].
- **`recognizeElements` answers `null` when the strokes it gets do not read as text.** On the owner's
  A27 strokes, the single stroke of the «l» of «azul» and one stroke of the «d» of «grande» each
  answered `null` in about 360 ms. Readable strokes answered in 550-600 ms [measured]. Earlier, on
  the Puzzles probe page, single glyphs such as 8, O, U, V and X answered `null` in about 255 ms
  (the owner's card A27 page, 2026-11-26) [measured].
- **In A27 the `null` came from a separate small stroke group, not from «casa».** The saved A27
  note holds «casa» as a converted text box. It also holds two conversions of four strokes each, as
  the log says. So the run had one more stroke group than words, and that group answered `null`. A
  stray mark or a dot read as its own word fits the timing and the answer [inference from the saved
  note and the log]. The owner saw «casa» still as ink because the page was not drawn again: each
  conversion logged `reload: not run: pen down` (see
  [`2026-11-page-redraw.md`](2026-11-page-redraw.md), [#612](https://github.com/martonpaulo/ink-tools/issues/612))
  [measured in A27].

## What to change

- Do not retry or delay the first call: it worked in every run.
- When a stroke group of one or two short strokes answers `null`, add its strokes to the next word
  instead of keeping them as ink. [#633](https://github.com/martonpaulo/ink-tools/issues/633) carries this.
- Redraw the page once the pen has been idle, so that the person sees each conversion as it happens
  ([#612](https://github.com/martonpaulo/ink-tools/issues/612)).

## Runs

The tapes are made by the lane's `make3.py` (three word samples from round 8, 120 ms between
strokes, 900 ms between words, on one line).

| Run | Condition | First word | Log line of the first word |
| --- | --- | --- | --- |
| 1 | right after Real-Time Text on (the plugin host had restarted) | converted | `text: converted 4 characters from 6 strokes`, `reload: not run: pen down` |
| 2 | the same page again | converted | `text: converted 4 characters from 4 strokes`, `reload: not run: pen down` |
| 3 | after a page change (new page 2) | converted | `text: converted 4 characters from 6 strokes`; the two `kept: 1 of 1 strokes … not in the page read` lines before it belong to the previous page's last word |
| 4 | a 12 px pen dot before the line | the dot converted as one character; the words converted | `text: converted 1 characters from 1 strokes`, then `converted 4 characters from 6 strokes` |

The last word of a line converts only at the next pen event, so each run's third word converted
when the next run started [measured].

## Found on the way

In runs 2 and 4, a reload that started between two words split the next word into one-letter
conversions, or into strokes `kept: … not in the page read` [measured]. The reload runs once the pen
is up, but the next word starts while it still runs (513-776 ms). [#631](https://github.com/martonpaulo/ink-tools/issues/631) (`0feedb04`) fixes it: the reload
now waits until no word is open.

## Not run

- The owner's real pen. A replayed tape goes through the same listeners, but its strokes reach the
  page before the pen-up event. A real pen's strokes may not be on the page yet when the first call
  runs [inference]. One owner line, «casa azul grande» written fast with Real-Time Text on, would
  confirm it.
