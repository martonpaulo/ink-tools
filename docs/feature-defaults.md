# Feature defaults

Every user-facing feature of every Ink Tools tool, with its default and whether the person can
change it: the path to the control, or `fixed:` and why
([#547](https://github.com/martonpaulo/ink-tools/issues/547)). A plugin's path starts at its own
Settings screen, which opens from the tablet's Settings › Apps › Plugins › *plugin* › «Settings»
(`docs/supernote.md`); a Puzzles path starts at the game's view. «Key» names the stored settings key,
or the game id, and `-` for a value nothing stores.

`scripts/feature_defaults.py` (gate `docs`) fails on a tool of `docs/tools.json` with no section, a
listed feature with no row, or a row with no decision; each plugin's `__tests__/featureDefaults.test.ts`
fails on a settings key or a game with no row. The owner confirms each default he has not set
before ([#547](https://github.com/martonpaulo/ink-tools/issues/547)); until then a row records the
current value.


## Contents

- [Smart Pen](#smart-pen)
- [Lasso Actions](#lasso-actions)
- [Import & Export](#import--export)
- [Account Sync](#account-sync)
- [Puzzles](#puzzles)
- [Handwriting Language](#handwriting-language)
- [Ink Pages](#ink-pages)
- [Ink Tools Control](#ink-tools-control)
- [Ink Tools Helper](#ink-tools-helper)
- [Ink Tools Probe](#ink-tools-probe)

## Smart Pen

Settings live in the private folder's `settings.json` and survive a restart. A module's own rows
show only while that module is on.

| Feature | Default | Change | Key |
| :--- | :--- | :--- | :--- |
| Real-Time Text | on | Smart Pen › Modules › Real-Time Text | `modules.text` |
| Real-Time Text › Start with Real-Time Text on | off | Smart Pen › Real-Time Text › Start with Real-Time Text on | `text.startOn` |
| Real-Time Text › Word Spacing | Normal | Smart Pen › Word Spacing | `text.spacing` |
| Real-Time Text › Wait Before Converting | Normal (2 s) | Smart Pen › Wait Before Converting | `text.wait` |
| Real-Time Text › Font | the tablet's default font | fixed: choosing a font comes after the device check | - |
| Undo Conversion | in the sidebar while Real-Time Text is on | Smart Pen › Modules › Real-Time Text | - |
| Smart Shapes | on | Smart Pen › Modules › Smart Shapes | `modules.shapes` |
| Smart Shapes › Triangle | on | Smart Pen › Smart Shapes › Triangle › Recognize | `shapes.shapes.triangle` |
| Smart Shapes › Triangle › Smallest Size | 16 mm | Smart Pen › Smart Shapes › Triangle › Smallest Size | `shapes.minSizeMm.triangle` |
| Smart Shapes › Circle | on | Smart Pen › Smart Shapes › Circle › Recognize | `shapes.shapes.circle` |
| Smart Shapes › Circle › Smallest Size | 16 mm | Smart Pen › Smart Shapes › Circle › Smallest Size | `shapes.minSizeMm.circle` |
| Smart Shapes › Square | on | Smart Pen › Smart Shapes › Square › Recognize | `shapes.shapes.square` |
| Smart Shapes › Square › Smallest Size | 16 mm | Smart Pen › Smart Shapes › Square › Smallest Size | `shapes.minSizeMm.square` |
| Smart Shapes › Rectangle | on | Smart Pen › Smart Shapes › Rectangle › Recognize | `shapes.shapes.rect` |
| Smart Shapes › Rectangle › Smallest Size | 16 mm | Smart Pen › Smart Shapes › Rectangle › Smallest Size | `shapes.minSizeMm.rect` |
| Smart Shapes › Arrow | on | Smart Pen › Smart Shapes › Arrow › Recognize | `shapes.shapes.arrow` |
| Smart Shapes › Arrow › Smallest Size | 16 mm | Smart Pen › Smart Shapes › Arrow › Smallest Size | `shapes.minSizeMm.arrow` |
| Smart Shapes › Hold still at the end | 350 ms | fixed: Snap's default | - |
| Smart Shapes › Tolerance | 3 of 5 | fixed: Snap's middle tolerance | - |
| Smart Shapes › Straighten to the page axes | within 8° | fixed: no setting yet; the owner decides whether one is needed | - |
| Gestures | on; unavailable until Handwriting Language's accessibility service runs ([#270](https://github.com/martonpaulo/ink-tools/issues/270)) | Smart Pen › Modules › Gestures | `modules.gestures` |
| Gestures › Double Tap | Pen 1 | Smart Pen › Double Tap | `gestures.doubleTap` |
| Gestures › Triple Tap | Eraser 1 | Smart Pen › Triple Tap | `gestures.tripleTap` |
| Gestures › Two-Finger Tap | Nothing | Smart Pen › Two-Finger Tap | `gestures.twoFingerTap` |
| Gestures › Three-Finger Tap | Nothing | Smart Pen › Three-Finger Tap | `gestures.threeFingerTap` |
| Table | on: the sidebar button «Insert Table…» ([#876](https://github.com/martonpaulo/ink-tools/issues/876)) | Smart Pen › Modules › Table | `modules.table` |
| Table › Size | 3 rows, 4 columns, each 1 to 10 | fixed: chosen in the Table view for each table, not kept | - |

## Lasso Actions

Settings live in the private folder's `settings.json`, version 2. The Image Editing module's edit and style switches live in memory only and return to their defaults when the plugin restarts ([#40](https://github.com/martonpaulo/ink-tools/issues/40), [#717](https://github.com/martonpaulo/ink-tools/issues/717)); its styles' own choices stay in `styles.json`.

| Feature | Default | Change | Key |
| :--- | :--- | :--- | :--- |
| Lookup | on | Lasso Actions › Modules › Lookup | `modules.lookup` |
| Lookup › Insert Sticker | on | Lasso Actions › Lookup › Insert Sticker | `lookup.illustration` |
| Lookup › Choose Image | on | Lasso Actions › Lookup › Choose Image | `lookup.choose` |
| Lookup › Insert Definition | off | Lasso Actions › Lookup › Insert Definition | `lookup.definition` |
| Lookup › Insert Summary | on | Lasso Actions › Lookup › Insert Summary | `lookup.summary` |
| Lookup › Translate Español → Português | on | Lasso Actions › Lookup › Translation › Translate Español → Português | `lookup.directions.es-ES>pt-BR` |
| Lookup › Translate Português → Español | off | Lasso Actions › Lookup › Translation › Translate Português → Español | `lookup.directions.pt-BR>es-ES` |
| Lookup › Translate 中文 → Português | on | Lasso Actions › Lookup › Translation › Translate 中文 → Português | `lookup.directions.zh-CN>pt-BR` |
| Lookup › Translate Português → 中文 | on | Lasso Actions › Lookup › Translation › Translate Português → 中文 | `lookup.directions.pt-BR>zh-CN` |
| Lookup › Language pairs | PT↔ES and PT↔ZH | fixed: no English pair for now | - |
| Lookup › Picture sources | Openclipart, Wikimedia Commons, Wikidata and OpenMoji all on | Lasso Actions › Lookup › Image Search › *source*; the last one on stays on, as a search with no source finds nothing | `lookup.sourcesOff` |
| Lookup › Data Saver | off | Lasso Actions › Lookup › Image Search › Data Saver | `lookup.dataSaver` |
| Lookup › Picture size | 200 px, below the word | fixed: the owner's one small size | - |
| Lookup › Saved pictures folder | the plugin's private folder | fixed: it is not synced, and each synced file slows every sync | - |
| Headings | on | Lasso Actions › Modules › Headings | `modules.headings` |
| Headings › Heading Size | Own Size | Lasso Actions › Heading Size | `headings.size` |
| Headings › Typed Text or Ink | Typed Text | Make Heading… › Typed Text or Ink, kept from the last heading | `headings.form` |
| Merge into Picture | on ([#712](https://github.com/martonpaulo/ink-tools/issues/712)), as every module starts on ([#252](https://github.com/martonpaulo/ink-tools/issues/252)) | Lasso Actions › Modules › Merge | `modules.merge` |
| Break Apart | off, as every action added since 2026-12-14 starts off ([`plugin-scope.md`](plugin-scope.md), [#848](https://github.com/martonpaulo/ink-tools/issues/848)) | Lasso Actions › Modules › Break Apart | `modules.breakApart` |
| Restyle | off, as every action added since 2026-12-14 starts off ([`plugin-scope.md`](plugin-scope.md), [#877](https://github.com/martonpaulo/ink-tools/issues/877)) | Lasso Actions › Modules › Restyle | `modules.restyle` |
| Restyle › Gray and Line Width | what the lassoed strokes and shapes already share; none chosen when they differ | Restyle… › Gray, Line Width, chosen at each press | - |
| Image Editing | on, as every module starts on ([#252](https://github.com/martonpaulo/ink-tools/issues/252)); a settings file with no switch for it reads it on | Lasso Actions › Modules › Image Editing | `modules.imageEditing` |
| Image Editing › Adjust | Enhance, Lighter, Darker and Invert Colors all on | Lasso Actions › Image Editing › Adjust › *edit* | - |
| Image Editing › Enhance › Lighter and Darker step | one fixed gamma step | fixed: no setting yet; the owner decides whether one is needed | - |
| Image Editing › Crop & Rotate | Crop, Trim Margins, Rotate 90°, Flip Horizontal, Flip Vertical and Straighten Document all on | Lasso Actions › Image Editing › Crop & Rotate › *edit* | - |
| Image Editing › Cut Out | Remove Background, Erase and Make Sticker all on | Lasso Actions › Image Editing › Cut Out › *edit* | - |
| Image Editing › Styles | Compare Styles, Photo, Line Art, Black and White, Dither, Clean Dither and Poster all on | Lasso Actions › Image Editing › Style › *style*; with every style off, the Styles button goes | - |
| Image Editing › Styles › White to Transparent | off | Styles › White to Transparent, kept in `styles.json` | `transparent` |
| Image Editing › Styles › Thicker Lines | off | Styles › Thicker Lines, kept in `styles.json` | `thick` |
| Image Editing › Styles › Order | the last style chosen comes first | fixed: it follows the person's last choice, kept in `styles.json` | `last` |
| Image Editing › History | Revert to Original, Undo and Redo all on | Lasso Actions › Image Editing › History › *edit* | - |
| Image Editing › Save Edit Input | off | Lasso Actions › Developer Tools › Save Edit Input | - |

## Import & Export

Settings live in the private folder's `settings.json`.

| Feature | Default | Change | Key |
| :--- | :--- | :--- | :--- |
| Send Page | lists the device picked last first | Import & Export › Show First When Sending | `last` |
| Send Selection | lists the device picked last first | Import & Export › Show First When Sending | - |
| Send Note | sends the open note's own file, saved first, to the device picked; the last one is listed first | Import & Export › Show First When Sending | - |
| Send File | sends the file picked, whole, to the device picked; the last one is listed first | Import & Export › Show First When Sending | - |
| Send File › Largest file | 30 MB | fixed: the native sender's limit | - |
| Send Page › Saved Devices | each receiver that took an item, listed on each send with no search, the last used first; «Other Devices…» searches for the rest ([#670](https://github.com/martonpaulo/ink-tools/issues/670)) | Import & Export › Saved Devices › Remove | `saved` |
| Send Page › Trusted receivers | each receiver pinned on the first send | Import & Export › Show First When Sending: picking the device again trusts a changed identity | `pins` |
| Send Page › Own identity | random, made once | fixed: a receiver knows this tablet by it | `fingerprint` |
| Send Page › Name shown to LocalSend | «Supernote» | fixed: no setting yet; the owner decides whether one is needed | - |
| Receive | off in the background; a tap on «Receive» listens for 2 minutes | Import & Export › Receive in the Background | `background` |
| Receive › Largest file | 30 MB | fixed: the native receiver's limit | - |
| Receive › Most pages of a PDF | 50 | fixed: more pages than a scan of study cards needs, few enough to render in seconds | - |
| Receive › Font size of a received text | 32 | fixed: no setting yet; the owner decides whether one is needed | - |
| Receive › Delete the text copy | tried while Delete Files is allowed; after one refusal, never tried again | fixed: set by the tablet's answer to «Unable to Delete Files» ([#593](https://github.com/martonpaulo/ink-tools/issues/593)) | `deleteRefused` |
| Editor helper | applies edits only when `inkctl` or a paired Ink Pages sends them | fixed: the computer decides each edit | - |
| Insert Picture | on: the note toolbar's «Insert Picture…» ([#710](https://github.com/martonpaulo/ink-tools/issues/710)) | Import & Export › Toolbar Buttons › Insert Picture… | `insertPicture` |
| Insert PDF Page | on: the note toolbar's «Insert PDF Page…» ([#710](https://github.com/martonpaulo/ink-tools/issues/710)) | Import & Export › Toolbar Buttons › Insert PDF Page… | `insertPage` |
| Add Page to Note | on: the Document toolbar's «Add Page to Note» ([#710](https://github.com/martonpaulo/ink-tools/issues/710)) | Import & Export › Toolbar Buttons › Add Page to Note | `addPageToNote` |

## Account Sync

Settings live in the private folder's `settings.json`, schema 1. Every module and account is off
until the person turns it on; an account's row shows «Connect…» while its module is on.

| Feature | Default | Change | Key |
| :--- | :--- | :--- | :--- |
| To-Do | off | Account Sync › To-Do › Sync To-Do | `modules.todo` |
| To-Do › Todoist | follows To-Do: its one provider | fixed: To-Do's one switch carries it ([#779](https://github.com/martonpaulo/ink-tools/issues/779)) | `providers.todoist` |
| To-Do both ways | follows To-Do: once To-Do is on, its projects and subtasks sync both ways | fixed: the owner's rule ([#680](https://github.com/martonpaulo/ink-tools/issues/680)) | - |
| Test Mode | off: every module syncs the whole account | Account Sync › Developer Tools › Test Mode ([#768](https://github.com/martonpaulo/ink-tools/issues/768)) | `testMode` |
| To-Do › Send tablet-only items | always on outside Test Mode; off in Test Mode | Account Sync › Developer Tools › Send Tablet-Only Tasks, shown in Test Mode | `sendTabletOnly.todo` |
| Calendar | off | Account Sync › Calendar › Sync Calendar | `modules.calendar` |
| Calendar › Google | off | Account Sync › Calendar › Google | `providers.google` |
| Calendar › iCloud | off | Account Sync › Calendar › iCloud | `providers.icloud` |
| Calendar › ICS | off | Account Sync › Calendar › ICS | `providers.ics` |
| Calendar › ICS feeds | none, at most 20 | Account Sync › Calendar › ICS Feeds › Add Feed, Remove | `icsFeeds` |
| Calendar › Send tablet-only items | always on outside Test Mode; off in Test Mode | Account Sync › Developer Tools › Send Tablet-Only Events, shown in Test Mode | `sendTabletOnly.calendar` |
| Calendar › Calendar for new tablet events | None: keep them on the tablet | Account Sync › Calendar › Calendar for New Tablet Events | `defaultCalendarId` |
| Digest | off | Account Sync › Digest › Sync Digest | `modules.digest` |
| Digest › Telegram | follows Digest: its one provider | fixed: Digest's one switch carries it ([#42](https://github.com/martonpaulo/ink-tools/issues/42)) | `providers.telegram` |
| Accounts | not connected; the row shows «Connect…» | Account Sync › *provider* account › Connect…, Log Out | `accounts` |
| Connect by QR Code | Todoist connects from the phone, through a QR code on the tablet | Account Sync › To-Do › Todoist › Connect… ([#770](https://github.com/martonpaulo/ink-tools/issues/770), [#791](https://github.com/martonpaulo/ink-tools/issues/791)); Google Calendar the same way under Calendar; a pasted Todoist token still works | - |
| Automatic sync › Background Interval | at plugin start, then every 5 minutes (2, 5, 10, 15, 30 or 60) | Account Sync › To-Do › Background Interval; Restore Default Intervals | `todoIntervals.backgroundMinutes` |
| Automatic sync › Interval With To-Do Open | a pass when the To-Do app opens, then every 20 seconds (10, 20, 30, 60 or 120), while the To-Do module is on and Ink Tools Helper is installed | Account Sync › To-Do › Interval With To-Do Open; Restore Default Intervals | `todoIntervals.openSeconds` |
| Automatic sync › After an error | the next pass waits 1, 2, 4… up to 30 minutes, until a pass ends with no error; with no network no pass starts | fixed: the owner's rule ([#764](https://github.com/martonpaulo/ink-tools/issues/764)); «Sync Now» runs a pass at once | - |

## Puzzles

Each game's view opens on the choices of its last «Add Page», kept across a restart; the defaults
below are what a game never used opens on ([#569](https://github.com/martonpaulo/ink-tools/issues/569)).

| Feature | Default | Change | Key |
| :--- | :--- | :--- | :--- |
| Maze | Rectangle, Easy | Puzzles › Maze › Shape, Difficulty | `maze` |
| Jigsaw Sudoku | Easy | Puzzles › Jigsaw Sudoku › Difficulty | `jigsaw-sudoku` |
| Sudoku | 9 x 9, Easy | Puzzles › Sudoku › Size, Difficulty | `sudoku` |
| Killer Sudoku | Easy | Puzzles › Killer Sudoku › Difficulty | `killer-sudoku` |
| Calcudoku | 4 x 4, Easy | Puzzles › Calcudoku › Size, Difficulty | `calcudoku` |
| Futoshiki | 4 x 4, Easy | Puzzles › Futoshiki › Size, Difficulty | `futoshiki` |
| Kakuro | 6 x 6, Easy | Puzzles › Kakuro › Size, Difficulty | `kakuro` |
| Slitherlink | 5 x 5, Easy | Puzzles › Slitherlink › Size, Difficulty | `slitherlink` |
| Bridges | 7 x 7, Easy | Puzzles › Bridges › Size, Difficulty | `bridges` |
| Nonogram | 5 x 5, Easy | Puzzles › Nonogram › Size, Difficulty | `nonogram` |
| Star Battle | 5 x 5, 1 Star, Easy | Puzzles › Star Battle › Size, Stars, Difficulty | `star-battle` |
| Binairo | 6 x 6, Easy | Puzzles › Binairo › Size, Difficulty | `binairo` |
| Hitori | 5 x 5, Easy | Puzzles › Hitori › Size, Difficulty | `hitori` |
| Light Up | 5 x 5, Easy | Puzzles › Light Up › Size, Difficulty | `light-up` |
| Word Search | English, Easy | Puzzles › Word Search › Language, Difficulty | `word-search` |
| Fill-in | English, Easy | Puzzles › Fill-in › Language, Difficulty | `fill-in` |
| Codeword | English, Easy | Puzzles › Codeword › Language, Difficulty | `codeword` |
| Crossword | English, 9 x 9, Easy | Puzzles › Crossword › Language, Size, Difficulty | `crossword` |
| Arrowword | English, Easy | Puzzles › Arrowword › Language, Difficulty | `arrowword` |
| Dots and Boxes | no choices | fixed: a pass-and-play board has one layout | `dots-and-boxes` |
| Gomoku | no choices | fixed: a pass-and-play board has one layout | `gomoku` |
| Ultimate Tic-Tac-Toe | no choices | fixed: a pass-and-play board has one layout | `ultimate-tic-tac-toe` |
| Page hand | right | fixed: every page is laid out for the right hand until a player asks for the choice | - |
| New page place | New Page After | Puzzles › <game> › Place; «This Page» only on an empty page ([#662](https://github.com/martonpaulo/ink-tools/issues/662)) | the game's key |

## Handwriting Language

The app's own screen, titled «Handwriting Language»; settings live in its preferences.

| Feature | Default | Change | Key |
| :--- | :--- | :--- | :--- |
| Switch Language | cycles Português (Brasil), English (US) and Español, each only when installed | Handwriting Language › Languages in the Cycle; one stays at least | `cycle` |
| Switch Language › Cycle order | the default order, then the rest alphabetically | fixed: no setting yet; the owner decides whether one is needed | - |

## Ink Pages

| Feature | Default | Change | Key |
| :--- | :--- | :--- | :--- |
| Browser extension › Open a note | Fit Width, the page list open, closed in a window of at most 40 rem ([#970](https://github.com/martonpaulo/ink-tools/issues/970)) | the page › the zoom list, the page list button; not kept | - |
| Browser extension › Zoom steps | 25% to 400% | fixed: past them a page is a dot or a few strokes | - |
| Browser extension › Largest file | 512 MB | fixed: the note is read whole into the tab's memory | - |
| Browser extension › Find in Note | recognized words, in any case | fixed: the page only reads what the tablet recognized | - |
| Browser extension › Editing | off: the first edit opens «Turn On Editing?», and once on it stays on ([#927](https://github.com/martonpaulo/ink-tools/issues/927)) | the page › the notice before the first edit › Turn On Editing | `editing` |
| Browser extension › Connections | each one off until the person turns it on ([#921](https://github.com/martonpaulo/ink-tools/issues/921)) | the page › Settings › Connections | - |
| Browser extension › Supernote Cloud | read-only: its notes open, and every edit is refused before a request leaves ([#363](https://github.com/martonpaulo/ink-tools/issues/363)) | fixed: its saving half is not built | - |
| Browser extension › Search All Notes | every kept note, with Find's rule; the first 1,000 lines, newest opened note first; up to 5 notes named in each sentence about notes not searched ([#519](https://github.com/martonpaulo/ink-tools/issues/519)) | fixed: add a word to find fewer | - |
| Browser extension › Send | the Note folder of the connection, among the folders its list holds; a name taken there offers Keep Both first, then Replace ([#504](https://github.com/martonpaulo/ink-tools/issues/504)) | the Send dialog › Folder | - |
| Edit › Backups per note | the 10 newest | fixed: the owner's number | - |
| Edit › Backups in total | 500 MB for every whole-note backup together, the oldest leaving first ([#890](https://github.com/martonpaulo/ink-tools/issues/890)) | fixed: the owner's number | - |

## Ink Tools Control

| Feature | Default | Change | Key |
| :--- | :--- | :--- | :--- |
| Control | the tablet in `$SUPERNOTE_ADDRESS`, else the first line of `~/.config/inkctl/address` | inkctl › `$SUPERNOTE_ADDRESS` or the address file | - |
| Control › Read-only mode | off | inkctl › `--read-only` or `$SUPERNOTE_READ_ONLY` | - |
| Control › JSON output | off | inkctl › `--json` | - |
| Control › Wait timeout | 30 s; 60 s for a sync or a plugin action | inkctl › `--timeout` | - |
| Control › Poll interval | 0.5 s | inkctl › `$INKCTL_POLL_SECONDS` | - |
| Control › Wi-Fi ADB port | 5555 | fixed: the port `adb tcpip` opens | - |
| Plugins | installs and switches plugins through Ink Tools Helper | inkctl › plugin subcommands | - |
| Notes and ink | refuses the notes folder and the note on screen, but `Note/Tests/` | inkctl › `--allow-notes` | - |
| Notes and ink › Replace a file | refused | inkctl › `--overwrite` | - |
| Firmware watch | on connect, checks every device dependency | fixed: it guards every probe of device data | - |

## Ink Tools Helper

| Feature | Default | Change | Key |
| :--- | :--- | :--- | :--- |
| Plugin settings | no screen; acts only for inkctl | fixed: a developer tool | - |
| Firmware watch | runs at boot after a firmware change | fixed: a developer tool | - |

## Ink Tools Probe

| Feature | Default | Change | Key |
| :--- | :--- | :--- | :--- |
| Run Command | runs only the command inkctl sends | fixed: a developer tool, never released | - |
| Probes | none run until asked | fixed: a developer tool, never released | - |
