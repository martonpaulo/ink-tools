# Every Supernote gesture: what it does and what Ink Tools can change

Status: research for [#674](https://github.com/martonpaulo/ink-tools/issues/674), 2026-12-14.
One agent-driven device round on the owner's Manta (firmware
`Chauvet.E103.2610191001.2559_release`, Android 11, API 30) over `inkctl` on USB: the system
Settings and NOTE's own settings read screen by screen, the tablet's own Gesture Guide (Settings ›
Display & Input › Gestures › Gesture Guide, 23 pages), the input devices and key layouts, device
data from the installed system apps, and injected one-finger swipes and taps on a blank test note
in `Note/Tests/` and on the Settings screen. Nothing was installed. The test note was deleted after
the round, the tablet was returned to Files › Note, and `settings list system`, `secure` and
`global` read as before (no line changed). Multi-finger, strip and pen gestures need a hand: the owner checked most of them
the same day (see [What a hand must confirm](#what-a-hand-must-confirm)).

Marks, as in [`../supernote.md`](../supernote.md): **[measured]** on the tablet in this round;
**[official]** the tablet's own Gesture Guide, Settings text or Supernote documentation;
**[community]** a third-party project; **[inference]** reasoned, not run.

## Contents

- [Answer in short](#answer-in-short)
- [1. Where each gesture is decided](#1-where-each-gesture-is-decided)
- [2. The gesture table](#2-the-gesture-table)
- [3. Gesture settings on the tablet](#3-gesture-settings-on-the-tablet)
- [4. Go to last page](#4-go-to-last-page)
- [5. Overrides found feasible](#5-overrides-found-feasible)
- [What a hand must confirm](#what-a-hand-must-confirm)

## Answer in short

- **No tablet gesture can be replaced.** NOTE reads the touch devices itself, not through
  Android's input path, so a gesture sent through that path (`adb shell input`, and an
  accessibility service's `dispatchGesture`, which uses the same path) never reaches NOTE's page
  gestures: injected swipes and side taps left the page at 4 / 4 [measured]. Raw events to the
  touch, strip and side-key devices are refused (`Permission denied`) [measured]. The system strip
  and top-edge gestures belong to the Supernote launcher, and only the system can lock the strip
  (device data) [measured].
- **Many gestures can be configured** in three places: Settings › Display & Input › Gestures, NOTE's
  in-note Settings (Page Turn), and NOTE › Preferences ([section 3](#3-gesture-settings-on-the-tablet)).
- **New actions go on gestures NOTE leaves free.** A plugin's motion listener sees finger touches
  with their tool type while a note is open ([#251](https://github.com/martonpaulo/ink-tools/issues/251)).
  NOTE gives no action to a one-finger double or triple tap or a three-finger tap, so Smart Pen's
  Gestures module ([#270](https://github.com/martonpaulo/ink-tools/issues/270)) can give them one.
  A gesture the owner turns off in NOTE's settings (Page Turn off, two-finger double tap off) is free
  too [inference].
- **«Go to last page» is feasible** as a Gestures action: the plugin reads the page count and calls
  `PluginCommAPI.jumpToPage(count - 1)`; no toolbar press and no accessibility service are needed
  ([section 4](#4-go-to-last-page)). Filed as [#862](https://github.com/martonpaulo/ink-tools/issues/862).

## 1. Where each gesture is decided

| Layer | What it handles | Can Ink Tools change it |
| :--- | :--- | :--- |
| The touch controller (`fts_ts`, multi-touch 1920 x 2560) | Declares keys W, E, U, O, S, L, Z, C, V, M and the arrows, the usual screen-off letter wake keys; `wake_gesture_enabled` is 1 [measured]; none was seen to act [inference] | No |
| The side strips (`fts_slide_ts`, touch 1280 x 880, and `ratta-slide`, a key device) | The strip sends keys: its key layout maps scan codes 183 to 199 and 249 to F13 to F30 [measured] | No: raw events are refused, and `input keyevent KEYCODE_F13` did nothing visible [measured] |
| The Supernote launcher | Sidebar menu, the top menu bar, the strip slides, the eraser and lasso holds, the writing posture; the system can lock the strip for the app on top (device data) [measured] | Configure only, in Settings |
| NOTE | Page turns, the return swipe, two-finger double tap, toolbar drag, the page bar double tap, the quick page bar, pen-tip long press; it reads the touch devices itself (device data) [measured] | Configure only, in NOTE's settings |
| A plugin's motion listener | Sees each finger and pen motion with tool type 1 (finger) or 2 (pen) while a note is open [official, [#251](https://github.com/martonpaulo/ink-tools/issues/251)] | Adds actions; cannot stop NOTE's own action [inference] |
| Other devices | The cover (`hall-key`: sleep, wake), the power key, the pen (`Wacom-pen`) [measured] | No |

## 2. The gesture table

«Override» means replaced by an Ink Tools action; «configured» means picked from the tablet's own
choices; «neither» means fixed. «Free» means the tablet gives it no action, so a plugin can add one.

| Gesture | Where | What it does today | Configurable where | Override, and how | Evidence mark |
| :--- | :--- | :--- | :--- | :--- | :--- |
| One-finger slide down on the right strip | System | Opens the sidebar menu | Settings › Apps › Customize Sidebar picks its items; an Ink Tools app with a launcher activity can be one; Writing Posture moves the strip menu to the other side [inference] | Configured: its items only | [official] guide p. 1; [measured] Customize Sidebar lists Ink Tools Helper; [measured] by hand (owner check): the side menu opened |
| One-finger slide up on the right strip | System | Refreshes the screen | None found | Neither | [official] guide p. 2 |
| One-finger swipe down from the top edge | System | Opens Supernote's top menu bar (not an Android pull-down, which this tablet has none of) | None found | Neither: an injected top swipe opened nothing in NOTE or Settings, so the launcher reads it apart from Android's input path | [official] guide p. 3; [measured] injected |
| One-finger swipe up from the bottom edge | System | Nothing documented | None | Neither: the launcher owns the edges; free only inside NOTE, for a plugin [inference] | [official] absent from the guide; hand check |
| One-finger swipe in from the left or right edge | System, NOTE | Turns the page in NOTE (one-finger page turn); nothing documented elsewhere | NOTE › Settings › Page Turn | Configured | [official] guide p. 18, 21; [measured] injected swipe did nothing |
| One-finger slide up on the left strip | NOTE | Undo | None found | Neither | [official] guide p. 6; [measured] by hand (owner check): the note answered «Nothing to Undo» |
| One-finger slide down on the left strip | NOTE | Redo | None found | Neither | [official] guide p. 7; [measured] by hand (owner check): the note answered «Nothing to Redo» |
| Two-finger hold on the left strip | NOTE | Region eraser (default) or lasso while held | Settings › Display & Input › Gestures › Eraser & Lasso Preferences: on (default), Region Eraser or Lasso | Configured | [official] guide p. 4; [measured] setting; [measured] by hand (owner check): held while the pen passed over a word, it erased the area |
| Two-finger hold on the right strip | NOTE | The same, for the right-hand posture | The same screen, shown for the right posture | Configured | [official] Settings text «Press and hold the right sidebar with two fingers to activate» |
| Two-finger hold on the screen | NOTE | Off by default; region eraser or lasso | Eraser & Lasso Preferences: off (default), Region Eraser or Lasso | Configured; while off, free for a plugin [inference] | [official] guide p. 5; [measured] setting |
| One-finger hold on the screen | NOTE | Nothing documented for a finger | None | Free for a plugin [inference] | [official] absent from the guide |
| One-finger long press on the left (or right) strip, then slide | NOTE | Opens the quick page turning bar: a slide under 22.5 mm turns one page, a longer one several | None found | Neither | [official] guide p. 11 to 13 |
| One-finger swipe left or right on the page | NOTE | Next or previous page | NOTE › Settings › Page Turn: One-finger (default), Two-finger, Off | Configured; with Page Turn off, free for a plugin [inference] | [official] guide p. 18, 21; [measured] setting, injected swipe did nothing |
| Two-finger swipe left or right | NOTE | Next or previous page | Page Turn: Two-finger | Configured | [official] guide p. 19, 22; [measured] setting |
| One-finger tap on the left or right side | NOTE | Previous or next page (part of the one-finger page turn) | Page Turn | Configured | [official] guide p. 20, 23; [measured] injected tap did nothing |
| One-finger swipe up from the top half | NOTE, Documents | Returns to the page before a jump | NOTE › Preferences › Shortcuts › Swipe up to Return to the Previous Page: on (default) | Configured | [official] guide p. 14; [measured] setting |
| One-finger double tap on the page bar's blank part | NOTE | Shows or hides the page number bar | NOTE › Preferences › Display › Double-Tap to Show/Hide: off (default) | Configured | [official] guide p. 10; [measured] setting |
| One-finger double tap on the page | NOTE | Nothing | None | Free: a Gestures action ([#270](https://github.com/martonpaulo/ink-tools/issues/270), default pen 1) | [official] absent from the guide; [community] SnToggle |
| One-finger triple tap on the page | NOTE | Nothing | None | Free: a Gestures action (default eraser 1) | [official] absent from the guide |
| Two-finger tap | NOTE | Nothing | None | Free: a Gestures action | [official] absent from the guide |
| Two-finger double tap | NOTE | Shows or hides the toolbar (full screen) | NOTE › Preferences › Toggle Full Screen › Two-Finger Double-Tap: on (default) | Configured; while off, free for a plugin [inference] | [official] guide p. 8; [measured] setting; [measured] by hand (owner check): hid the toolbar, and showed it again |
| Three-finger tap or double tap | NOTE | Nothing | None | Free: a Gestures action (three-finger tap) | [official] absent from the guide; [community] SnToggle |
| Two-finger spread or pinch | Documents | Zoom in or out; NOTE has no zoom by fingers | None found | Neither in Documents; free in NOTE [inference] | [official] guide p. 15, 16 |
| Two-finger move | Documents, zoomed | Moves the zoomed page | None found | Neither | [official] guide p. 17 |
| One-finger long press on the toolbar, then drag | NOTE | Makes it the floating toolbar | NOTE › Preferences › Toolbar: Main or Floating; NOTE › Settings › Toolbar Position | Configured | [official] guide p. 9; [measured] settings |
| Pen tip long press | NOTE | Quick Page Actions (on) or Quick Insert (off) | NOTE › Preferences › Shortcuts › Long Press with Pen Tip | Configured | [measured] setting |
| Pen side button press and hold | NOTE | Activates the eraser | Settings text «Press and hold the side button to activate» | Configured [inference] | [official] Settings text |
| Swipe down in a file list | Files | Starts a sync | None found | Neither | [official] Files text; not run, as it starts a cloud sync |
| Close or open the cover | System | Sleep or wake | None found | Neither | [measured] `hall-key` device |

## 3. Gesture settings on the tablet

Read on the screens, defaults as found [measured]:

- **Settings › Display & Input › Gestures**: Writing Posture (left or right hand, four pictures per
  side); Eraser & Lasso Preferences («Press and hold the left sidebar with two fingers to activate»
  on, Region Eraser; «Press and hold the screen with two fingers to activate» off); Gesture Guide.
- **NOTE › Settings** (the gear in the toolbar): Page Turn (One-finger swipe or tap, Two-finger
  swipe, Off; One-finger chosen); Toolbar Position (left chosen, top, right, bottom).
- **NOTE › Preferences**: Display (Page Number Bar Position Bottom; Double-Tap to Show/Hide off;
  Toggle Full Screen: Two-Finger Double-Tap on, Show Toolbar Expand Button on); Toolbar (Main
  Toolbar, Floating Toolbar, Compact Mode Pen & Eraser); Shortcuts (Swipe up to Return to the
  Previous Page on; Long Press with Pen Tip: Quick Insert off, Quick Page Actions on).
- **Settings › Apps › Customize Sidebar**: the sidebar menu's items and order; an Ink Tools app with
  a launcher activity appears under Other Items and can be added.

## 4. Go to last page

Verdict: **feasible, as an action of Smart Pen's Gestures module**
([#270](https://github.com/martonpaulo/ink-tools/issues/270)), on any of its four gestures.

- The page jump: the plugin reads the page count (`PluginDocAPI.getCurrentTotalPages()`, not `PluginCommAPI`, as [#862](https://github.com/martonpaulo/ink-tools/issues/862) found in sn-plugin-lib 0.2.3) and calls
  `PluginCommAPI.jumpToPage(count - 1)`, which counts from 0 and moves the open note
  ([`../supernote.md`](../supernote.md#plugins), measured in
  [#220](https://github.com/martonpaulo/ink-tools/issues/220)). The plugin calls it itself: no toolbar
  press, so no accessibility service, unlike the tool actions.
- The gesture: a one-finger double or triple tap or a three-finger tap, which NOTE leaves free. The
  owner picks it in Smart Pen's Settings, as for the tool actions.
- Known limit: right after `jumpToPage`, the next press of the plugins button is lost for about 4 s
  ([#214](https://github.com/martonpaulo/ink-tools/issues/214)).
- The page bar's own jump (tap the page number, type, «Jump to») stays; NOTE's swipe up from the top
  half returns from the jump if it counts a plugin's jump as one [inference, hand check].

## 5. Overrides found feasible

- [#862](https://github.com/martonpaulo/ink-tools/issues/862): «Go to last page» as a Gestures action.
- No other override is feasible: every gesture with a tablet action is fixed or configurable only,
  as [section 1](#1-where-each-gesture-is-decided) shows. The free gestures are already the
  Gestures module's ([#270](https://github.com/martonpaulo/ink-tools/issues/270)).

## What a hand must confirm

The owner's hand check (Inbox card C88, 2026-12-14, Manta, the same firmware) on a test note in
`Note/Tests/`:

- Left strip slides reach undo and redo: the note answered «Nothing to Undo» and «Nothing to Redo»,
  as its strokes were inserted through Probe and are not in the undo history.
- A slide down on the right strip opened the side menu.
- A two-finger double tap hid the toolbar, and a second one showed it again.
- Two fingers held on the left strip while the pen passed over a word erased the area.

Not checked by hand, so their rows keep their marks: the one-finger swipe up from the bottom edge,
erasing with the pen's side button held, and the slide up on the right strip (refresh). Whether a
one-finger double tap reaches Smart Pen while NOTE's own gestures stay on moves to the device round
of [#270](https://github.com/martonpaulo/ink-tools/issues/270), as Smart Pen's Gestures are not on
the tablet yet.
