# Ink Pages: window, screens and words

Type: reference

The approved design of Ink Pages (owner, 2026-12-15, [#48](https://github.com/martonpaulo/ink-tools/issues/48)).
The study behind it (people, tasks, six structures, the critique and its ratings) is a comment on that issue.
It was drawn for the macOS app, which is retired ([#966](https://github.com/martonpaulo/ink-tools/issues/966), owner, 2026-12-23). [The extension page](#the-extension-page) is
what exists now; the other sections are what the extension grows towards, where a browser can do it.

## Contents

- [Structure](#structure)
- [Words of the states](#words-of-the-states)
- [Rules](#rules)
- [The extension page](#the-extension-page)
- [Dates](#dates)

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
- Closing a window asks on that window; quitting, logging out or shutting down asks once for every note together. An open text box and an image not inserted yet count as edits. A copy that leaves something out closes nothing. The question goes away by itself once every edit arrived; after a refusal the window stays, with the reason ([#886](https://github.com/martonpaulo/ink-tools/issues/886)).
- In the Contact Sheet one click selects and two open ([#920](https://github.com/martonpaulo/ink-tools/issues/920)).
- A restored page, and a page taken from a conflict, is a new page after the current one. Replacing the whole note is a separate button that asks first ([#619](https://github.com/martonpaulo/ink-tools/issues/619), [#909](https://github.com/martonpaulo/ink-tools/issues/909)).
- Settings shows the connection in use, where edits are saved and the disk space. Technical rows are behind «Details…» ([#921](https://github.com/martonpaulo/ink-tools/issues/921)).
- Handwriting is one stop per written line for the keyboard and assistive tools, not one per stroke ([#916](https://github.com/martonpaulo/ink-tools/issues/916)).
- At 640 points the page list closes first, then items leave the toolbar in a stated order.

## The extension page

The screen of the browser extension ([#970](https://github.com/martonpaulo/ink-tools/issues/970)), for macOS and Linux. It opens one note, shows it and finds words in it, and keeps a copy of each note it opened ([#971](https://github.com/martonpaulo/ink-tools/issues/971)).

**What it should feel like**: a sheet of paper on a desk, with few controls around it. The person came to read their own handwriting.
Preview is the reference for the reading view: a page list, a zoom, Find on the right, and one line under the name that says where you are.

| Choice | Taken | Refused, with the reason |
| :--- | :--- | :--- |
| Where it opens | a tab of its own, from the toolbar button | the popup closes at a click outside; the side panel is too narrow for a page |
| How many notes | one per tab | a list of notes inside the page would repeat the browser's tabs |
| Results of Find | the page list becomes the list of results | a third column leaves too little paper at 768 pixels |
| Pages | one column that scrolls | one page at a time hides where a result sits in the note |
| Dark appearance | the desk and the controls turn dark, the paper stays white | dark paper changes the greys that the tablet shows |

### Layout

- **Start**: the icon, «Open a note», one sentence and one button, in the middle. The whole window takes a dropped file, with a dashed line around it.
- **Library**, under Start once a note was kept or a connection is on ([#971](https://github.com/martonpaulo/ink-tools/issues/971), [#333](https://github.com/martonpaulo/ink-tools/issues/333)): one filter bar, then one list for each place, On This Computer first, then each connection, such as On the Tablet. Ink Pages never guesses that two copies in two places are one note. A row of a kept note has the picture of its first page, its name, its size, when it was opened and its edits waiting, a Star button and the × that removes it; a click opens it. Under the lists: the counts and the space Brave counts, that removing the extension removes them, and Save Backups….
- **Filters**: Filter by Name, Starred, and the date the note was last opened: Any Time, Today, Last 7 Days, Last 30 Days or Range of Days, whose two days show only while it is chosen. They apply to every list, and each list says how many notes it keeps.
- **Reading**, from left to right: the page list button, the name over «Page 3 of 12 · Read-Only · On This Computer», the zoom, Open Note…, Check Note, Find in Note with its count and two arrows. The page number comes first, so that a narrow window keeps it.
- **At most 60 rem wide**: the bar takes a second row. **At most 40 rem**: a third one, for Find; the list closes, takes the whole width when it opens, and closes again when a page is chosen.
- **Zoom**: Fit Width first, Fit Page, and steps from 25% to 400%. The place in the page stays when the size changes. At the last step the button stays in reach and its title says why it does nothing.

### States

| State | What the page shows |
| :--- | :--- |
| No note | Start, above |
| Opening | nothing for 300 ms, then «Opening <name>…» |
| A note | the pages; only those near the window are drawn |
| No recognized words | the caption «Page 2 · No recognized words»; Find says «No recognized words» for a whole note |
| No result | «No results», and the pages that have no words to look in |
| A page that cannot be read | «This page is damaged and cannot be shown.» in its place; the other pages stay |
| A page that needs text drawing ([#911](https://github.com/martonpaulo/ink-tools/issues/911)) | a sentence in its place, never a page with the text left out |
| A template the reader does not draw | the page, with «Template not shown» in its caption |
| A note the reader cannot write back exactly ([#891](https://github.com/martonpaulo/ink-tools/issues/891)) | the note opens; the bar names the page and the part, and says that Ink Pages never writes the note and that it can still be read and searched |
| Check Note | the bar says «Check Note: no problem found.», or names the page and the part |
| A damaged, unknown or too large file | one sentence, and the note that was open stays open |
| Two or more files dropped | «Drop one note at a time.» |
| Kept notes | the list under Start, with the space; Save Backups… is dimmed, with its reason in its title, while there is no backup |
| A picture not made yet | the row shows a white page at once; the picture comes when the row is near the view, made beside the page and kept by the note's version ([#333](https://github.com/martonpaulo/ink-tools/issues/333)) |
| A picture that cannot be made | the white page stays, its title says «No picture of the first page» |
| Filtered | each list says «3 of 40 notes.», or «None of 40 notes match the filters.» |
| A place that gave no stars or dates | its list says that the place has not given them yet, so the filters show none of its notes |
| A place that is off | «The tablet is not paired, so its notes are not listed.»; the other lists stay |
| A place out of reach | «The tablet cannot be reached now. The other lists still work.» |
| A place with no list yet | «The tablet does not give its list of notes yet. The other lists still work.» until [#493](https://github.com/martonpaulo/ink-tools/issues/493) |
| Saving backups | the button reads «Saving Backups…» until the ZIP is downloaded |
| Removing a kept note | a dialog: «Remove “<name>” from Ink Pages?», what leaves and that the file stays; Cancel is the default, Escape cancels |
| A kept note with edits waiting | it is not removed, and one sentence says so |
| A copy not kept, Brave's space full | the note opens; one sentence over it says that no copy was kept |
| Offline, signed out | they do not apply yet: no screen pairs a tablet ([#972](https://github.com/martonpaulo/ink-tools/issues/972)) |

### Keyboard and screen reader

- Tab goes through the bar, then the list (one stop), then the pages. Arrows, Home and End move in the list and show the page.
- Command or Control with F goes to Find, with O opens a file. Enter goes to the next result, Shift-Enter to the one before, Escape clears.
- Each page is a section with a heading. Its picture is named «Page 3», and its recognized lines follow as text that only a screen reader meets.
- A result is spoken with its page and its line. The current result has an outline as well as a colour.

## Dates

MacDatePicker is the control wherever a date is chosen:

| Place | Form |
| :--- | :--- |
| Library filter | Any Time, Today, Last 7 Days, Last 30 Days, then a range of days |
| Page history | a month that enables only the days with versions, beside the list of times |
| Send to Calendar | a compact field, date and time, in steps of five minutes |
| Send to To-Do | a compact, optional due date, empty at first |

Created, modified and backup times stay text. «Keep for 30 days» is a number with a stepper. Insert › Date and Time inserts the present time.
