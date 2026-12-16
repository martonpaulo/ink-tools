# Ink Pages: window, screens and words

Type: reference

The approved design of Ink Pages (owner, 2026-12-15, [#48](https://github.com/martonpaulo/ink-tools/issues/48)).
The study behind it (people, tasks, six structures, the critique and its ratings) is a comment on that issue.

## Structure

- **Library**: the first window when there is no last note. Folders of the tablet and of the Mac, each note's first page, search, order, and a filter by date, keyword or star ([#333](https://github.com/martonpaulo/ink-tools/issues/333)).
- **Note window**: no modes. Selecting, moving, copying and deleting always work. One Insert button adds things ([#919](https://github.com/martonpaulo/ink-tools/issues/919)). A bar for the pen and the eraser shows only while drawing ([#514](https://github.com/martonpaulo/ink-tools/issues/514)).
- **One inspector** with two tabs, Style and Info. With nothing selected, Style sets the next item ([#915](https://github.com/martonpaulo/ink-tools/issues/915)).
- **One status line** at the bottom, outside the toolbar, because a toolbar item can overflow. A click opens the recent events ([#448](https://github.com/martonpaulo/ink-tools/issues/448)).

Preview is the reference for the note window, Photos and Notes for the library, Pages and Time Machine for history.

## Words of the states

| Place | Words |
| :--- | :--- |
| Subtitle | «On Tablet · Page 3 of 12», «On Tablet · Read-Only», «Not on Tablet · Read-Only», «On This Mac · Read-Only»; the page number follows the place |
| Status line | «Synced», «Sending 2 Edits», «3 Edits Waiting», «Cannot Sync» |
| Closing with work not sent | «3 edits have not reached the tablet»: Cancel (default), Save a Copy…, Discard 3 Edits. An edit whose answer was lost «is not known to have reached the tablet» ([#886](https://github.com/martonpaulo/ink-tools/issues/886)) |
| A read-only note | «This note is read-only. It is a file on this Mac. To edit it, open it from the tablet.» |
| No way to connect yet | «This beta cannot connect to a tablet on this Mac yet. You can open a .note file that is already here.» |

A failure says what happened, what is safe and one action. The tablet's raw words go only to Copy Report.

## Rules

- Escape leaves a mode and never sends ([#898](https://github.com/martonpaulo/ink-tools/issues/898)).
- Undo and Redo show the page they changed and say it aloud: «Insert Text Box undone. Page 2.» When the tablet's note changed since the edit and the edit has no exact inverse, both copies stay and the bar says so ([#889](https://github.com/martonpaulo/ink-tools/issues/889)).
- Closing a window asks on that window; quitting, logging out or shutting down asks once for every note together. An open text box and a picture not inserted yet count as edits. A copy that leaves something out closes nothing. The question goes away by itself once every edit arrived; after a refusal the window stays, with the reason ([#886](https://github.com/martonpaulo/ink-tools/issues/886)).
- In the Contact Sheet one click selects and two open ([#920](https://github.com/martonpaulo/ink-tools/issues/920)).
- A restored page, and a page taken from a conflict, is a new page after the current one. Replacing the whole note is a separate button that asks first ([#619](https://github.com/martonpaulo/ink-tools/issues/619), [#909](https://github.com/martonpaulo/ink-tools/issues/909)).
- Settings shows the connection in use, where edits are saved and the disk space. Technical rows are behind «Details…» ([#921](https://github.com/martonpaulo/ink-tools/issues/921)).
- Handwriting is one stop per written line for the keyboard and assistive tools, not one per stroke ([#916](https://github.com/martonpaulo/ink-tools/issues/916)).
- At 640 points the page list closes first, then items leave the toolbar in a stated order.

## Dates

MacDatePicker is the control wherever a date is chosen:

| Place | Form |
| :--- | :--- |
| Library filter | Any Time, Today, Last 7 Days, Last 30 Days, then a range of days |
| Page history | a month that enables only the days with versions, beside the list of times |
| Send to Calendar | a compact field, date and time, in steps of five minutes |
| Send to To-Do | a compact, optional due date, empty at first |

Created, modified and backup times stay text. «Keep for 30 days» is a number with a stepper. Insert › Date and Time inserts the present time.
