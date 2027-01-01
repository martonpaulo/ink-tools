# The native controls: what is measured, and the one tablet round left

Status: current. Research of 2026-12-26 for [#272](https://github.com/martonpaulo/ink-tools/issues/272). It reads
only what the repository already measured and names each value still missing. No tablet was used. The numbers
themselves stay in [`packages/ui-kit/native-catalog.md`](../../packages/ui-kit/native-catalog.md) and
`packages/ui-kit/src/tokens.json`; this note does not repeat them.

## Sources

| Source | Version | Read on |
| :--- | :--- | :--- |
| [`native-catalog.md`](../../packages/ui-kit/native-catalog.md) and `tokens.json` | `main` at `ecbb141a` | 2026-12-26 |
| [`2026-12-supernote-native-ui.md`](2026-12-supernote-native-ui.md), one pass over the Manta | 2026-12-03 | 2026-12-26 |
| [#272](https://github.com/martonpaulo/ink-tools/issues/272)'s body and comments, the rounds of 2026-11-25, 2026-11-26 and 2026-11-29 | 2026-12-09, the last comment | 2026-12-26 |
| `packages/ui-kit/src/` (`ProgressBar.tsx`, `ToolPopup.tsx`, `toast.ts`) | `main` at `ecbb141a` | 2026-12-26 |

## Each control the issue names

| Control | State | Where |
| :--- | :--- | :--- |
| Title bar: ×, ‹, centered title, pane title | measured | catalog › Title bar |
| Navigation list | measured | catalog › Navigation list |
| List row, value row | measured | catalog › List row |
| ›, switch with its word, radio | measured | catalog › Chevron, Switch, Radio button |
| ⊖ remove, trash, cloud download | measured | catalog › Icons |
| Download arrow (Add Language) | bounds only, «52 to 60 px» for every icon | the round, step 3 |
| ✓ on a row's leading side | not measured | the round, step 2 |
| Signal and lock icons (Wi-Fi) | not measured | the round, step 2 |
| Section caption | measured; its gray is the owner's choice ([#275](https://github.com/martonpaulo/ink-tools/issues/275), [#416](https://github.com/martonpaulo/ink-tools/issues/416)) | catalog › Section caption |
| Small filled button | measured | catalog › Small filled button |
| Search field | «an underline only, no box»; no size | the round, step 3 |
| Pager | the vendor library's sizes; the current page is bold, and the line under the number shows only where a tap opens a page jump | catalog › How the native widgets draw |
| `showRattaDialog` | measured as the confirm dialog | catalog › Component table |
| `showErrorTipDialog` | not measured | nothing to measure: the host draws it, and Ink Tools never draws it again |
| Settings › My Account, Drive, Battery, System, User Manual | not named by the catalog's Method or its table | the round, step 1 |

## Where two readings disagree

The round of 2026-11-26 and the pass of 2026-12-03 read some of the same surfaces.

| Value | 2026-11-26 (catalog) | 2026-12-03 (pass) | Read |
| :--- | :--- | :--- | :--- |
| Rename dialog, its border | 1 px | 2 px | again, in step 4 |
| Rename dialog, its corners | «small» | about 8 px | again, in step 4 |
| Rename dialog, its title band and rule | about 177 px, a 1 px line | 180 px, a 2 px rule | again, in step 4 |
| Rename dialog, its buttons | 231 x 85 px, outlined | 231 x 86 px, a 2 px border, about 4 px corners | again, in step 4 |
| Lasso toolbar, its border | 1 px | 2 px | again, in step 4 |
| A Settings row | 162 px and a 2 px line | 164 px | the same: 164 px is the pitch, line included |
| The navigation list's dotted line | 2 px: 1 px ink between two half-gray lines | 1 px | the same: the half-gray pixels are the line's soft edge **[inference]** |

The tool popup, read pixel by pixel on 2026-12-10, has the 2 px border of the second pass. A 1 px reading may come
from a threshold, as the switch knob's first reading did (catalog › Switch) **[inference]**.

## The round

One round on the Manta, with no pen step, about 25 minutes of agent time. Each screen gets
`adb exec-out screencap -p` and `inkctl snapshot --all` into the round's scratch folder. No capture enters the
repository. Every screen is closed after.

1. Settings › My Account, Drive, Battery, System and User Manual: open Settings
   (`adb shell am start -n com.ratta.settings/.SettingsActivity`) and tap each item of the left list by its bounds.
   Classify every element into the catalog's Component table. My Account shows the owner's email: never commit it.
2. Settings › Wi-Fi: the signal and lock icons and the ✓ on a row's leading side, if the joined network shows it
   **[inference]**. Read the size and the stroke. The network names stay out of the repository.
3. Settings › Handwriting Recognition Language › Add Language: the search field (its height, the stroke of its
   underline, the magnifier's size, the placeholder's gray) and the download arrow.
4. A synthetic note in `Note/Tests`: open its menu › Rename, read the dialog's border, corners, title band and
   buttons by a pixel column and a pixel row, then Cancel. Make a lasso through Ink Tools Probe's command route,
   read the lasso toolbar's border the same way, then press More and read its list. In the same note, read the
   color of the sidebar's short divider (`separator_line`, 62 x 1 px).
5. If a cloud sync shows a progress bar in the top panel during the round, read its height, stroke and corners;
   `ProgressBar` uses the switch track's numbers until then. If none shows, the bar keeps the vendor library's
   numbers.
6. Ink Tools Probe's screen after one command: its output is a code block. Name the face that the tablet draws for
   `monospace` from the glyphs (catalog › Code block).

## Outcomes

- The catalog's «Not measured yet» named only two items. Fixed here: it now lists every value above and links this
  round.
- The catalog's short centered divider said «not measured» while its Component table gives 62 x 1 px. Fixed here.
- The catalog said that Ink Tools has no progress bar. Fixed here: `ProgressBar`
  ([#675](https://github.com/martonpaulo/ink-tools/issues/675)) is one.
- The issue's Task «Add their tokens» for the rename dialog, note menu, eraser menu, lasso toolbar, toast and keyboard
  is stale. Nothing to adopt: the eraser menu's numbers are already the tool popup's tokens
  ([#777](https://github.com/martonpaulo/ink-tools/issues/777)); the host draws the toast
  ([#775](https://github.com/martonpaulo/ink-tools/issues/775)) and the keyboard; no Ink Tools component draws the
  rename dialog, the note menu, the lasso toolbar or the Home screen. `tokens.json` holds the values a control uses,
  so each token lands with the component that uses it ([#287](https://github.com/martonpaulo/ink-tools/issues/287)).
  The catalog's Rename dialog no longer says that its tokens are the next Task. Fixed here.
- The issue's «pager: the current page underlined» is stale. Nothing to adopt: the catalog reads it bold, with the
  line only under a number that opens a page jump.
- `showErrorTipDialog`: nothing to adopt: the host draws it.
- The round ran on 2026-12-30 on the Manta, steps 1 to 5: every value is now in the catalog, and the
  rename dialog and the lasso toolbar read 2 px. Nothing to adopt in `tokens.json`: no Ink Tools component
  draws these surfaces yet, and the native small button's width follows the screen. Step 6 was
  read on 2027-01-01: the tablet's `fonts.xml` names Droid Sans Mono for `monospace`.
