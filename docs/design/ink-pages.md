# Ink Pages: window, screens and words

Type: reference

The approved design of Ink Pages (owner, 2026-12-15, [#48](https://github.com/martonpaulo/ink-tools/issues/48)).
The study behind it (people, tasks, six structures, the critique and its ratings) is a comment on that issue.
[The extension page](#the-extension-page) is what the browser extension has now. The design was first drawn for the macOS app,
which is retired ([#966](https://github.com/martonpaulo/ink-tools/issues/966), owner, 2026-12-23): [that part](#the-macos-apps-design-history) is history,
and [#965](https://github.com/martonpaulo/ink-tools/issues/965) plans which of it the extension takes, where a browser can do it.

## Contents

- [The extension page](#the-extension-page)
- [The macOS app's design (history)](#the-macos-apps-design-history)

## The extension page

The screen of the browser extension ([#970](https://github.com/martonpaulo/ink-tools/issues/970)), for Brave on macOS and Linux. It opens one note per tab, shows it, finds words in it and keeps a copy of each note it opened ([#971](https://github.com/martonpaulo/ink-tools/issues/971)); once the person turns editing on, it edits the note and sends each edit to the connection the note came from ([#927](https://github.com/martonpaulo/ink-tools/issues/927)).

**What it should feel like**: a sheet of paper on a desk, with few controls around it. The person came to read their own handwriting.
Preview is the reference for the reading view: a page list, a zoom, Find on the right, and one line under the name that says where you are.

| Choice | Taken | Refused, with the reason |
| :--- | :--- | :--- |
| Where it opens | a tab of its own, from the toolbar button | the popup closes at a click outside; the side panel is too narrow for a page |
| How many notes | one per tab | a list of notes inside the page would repeat the browser's tabs |
| Results of Find | the page list becomes the list of results | a third column leaves too little paper at 768 pixels |
| Pages | one column that scrolls | one page at a time hides where a result sits in the note |
| Dark appearance | the desk and the controls turn dark, the paper stays white | dark paper changes the grays that the tablet shows |

### Layout

- **Start**: the icon, «Open a note», one sentence and one button, in the middle. The whole window takes a dropped file, with a dashed line around it.
- **Library**, under Start once a note was kept or a connection is on ([#971](https://github.com/martonpaulo/ink-tools/issues/971), [#333](https://github.com/martonpaulo/ink-tools/issues/333)): one filter bar, then one list for each place, On This Computer first, then each connection, such as On the Tablet. The tablet's list ([#493](https://github.com/martonpaulo/ink-tools/issues/493)) has one row for each note of its Note folder, a click opens it, and its line then reads «On the Tablet». Ink Pages never guesses that two copies in two places are one note. A row of a kept note has the picture of its first page, its name, its size, when it was opened and its edits waiting, a Star button and the × that removes it; a click opens it. Search All Notes, over the filter bar ([#519](https://github.com/martonpaulo/ink-tools/issues/519)), finds with Find's rule in every kept note: while it holds text, the lists give way to one list of the lines found, each with its note and page, newest opened note first; a click opens the note at that line with Find holding the search. Under it, the notes it could not search are named: those with no recognized words, those whose words could not be read, and the notes a connection lists that are not on this computer, «at least» when its list holds only the first notes; a connection whose list failed says so. The results are one Tab stop, the arrows moving in them, as Find's. A kept note's row also has Send to a connection that lists its notes and saves whole notes, such as the tablet ([#504](https://github.com/martonpaulo/ink-tools/issues/504)): a dialog asks for one of the folders its list holds (an empty folder, or one past the first notes listed, is not offered) and sends a copy there, the message bar saying «Sending…» until it ends; a second send of that note waits for it. A note of that name with other contents is never replaced without asking: the dialog then offers Keep Both, which sends it as «Name 2.note» (the next free number when that one is taken too), and Replace, offered only when Ink Pages could read the note there; the same note there is not sent again, and a send that stops leaves nothing there. Under the lists: the counts and the space Brave counts, that removing the extension removes them, and Save Backups….
- **Filters**: Filter by Name, Starred, and the date the note was last opened: Any Time, Today, Last 7 Days, Last 30 Days or Range of Days, whose two days show only while it is chosen. They apply to every list, and each list says how many notes it keeps.
- **Reading**, from left to right: the page list button, the name over «Page 3 of 12 · On This Computer», Undo and Redo ([#314](https://github.com/martonpaulo/ink-tools/issues/314)), the zoom, the view, Open Note…, Check Note, Download a Copy, Edit, Insert, Find in Note with its count and two arrows. The page number comes first, so that a narrow window keeps it: when the whole line does not fit beside the bar, and always at most 40 rem wide, the note's place leaves the line and the page number stays ([#919](https://github.com/martonpaulo/ink-tools/issues/919)). «Read-Only» shows only on a note Ink Pages cannot edit: one it never writes, or one whose connection is gone. A note of this computer is edited, and its edits leave only as Download a Copy ([#683](https://github.com/martonpaulo/ink-tools/issues/683)).
- **Selection** ([#898](https://github.com/martonpaulo/ink-tools/issues/898)): a click selects the element under it, Shift adds or takes out, a click on empty paper clears. Each element selected has a thin blue box, and two or more a dashed frame around them all, on the paper, so nothing else moves. A drag moves the selection: its ink lifts and follows the pointer, the page's template shows where it was, and one edit is made when the drag ends. Shift during a drag, held from the press on what is selected or pressed on the way, keeps the move across or down only, whichever is larger ([#1012](https://github.com/martonpaulo/ink-tools/issues/1012)). Escape during a drag puts it back and sends nothing; Escape after it clears the selection. A drag from empty paper draws a selection rectangle, a thin blue line over a faint blue wash, as Figma's marquee; when it ends, every element of that page it touches is selected, with Shift added to the selection, and Escape during it keeps the selection as it was ([#1010](https://github.com/martonpaulo/ink-tools/issues/1010)). Eight small square handles, white with the blue edge, sit on the corners and the middle of each side of the selection's frame; a drag on one resizes the selection, its opposite side staying, and Shift on a corner keeps the proportions. Its ink follows at the new size, one edit is made when the drag ends, and one Undo brings the earlier size back. A press inside the frame still moves the selection, however small it is, and a handle on the paper's edge takes a press only where it shows. Escape during it sends nothing, and a screen reader hears «1 element resized on page 1.». A selection with a picture is not resized yet, so it shows no handle ([#1011](https://github.com/martonpaulo/ink-tools/issues/1011)).
- **Edit menu**: the bar's Edit and a right click on a page open one menu with the same commands, Cut, Copy, Delete, Move Left, Right, Up and Down, Make Larger, Make Smaller, Select All and Deselect, each with its keys. A command that cannot run is dimmed; Make Larger and Make Smaller, dimmed for a selection with a picture, say why once, under Make Smaller. Insert has its own button; Undo and Redo are in the bar.
- **Insert** ([#919](https://github.com/martonpaulo/ink-tools/issues/919), [#264](https://github.com/martonpaulo/ink-tools/issues/264)): the bar's Insert opens the list of what can be inserted, with the same keys as the Edit menu. It holds Picture… alone; typed text joins when the browser can write it ([#976](https://github.com/martonpaulo/ink-tools/issues/976)), and nothing says «not available yet». Picture… opens the system's dialog for a picture. A picture also comes in dropped on a page, where it lands under the pointer, and pasted with Control or Command with V ([#881](https://github.com/martonpaulo/ink-tools/issues/881)). A pick and a paste land in the middle of what is seen of the page that fills more of the view. The picture keeps clear of the page bar and of the toolbar's band on either side, starts at most half the page's width, is shown in the Manta's 16 grays, and is made smaller until it fits one edit; the bar then says its new size. It is drawn at once, selected and in view, and Undo takes it back. A command acts on the page of the selection, else on the page pointed at, else on the page in view. Cut, Copy and Delete are dimmed while nothing is selected.
- **Delete and Cut** ([#883](https://github.com/martonpaulo/ink-tools/issues/883)): Delete, Backspace and the menu's Delete remove the selection as one edit; Cut, Control or Command with X and the menu's Cut put a picture of the selected ink on the clipboard first, and remove nothing when the clipboard refuses, with one sentence in the bar. The keys do nothing while the person types in a field or picks in a list, a menu or a dialog. A removal that the shared writer does not make yet (a picture, a text box, a shape) is refused in the bar before anything is copied or sent. One Undo brings back every element of the removal, in the same place and order; a screen reader hears «2 elements removed from page 1. Undo brings them back.»
- **Copy and Paste of ink** ([#327](https://github.com/martonpaulo/ink-tools/issues/327)): Copy, Control or Command with C and the menu's Copy put the selection on the clipboard as Cut does, with its recognized words as text for another app, and remove nothing; a screen reader hears «2 elements of page 1 copied.», and a copy of shapes alone says in the bar that it is only a picture for other apps. Control or Command with V pastes what Ink Pages cut or copied, in this note or another, as one edit: the ink, pictures and text boxes keep their size and their places to each other, land in the middle of what is seen of the page that fills more of the view, moved only as far as the page's safe area needs, and are selected and in view; a text box keeps its text and its font size. A screen reader hears «2 elements pasted on page 1. Undo takes them back.» A shape is left out and named in the bar; a copy larger than the safe area is refused with one sentence, and nothing changes.
- **Move with the arrow keys** ([#996](https://github.com/martonpaulo/ink-tools/issues/996)): with a selection, each arrow key moves it by the core's step (`ElementMove.nudge`, one point of the view), and Shift with an arrow by ten times that; the menu's Move Left, Right, Up and Down move it by one step. Presses in a row show the selection moving and become one edit 650 ms after the last one; Escape before that sends nothing. With nothing selected, or in a field, a list, a menu or a dialog, the arrows keep what they do.
- **Resize with the keyboard** ([#1018](https://github.com/martonpaulo/ink-tools/issues/1018)): with a selection, Shift and Alt (Option and Shift on a Mac) with Up or Right make it one step larger, with Down or Left one step smaller, as a slider's arrows do; the menu's Make Larger and Make Smaller do the same. A step is the core's arrow step on the longer side, the other in proportion, the top-left corner staying (`ElementTransform.stepped`); it stops at the page's edge and at the smallest side. Presses in a row show the new size and become one edit 650 ms after the last one, which one Undo takes back; Escape before that sends nothing, and a screen reader hears «1 element resized on page 1.». A selection with a picture is not resized yet and says so. In a field, a list, a menu or a dialog, these keys keep what they do.
- **At most 60 rem wide**: the bar takes a second row. **At most 40 rem**: a third one, for Find, and in the narrowest window one more for the buttons that do not fit; the list closes, takes the whole width when it opens, and closes again when a page is chosen.
- **Settings**, from the Settings button under Start or Control or Command with comma ([#921](https://github.com/martonpaulo/ink-tools/issues/921)): one short column. Connections: one row for each connection of `destinations.js`, with its name, «On», «Off» or what it needs («Not paired»), its account («Paired with the tablet at 192.168.1.20»), the edits that wait for it, and its switch and Forget Tablet…, or Pair…. Space on This Computer: the bytes of the notes and of the backups, and the way to free them. Details, closed: the counts, what Brave counts and allows, and each connection's address, port and pairing date. A new connection is one more row, with no other change.
- **Pair with the Tablet**: a dialog with one field for each step, the tablet's address and then the code it shows; a refusal is one sentence under the field, and the dialog stays.
- **Sign In to Supernote Cloud** ([#363](https://github.com/martonpaulo/ink-tools/issues/363)), from Sign In… in its row: Brave first asks for the cloud's sites; then the same dialog, with the email and the password, and the code from the email only when the service asks for it. A refusal is one sentence under the fields, the password field is empty again, and the dialog stays. Signed in, the row says «Signed in as reader@example.com», with its switch and Sign Out…. The list On Supernote Cloud shows the notes of the cloud's Note folder and its folders; a note opened from it is read-only, «Ink Pages cannot save to Supernote Cloud yet, so this note opens for reading only. To edit it, open it from the tablet.»
- **Status line** ([#448](https://github.com/martonpaulo/ink-tools/issues/448)): under the pages, one line of one height; on a note that has edits or sends, one button with a shape and a word: Synced (a tick in a circle), «Sending 2 Edits» (an arrow up), «3 Edits Waiting» (a clock) or Cannot Sync (a triangle). A screen reader hears the state when it changes. The button opens Recent Sends: the sentence and action of a Cannot Sync, then the edits not sent yet, each with Discard, and the last 10 sends, newest first, each with its place and time ([#838](https://github.com/martonpaulo/ink-tools/issues/838)): Discard says on its own row «Removed before it left» or, for an edit already there, «Already on the tablet» with Undo when Undo takes that edit; the rows leave when the list closes; Escape or a click outside closes it. A note only on this computer has no sends: once it has an edit, its line says «Not Downloaded» (the clock) until a downloaded copy holds every edit, then «Downloaded» (the tick), also after Brave restarts; its library row says «2 edits not downloaded» or «2 edits downloaded» ([#683](https://github.com/martonpaulo/ink-tools/issues/683)).
- **Nothing moves the page** ([#826](https://github.com/martonpaulo/ink-tools/issues/826)): the message bar comes under the pages, above the status line, so the view gives it room at its foot and the line at its top stays; the status line keeps its height with no state; the list, Find and the small pages drawn leave the line under the eye and the chosen row where they were, within one pixel. `layout.test.mjs` measures each at three widths, and `drawn.test.mjs` the list while an edit draws a page again.
- **The list's width** ([#826](https://github.com/martonpaulo/ink-tools/issues/826), owner, 2026-12-29): a drag on the list's edge, or its Left and Right Arrow keys by 1 rem, Home and End, sets it from 10 rem to 30 rem and never past half of the panes; it starts at 14 rem, the kept width comes back when the page opens again, and the line under the eye stays. The edge is a window splitter (`role="separator"`, Page List Width, its value also a percent of the panes) that takes presses over 24 pixels beside the list, which the pages leave free; its line shows on a hover, a drag and a focus; a window of 40 rem or less shows the list alone, with no edge.
- **Zoom**: Fit Width first, Fit Page, and steps from 25% to 400%. The place in the page stays when the size changes. At the last step the button stays in reach and its title says why it does nothing.
- **View** ([#937](https://github.com/martonpaulo/ink-tools/issues/937)): a menu beside the zoom, Continuous first, Single Page and Two Pages; the last choice is kept. Single Page shows one page and Two Pages two side by side, as a book opened at pages 1 and 2, each fitted to half the width. A window at most 60 rem wide shows one page in Two Pages and keeps the choice. Changing the view keeps the page. The line's page number is the page chosen, a Heading's or a Find result's, and after a turn the first page shown; a turn is also read out. A page chosen in the list, a Heading and a Find result turn to their page. The wheel or a trackpad turns past the top or the end of the spread, one spread for each flick.

### States

| State | What the page shows |
| :--- | :--- |
| No note | Start, above |
| Opening | nothing for 300 ms, then «Opening <name>…» |
| A note | the pages; only those near the window are drawn |
| No recognized words | the caption «Page 2 · No recognized words»; Find says «No recognized words» for a whole note |
| No result | «No results», and the pages that have no words to look in |
| A page that cannot be read | «This page is damaged and cannot be shown.» in its place; the other pages stay |
| A page that needs a drawing the browser lacks ([#976](https://github.com/martonpaulo/ink-tools/issues/976)) | a sentence in its place, never a page with the drawing left out; typed text is not one, as the page's own pixels hold it |
| A template the reader does not draw | the page, with «Template not shown» in its caption |
| A note of a tablet model Ink Pages does not know ([#928](https://github.com/martonpaulo/ink-tools/issues/928)) | the note opens; the bar says «The note was made on a tablet model that Ink Pages does not know, N9, so Ink Pages never writes this note. You can still read it and find words in it.» |
| A note of a tablet model Ink Pages does not know whose pages cannot be read ([#928](https://github.com/martonpaulo/ink-tools/issues/928)) | the note does not open; the bar says «“Name.note” cannot be opened. The note was made on a tablet model that Ink Pages does not know, N9. The file was not changed. Open it on the tablet.», never only that it is damaged |
| A note the reader cannot write back exactly ([#891](https://github.com/martonpaulo/ink-tools/issues/891)) | the note opens; the bar names the page and the part, and says that Ink Pages never writes the note and that it can still be read and searched |
| Check Note | the bar says «Check Note: no problem found.», or names the page and the part, and each page whose elements cannot be read with the place and kind of the record that fails, never a word of the note ([#459](https://github.com/martonpaulo/ink-tools/issues/459)) |
| Download a Copy ([#887](https://github.com/martonpaulo/ink-tools/issues/887)) | the note's file with its edits waiting written in, «<name> copy.note», read back and checked first; nothing is kept and nothing changes |
| A copy without some edits | a dialog: «Download a copy of “<name>” without 2 edits?», one line for each edit with its page, and that they stay waiting; Cancel is the default, Escape cancels, Download Anyway |
| A copy that fails its check | nothing is downloaded; the bar says so in one sentence, and that the note and its edits did not change |
| An edit ([#314](https://github.com/martonpaulo/ink-tools/issues/314)) | drawn on its page at once, before any connection answers, by the same writer as a copy; after the send, the page shows the copy the connection holds |
| An edit the writer does not make yet | the page stays as it is, with «An edit here shows once it is sent» in its caption |
| The Insert list ([#919](https://github.com/martonpaulo/ink-tools/issues/919)) | under Insert: «Picture…»; the focus on it, Escape or Tab closes it and gives the focus back |
| Insert on a note that cannot take an edit | the list stays; «Picture…» is dimmed with the note's reason under it, «This note is read-only. It is a file on this computer. To edit it, open it from the tablet.», or why a note of another model takes no picture; the pages never move. A picture dropped or pasted there says the same in the bar |
| A picture inserted ([#264](https://github.com/martonpaulo/ink-tools/issues/264)) | drawn on its page in the Manta's grays, selected; a screen reader hears «Picture inserted on page 2. Undo takes it back.» |
| A picture made smaller | the bar: «The picture was made smaller to fit the page: it is now 960 × 720 pixels.», or «to fit one edit» |
| A picture not yet sent, moved or deleted | the bar: «The picture you inserted is not sent yet, so it cannot be moved or deleted now. Undo takes it back.» |
| What cannot be pasted ([#881](https://github.com/martonpaulo/ink-tools/issues/881)) | one sentence in the bar, and nothing changes: text until [#976](https://github.com/martonpaulo/ink-tools/issues/976), a cut or copy Ink Pages cannot read, one of only shapes, one larger than the safe area, and an empty clipboard |
| A refused edit | the page as it was before the edit; over the foot of the pages, covering nothing that moves, its sentence ([#897](https://github.com/martonpaulo/ink-tools/issues/897)), Try Again when sending it again can pass, and Close Message, which takes the edit off the list |
| Undo and Redo | two buttons with the edit's name, «Undo Delete», «Redo Move», dimmed with «Nothing to Undo» while there is none; after each, the page they changed is shown and said aloud, «Delete undone. Page 2.» |
| An Undo that cannot be made | one sentence over the foot of the pages: the tablet changed the note since, so both copies stay; nobody knows whether the note has the edit; or the connection cannot take a whole note back yet, with Save Backups… |
| A note written only as a copy ([#923](https://github.com/martonpaulo/ink-tools/issues/923)) | a note of another model than the Manta, the Nomad first: when it opens, the bar says «“<name>” was made on a model Ink Pages is not tested on yet, so it writes the edits only into a copy and never into the note. Choose Download a Copy to get “<name> copy.note”.»; its edits are never sent and wait, with the same sentence on the status line |
| Synced | the status line, only once the connection said it applied the last edit ([#891](https://github.com/martonpaulo/ink-tools/issues/891)) |
| Sending, Waiting | «Sending 2 Edits» while an edit is on its way; «3 Edits Waiting» while the connection is off, away or did not answer |
| Cannot Sync | an edit refused, not known to have arrived, or a session that ended: Recent Sends opens with its sentence and action ([#897](https://github.com/martonpaulo/ink-tools/issues/897)) |
| A damaged, unknown or too large file | one sentence, and the note that was open stays open |
| Two or more files dropped | «Drop one note at a time.» |
| Kept notes | the list under Start, with the space; Save Backups… is dimmed, with its reason in its title, while there is no backup |
| A picture not made yet | the row shows a white page at once; the picture comes when the row is near the view, made beside the page and kept by the note's version ([#333](https://github.com/martonpaulo/ink-tools/issues/333)) |
| A picture that cannot be made | the white page stays, its title says «No picture of the first page» |
| Filtered | each list says «3 of 40 notes.», or «None of 40 notes match the filters.» |
| A place that gave no stars or dates | its list says that the place has not given them yet, so the filters show none of its notes |
| A place that is off | «Not paired, so its notes are not listed. Set it up in Settings.», or «The tablet is turned off, so its notes are not listed. Turn it on in Settings.»; the other lists stay |
| A place out of reach | its list holds one sentence with one action, as the row of a tablet asleep below, and Reload; the other lists stay |
| A place with no list yet | «The tablet does not give its list of notes yet. The other lists still work.» |
| Saving backups | the button reads «Saving Backups…» until the ZIP is downloaded |
| Removing a kept note | a dialog: «Remove “<name>” from Ink Pages?», what leaves and that the file stays; Cancel is the default, Escape cancels |
| A kept note with edits waiting | it is not removed, and one sentence says so |
| The first edit ([#927](https://github.com/martonpaulo/ink-tools/issues/927)) | a dialog: «Turn On Editing?», that editing is a beta, that a backup of the note is kept before each edit, that the backups are in Brave on this computer and that removing Ink Pages deletes them; Save Backups…, Cancel and Turn On Editing, the default. The choice is kept and never asked again; Cancel or Escape keeps no edit, and the note stays open to read |
| A selection ([#898](https://github.com/martonpaulo/ink-tools/issues/898)) | each element's box, and a dashed frame around two or more; a screen reader hears «2 elements selected on page 1.» |
| A selection that moves | its ink follows the pointer over the page's template; the view never scrolls sideways for it |
| A selection resized ([#1011](https://github.com/martonpaulo/ink-tools/issues/1011)) | the handle's resize cursor; the frame and the ink follow the pointer, kept on the page; a picture in it: no handle |
| A selection rectangle ([#1010](https://github.com/martonpaulo/ink-tools/issues/1010)) | a blue hairline over a faint blue wash, from the press to the pointer, kept on its page; it goes when the drag ends |
| A drag on a read-only note | nothing moves; the bar says «This note is read-only, as Ink Pages has no connection to its place. Open its file again from this computer.», or why Ink Pages never writes it |
| The Edit menu | under Edit, or where the right click was; a command that cannot run now is dimmed and stays in reach |
| A copy not kept, Brave's space full | the note opens; one sentence over it says that no copy was kept |
| No tablet paired | Settings: «Not paired» and Pair…; the library says so under On the Tablet, once a note is kept |
| The tablet turned off | Settings: «Off», the pairing kept; the library says so under On the Tablet; its edits wait, «2 edits waiting until it is on» |
| A tablet asleep, on another network or with Receive closed | one sentence with one action: «The tablet did not answer. On the tablet, on this Wi-Fi, open Import & Export › Receive, then try again.», in the pairing dialog or under On the Tablet with Reload |
| An address off the home network | «That is not the address of a device on a home network…»; nothing is sent |
| Forgetting the tablet | a dialog: «Forget the tablet?», that the notes and waiting edits stay; Cancel is the default |
| A connection away | its edits wait in the row's count, through a closed Brave, and leave when the page opens or comes to the front ([#360](https://github.com/martonpaulo/ink-tools/issues/360)) |
| No note open on the tablet | «2 edits waiting for the tablet. No note is open on the tablet, so the edits wait here. Open the note there, then come back to Ink Pages.»; an edit the shared writer can make is written into the closed note instead, where the connection saves whole notes ([#878](https://github.com/martonpaulo/ink-tools/issues/878)) |
| Supernote Cloud's sites refused | Settings: «Brave did not let Ink Pages reach Supernote Cloud, so nothing changed. To sign in, choose Sign In… again and allow it.»; nothing else changes |
| A note that changed on Supernote Cloud | when the note opens or the page gets the focus: «“Plan.note” changed on Supernote Cloud since Ink Pages read it. Open it again from the list On Supernote Cloud to see the new copy.» |
| Supernote Cloud's session ended | Settings: «Sign in again» in its row, with Sign In…; under On Supernote Cloud: «Supernote Cloud ended the session. Sign in again in Settings; the edits waiting stay here.» |
| A session that ended | the row starts with the connection's own words, «Pair again to send 2 edits» for the tablet, «Sign in again to send 2 edits» for an account; the edits wait ([#360](https://github.com/martonpaulo/ink-tools/issues/360), [#897](https://github.com/martonpaulo/ink-tools/issues/897)) |
| A note changed on both sides | two rows, both whole: «Two copies: changed on both sides» on the edited one, with its edits, and «Two copies: the newer one from the tablet»; comparing them is [#909](https://github.com/martonpaulo/ink-tools/issues/909) |

### Keyboard and screen reader

- Tab goes through the bar, then the list (one stop), then the pages. Arrows, Home and End move in the list and show the page.
- In Single Page and Two Pages, on the pages: Page Down, Page Up and Space scroll the page and turn at its end; the Right and Left arrows turn when nothing is selected and the page does not scroll across; Home and End go to the first and the last page ([#937](https://github.com/martonpaulo/ink-tools/issues/937)).
- Command or Control with F goes to Find, with O opens a file, with comma opens Settings from Start; Escape or Done leaves Settings.
- Command or Control with Z is Undo, with Shift and Z Redo, and Control with Y Redo too; in a field they undo its typing ([#314](https://github.com/martonpaulo/ink-tools/issues/314)). The two buttons keep their focus ring, and a screen reader hears their names and what each did.
- Each connection's switch is a native checkbox with the switch role, named by the connection and described by its state and account. Enter goes to the next result, Shift-Enter to the one before, Escape clears.
- Each page is a section with a heading. Its picture is named «Page 3», and its recognized lines follow as text that only a screen reader meets.
- A result is spoken with its page and its line. The current result has an outline as well as a color.
- Control or Command with A selects every element of the page of the selection, else of the page in view; Escape clears the selection. The keyboard's menu key and Shift-F10 open the Edit menu from the pages, under the selection; in the menu the arrows, Home and End move, Enter runs a command, and Escape or Tab closes it and gives the focus back. Selecting one element by keyboard is [#916](https://github.com/martonpaulo/ink-tools/issues/916).

## The macOS app's design (history)

Drawn for the macOS app and approved on 2026-12-15 ([#48](https://github.com/martonpaulo/ink-tools/issues/48)). The extension has none of it but what
[The extension page](#the-extension-page) names; each part comes only through its issue in [#965](https://github.com/martonpaulo/ink-tools/issues/965).

### Structure

- **Library**: the first window when there is no last note. Folders of the tablet and of the Mac, each note's first page, search, order, and a filter by date, keyword or star ([#333](https://github.com/martonpaulo/ink-tools/issues/333)).
- **Note window**: no modes. Selecting, moving, copying and deleting always work. One Insert button adds things ([#919](https://github.com/martonpaulo/ink-tools/issues/919)). A bar for the pen and the eraser shows only while drawing ([#514](https://github.com/martonpaulo/ink-tools/issues/514)).
- **One inspector** with two tabs, Style and Info. With nothing selected, Style sets the next item ([#915](https://github.com/martonpaulo/ink-tools/issues/915)).
- **One status line** at the bottom, outside the toolbar, because a toolbar item can overflow. A click opens the recent events ([#448](https://github.com/martonpaulo/ink-tools/issues/448)).

Preview is the reference for the note window, Photos and Notes for the library, Pages and Time Machine for history.

### Words of the states

| Place | Words |
| :--- | :--- |
| Subtitle | «Page 3 of 12 · On the Tablet», «Page 3 of 12 · On This Computer», and «Page 3 of 12 · Read-Only · On the Tablet» for a note Ink Pages never writes or whose connection is gone; the page number comes first, so that a narrow window keeps it |
| Status line | «Synced», «Sending 2 Edits», «3 Edits Waiting», «Cannot Sync»; on a note of this computer «Not Downloaded», «Downloaded» ([#683](https://github.com/martonpaulo/ink-tools/issues/683)) |
| Closing with work not sent | «3 edits have not reached the tablet»: Cancel (default), Save a Copy…, Discard 3 Edits. An edit whose answer was lost «is not known to have reached the tablet» ([#886](https://github.com/martonpaulo/ink-tools/issues/886)) |
| A read-only note | «This note is read-only, as Ink Pages has no connection to its place. Open its file again from this computer.», or why Ink Pages never writes it |
| No way to connect yet | «This beta cannot connect to a tablet on this Mac yet. You can open a .note file that is already here.» |

A failure says what happened, what is safe and one action. The tablet's raw words go only to Copy Report. In the extension every sentence is a row of one table, `FAILURES` in `extension/copy.js`, and each connection's own failures sit in its words there; a test reads every kind from the code and fails on one with no row ([#897](https://github.com/martonpaulo/ink-tools/issues/897)).

### Rules

- Escape leaves a mode and never sends ([#898](https://github.com/martonpaulo/ink-tools/issues/898)).
- Undo and Redo show the page they changed and say it aloud: «Insert Text Box undone. Page 2.» When the tablet's note changed since the edit and the edit has no exact inverse, both copies stay and the bar says so ([#889](https://github.com/martonpaulo/ink-tools/issues/889)).
- Closing a window asks on that window; quitting, logging out or shutting down asks once for every note together. An open text box and an image not inserted yet count as edits. A copy that leaves something out closes nothing. The question goes away by itself once every edit arrived; after a refusal the window stays, with the reason ([#886](https://github.com/martonpaulo/ink-tools/issues/886)).
- In the Contact Sheet one click selects and two open ([#920](https://github.com/martonpaulo/ink-tools/issues/920)).
- A restored page, and a page taken from a conflict, is a new page after the current one. Replacing the whole note is a separate button that asks first ([#619](https://github.com/martonpaulo/ink-tools/issues/619), [#909](https://github.com/martonpaulo/ink-tools/issues/909)).
- Settings shows each connection, its account and the disk space; what cannot be changed is behind Details ([#921](https://github.com/martonpaulo/ink-tools/issues/921)). There is no choice of a save place (owner, 2026-12-15).
- Handwriting is one stop per written line for the keyboard and assistive tools, not one per stroke ([#916](https://github.com/martonpaulo/ink-tools/issues/916)).
- At 640 points the page list closes first, then items leave the toolbar in a stated order.

### Dates

MacDatePicker is the control wherever a date is chosen:

| Place | Form |
| :--- | :--- |
| Library filter | Any Time, Today, Last 7 Days, Last 30 Days, then a range of days |
| Page history | a month that enables only the days with versions, beside the list of times |
| Send to Calendar | a compact field, date and time, in steps of five minutes |
| Send to To-Do | a compact, optional due date, empty at first |

Created, modified and backup times stay text. «Keep for 30 days» is a number with a stepper. Insert › Date and Time inserts the present time.
