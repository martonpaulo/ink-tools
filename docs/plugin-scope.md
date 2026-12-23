# Plugin scope — from the owner interview (2026-11-14)

What each plugin is for, grounded in the owner's real pains. This is the product source of truth
for scope; delivery issues cite it. [The five plugins](#plugin-grouping) says which plugin hosts
each feature; the sections after it keep each feature's detail. Architecture (layers, packages) is in
[`architecture.md`](architecture.md); decision history in [`decisions.md`](decisions.md).

## Contents

- [The two pains driving everything](#the-two-pains-driving-everything)
- [Plugin grouping: the five plugins](#plugin-grouping)
- [lookup](#lookup)
- [Lingo app](#lingo-app)
- [Dictionary and translation engine (shared)](#dictionary-and-translation-engine-shared)
- [retouch](#retouch)
- [Ink Pages](#ink-pages)
- [bridge](#bridge)
- [New: phone to open note](#new-phone-to-open-note)
- [relay](#relay)
- [smart-pen](#smart-pen)
- [Puzzles](#puzzles)
- [Rules for every feature](#rules-for-every-feature)
- [Design direction](#design-direction)

## The two pains driving everything

The owner's top frictions with the Supernote today are **getting information in** and **getting
information out** — not organising or search. "Getting out" means pulling his own content off the
device into an editable, durable form on the Mac, **not** sharing it with other people.

## Plugin grouping

Ink Tools ships **five user plugins**, each named by the kind of action it holds, so each feature has
one obvious home (owner, 2026-12-03, [#713](https://github.com/martonpaulo/ink-tools/issues/713), Proposal B of
[the regrouping study](research/2026-12-plugin-regrouping.md)). The tablet enables at most 10
plugins and Ink Tools keeps at most 8 ([`supernote.md`](supernote.md#plugins), [#304](https://github.com/martonpaulo/ink-tools/issues/304)); five leaves
three of those eight free. A feature is a module of its plugin, switched on or off in Settings; Ink
Tools is never one superplugin (owner, 2026-11-25, [#304](https://github.com/martonpaulo/ink-tools/issues/304)). Ink Tools Probe stays a developer
tool, off day to day, outside the five.

| Plugin | Holds | Acts on |
| :--- | :--- | :--- |
| [Lasso Actions](#plugin-lasso-actions) | everything done on a lassoed item | lassoed handwriting, shapes, text boxes and pictures |
| [Smart Pen](#plugin-smart-pen) | the pen while writing | new strokes |
| [Import & Export](#plugin-import--export) | content into and out of a note: files, devices, the Mac | the page, notes and files |
| [Account Sync](#plugin-account-sync) | the tablet's own apps synced with outside accounts | To-Do, Calendar, Digest |
| [Puzzles](#plugin-puzzles) | paper puzzles and pen games | a new page after the current one |

Until each move lands, the plugins ship under today's names: Image Editing is still its own plugin
([#717](https://github.com/martonpaulo/ink-tools/issues/717)). Device Link is shown as Import & Export ([#718](https://github.com/martonpaulo/ink-tools/issues/718)).

### Plugin: Lasso Actions

Everything done on a lassoed item. `plugins/lasso-actions/`, keeping Word Lookup's `pluginID` and
`pluginKey` ([#306](https://github.com/martonpaulo/ink-tools/issues/306)).

- Built: **Lookup** ([lookup](#lookup)), **Headings** («Heading 1» to «Heading 4», [#252](https://github.com/martonpaulo/ink-tools/issues/252); lassoed handwriting becomes a typed heading, [#755](https://github.com/martonpaulo/ink-tools/issues/755)),
  **Merge** («Merge Into Picture» and «Undo Merge», landed, its device check open,
  [#712](https://github.com/martonpaulo/ink-tools/issues/712)).
- Moving in: **Image Editing** becomes a module, its editor and Settings included, and the Image
  Editing plugin is uninstalled after the migration ([#717](https://github.com/martonpaulo/ink-tools/issues/717); the editor's redesign,
  [#672](https://github.com/martonpaulo/ink-tools/issues/672), moves with it). Detail: [retouch](#retouch).
- Planned: a lassoed picture or text box to handwriting ([#711](https://github.com/martonpaulo/ink-tools/issues/711)); «To Hanzi» and «To Pinyin»
  ([#678](https://github.com/martonpaulo/ink-tools/issues/678)); «Make Card» for a spaced-repetition
  review ([#616](https://github.com/martonpaulo/ink-tools/issues/616)); ask AI about a lassoed passage ([#620](https://github.com/martonpaulo/ink-tools/issues/620)); save a lassoed selection to the
  Digest's Telegram sync ([#42](https://github.com/martonpaulo/ink-tools/issues/42)'s lasso button); the shared «My languages» and language packs
  ([#502](https://github.com/martonpaulo/ink-tools/issues/502), [#503](https://github.com/martonpaulo/ink-tools/issues/503)).
- Lasso menu capacity, option B ([#716](https://github.com/martonpaulo/ink-tools/issues/716); a plugin cannot group its buttons under one menu,
  [#667](https://github.com/martonpaulo/ink-tools/issues/667), [research note](research/2026-12-plugin-button-grouping.md)); the build is [#860](https://github.com/martonpaulo/ink-tools/issues/860):
  - Every action is one lasso row, one tap, with its own Settings switch under its module.
  - Cap: at most 6 rows on per module. Settings refuses a seventh switch with the reason; a
    settings file already past the cap keeps its values.
  - One «More…» row after them opens the plugin's own list of the actions that are off, so an
    action that is off costs two taps and no visit to Settings (owner, Inbox D204, 2026-12-14).
  - In the Plugins panel of the sidebar and the toolbar, a plugin shows one button that opens the
    list of its actions, never one button per action (owner, Inbox D204, 2026-12-14).
  - On in a new install: «Insert Sticker», «Choose Image…», «Insert Summary», «Translate Español →
    Português», «Translate 中文 → Português», «Translate Português → 中文», «Heading 1» to «Heading
    4» and «Merge Into Picture»; Image Editing's «Image Editing…» when it moves in. Every other
    action, and each new one, starts off unless its own issue records the owner turning it on.
  - Rows (2026-12-14, from the code): 13 today, 11 on: Lookup 8 («Insert Sticker», «Choose
    Image…», «Insert Definition», «Insert Summary», four «Translate X → Y»), Headings 4, Merge 2.
    With every planned action, 20: «Image Editing…» ([#717](https://github.com/martonpaulo/ink-tools/issues/717)), [#711](https://github.com/martonpaulo/ink-tools/issues/711), «To Hanzi» and «To
    Pinyin» ([#678](https://github.com/martonpaulo/ink-tools/issues/678)), [#616](https://github.com/martonpaulo/ink-tools/issues/616), [#620](https://github.com/martonpaulo/ink-tools/issues/620) and [#42](https://github.com/martonpaulo/ink-tools/issues/42)'s lasso button, 12 on; 17 rows and
    9 on once Headings is one row ([#820](https://github.com/martonpaulo/ink-tools/issues/820)).

### Plugin: Smart Pen

The pen while writing; unchanged. Detail: [smart-pen](#smart-pen).

- Built: **Real-Time Text** with «Undo Conversion», **Smart Shapes** ([#305](https://github.com/martonpaulo/ink-tools/issues/305)), **Table**: the sidebar button
  «Insert Table…» puts a table of lines of the chosen rows and columns on the page, as one shape
  ([#876](https://github.com/martonpaulo/ink-tools/issues/876)).
- Planned: **Gestures**, a finger tap mapped to a pen, the eraser or the lasso ([#270](https://github.com/martonpaulo/ink-tools/issues/270)), which
  depends on Handwriting Language's accessibility service; one text box per written line in
  Real-Time Text ([#611](https://github.com/martonpaulo/ink-tools/issues/611)).

### Plugin: Import & Export

Content into and out of a note: send to and receive from an iPhone or a Mac, and Ink Pages
helper. Formerly Device Link, renamed in its display name only: same `pluginID`, `pluginKey` and data, so saved
devices and the LocalSend identity stay ([#718](https://github.com/martonpaulo/ink-tools/issues/718)). Detail: [relay](#relay).

- Built: «Send Page…», «Send Note…», «Send Selection…», «Send Text…», «Receive…» and receiving in
  the background; the Ink Pages helper ([#312](https://github.com/martonpaulo/ink-tools/issues/312), [#493](https://github.com/martonpaulo/ink-tools/issues/493)).
- Built: «Send File…», in the note's sidebar and on the Document app's toolbar, sends a file stored
  on the tablet whole, under its own name, to the device picked from «Send Page…»'s list: a PDF the
  Document app exported with its handwriting, or a PNG, JPEG, TXT, DOCX, EPUB or note, picked in the
  tablet's own file picker; up to 30 MB. The tablet's export makes the PDF; the plugin only sends it
  ([#761](https://github.com/martonpaulo/ink-tools/issues/761)).
- Built: «Insert Picture…» puts a PNG or JPEG stored on the tablet onto the open page, picked in
  the tablet's own file picker; a WEBP or BMP is refused by name ([#710](https://github.com/martonpaulo/ink-tools/issues/710)).
- Built: «Insert PDF Page…» puts one page of a PDF stored on the tablet onto the open page,
  the PDF picked in the tablet's own file picker and the page number chosen with a pager and ten-page
  steps; a one-page PDF asks no number ([#710](https://github.com/martonpaulo/ink-tools/issues/710)).
- Built: «Add Page to Note» on the Document toolbar draws the page on screen of a PDF or EPUB to a
  picture that waits, as a picture received with no note open does, and the next pen-up in an open
  note places it once; no Android class renders an EPUB, and the host draws only the document on
  screen, so this is the route for an EPUB page ([#710](https://github.com/martonpaulo/ink-tools/issues/710)).
- Planned: one PDF page from the note, picked by its number ([#710](https://github.com/martonpaulo/ink-tools/issues/710)); the button names are the agent's
  until the owner names them.
- Open: the name does not describe the Ink Pages helper ([#718](https://github.com/martonpaulo/ink-tools/issues/718)).

### Plugin: Account Sync

The tablet's To-Do, Calendar and Digest synced with the person's own accounts; unchanged. Detail:
[bridge](#bridge).

- Built: To-Do with Todoist, Calendar with Google, iCloud and ICS links.
- Planned: Digest with Telegram «Saved Messages» ([#42](https://github.com/martonpaulo/ink-tools/issues/42)); a published Google sign-in app
  ([#372](https://github.com/martonpaulo/ink-tools/issues/372)); «Remove what Account Sync wrote» on the tablet and in batches ([#423](https://github.com/martonpaulo/ink-tools/issues/423), [#685](https://github.com/martonpaulo/ink-tools/issues/685));
  accounts connected on the tablet ([#487](https://github.com/martonpaulo/ink-tools/issues/487)); progress and speed ([#675](https://github.com/martonpaulo/ink-tools/issues/675)); To-Do both ways with
  projects and subtasks, and its title marks in Settings ([#680](https://github.com/martonpaulo/ink-tools/issues/680), [#681](https://github.com/martonpaulo/ink-tools/issues/681)); Todoist by OAuth with
  a QR code ([#714](https://github.com/martonpaulo/ink-tools/issues/714)).

### Plugin: Puzzles

Paper puzzles and pen games on a new page; unchanged. Detail: [Puzzles](#puzzles) below ([#376](https://github.com/martonpaulo/ink-tools/issues/376)).

### Risks of the five-plugin grouping

Recorded with the decision of 2026-12-03 ([#713](https://github.com/martonpaulo/ink-tools/issues/713)):

1. Lasso Actions could reach 21 lasso-menu rows; no sub-menu exists ([#667](https://github.com/martonpaulo/ink-tools/issues/667)), so a cap of 6 rows per
   module and a switch per action bound it ([#716](https://github.com/martonpaulo/ink-tools/issues/716), [Plugin: Lasso Actions](#plugin-lasso-actions)).
2. [#42](https://github.com/martonpaulo/ink-tools/issues/42) and [#620](https://github.com/martonpaulo/ink-tools/issues/620) span two plugins; [#616](https://github.com/martonpaulo/ink-tools/issues/616)'s daily review page has no home (Puzzles is the
   alternative to a sixth plugin); [#710](https://github.com/martonpaulo/ink-tools/issues/710)'s EPUB route may need a Document-toolbar button.
3. Migration ([#717](https://github.com/martonpaulo/ink-tools/issues/717), [#718](https://github.com/martonpaulo/ink-tools/issues/718)): update Lasso Actions; grant it file delete at the first Image
   Editing use; pin «Image Editing…» in the sidebar again (an inference, checked on the device);
   uninstall Image Editing, whose undo history does not carry over unless a last Image Editing
   version copies it; update Import & Export (formerly Device Link) with its devices kept.
4. Lasso Actions becomes the largest plugin: its size and start time are not measured.
5. Gestures ([#270](https://github.com/martonpaulo/ink-tools/issues/270)) depend on Handwriting Language's accessibility service.

The conversion engine is shared package code, used by Smart Pen's live conversion; a lassoed
paragraph becomes text with the tablet's own «Recognize as Text» ([#609](https://github.com/martonpaulo/ink-tools/issues/609)). Names follow NOTE's
own naming.

## lookup

Shown on the tablet as Word Lookup ([#176](https://github.com/martonpaulo/ink-tools/issues/176)), now the Lookup module of **Lasso Actions** ([#306](https://github.com/martonpaulo/ink-tools/issues/306)), in [`plugins/lasso-actions/`](../plugins/lasso-actions/); the plugin keeps Word Lookup's `pluginID` and `pluginKey`, so the tablet updates it in place.

Evolution of `ink2pic`: write a word, lasso it, insert something. `lookup` is a new plugin with its
own `pluginID` and everything Ink2Pic did moved into it (owner D45, [#125](https://github.com/martonpaulo/ink-tools/issues/125)); it does not carry
Ink2Pic's settings or picture library (owner D40 B, [#110](https://github.com/martonpaulo/ink-tools/issues/110)). Ink2Pic is retired and uninstalled
from the tablet; its folder gets no new work ([#45](https://github.com/martonpaulo/ink-tools/issues/45)). **It is the first plugin to ship after
`bridge`** (the owner's biggest daily pain). **Mode selection (interview 2026-11-14):** each mode
that inserts at once is its own **lasso button**, chosen before the search — not a post-hoc toggle:
«Insert Sticker» (vector/sticker/OpenMoji), «Insert Definition», «Insert Summary» (3-line bio / summary), and one «Translate Español → Português» button per direction (below).
The names follow the wording of Supernote's own lasso menu, a verb and a noun in title case (owner,
[#167](https://github.com/martonpaulo/ink-tools/issues/167)). «Choose Image» is the one
button that opens the results: its Photos and Illustrations tabs, Photos first, stay behind that one button, and
the one-button-per-mode rule covers the direct insert buttons only (owner, [#156](https://github.com/martonpaulo/ink-tools/issues/156)). Pains and scope:

- **Relevance is broken on real cases.** "café"/"coffee" returns a heart as the "best" picture;
  "Pedro Sánchez" returns awful results. Ranking and the portrait path must fix these (issues
  [#13](https://github.com/martonpaulo/ink-tools/issues/13), [#15](https://github.com/martonpaulo/ink-tools/issues/15), [#20](https://github.com/martonpaulo/ink-tools/issues/20), [#24](https://github.com/martonpaulo/ink-tools/issues/24)). Keep these as named regression cases.
- **Two modes.** An **illustration / vector / sticker** mode (line art, drawings, engravings,
  "Bababum-app" style, OpenMoji) and a **real-photo** mode (people, places). The owner chose a real
  split, not one blended list (relates to [#35](https://github.com/martonpaulo/ink-tools/issues/35)).
  Built as two search modes ([#111](https://github.com/martonpaulo/ink-tools/issues/111)): «Insert Sticker», a lasso button with its Settings switch, searches
  Commons for drawings first, Openclipart and OpenMoji, and keeps only line art; the photo mode, only
  «Choose Image»'s Photos tab since its «Insert Image» button was removed ([#754](https://github.com/martonpaulo/ink-tools/issues/754)), searches Commons with no drawings filter and keeps only photos and dark paintings, so a word with
  only clip art inserts no picture and says so. «Insert Sticker» pastes its drawing as a Supernote
  sticker, written by the SDK's `convertElement2Sticker` and pasted by `insertSticker`, so it can be
  used again; a chosen photo is inserted as a picture (owner D32 A, [#35](https://github.com/martonpaulo/ink-tools/issues/35)). A failed sticker inserts the picture
  instead, and the log says why.
- **Fixed presets** (owner, [#105](https://github.com/martonpaulo/ink-tools/issues/105)). Each picture button inserts at one small size, 200 px
  wide, and its style is the button's mode (drawings for «Insert Sticker», photos for «Choose
  Image»'s Photos tab, D33 A). Settings keeps only two picture options: each picture source on or off (the
  last one on stays on) and Data Saver. The picture still goes below the word; the owner's «in place
  of the word» is the one preset not built yet.
- **Emoji / known labels.** Map common keywords to emoji via OpenMoji's own keywords: "happy" and
  "smile" insert a smiling face with no search. (new)
- **Remember my pick.** When the owner rejects the first suggestion for a word (e.g. "maçã") and
  picks another, that choice leads next time for the same word ([#34](https://github.com/martonpaulo/ink-tools/issues/34)).
- **Temporary result cache.** Keep a search's results for a few seconds so going back to pick a
  different one is instant (the owner often dislikes the first choice and looks for another). (new)
- **Text / knowledge insert (third mode).** Beyond pictures: search a term and insert a short
  **definition** ("inteligência artificial"), a **3-line bio** ("Lula da Silva"), or a brief
  **topic summary**. Source: open/keyless encyclopedic extracts (Wikipedia/Wikidata summaries);
  current-events topics are harder and best-effort. This is distinct from — and wanted more than —
  a single-word dictionary definition, which stays low priority. Built as «Insert Summary»
  ([#114](https://github.com/martonpaulo/ink-tools/issues/114)): the first 3 sentences of the best Wikipedia article's introduction, Portuguese
  first, then Spanish, below the word with its title and «(Wikipedia)»; on by default.
- **Translation («Translate Español → Português»).** Write a word, lasso it, insert its translation: one lasso
  button per direction switched on in Lookup's Settings, with no automatic direction. Any direction
  of the pairs can be chosen; ES→PT, ZH→PT and PT→ZH start on (owner, [#174](https://github.com/martonpaulo/ink-tools/issues/174), which replaced
  [#158](https://github.com/martonpaulo/ink-tools/issues/158)'s one button over every pair). It took over the Lingo plugin's job,
  and that plugin is removed: uninstalled from the tablet and its folder deleted from the
  repository ([#159](https://github.com/martonpaulo/ink-tools/issues/159), [#161](https://github.com/martonpaulo/ink-tools/issues/161)). Real uses: **learning a language**, **reading
  foreign text** (ES/ZH) and annotating meaning, and **finding the right term** while writing in PT
  without reaching for the phone. The owner lives between PT and ES, maybe ZH. Shares the
  dictionary/translation engine with the definition mode (one provider interface). Translation
  stays on the word.

Not planned (product audit, owner, [#141](https://github.com/martonpaulo/ink-tools/issues/141)): a button in the PDF and book selection toolbar
(lookup stays on the lasso in a note), an AI summary of the written page, which needs a paid
provider key, and, for translation, a vocabulary list of the words it translated and translating a
paragraph or a whole page.

## Lingo app

Shown on the tablet as **Handwriting Language** ([#176](https://github.com/martonpaulo/ink-tools/issues/176)), one screen opened from the sidebar ([#246](https://github.com/martonpaulo/ink-tools/issues/246)).

A sideloaded Android app, not a plugin, under `apps/handwriting-language/`: it switches the handwriting
recognition language of the whole tablet with one tap, so lasso convert, plugin recognition and the
handwriting keyboard read the next word in that language ([#157](https://github.com/martonpaulo/ink-tools/issues/157)). A plugin cannot do it: the
folder that names the active language is outside the plugin sandbox ([#151](https://github.com/martonpaulo/ink-tools/issues/151),
[the study](research/2026-11-handwriting-language.md)). The name Lingo moved here from the
translation plugin, which is removed ([#161](https://github.com/martonpaulo/ink-tools/issues/161)); the app was called Dialect before ([#160](https://github.com/martonpaulo/ink-tools/issues/160)).

- **The app's sidebar entry and screen switch the language**, the one surface (owner,
  [#740](https://github.com/martonpaulo/ink-tools/issues/740), 2026-12-06).
- **No language line in the other tools**: the plugins that recognise ink do not show the active
  language; the app's screen shows it.
- **Installed languages only**: the cycle holds the tablet's installed language packs, by default
  `pt_BR`, `en_US`, `es_ES`; «Lingo settings» chooses which are in it.
- **Esperanto is out of scope**: it is not among the tablet's languages, and reaching it would need
  a second recognition engine (owner, [#151](https://github.com/martonpaulo/ink-tools/issues/151)).

## Dictionary and translation engine (shared)

Used by `lookup`'s definition and translation buttons, behind a `DictionaryProvider` interface. Decisions
(interview 2026-11-14):

- **Hybrid:** offline for common words, online fallback when a word is missing — the same shape as
  `lookup`'s image path.
- **Keyless, open sources:** Wiktionary / Wikidata and the like, no paid API key (the `ink2pic`
  philosophy). A paid provider (DeepL, Google) can be an opt-in later behind the same interface.
- **Priority pairs:** PT↔ES and PT↔ZH. Not EN, for now.
- **Monolingual definition is not a priority**, so `lookup`'s definition mode ranks below
  translation, the stronger need.
- **Not planned** (product audit, owner, [#141](https://github.com/martonpaulo/ink-tools/issues/141)): pinyin and example sentences in the
  translation shown. Pinyin stays an input of a ZH translation only
  ([#129](https://github.com/martonpaulo/ink-tools/issues/129)).

## retouch

Shown on the tablet as **Image Editing**; its buttons keep their names ([#176](https://github.com/martonpaulo/ink-tools/issues/176)). It becomes the
Image Editing module of [Lasso Actions](#plugin-lasso-actions), its editor and Settings included, and the
Image Editing plugin is uninstalled after the migration (owner, 2026-12-03, [#713](https://github.com/martonpaulo/ink-tools/issues/713), [#717](https://github.com/martonpaulo/ink-tools/issues/717)).

Edit an image already on the page, **invoked by lassoing the image**. Every choice costs one e-ink
refresh, so retouch shows finished options at once and the user taps one, like Ink2Pic's results
grid; it has no sliders and no live preview
([#47](https://github.com/martonpaulo/ink-tools/issues/47)).

Status: a Lasso Actions module since [#717](https://github.com/martonpaulo/ink-tools/issues/717), in `plugins/lasso-actions/src/image-editing/`, it holds Enhance, Lighter, Darker, Undo and Restore Original
([#136](https://github.com/martonpaulo/ink-tools/issues/136)), and Rotate 90°, Mirror, Flip and Invert
([#131](https://github.com/martonpaulo/ink-tools/issues/131)), and Trim and Crop with the pen ([#132](https://github.com/martonpaulo/ink-tools/issues/132)), and Remove Background, Make Sticker and Erase with the pen ([#134](https://github.com/martonpaulo/ink-tools/issues/134)); their device round is still to come.

Essential:

- **Enhance for e-ink**, one tap: grey that keeps colour contrast, a gamma step, sharpen, the 16
  greys ([#136](https://github.com/martonpaulo/ink-tools/issues/136)).
- **Lighter** and **Darker** in fixed gamma steps
  ([#136](https://github.com/martonpaulo/ink-tools/issues/136)).
- **Undo** and **Restore Original** ([#136](https://github.com/martonpaulo/ink-tools/issues/136)).
- **Style grid**: Photo (16 greys), Line Art (contour, matching `lookup`'s illustration mode, with
  thicker lines as an option), Black and White (threshold), Dither (Floyd–Steinberg and Atkinson),
  Poster (four flat greys, [#672](https://github.com/martonpaulo/ink-tools/issues/672)); every style can turn white transparent so the page template shows through; the last style shown
  first ([#133](https://github.com/martonpaulo/ink-tools/issues/133)).
- Enhance scales a large picture down to the page width, never up, so the page stays fast
  ([#136](https://github.com/martonpaulo/ink-tools/issues/136)).
- **Crop with the pen** (draw the rectangle) and **trim white margins** automatically
  ([#132](https://github.com/martonpaulo/ink-tools/issues/132)).

Very useful:

- Rotate 90°, mirror horizontal or vertical, invert (a dark-mode screenshot becomes paper)
  ([#131](https://github.com/martonpaulo/ink-tools/issues/131)).
- **Document** mode: deskew, perspective correction, white background, black and white, for a
  photographed page from the phone ([#137](https://github.com/martonpaulo/ink-tools/issues/137)).
- Erase with the pen, background removal, make a sticker
  ([#134](https://github.com/martonpaulo/ink-tools/issues/134)).
- The picture Lasso Actions just inserted stays lassoed, so Image Editing's buttons are one tap
  away; Lookup never opens Image Editing by itself (owner, replacing
  [#139](https://github.com/martonpaulo/ink-tools/issues/139); [#168](https://github.com/martonpaulo/ink-tools/issues/168)).
- Every edit works on the one picture in the editor; the page-wide «Enhance All Images» and «Undo
  All Images» of [#140](https://github.com/martonpaulo/ink-tools/issues/140) were removed (owner,
  2026-12-03, [#672](https://github.com/martonpaulo/ink-tools/issues/672)).

Limit: each edit finishes within 2 s on the Manta; a longer one shows the «Loading…» strip of
[Design direction](#design-direction) ([#103](https://github.com/martonpaulo/ink-tools/issues/103)). Before building, existing
plugins, apps and libraries are checked for reuse
([#138](https://github.com/martonpaulo/ink-tools/issues/138)).

**Reuse check (2026-11-15, [#138](https://github.com/martonpaulo/ink-tools/issues/138)).** No Supernote plugin or app edits
a picture already on the page. What exists:

| Name | What it does | License | On the Manta |
| :--- | :--- | :--- | :--- |
| [supernote-image-insert-plugin](https://github.com/wolfsolver/supernote-image-insert-plugin) | Picks a file under `/sdcard`, crops it with arrows and width and height controls, inserts it; A5 and A6 layouts | not stated in its README | yes, a plugin [inference from its README] |
| [embedimage](https://github.com/jpmoo/embedimage) | Picks a PNG from `Document/Images` and inserts it; no editing | not stated in its README | yes, a plugin [inference from its README] |
| [einktools screensaver maker](https://einktools.com/supernote-screensaver) | Web page: crops a photo to the screen, previews e-ink greys, exports a PNG | closed web service | no, a browser on another device |
| [Jimp](https://github.com/jimp-dev/jimp) | Pure JavaScript image library: crop, rotate, mirror, grey, invert, threshold, a dither plugin | MIT | untested in PluginHost's React Native; whole-image work in JS is slow [inference] |
| [OpenCV for Android](https://opencv.org/android/) and [jscanify](https://github.com/ColonelParrot/jscanify) | Deskew and perspective correction of a photographed page | Apache 2.0 (OpenCV 4.5 and later); jscanify MIT | Android 11 runs OpenCV's Java build [inference]; adds tens of MB to the `.snplg` [inference] |
| [MediaPipe Image Segmenter](https://developers.google.com/edge/mediapipe/solutions/vision/image_segmenter/android) | On-device subject or person mask, for background removal | code Apache 2.0; each model has its own terms | to test: needs its native libraries in the plugin and fits the 2 s limit only on a small image [inference] |
| Ink2Pic's own pixel code (`packages/picture-search/native`: `Contour.java`, `Decolor.java`, `EinkPixels.java`) | Contour drawing, decolouring, e-ink measures in plain Java on `Bitmap` | GPL-3.0-or-later, this repository | yes, measured in Ink2Pic's device rounds |

Per delivery issue:

- [#130](https://github.com/martonpaulo/ink-tools/issues/130) native resize: reuse the host's lasso; a device check, no code.
- [#136](https://github.com/martonpaulo/ink-tools/issues/136) scaffold and Enhance: base on Ink2Pic's insert flow and `Decolor.java`/`EinkPixels.java`; build the gamma and sharpen steps, a few lines of Java each, since no plugin does them.
- [#133](https://github.com/martonpaulo/ink-tools/issues/133) styles: reuse `Contour.java` for Line Art; build threshold and the two dithers in Java (each about 40 lines); Jimp's dither is an ordered dither for 16-bit colour [inference from its README], a style `retouch` does not plan.
- [#132](https://github.com/martonpaulo/ink-tools/issues/132) crop and trim: build; image-insert-plugin crops with arrows, not with the pen, and has no trim.
- [#131](https://github.com/martonpaulo/ink-tools/issues/131) rotate, mirror, invert: built as plain Java loops over the pixels in `Retouch.java`, a few lines each, so the JVM tests run them; Android's `Matrix` would do the same but only on the device, and a library adds nothing.
- [#134](https://github.com/martonpaulo/ink-tools/issues/134) eraser and cutout: build the eraser; for background removal try MediaPipe's segmenter first, and keep a white-flood cutout as the fallback when it does not load or is too slow.
- [#137](https://github.com/martonpaulo/ink-tools/issues/137) Document mode: base on OpenCV's perspective transform only if its size is acceptable; otherwise build deskew alone on the plain-Java measures.
- [#139](https://github.com/martonpaulo/ink-tools/issues/139) and [#140](https://github.com/martonpaulo/ink-tools/issues/140): build; they depend on this plugin's own flows.

Not planned: magic wand (imprecise with a pen; background removal covers it), brightness, contrast
and levels sliders, ordered and halftone dither and other error-diffusion styles, spread splitting,
forced white borders, OCR of the image. Resize stays only if the native lasso cannot already resize
an image ([#130](https://github.com/martonpaulo/ink-tools/issues/130)).

## Ink Pages

Named by the owner on 2026-11-16, a brand-free name; the working name was `desk` ([#175](https://github.com/martonpaulo/ink-tools/issues/175)).

The editor any Supernote owner wants to use on a computer, with no programmer's step (owner, 2026-12-15, [#48](https://github.com/martonpaulo/ink-tools/issues/48)).
A browser extension for macOS and Linux ([#965](https://github.com/martonpaulo/ink-tools/issues/965)) that **reads and edits** `.note` files **without breaking the format**: a
computer editor for `.note` files, several at once ([#519](https://github.com/martonpaulo/ink-tools/issues/519)), with mouse and keyboard. **The computer shows, and
the chosen connection writes**. Through the tablet, the first one built, each edit is one request to a helper on the tablet, whose own file API applies it; the
computer pulls the saved file back and redraws it (owner, 2026-11-26, [#48](https://github.com/martonpaulo/ink-tools/issues/48)).

It took the place of the macOS app, which is retired ([#966](https://github.com/martonpaulo/ink-tools/issues/966), owner, 2026-12-23). The lists below were decided for that app
and hold for the extension where a browser can do the same; [#965](https://github.com/martonpaulo/ink-tools/issues/965) settles each one, and «the Mac» in them is
the computer. The extension's first part only reads: open a `.note` file from this
computer, see its pages and page list, zoom, and find recognized words ([#970](https://github.com/martonpaulo/ink-tools/issues/970)). It asks for no site and for one permission, room for its copies (`unlimitedStorage`, [#971](https://github.com/martonpaulo/ink-tools/issues/971)).

First release (30 features, each in a sub-issue of [#48](https://github.com/martonpaulo/ink-tools/issues/48)):

- **View:** zoom and continuous scroll, thumbnails and a page grid, follow the note open on the tablet.
- **Find and take out:** automatic OCR on the Mac, the tablet's own recognition, Find in Note
  (Command-F), Copy as Text, copy or drag out as an image.
- **Edit:** select, move, resize, rotate and flip any selection (pictures already in the note
  included), delete, copy, cut and paste, undo and redo.
- **Pages:** add, delete, duplicate, reorder.
- **Insert and structure:** a picture, a typed text box in a font the tablet has, a sidebar of the
  note's Headings.
- **Safety and sync:** one write path, a helper on the tablet, a live session over the cable, the
  open-note guard, conflicts kept as two copies, the 10 newest backups, a firmware watch, and
  Edit without waiting.

Owner decisions of 2026-11-26 (the checklist with each governing issue is in
[`decisions.md` › Ink Notebook Editor scope of 2026-11-26](decisions.md#ink-notebook-editor-scope-of-2026-11-26)):

- **A power-user editor**, with near-real-time edits both ways between the Mac and the tablet; no
  handwriting input on the Mac.
- **OCR and ink-to-text are in.** Mac OCR only reads and indexes; it never writes into the file.
- **Export is in** as getting his own content out (copy, searchable PDF, Markdown), never sharing.
- **Headings on both sides:** the tablet's lasso buttons stay
  ([#252](https://github.com/martonpaulo/ink-tools/issues/252)); the Mac gets its own version. The tablet's Collection module was removed
  ([#741](https://github.com/martonpaulo/ink-tools/issues/741)).
- **The tablet helper lives inside an existing plugin** ([#304](https://github.com/martonpaulo/ink-tools/issues/304)), never a new plugin slot:
  Import & Export (formerly Device Transfer, then Device Link, [#718](https://github.com/martonpaulo/ink-tools/issues/718)), which keeps its `pluginID` and `pluginKey` ([#369](https://github.com/martonpaulo/ink-tools/issues/369), [#312](https://github.com/martonpaulo/ink-tools/issues/312)).
- **Resize and rotate or flip are in the first release**, for any selection, pictures already in
  the note included.
- **Several notes at once.** Find in Note (Command-F) stays; search across all notes, Spotlight
  indexing, tabs and two notes side by side are in ([#519](https://github.com/martonpaulo/ink-tools/issues/519)).
- **Speed is a requirement** (Edit without waiting): the Mac draws an edit at once and sends it in
  the background, undoing it with a message if the tablet refuses; it reads strokes from its own
  copy of the file and sends only the targets, never reading a whole page on the tablet; a run of
  edits such as arrow-key nudges becomes one request on release; on the way back it redraws only
  the edited page. The write-path round times each edit kind on pages of 500 or more strokes
  against a set ceiling, and a kind over the ceiling stays out of the first release until it is faster.
- **Only Manta tones.** The editor shows and writes only what the Manta shows: 16 greys on screen
  and the pen colours `#000000`, `#9D9D9D`, `#C9C9C9`, `#FEFEFE` ([`supernote.md` › Greys and
  colours](supernote.md#greys-and-colours)). A pasted, dragged or captured image is converted to
  Manta greys on insert and shown exactly as the tablet will show it; ink and text tools offer only
  the pen tones; no colour enters a note and no colour preview is shown.
- **Quick capture** (later): a shortcut sends the selection or typed text without leaving the note.
  To-Do goes to Todoist through its API; Calendar creates the event in Apple Calendar through
  EventKit and opens it there; Digest goes to the owner's Telegram «Saved Messages», through the official Telegram API (TDLib), never to Panoram. The person
  chooses text or image on each capture, as [Rules for every feature](#rules-for-every-feature) says. The editor
  never writes the tablet's database.
- **Drop a PDF** (later, should, [#403](https://github.com/martonpaulo/ink-tools/issues/403)): on each drop the owner chooses to use its pages as
  templates (page backgrounds he writes over) or to render it into the note (one note page per PDF
  page, as native elements or pictures the tablet can lasso); both in Manta tones.
- **Markdown** (later, should, [#404](https://github.com/martonpaulo/ink-tools/issues/404)): Markdown typed or pasted shows formatted at once; `#` to
  `####` become the tablet's native Headings; lists, bold, italic, quotes and code are styled within
  what the tablet's text box supports; what the tablet cannot show is shown as the tablet will show
  it, so no style is ever lost on the tablet.
- **Edit through Supernote Cloud** (later): open a note from Supernote Cloud and edit it with no
  tablet nearby; the Mac writes the `.note` itself, with real vector strokes and elements the tablet
  can lasso and erase, never a page bitmap alone, and uploads it after a backup; the tablet picks it
  up on its next sync; a conflict keeps both copies and warns. It is the one exception to «nothing
  written to Supernote Cloud», for the editor's own note files only, and one of the three cases in
  which the Mac writes a note file: a new note, created on the tablet or on the Mac as the user picks
  ([#339](https://github.com/martonpaulo/ink-tools/issues/339)); a whole note sent either way, Mac to tablet or tablet to Mac ([#504](https://github.com/martonpaulo/ink-tools/issues/504)); and an
  edit through Supernote Cloud.
- **Where edits are saved** is the place the note came from (owner, 2026-12-15, [#903](https://github.com/martonpaulo/ink-tools/issues/903)); until that lands, [Ink Pages' write path](../apps/ink-pages/AGENTS.md#the-write-path) describes today's setting.
- **Page history** (later): the Mac keeps a version of each changed page when it receives the note from
  the tablet. The person sets the age and the disk limit, by default 30 days and 1 GB, the oldest leaving
  first. A restored version is a new page right after the current one ([#619](https://github.com/martonpaulo/ink-tools/issues/619)).
- **LocalSend receiver** (later): the app receives what the tablet sends, with no LocalSend app and no
  `inkctl` ([#842](https://github.com/martonpaulo/ink-tools/issues/842)).
- **Every later feature is approved work** (38 from the page plus Edit through Supernote Cloud),
  captured as delivery issues: «should» items P2 before «could» items P3, each blocked by the
  first-release issue it builds on, all tracked in [#332](https://github.com/martonpaulo/ink-tools/issues/332).
- **Order of the first release:** the write-path tablet round ([#263](https://github.com/martonpaulo/ink-tools/issues/263)) first; then what only reads
  (view, find, copy), which does not wait on it; then the helper and the live session; then the edits.

- **Four connections** (owner, 2026-12-15): Supernote Cloud with sign-in inside the app ([#363](https://github.com/martonpaulo/ink-tools/issues/363)), a synced
  folder on the Mac ([#904](https://github.com/martonpaulo/ink-tools/issues/904)), the Import & Export plugin over Wi-Fi ([#493](https://github.com/martonpaulo/ink-tools/issues/493)) and plain USB ([#918](https://github.com/martonpaulo/ink-tools/issues/918)).
  Sideloading stays only in `inkctl`. A note is saved back to where it was opened from ([#903](https://github.com/martonpaulo/ink-tools/issues/903)).
  The own mirror of `~/Supernote` is paused ([#432](https://github.com/martonpaulo/ink-tools/issues/432)).
- **Pen and eraser** (owner, 2026-12-15) with the tablet's pens and tones, once writing is safe ([#514](https://github.com/martonpaulo/ink-tools/issues/514), [#513](https://github.com/martonpaulo/ink-tools/issues/513)).
- **Open beta** (owner, 2026-12-15): reading works at once; editing turns on once, after a notice ([#927](https://github.com/martonpaulo/ink-tools/issues/927)). Tests run
  on the Manta only. On a Nomad an edit goes to a copy, with a notice, until an owner confirms it ([#923](https://github.com/martonpaulo/ink-tools/issues/923)).
- **No server of ours, and no cloud other than Supernote Cloud** (owner, 2026-12-22, [#965](https://github.com/martonpaulo/ink-tools/issues/965)): no Google Drive and no Dropbox.
- **No data is collected** (owner, 2026-12-15): the app speaks to the tablet, to the cloud the person signed in to, and to the site for updates.
- **Wait until someone asks** (owner, 2026-12-15): layers ([#334](https://github.com/martonpaulo/ink-tools/issues/334)) and saved pieces ([#353](https://github.com/martonpaulo/ink-tools/issues/353)).
- Screens, words and rules: [`design/ink-pages.md`](design/ink-pages.md).

**Out of scope:** colour in a note, or a colour preview the tablet cannot show; Word Lookup, translation,
definitions, summaries and AI writing; Real-Time Text, Smart Shapes and pen gestures; managing
To-Do, Calendar or Digest (Quick capture only sends to them); sharing, collaboration, comments,
publishing; the Partner app, its database, or any own sync server; writing to Supernote Cloud
beyond the editor's own note files; PDFs, EPUBs and `.mark` files; math conversion,
audio, typed documents; Windows and iPad for now (Linux comes with the browser extension, [#965](https://github.com/martonpaulo/ink-tools/issues/965)); template generation (parked, [#141](https://github.com/martonpaulo/ink-tools/issues/141)).

The full editor is the goal from the start, not a viewer and exporter first on `supernotelib`
(product audit, owner, [#141](https://github.com/martonpaulo/ink-tools/issues/141)). Reading and editing are separate, because the tablet
writes: it reads a note by file, through Browse & Access ([#497](https://github.com/martonpaulo/ink-tools/issues/497)) or through Supernote Cloud
([#363](https://github.com/martonpaulo/ink-tools/issues/363)), and edits through Device Link, where the tablet writes ([#493](https://github.com/martonpaulo/ink-tools/issues/493)). Each route is an
adapter behind one note-transport interface, and Settings › Tablet lists the modes the adapters
declare ([#496](https://github.com/martonpaulo/ink-tools/issues/496)). Advanced mode runs adb inside the app on a private server port
(`ADB_SERVER_SOCKET`), so it never clashes with a developer's adb ([#498](https://github.com/martonpaulo/ink-tools/issues/498)); `inkctl` stays a
developer tool (owner, 2026-11-27, [decision index](decisions.md#decision-index)).

## bridge

Shown on the tablet as **Account Sync**; a sync button, where one exists, says «Sync Accounts» ([#176](https://github.com/martonpaulo/ink-tools/issues/176)).

Settled: to-do + calendar + digest, each opt in/out, settings-only (no note surface). Digest is a two-way sync between the tablet's Digest and the owner's Telegram «Saved Messages» ([#42](https://github.com/martonpaulo/ink-tools/issues/42)): the tablet sends to Saved Messages and receives from it, never re-imports what it sent itself, and sends text or an image as the person chooses on each send ([Rules for every feature](#rules-for-every-feature)). Telegram is always reached through its official API (TDLib, with an `api_id` from my.telegram.org and a one-time login code, owner-only items). Input scope
is **only** those three — the owner does not want PDFs, read-later or other-app references pulled in
by `bridge`. See [`architecture.md`](architecture.md).

**Settings layout (interview 2026-11-14):** one section per module (To-Do / Calendar / Digest);
inside each, a toggle for the module and a toggle per provider (Todoist; Google / iCloud / ICS).

**To-Do lists** ([#680](https://github.com/martonpaulo/ink-tools/issues/680), owner, 2026-12-01, replacing the four sources of [#44](https://github.com/martonpaulo/ink-tools/issues/44)): every
Todoist project and its tasks sync both ways with the tablet's To-Do lists. A list made, renamed or
a task moved on one side follows on the other; Todoist's Inbox is the tablet's «no list». A
subproject is one tablet list named with its parent, `Casa ❯ Cozinha` (the parent cut as a
subtask's is); renaming it on the tablet renames only the part after ` ❯ `, and a changed parent
part is restored. A project deleted in Todoist takes its list and tasks off the tablet in the same
pass: a task Todoist deleted is deleted, one it moved moves, and one made only on the tablet, done
or not, moves to «no list», never deleted ([#676](https://github.com/martonpaulo/ink-tools/issues/676)); a list
deleted on the tablet archives its project, never deletes it. A new tablet list is a top-level
project, sent under the same «Send Tablet-Only Items» rule as a task.

**To-Do titles** ([#680](https://github.com/martonpaulo/ink-tools/issues/680), owner, 2026-12-01): the tablet title shows what its To-Do cannot,
as in `!!! Comprar passagem ❯ Pagar com milhas 🔁 🗨1 📎2`: priority as `!!!`, `!!` or `!` and a
space at the start (P4 shows nothing), editable on the tablet; the parent task's name (whole words,
8 to 16 characters) and ` ❯ `; ` 🔁` repeats, ` 🗨N` comments, ` 📎N` attachments at the end. The
parent and the end marks are never sent back: a changed one is restored on the same pass. A tablet
name that is the start of the Todoist name changes nothing; an empty one goes as `(untitled)`. A comment
with text counts in `🗨N` and one with a file in `📎N`, read only for a task that has comments.

**Task Title marks** ([#779](https://github.com/martonpaulo/ink-tools/issues/779), owner, 2026-12-10): To-Do › Task Titles sets each mark from its
own grid, its default first, in `TITLE_MARK_GRIDS` (`packages/sync-core/src/titles.ts`): the three
priority levels share one order (`!!! !! ! ‼ ❗`, the level's circled and filled digit, `★ ☆ ⚑ 🚩 🔥`),
Repeat `🔁 ↻ ↺ 🔄`, Comments `🗨 ✎ ✍ ❝`, Attachments `📎 + ⧉ 📁`, Labels `# 🏷 § ⌗` (off), the
parent separator `❯ » ▶ ➜` and the cut mark `… ⋯`; Time is off, 24-hour by default. Two shown
priority levels never hold the same symbol: the grid shows one another level holds as unavailable,
with the reason. A saved symbol no longer in its grid keeps working and shows selected. A title
already on the tablet keeps its old marks; reading a tablet edit strips the current marks, each
earlier set Account Sync wrote, and each former default (💬).

**To-Do rows the tablet's own sync takes** ([#676](https://github.com/martonpaulo/ink-tools/issues/676), 2026-12-09): a detail or a list
name past the tablet's limit (`textMax` in `registry/items/todo.json`, measured in
[`supernote.md`](supernote.md)) reaches the tablet cut with «…», never splitting a character; Todoist keeps
its whole text, and a tablet detail equal to the cut changes nothing there. A tablet edit of a cut
detail replaces Todoist's whole detail, as an edited cut title replaces the name. A task pulled
again after a removal gets a new tablet id, never its deleted row back; the id still starts with
`inktoolsrt` and the Todoist id, so after a restart or an update a row whose Todoist task is open is
linked again by its id, and a row Account Sync pulled is never sent to Todoist as a new task. A
tablet task goes to its project in the create itself, never to the Inbox first, and waits while its
list is not in Todoist yet; a project at Todoist's task cap takes nothing and Settings says it is
full. A linked task the tablet
purged after deleting it is deleted in Todoist when a read of the whole To-Do held it before; a
read limited to one project never counts as a delete. An empty due or completion time is written
as the tablet's own insert writes it.

**To-Do scope and dates** ([#680](https://github.com/martonpaulo/ink-tools/issues/680), owner, 2026-12-01): only tasks with no assignee or assigned
to the account's own user sync; one assigned to someone else leaves the tablet. A task with a
deadline and no due shows the deadline's day; a new day on the tablet sets the due and keeps the
deadline. A time in another zone shows the device's own day for that instant.

**To-Do runs on the tablet alone** ([#44](https://github.com/martonpaulo/ink-tools/issues/44)): Bridge never depends on the Mac being on. The
community script that syncs Todoist through the Partner app on the Mac is not used (product audit,
owner, [#141](https://github.com/martonpaulo/ink-tools/issues/141)).

## New: phone to open note

Not previously planned. The owner wants to **send content from his phone straight into the note
currently open** on the tablet, quickly. Chosen mechanism: **iOS Shortcuts + LocalSend** — a
Shortcut sends it over LocalSend to the tablet, and a plugin drops it in.

- **What he sends:** a text snippet, a photo/image, and — a distinct, larger need — **a scanned PDF
  (e.g. study flashcards) to use as a note template**.
- **Placement:** the content arrives floating/selected and the owner positions it himself, the way
  `lookup` places an inserted picture.
- **Scan-to-template is its own capability**, beyond "drop into the open note": a scanned
  PDF becomes the **background of new blank pages** the owner writes on
  ([#143](https://github.com/martonpaulo/ink-tools/issues/143), owner, [#141](https://github.com/martonpaulo/ink-tools/issues/141)).

## relay

Shown on the tablet as **Import & Export** (Device Link until [#718](https://github.com/martonpaulo/ink-tools/issues/718)), with the buttons «Send Page», «Send Selection» and «Receive» ([#176](https://github.com/martonpaulo/ink-tools/issues/176), [#172](https://github.com/martonpaulo/ink-tools/issues/172)),
renamed in its display name only (owner, 2026-12-03, [#713](https://github.com/martonpaulo/ink-tools/issues/713)).
It hosts [#710](https://github.com/martonpaulo/ink-tools/issues/710), which inserts a picture or a PDF or EPUB page stored on the tablet.

The plugin that moves pictures and text between the tablet and the owner's iPhone and Mac over
LocalSend; one plugin for both directions (owner D25 A). Its receive half is the phone-to-note need
above ([#49](https://github.com/martonpaulo/ink-tools/issues/49)).

**Send half** ([#98](https://github.com/martonpaulo/ink-tools/issues/98)):

- «Send Page» in the note's sidebar sends the current page as a PNG; «Send Selection» in the lasso
  toolbar sends only the selection. The result is a short toast.
- Each send, «Send Text» too, lists the LocalSend devices found, the last one picked first, and one
  tap sends to that one; none found shows «No LocalSend device found» (owner, 2026-11-25,
  [#307](https://github.com/martonpaulo/ink-tools/issues/307), which replaces D42 B's one receiver
  chosen in Settings). Settings only picks the device listed first.
- Each alias is pinned to the fingerprint it announced on its first sent item. A changed
  certificate is a failed send, never a silent re-pin.
- Not in scope: the whole note as a PDF, which the Supernote Partner app already exports (product
  audit, owner, [#141](https://github.com/martonpaulo/ink-tools/issues/141)); a device without LocalSend; anything over the internet.
  Sending lassoed handwriting as typed text lives here, beside «Send Page»
  ([#99](https://github.com/martonpaulo/ink-tools/issues/99), owner, 2026-11-16).

**Receive half** ([#49](https://github.com/martonpaulo/ink-tools/issues/49), owner D42 B: our own, not Notipal):

- «Receive» in the note's sidebar makes the tablet a LocalSend device named «Supernote» for two
  minutes, one tap. The first text lands as a selected text box, the first PNG or JPEG as the
  host's floating picture; the person moves it. A HEIC photo is refused: the Shortcut converts it
  first.
- The receiver serves HTTPS with Relay's own X.509 v3 certificate, since iOS LocalSend refuses a
  v1 one (`UnsupportedCertVersion`, what the owner met with Notipal). The same certificate's
  fingerprint is the tablet's identity when it sends.
- Whether a listener can stay open in the background is measured in the tablet round and decided
  after it (product audit, owner, [#141](https://github.com/martonpaulo/ink-tools/issues/141)). A scanned PDF as page backgrounds is [#143](https://github.com/martonpaulo/ink-tools/issues/143).
- A received photo lands as it is. «Straighten as document» lives only in Image Editing's Document
  mode ([#137](https://github.com/martonpaulo/ink-tools/issues/137)); Device Link no longer offers it (owner, 2026-11-25, which replaces the
  offer decided on 2026-11-16).

Device Link and Account Sync stay two plugins, each with a clear name; they share no flow
(owner, 2026-11-16).

## smart-pen

Shown as **Smart Pen**; built in [`plugins/smart-pen/`](../plugins/smart-pen/) ([#305](https://github.com/martonpaulo/ink-tools/issues/305)) from the two plugins below, each now a module
switched on or off in its Settings, so the pen features take one plugin slot. It keeps Real-Time
Conversion's `pluginID` and `pluginKey`, so the tablet updates it in place.

- **Real-Time Text**, with the sidebar buttons «Real-Time Text» and «Undo Conversion»
  ([#176](https://github.com/martonpaulo/ink-tools/issues/176)), formerly the plugin Real-Time Conversion and before that the planned `typeset` (owner,
  2026-11-16, [#184](https://github.com/martonpaulo/ink-tools/issues/184)): each handwritten word becomes typed text in a font the owner chose, soon
  after he writes it, with no lasso, turned on and off from one sidebar button. The research
  proposes it and the name ([`research/2026-11-live-handwriting-to-text.md`](research/2026-11-live-handwriting-to-text.md), [#144](https://github.com/martonpaulo/ink-tools/issues/144)). The owner chose
  to build it as proposed, with an «Undo the last conversion» action (2026-11-16).
- **Smart Shapes**, in the wording of the native Smart Straight Line ([#253](https://github.com/martonpaulo/ink-tools/issues/253)): a stroke held
  still at its end becomes a clean triangle, circle, square, rectangle or arrow; a figure under the
  minimum size stays ink. Based on a copy of Snap v0.9.0, its last MIT version, with its notice
  kept (owner D65 A), rather than sn-shapes or new code. It decides first on each pen-up, so a
  stroke it turned into a shape is never also converted.

## Puzzles

Formerly «Note templates», parked by the owner ([#141](https://github.com/martonpaulo/ink-tools/issues/141)). Now approved work (owner, 2026-11-26,
[#376](https://github.com/martonpaulo/ink-tools/issues/376)): a generator of simple paper puzzles and pen games for the tablet, such as sudoku
and crosswords in several languages. The game list comes from a research report of such games; each
game is a sub-issue of [#376](https://github.com/martonpaulo/ink-tools/issues/376).

- **A plugin of its own**, «Puzzles» (working name), with a full view to pick the game, the language
  and the difficulty, show the solution and check the answer; not a module, because it needs its own
  surface ([Plugin grouping](#plugin-grouping)), and the fifth of the five plugins.
- **A new page after the current one.** A game never draws over a page; its grid and clues are the
  page's background, as a template is, so erasing an entry never erases the grid.
- **Answers stay off the page.** «Show solution» shows the answer in the plugin's view and leaves the
  note unchanged; «Check» reads the ink with the tablet's recognition and marks wrong cells without
  showing the answer: reliable for digits, best effort for letters. No solution page.
- **Solo puzzles** have one generated solution; **two-player pen games** (tic-tac-toe, dots and
  boxes, battleship, paper soccer, hangman) are pass-and-play pages with a grid and a score area and
  no answer check.
- **Shared code.** The generator and the word lists are a shared package, so Ink Pages
  can later add «Insert game».
- **Device probes first**: whether a plugin can insert a page with its own background, and how well
  the recognition reads handwritten digits in grid cells.

## Rules for every feature

Owner decisions of 2026-11-26:

- **Public services and the user's own accounts only.** Ink Tools features use only public services and the person's own accounts, never one of the owner's private apps. Ink Tools never connects to Panoram, which is the owner's private app; Digest uses Telegram instead.
- **Every account connection is off until the person connects it in Settings.** This holds for Telegram, Todoist, Google and iCloud. Without a connection, its row shows «Connect», and the rest of the plugin works normally.
- **The person chooses text or image on every send** (owner, 2026-11-26, [#42](https://github.com/martonpaulo/ink-tools/issues/42), [#98](https://github.com/martonpaulo/ink-tools/issues/98), [#307](https://github.com/martonpaulo/ink-tools/issues/307), [#366](https://github.com/martonpaulo/ink-tools/issues/366)). This holds for every send from the tablet (Device Link's sends, the Telegram Digest send) and the editor's Quick capture. As text, the recognized text shows first in an editable preview the person can correct before sending, with a switch to «image» that works at any time. The choice is preselected: text when the selection is plain text, an image when it holds drawings or arrows.

## Design direction

The owner wants prettier Settings interfaces. `ink2pic`'s UI was good — simple, direct, minimal —
but could use some colour. Reference to study: `Laumss/sn-plugins` configuration UI. This is a
design direction for every plugin's Settings, within the e-ink constraints (16 greys).
The conventions, and what was borrowed from that reference (now Notipal), are in
[`packages/ui-kit/README.md`](../packages/ui-kit/README.md) ([#50](https://github.com/martonpaulo/ink-tools/issues/50)).
While a no-view action works, every plugin shows the same sign: the native loading box, centred over
the note, that reads «Loading…», removed when the action ends (owner,
[#103](https://github.com/martonpaulo/ink-tools/issues/103), [#287](https://github.com/martonpaulo/ink-tools/issues/287)).
On 2026-11-16 the owner named three more plugins whose Settings look he likes: SnapMark, PC Clipboard
and DocuCraft; on 2026-11-25 the Supernote's own native controls replaced them as the reference
([ui-kit › Controls](../packages/ui-kit/README.md#controls), [#273](https://github.com/martonpaulo/ink-tools/issues/273)).
