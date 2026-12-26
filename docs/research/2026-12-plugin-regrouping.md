# Regrouping the plugins into fewer plugins named by what they do

Status: research for [#713](https://github.com/martonpaulo/ink-tools/issues/713), 2026-12-03. A study and a
decision request: no code moves before the owner chooses.

**Decision (owner, 2026-12-03): Proposal B, five user plugins.** Recorded in
[`decisions.md`](../decisions.md#decision-index) and [`plugin-scope.md` › Plugin grouping](../plugin-scope.md#plugin-grouping);
the moves are [#717](https://github.com/martonpaulo/ink-tools/issues/717) (Image Editing into Lasso Actions), [#718](https://github.com/martonpaulo/ink-tools/issues/718) (Device Link shown as Import &
Export) and [#716](https://github.com/martonpaulo/ink-tools/issues/716) (the lasso-menu capacity, first). [Corrections after the study](#corrections-after-the-study)
amends the text below. Read from `main` at `dfdaea6`: every
`plugins/*/` (`PluginConfig.json`, `index.js`, button and module files, Settings), `docs/plugin-scope.md`,
`docs/product.md`, `docs/decisions.md`, `docs/supernote.md`, `docs/storage.md`, Note Editor's tablet
routes and `cli/inkctl/src/inkctl`. No tablet round was run for this note.

## Contents

- [Constraints that shape every proposal](#constraints-that-shape-every-proposal)
- [Feature map today](#feature-map-today)
- [What a move costs a user](#what-a-move-costs-a-user)
- [Proposal A: same six plugins, Device Link renamed Import & Export](#proposal-a-same-six-plugins-device-link-renamed-import--export)
- [Proposal B: five plugins, Image Editing joins Lasso Actions](#proposal-b-five-plugins-image-editing-joins-lasso-actions)
- [Proposal C: three plugins, one Note Tools plugin](#proposal-c-three-plugins-one-note-tools-plugin)
- [Comparison](#comparison)
- [Recommendation](#recommendation)
- [Unknowns](#unknowns)
- [Corrections after the study](#corrections-after-the-study)

## Constraints that shape every proposal

- The tablet enables at most 10 plugins; Ink Tools keeps at most 8, so third-party plugins keep room
  ([`supernote.md` › Plugins](../supernote.md#plugins), [#304](https://github.com/martonpaulo/ink-tools/issues/304)).
  Today 6 user plugins are on; Ink Tools Probe is a developer tool, off day to day.
- A plugin updates in place, with its data, only when it keeps its `pluginID` and `pluginKey`
  ([`architecture.md`](../architecture.md#plugin-grouping), [#305](https://github.com/martonpaulo/ink-tools/issues/305),
  [#306](https://github.com/martonpaulo/ink-tools/issues/306)). Its private folder,
  `.../pluginhost/files/plugins/<pluginID>`, survives an update; the tablet's Uninstall warns «Its
  data will also be deleted» (`inkctl` registry).
- One plugin can read files another plugin wrote in the hidden `.data/plugin/` tree, and those files
  outlive an uninstall [measured, [#499](https://github.com/martonpaulo/ink-tools/issues/499)]. This is
  the only route to carry data from a removed plugin to the one that takes its features. It is not a
  route for secrets: every plugin with file permissions can read that tree.
- Recorded owner decisions that a proposal would change:
  - 2026-11-25 ([#304](https://github.com/martonpaulo/ink-tools/issues/304)): group by surface of use,
    a new feature is a module of an existing plugin, «not one superplugin (one crash or update would
    take everything)», target 5 plugins with Image Editing on its own.
  - 2026-11-16: Device Link and Account Sync stay two plugins.
  - 2026-11-26 ([#376](https://github.com/martonpaulo/ink-tools/issues/376)): Puzzles is a plugin of
    its own, as it needs its own view.
- Names follow the tablet's own wording: a feature name, and buttons as a verb and a noun in title
  case ([`product.md` › Display names](../product.md#display-names)). The tablet itself uses «Export»
  (Export & Share) and «Import» (the Sticker import, image templates).

## Feature map today

Entry points: **Lasso** = a row in the lasso menu of a note; **Toolbar** = a button in the note's
sidebar toolbar; **Settings** = the plugin's page in the tablet's Settings; **Background** = runs
with no press.

| Plugin (`pluginKey`) | Feature, module | Entry point | Reads | Writes | Shared packages |
| :--- | :--- | :--- | :--- | :--- | :--- |
| Lasso Actions (`Lookup`) | Lookup: «Insert Sticker», «Insert Image», «Choose Image…», «Insert Definition», «Insert Summary», one «Translate X → Y» per direction | Lasso, one row per switch on | lassoed handwriting and its recognition; Commons, Openclipart, OpenMoji, Wikipedia, Wiktionary, Apertium | a picture, sticker or text box below the word; downloads, thumbnails, search cache, picks in the private folder; stickers in `EXPORT/`; language packs in the shared folder | ink-core, pack-store, picture-search, sn-adapter, ui-kit |
| | Headings: «Heading 1» to «Heading 4» | Lasso | lassoed handwriting | a native title, moved to the margin | same |
| | Collection: «Add to Collection», «Cut to Collection», «Paste Collection…» (not in the default build, [#671](https://github.com/martonpaulo/ink-tools/issues/671)) | Lasso; Toolbar for Paste | the lasso | sticker files of the collection | same |
| | Settings: module switches, Lookup's switches, Storage | Settings | `settings.json` | `settings.json`, inkctl's request file in `inktools-lasso-actions` | same |
| Image Editing (`Retouch`) | «Image Editing…»: Enhance, Lighter, Darker, Styles, Rotate, Mirror, Flip, Invert, Trim, Crop, Remove Background, Make Sticker, Erase, Document, Undo, Restore Original | Lasso (any element kind, [#522](https://github.com/martonpaulo/ink-tools/issues/522)) and Toolbar, both open the editor view | the lassoed picture as a PNG (`generateLassoPreview`) | the picture replaced in place; undo history and originals (`history.json`, `styles.json`) in its working folder | ink-core, pack-store, plugin-files, sn-adapter, ui-kit |
| | Settings: edits shown, Storage | Settings | its working folder | its working folder | same |
| Device Link (`Relay`) | «Send Page…», «Send Note…» | Toolbar | the page as a PNG; the note file | LocalSend to an iPhone or Mac | ink-core, plugin-files, sn-adapter, ui-kit |
| | «Send Selection…», «Send Text…» | Lasso | the lasso as a PNG; its recognized text in an editable preview | LocalSend | same |
| | «Receive…» and «Receive in the Background» | Toolbar; Background when its switch is on | LocalSend items from the iPhone or Mac | a text box or picture in the open note; pending items for the next note; a PDF as a new note of its own pages | same |
| | Note Editor helper ([#493](https://github.com/martonpaulo/ink-tools/issues/493), [#312](https://github.com/martonpaulo/ink-tools/issues/312)) | Background, requests from the Mac | requests in `inktools-device-link` | the note, through the tablet's own file API | same |
| | Settings: saved devices and their fingerprints, background switch | Settings | its private folder (TLS identity, settings) | same | same |
| Smart Pen (`RealTimeConversion`) | Real-Time Text: «Real-Time Text» toggle, «Undo Conversion» | Toolbar; Background on pen-up while on | new strokes and their recognition | text boxes in place of the strokes | ink-core, pack-store, plugin-files, sn-adapter, ui-kit |
| | Smart Shapes | Background, a stroke held still | the stroke | a clean shape | same |
| | Gestures ([#270](https://github.com/martonpaulo/ink-tools/issues/270), open) | Background, a finger tap | Handwriting Language's accessibility service | a tool change | same |
| | Settings: module switches, Storage | Settings | `settings.json` | `settings.json`, pen tapes in `inktools-smart-pen` | same |
| Account Sync (`Bridge`) | To-Do, Calendar, Digest sync; «Sync Now» | Settings; Background at plugin host start and every 30 minutes | Todoist, Google, iCloud, ICS, Telegram; the native To-Do, Calendar and Digest | the native To-Do, Calendar and Digest; settings and secrets in its private folder; sign-in drop folder `inktools-account-sync` | sn-adapter, sync-core, ui-kit |
| Puzzles (`Puzzles`) | «Puzzles»: pick a game (19 game generators), language, difficulty | Toolbar, opens its own view | its kept choices | a new page after the current one, the grid as its background | puzzle-core, sn-adapter, ui-kit |
| Ink Tools Probe (`Probe`) | inkctl command buttons (developer only) | Toolbar and Lasso | `inktools-probe` | `inktools-probe` | sn-adapter, ui-kit |

Outside the plugins: Note Editor names Device Link only in its route requirement
`.deviceLinkPlugin` and two copy strings (`TabletRoute.swift`, `TabletRoutes.swift`,
`Copy+Tablet.swift`); it reads no `pluginID`. `registry/items/` holds no Ink Tools `pluginID`.
inkctl names Device Link by its `pluginKey` `Relay` and reads the data folders
`inktools-device-link`, `inktools-lasso-actions`, `inktools-smart-pen`, `inktools-account-sync` and
`inktools-probe`.

The three waiting features:

- [#710](https://github.com/martonpaulo/ink-tools/issues/710): insert a picture, or one PDF or EPUB
  page, that is already on the tablet into the open note. Starts from the note (Toolbar). Reuses
  Device Link's insert placement, pending insert and `PdfPages.java`.
- [#711](https://github.com/martonpaulo/ink-tools/issues/711): a lassoed picture or text box becomes
  handwriting strokes in place. Lasso. Reuses picture-search's tracer.
- [#712](https://github.com/martonpaulo/ink-tools/issues/712): a lassoed mix of elements becomes one
  picture in place. Lasso. Reuses sn-adapter's `lassoImage`.

## What a move costs a user

The same steps apply to every feature that moves from one plugin to another:

1. **Settings**: the new plugin starts with its default switches, unless the last build of the old
   plugin copies them to the shared folder and the new one reads them once.
2. **Stored data**: what sits in the old plugin's private folder is deleted with the uninstall,
   unless copied the same way first.
3. **Sign-ins and identities**: never copied through the shared folder; the person signs in again,
   and a LocalSend identity changes its fingerprint, so the iPhone and the Mac see a new device.
4. **Installs**: update the plugin that keeps its `pluginID`, then uninstall the old one. While both
   are on, the tablet shows two rows with the same name.
5. **Permissions**: a plugin that gains a permission asks for it again on the first press.
6. **Note Editor, inkctl, registry, docs**: a renamed plugin changes copy strings and docs only, as
   identifiers keep their internal names ([`product.md` › Display names](../product.md#display-names));
   a removed plugin changes inkctl's folder table.

## Proposal A: same six plugins, Device Link renamed Import & Export

| Plugin | Features | Change |
| :--- | :--- | :--- |
| Smart Pen | Real-Time Text, Smart Shapes, Gestures | none |
| Lasso Actions | Lookup, Headings, Collection, **[#711](https://github.com/martonpaulo/ink-tools/issues/711), [#712](https://github.com/martonpaulo/ink-tools/issues/712)** | gains two lasso actions |
| Image Editing | unchanged | none |
| **Import & Export** (was Device Link) | Send…, Receive…, Note Editor helper, **[#710](https://github.com/martonpaulo/ink-tools/issues/710)** | display name only |
| Account Sync | unchanged | none |
| Puzzles | unchanged | none |

- Slots: 6 of Ink Tools' 8; none freed.
- Name: the plugin moves files and pages into and out of notes, which is what «Import» and «Export»
  say in the tablet's own words. [#710](https://github.com/martonpaulo/ink-tools/issues/710)'s buttons read «Import Image…» and «Import Page…», so they never
  clash with Lookup's «Insert Image».
- Migration a user sees: the plugin's name changes in Settings and on its buttons after an update in
  place. Settings, saved devices, the LocalSend identity and pending items stay. No sign-in, no
  uninstall. Note Editor: two copy strings. inkctl, registry: nothing. Docs: the display-name rows in
  `product.md`, `plugin-scope.md`, `architecture.md` and the README.
- Weak point: two plugins act on a lassoed picture (Image Editing, and Lasso Actions with [#711](https://github.com/martonpaulo/ink-tools/issues/711) and
  [#712](https://github.com/martonpaulo/ink-tools/issues/712)), so «which plugin acts on my selection?» has two answers.

## Proposal B: five plugins, Image Editing joins Lasso Actions

| Plugin | Features | Change |
| :--- | :--- | :--- |
| Smart Pen | Real-Time Text, Smart Shapes, Gestures | none |
| Lasso Actions | Lookup, Headings, Collection, **Image Editing** (a module), **[#711](https://github.com/martonpaulo/ink-tools/issues/711), [#712](https://github.com/martonpaulo/ink-tools/issues/712)** | absorbs Image Editing |
| **Import & Export** (was Device Link) | Send…, Receive…, Note Editor helper, **[#710](https://github.com/martonpaulo/ink-tools/issues/710)** | display name only, as in A |
| Account Sync | unchanged | none |
| Puzzles | unchanged | none |

- Slots: 5; one freed (3 free of Ink Tools' 8).
- Rule: Lasso Actions acts on any lasso selection (handwriting, pictures, text boxes, a mix); Import &
  Export moves content between the note and files or devices; Smart Pen acts while writing. Each new
  feature has one obvious home.
- Image Editing keeps its button names «Image Editing…» on the lasso and on the toolbar, now
  registered by Lasso Actions, and its view; a module switch turns it on or off.
- Migration a user sees:
  1. Update Lasso Actions (same `pluginID`, so Lookup's settings, picks and downloads stay).
  2. Lasso Actions asks once for `FILE:DELETE`, which Image Editing holds and Lasso Actions does not.
  3. Image Editing's undo history and the originals of pictures edited before: carried only if a last
     Image Editing build copies them to the shared folder; otherwise «Undo» and «Restore Original» do
     not reach edits made before the move. Its Settings choices are set again or copied the same way.
  4. Uninstall Image Editing. No sign-in. Note Editor and registry: nothing; inkctl: nothing
     (Image Editing has no inkctl folder).
- Risk: Lasso Actions' build grows by Image Editing's native module; its size and start time are not
  measured. One crash in the merged plugin stops both lasso feature sets.
- It changes the 2026-11-25 decision that kept Image Editing on its own, and it renames Device Link
  (decision of 2026-11-16, [#369](https://github.com/martonpaulo/ink-tools/issues/369)).

## Proposal C: three plugins, one Note Tools plugin

| Plugin | Features | Change |
| :--- | :--- | :--- |
| Smart Pen | Real-Time Text, Smart Shapes, Gestures | none |
| **Note Tools** (keeps Device Link's `pluginID`) | Lookup, Headings, Collection, Image Editing, Send…, Receive…, Note Editor helper, Puzzles, **[#710](https://github.com/martonpaulo/ink-tools/issues/710), [#711](https://github.com/martonpaulo/ink-tools/issues/711), [#712](https://github.com/martonpaulo/ink-tools/issues/712)** | absorbs four plugins |
| Account Sync | unchanged | none |

- Slots: 3; three freed (5 free of Ink Tools' 8).
- Why Device Link's `pluginID`: its LocalSend identity and saved devices, which the iPhone and the
  Mac trust, cannot move; Lasso Actions' data can be copied.
- Migration a user sees: update Device Link (renamed Note Tools); Lookup's switches, picks and
  downloads, Image Editing's history and Puzzles' kept choices are copied through the shared folder
  or lost; uninstall Lasso Actions, Image Editing and Puzzles; inkctl's `inktools-lasso-actions`
  folder moves; Note Editor's two strings change.
- It is the «superplugin» the 2026-11-25 decision refused: one crash, one stuck host call or one
  update touches every note feature at once; every beta of any feature ships the whole bundle; every
  feature's start code runs at each plugin host start. It also reverses the Puzzles decision of
  2026-11-26.

## Comparison

| | A | B | C |
| :--- | :--- | :--- | :--- |
| Plugins on | 6 | 5 | 3 |
| Free of Ink Tools' 8 | 2 | 3 | 5 |
| Plugins uninstalled | 0 | 1 | 3 |
| Data at risk | none | Image Editing's undo history | Lookup, Image Editing, Puzzles data |
| Sign-ins again | none | none | none |
| Home of [#710](https://github.com/martonpaulo/ink-tools/issues/710) | Import & Export | Import & Export | Note Tools |
| Home of [#711](https://github.com/martonpaulo/ink-tools/issues/711) | Lasso Actions | Lasso Actions | Note Tools |
| Home of [#712](https://github.com/martonpaulo/ink-tools/issues/712) | Lasso Actions | Lasso Actions | Note Tools |
| One plugin per kind of action | no: two act on a lassoed picture | yes | yes, at the cost of one plugin for all |
| Owner decisions it changes | the name Device Link | the name Device Link; Image Editing on its own | the name Device Link; Image Editing on its own; Puzzles on its own; «not one superplugin» |

## Recommendation

**Proposal B.** With [#711](https://github.com/martonpaulo/ink-tools/issues/711) and
[#712](https://github.com/martonpaulo/ink-tools/issues/712), Lasso Actions acts on pictures too, so a
separate Image Editing would leave two homes for one kind of selection. B gives each kind of action
one plugin whose name says what it does, frees one slot, and costs one uninstall and, at most, the
undo history of earlier picture edits. Renaming Device Link to Import & Export answers the doubt
that started this study: [#710](https://github.com/martonpaulo/ink-tools/issues/710) imports a file into the note, which is what the plugin does. C frees
more slots but is the single point of failure the owner already refused.

Once the owner chooses, the choice goes into `docs/decisions.md` and `docs/plugin-scope.md` ›
Plugin grouping, [#710](https://github.com/martonpaulo/ink-tools/issues/710), [#711](https://github.com/martonpaulo/ink-tools/issues/711) and [#712](https://github.com/martonpaulo/ink-tools/issues/712) name their home, and each move (the rename, the Image Editing
module) is its own issue.

## Unknowns

- The size and start time of a merged plugin build: not measured; measure before the merge ships.
- Whether Image Editing's history can be read by Lasso Actions after a copy to the shared folder:
  the cross-plugin read is measured ([#499](https://github.com/martonpaulo/ink-tools/issues/499)),
  this file set is not.
- Whether the tablet shows a renamed plugin's new name after an update in place, without a reinstall:
  Word Lookup's rename to Lasso Actions ([#306](https://github.com/martonpaulo/ink-tools/issues/306))
  is the precedent; recheck it in the next device round.

## Corrections after the study

Read with the decision of 2026-12-03; each line amends the text above.

- **The count holds**: 6 user plugins and Ink Tools Probe today, and no planned feature asks for a new
  plugin, so B ends at 5 user plugins with Probe off day to day.
- **[#712](https://github.com/martonpaulo/ink-tools/issues/712) landed** in `d77c509d` as Lasso Actions' Merge module («Merge Into Picture»); only
  its device check is open. It is no longer a waiting feature.
- **Lasso Actions also hosts planned lasso actions** the feature map left out: [#711](https://github.com/martonpaulo/ink-tools/issues/711), [#678](https://github.com/martonpaulo/ink-tools/issues/678)
  («To Hanzi», «To Pinyin»), [#618](https://github.com/martonpaulo/ink-tools/issues/618) (a lassoed calculation), [#616](https://github.com/martonpaulo/ink-tools/issues/616) («Make Card»), [#620](https://github.com/martonpaulo/ink-tools/issues/620)
  (ask AI about a passage), [#42](https://github.com/martonpaulo/ink-tools/issues/42)'s lasso button (save to the Digest's Telegram sync), and the
  shared [#502](https://github.com/martonpaulo/ink-tools/issues/502) («My languages») and [#503](https://github.com/martonpaulo/ink-tools/issues/503) (language packs).
- **[#710](https://github.com/martonpaulo/ink-tools/issues/710)'s action names are not fixed yet**: «Import Image…» and «Import Page…» above are
  proposals, not decisions.
- **What moves with Image Editing is [#672](https://github.com/martonpaulo/ink-tools/issues/672)'s redesign** of its editor (Cancel, Undo, Redo and Done on top,
  tabs), not only today's editor.
- **Account Sync has nine planned items**, all staying there: [#42](https://github.com/martonpaulo/ink-tools/issues/42), [#372](https://github.com/martonpaulo/ink-tools/issues/372), [#423](https://github.com/martonpaulo/ink-tools/issues/423), [#487](https://github.com/martonpaulo/ink-tools/issues/487),
  [#675](https://github.com/martonpaulo/ink-tools/issues/675), [#680](https://github.com/martonpaulo/ink-tools/issues/680), [#681](https://github.com/martonpaulo/ink-tools/issues/681), [#685](https://github.com/martonpaulo/ink-tools/issues/685), [#714](https://github.com/martonpaulo/ink-tools/issues/714).
- **Gestures ([#270](https://github.com/martonpaulo/ink-tools/issues/270)) depend on Handwriting Language's accessibility service**, an app outside the
  plugins, whose floating button is off ([#617](https://github.com/martonpaulo/ink-tools/issues/617)).

Risks recorded with the decision:

1. Lasso Actions could reach about 23 lasso-menu rows; [#667](https://github.com/martonpaulo/ink-tools/issues/667) (button sub-menus) is unanswered,
   and its fallback, one view listing the actions, removes the one-tap rule. Decided first in
   [#716](https://github.com/martonpaulo/ink-tools/issues/716).
2. [#42](https://github.com/martonpaulo/ink-tools/issues/42) and [#620](https://github.com/martonpaulo/ink-tools/issues/620) span two plugins; [#616](https://github.com/martonpaulo/ink-tools/issues/616)'s daily review page has no home (Puzzles is the
   alternative to a sixth plugin); [#710](https://github.com/martonpaulo/ink-tools/issues/710)'s EPUB route may need a Document-toolbar button.
3. Migration: update Lasso Actions; grant it file delete at the first Image Editing use; pin
   «Image Editing…» in the sidebar again (an inference, to check on the device); uninstall Image
   Editing, whose undo history does not carry over unless a last Image Editing version copies it;
   update Device Link, which shows as Import & Export with its devices kept.
4. Lasso Actions becomes the largest plugin: its size and start time are not measured.
5. Gestures ([#270](https://github.com/martonpaulo/ink-tools/issues/270)) depend on Handwriting Language's accessibility service.
