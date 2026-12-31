# Smart Pen — agent guidance

Scoped guidance for `plugins/smart-pen/`. Inherits the repository root `../../AGENTS.md`; this file
holds only what is specific here. A `CLAUDE.md` symlink points at this file.

## Status

**Built in the cloud, not yet on the device** ([#305](https://github.com/martonpaulo/ink-tools/issues/305), from [#144](https://github.com/martonpaulo/ink-tools/issues/144) and [#253](https://github.com/martonpaulo/ink-tools/issues/253)).
On the tablet the plugin is called **Smart Pen**; `smart-pen` is its folder, gate, workflow and tag
prefix. It grew from Real-Time Conversion and keeps its `pluginID` (`c4f1drtuzuh0f50a`) and
`pluginKey` (`RealTimeConversion`, also `package.json` and `app.json` `name`), so the tablet updates
it in place; the old Smart Shapes plugin (`SmartShapes`) must be uninstalled from the tablet, or both
would draw shapes. Log lines start `SmartPen:`.

## Modules

`src/modules.ts` is the table: one row per module, with its switch in Settings (`App.tsx`). A module
that is off is never registered: no button, no pen listener.

- **Real-Time Text** (`src/modules/text/`, [#184](https://github.com/martonpaulo/ink-tools/issues/184) to [#188](https://github.com/martonpaulo/ink-tools/issues/188)): the sidebar buttons «Real-Time Text»
  (the mode, `buttons.ts`) and «Undo Conversion»; a lassoed paragraph becomes text with the
  tablet's own «Recognize as Text», so no plugin adds a lasso «Convert to Text» ([#609](https://github.com/martonpaulo/ink-tools/issues/609)). `setButtonState` in sn-plugin-lib 0.2.3 only enables or
  disables a button, so the mode shows by its icon (`assets/mode-on.png`, the glyph in a rounded square outline; `assets/mode-off.png`, the plain glyph; one fixed name, [#632](https://github.com/martonpaulo/ink-tools/issues/632)),
  registered again under the same id on each change (never unregistered first, which drops a toolbar pin, [#870](https://github.com/martonpaulo/ink-tools/issues/870)), and a toast says it in words. The engine (the word-end rule, what
  stays handwriting, the conversion, the undo) is `ink-core`'s `@ink-tools/ink-core/conversion`
  (`packages/ink-core/src/conversion/`); its pure tests run in the packages gate, and the tests that
  drive it over the fake tablet, which checks page writes with the real SDK's schema, run here.
- **Smart Shapes** (`src/modules/shapes/`, [#253](https://github.com/martonpaulo/ink-tools/issues/253)): a stroke held still at its end becomes a clean
  triangle, circle, square, rectangle or arrow; a figure under that shape's own smallest size stays
  ink ([#850](https://github.com/martonpaulo/ink-tools/issues/850)).
  `hold.ts`, `guard.ts` and `recognize.ts` come from Snap v0.9.0 (MIT), as [`NOTICE.md`](NOTICE.md)
  records; keep the notice with any copied code. Replace order: wait for the pen to lift, save the
  stroke, delete it (through the lasso when it holds that stroke alone, else by its number; by its
  number too when the page's last element is still that stroke after the lasso delete, as for a
  replayed stroke, [#477](https://github.com/martonpaulo/ink-tools/issues/477)), insert
  the shape with `insertGeometry`; a failed insert writes the stroke back.
- **Gestures** (`src/modules/gestures/`, [#270](https://github.com/martonpaulo/ink-tools/issues/270)): a finger double, triple,
  two-finger or three-finger tap picks a tool; Settings maps each to pen 1 to 3, eraser 1 or 2,
  lasso, undo, redo, Go to Last Page or nothing (defaults: double tap pen 1, triple tap eraser 1).
  Go to Last Page ([#862](https://github.com/martonpaulo/ink-tools/issues/862)) reads the page
  count with `getCurrentTotalPages` and calls `jumpToPage` from the plugin, so it needs no
  requirement below; a failed read or jump is logged and held in ui-kit's Error state. `detect.ts` reads
  the motion listener and ignores a finger touch within the palm guard after the pen's last motion;
  its timings are [inference] until a device round measures them. A gesture writes
  `tool-request.json` in the Ink Tools shared folder, naming the toolbar button's content
  description, and the accessibility service of [#270](https://github.com/martonpaulo/ink-tools/issues/270)'s [mac] Task presses it (Handwriting Language's watcher, which it was to extend, was removed in [#740](https://github.com/martonpaulo/ink-tools/issues/740)). `requirement.ts` declares
  what the tool actions need in data (the shared folder's file permissions and that service, known by its
  `handwriting-language-ready.json` in the same folder); with one missing no tool action acts, and
  Settings shows them as unavailable with the step that fixes it
  ([#245](https://github.com/martonpaulo/ink-tools/issues/245)).
- **Table** (`src/modules/table/`, [#876](https://github.com/martonpaulo/ink-tools/issues/876)): the sidebar button «Insert Table…» opens the Table view
  (`src/view.ts` says which screen the one plugin view shows), where the rows and columns are
  chosen; `insert.ts` inserts ink-core's `tableOutline` as one open `GEO_polygon`, selected after
  the insert so the lasso moves or resizes it at once. The host's point limit for one polygon is
  [inference] until a device round inserts a 10 x 10 table.

## How the modules share the pen

`src/pen.ts` is the one pen-up listener. Smart Shapes decides first on each stroke; a stroke it
replaced never reaches Real-Time Text, so a shape is never also converted. A stroke it kept goes on
to Real-Time Text, which frees it; with Real-Time Text not listening, Smart Shapes frees it. With
neither module listening the device listener is removed.

## Settings

`src/needs.ts` declares what each module needs through ui-kit's shared checkers ([#866](https://github.com/martonpaulo/ink-tools/issues/866)):
Real-Time Text, Smart Shapes and Table need Read Files and Modify Files. A permission the host refused when a module
asked for it (`noteRequest`, kept in memory) is the status line of a module that is on; one not asked yet reads as
«Ask Every Time», which each module asks at its first use, so it stops nothing. The check runs only as Settings opens:
a refusal while Settings stays open shows at its next opening. Gestures declares none there, as Go to Last Page runs
without them and its own check (`requirement.ts`) already says what its tool actions need.

`src/settings.ts` owns the file's shape: `modules` (one switch each, all on by default), `text` and
`shapes`. plugin-files' settings store keeps it in the private plugin folder's `settings.json`
(`src/profile.ts`), through the plugin's own native file module, `SmartPenFiles`
(`native/com/smartpen/files/SmartPenFilesPackage.java`, built by `scripts/native-build.cjs`). A
switch of a module a newer build added is kept and written back. The old plugins kept their
settings in memory only, so nothing migrates from them; a file with one
`shapes.minSizeMm` for every shape gives it to each shape ([#850](https://github.com/martonpaulo/ink-tools/issues/850)). `src/runtime.ts` applies a change: each module's
settings in memory, and each switch that changed starts or stops its module.

## Rules

- Every SDK call goes through `@ink-tools/sn-adapter/official`, gathered in each module's
  `device.ts`; the rest take their host as a parameter, so the tests drive them with fakes and
  synthetic strokes.
- Nothing runs while the pen is down: the work starts at pen-up. Real-Time Text's motion listener
  only notes down and up, so a conversion's `reloadFile` never runs mid-stroke
  ([#296](https://github.com/martonpaulo/ink-tools/issues/296)), and it waits while the next word is
  being written, as a reload then split that word ([#631](https://github.com/martonpaulo/ink-tools/issues/631)). A failure keeps the handwriting and
  is logged; never a success-shaped default.
- A group of one or two strokes that reads no text joins the next word on its line, so a stray part
  of a word is not left as ink ([#633](https://github.com/martonpaulo/ink-tools/issues/633)); when the
  joined word reads no text either, the next word converts alone.
- A word on the line of the last converted box, right of its start and within `LINE_GAP_SHARE`
  letter heights of its last word, joins that box with a space, in one page change; «Undo
  Conversion» gives back the word and the box's earlier text. A box edited or removed since is
  never written over ([#611](https://github.com/martonpaulo/ink-tools/issues/611)).
- Turning Real-Time Text off removes its pen-up listener at once and drops the open words untouched.
- Permissions: `FILE:READ` (page size, the stroke) and `FILE:WRITE` (the page change, code 1501
  without it, [#148](https://github.com/martonpaulo/ink-tools/issues/148)); a no-view button needs both «Always Allow» ([#170](https://github.com/martonpaulo/ink-tools/issues/170)).
- Keep React Native 0.79.2, React 19.0.0 and `sn-plugin-lib` 0.2.3 exact: PluginHost fixes them.
  Never change `pluginID` or `pluginKey`.
- Before an `sn-plugin-lib` call, read the recorded gotchas in `../../docs/research/plugin-brief/brief.md` and
  `../../docs/supernote.md`.

## Device round

Open, for the Mac: install Smart Pen over Real-Time Conversion and uninstall Smart Shapes with
`inkctl`; the module switches across a restart; shapes and word-by-word conversion together on one
page; «Undo Conversion». From Real-Time Conversion: does `event_pen_up` arrive with no view open
after a sidebar press; does a re-registered sidebar button show its new icon; the idle, grace and
ratio defaults. From Smart Shapes:
whether one undo brings a replaced stroke back.

More favorite pens ([#874](https://github.com/martonpaulo/ink-tools/issues/874), D206 B): `sn-plugin-lib`
only reads the pen, so the round measures a toolbar press. Count the pen favorites `inkctl snapshot`
lists (`pen_1`, `pen_2`, …) and record that limit in `docs/supernote.md`; then, for each, `inkctl click`
it and read `inkctl plugin action smart-pen read-pen` (`getPenInfo`'s type, color and width) to see
whether the current pen changed in one press.

Pen replay ([#298](https://github.com/martonpaulo/ink-tools/issues/298)): `src/actions.ts` runs
`record-pen` and `replay-pen` on sn-adapter's action channel, ticked by `SmartPenTicks` with no view
open, from `action.json` in `.data/plugin/inktools-smart-pen/`. Once per release the owner writes a
word and holds a circle 1 s after `inkctl ink record start`; `inkctl ink record stop FILE`
saves the tape; with every module off, `record start` refuses, as nothing would hear the pen
([#449](https://github.com/martonpaulo/ink-tools/issues/449)). A round that switches a module off
turns it on again before it ends. Each round replays the tape with
`inkctl ink replay FILE --plugin smart-pen` on a
fresh mode start (a converter that saw EMR points from the real pen keeps reading EMR).

## Build and test

```sh
npm run validate   # lint, types, Jest: the modules, the router, the settings file, both modules over fakes
npm run build      # build/outputs/RealTimeConversion.snplg with its app.npk; the device build is the CI prerelease
```
