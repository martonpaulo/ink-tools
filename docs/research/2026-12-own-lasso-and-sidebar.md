# Reordering the lasso menu, an own lasso and an own sidebar

Status: research for [#872](https://github.com/martonpaulo/ink-tools/issues/872), 2026-12-14. Written from
`sn-plugin-lib` 0.2.3 (the source in a plugin's `node_modules`) and from the measurements already
recorded in [`supernote.md`](../supernote.md) and the
[grouping note](2026-12-plugin-button-grouping.md). No tablet round was run for this note; a claim with
no measurement says so. Marks as in `supernote.md`: **[measured]**, **[source]**, **[inference]**.

The preview of the imitated submenu is the [lasso menu preview](https://claude.ai/artifact/4P198arcunDyCUynD6g2vz).
[#860](https://github.com/martonpaulo/ink-tools/issues/860) waits for the owner's look at it.

## Contents

- [Answers in short](#answers-in-short)
- [Q1: reorder or hide the native lasso items](#q1-reorder-or-hide-the-native-lasso-items)
- [Q2: an own lasso](#q2-an-own-lasso)
- [Q3: an own sidebar or panel](#q3-an-own-sidebar-or-panel)
- [Q4: cost and what a firmware update breaks](#q4-cost-and-what-a-firmware-update-breaks)
- [Recommendation](#recommendation)

## Answers in short

| Question | Answer | Basis |
| :--- | :--- | :--- |
| Reorder or hide the native lasso items? | No. A plugin owns only its own rows. | [source] no call; [measured] a row that does not match stays, gray |
| An own lasso (select, then its own menu)? | Selecting by code yes; a menu of its own on the note, only as a full-screen view or a native overlay window. | [source] `lassoElements`; [measured] plugin view and overlay window |
| An own sidebar or panel? | No sidebar. A full-screen plugin view, a floating overlay, or an app's launcher icon in the sidebar. | [source], [measured] |
| Firmware risk | Highest for overlay and host-internal calls; lowest for the documented calls. | [inference] |

## Q1: reorder or hide the native lasso items

No.

- `registerButton(type, appTypes, button)` takes only a button of type 1 (sidebar), 2 (lasso toolbar)
  or 3 (document selection toolbar). It adds one row of the plugin's own; its keys are an id, a name,
  an icon, `editDataTypes` and `showType` (`PluginManager.ts`, `bean/PluginButton.ts`) [source].
- The only calls on a button are `unregisterButton`, `getButtonState`, `setButtonState` and the
  `modifyButton` pair. None reads or changes a row the host owns [source].
- The «⋯» list is shared by every plugin, in one order the host decides; a plugin's own row can be
  neither moved nor hidden by the plugin, only registered or removed [measured, `supernote.md`,
  2026-11-15, [#107](https://github.com/martonpaulo/ink-tools/issues/107)].
- A row whose `editDataTypes` do not match the lasso is gray and stays [measured, 2026-11-16]. So a
  plugin cannot hide even its own row for a lasso; it can only leave it out of registration.
- A parent with children is not shown on this firmware [measured,
  [#667](https://github.com/martonpaulo/ink-tools/issues/667)].

What a plugin can do is register fewer rows, which is the lasso rule of
[#716](https://github.com/martonpaulo/ink-tools/issues/716) and the «More…» row.

## Q2: an own lasso

Two parts: selecting, and the menu after it.

- **Selecting by code works.** `lassoElements(rect)` selects what lies in a rectangle, and
  `getLassoRect`, `getLassoElements` and `clearLasso` read and clear it; Smart Shapes already lassoes a
  stroke by its rect to delete it with the undo history kept
  ([`snap.ts`](../../plugins/smart-pen/src/modules/shapes/snap.ts)) [source, measured].
- **The host shows its own lasso box and toolbar after that selection**, and the plugin's lasso rows
  are the «⋯» list [measured]. So a code selection leads to the same menu; it does not open a menu
  of the plugin's own.
- **A menu of its own on the note needs a window of its own.** Two exist:
  - The plugin view: one full-screen `TYPE_PHONE` window, never smaller [source, device data,
    `supernote.md`]. It leaves the lasso box and toolbar on the page when closed [measured, Manta,
    2026-12-14]. This is the «More…» list of the preview.
  - A native overlay window (`TYPE_APPLICATION_OVERLAY`) from the plugin's own native code. SnapMark
    floats one over every app, and Lingo's overlay stayed visible and tappable over the note
    [measured, 2026-11-16]. `sn-plugin-lib` has no call for it.
- **Drawing the selection itself.** A plugin view receives the pen as a pointer when it takes the
  touch responder [inference, [#226](https://github.com/martonpaulo/ink-tools/issues/226)]. A
  transparent full-screen view could therefore catch a pen loop, run the same `lassoElements` and show
  its own menu. It would hide the note below it while open and would have to match the native lasso's
  gestures by hand [inference]. Not tried.

Cost: a full-screen view is cheap and documented; a native overlay is a second native layer in
`com.ratta.supernote.pluginhost` that Ratta does not document.

## Q3: an own sidebar or panel

- The sidebar belongs to the host. A plugin gets one button per `registerButton(1, …)`, shown in the
  Plugins panel as an icon and a name; the row cannot be restyled or outlined, and `bgColor` and `color`
  change nothing [measured, [sidebar button note](2026-11-sidebar-button-state.md)].
- `expandButton` 1 to 5 on a sidebar button is documented as extending the pen, eraser, layer, template
  or thumbnail menus [source]. It showed as a normal Plugins-panel button with `expandMenuItem: 1`; whether
  it also shows inside the pen menu was not opened on screen [measured in part, grouping note].
- A button that opens a view gives the plugin its own panel: `showType` not 0, then
  `showPluginView()` and `closePluginView()`; the view is full screen, with a transparent ground when the
  plugin draws it that way [source, [measured, [#103](https://github.com/martonpaulo/ink-tools/issues/103)]].
- An Android app's **launcher icon** is added to the sidebar by the tablet itself, listed in Settings ›
  Apps › Customize Sidebar [measured, 2026-11-16, Lingo]. It opens the app, not a panel over the note.
- A floating overlay button works over every app [measured, 2026-11-16], and is the only way to a
  control that is always on screen. It was removed from the Lingo app before
  ([#740](https://github.com/martonpaulo/ink-tools/issues/740)).

## Q4: cost and what a firmware update breaks

| Route | Cost | Breaks on a firmware update |
| :--- | :--- | :--- |
| Fewer rows and a «More…» row (documented calls) | Small: a Settings switch per action and one view | Only if the lasso toolbar API changes; the same risk as every plugin |
| Plugin view as the plugin's panel | Small: the plugin already ships one | Window size and Back handling are host details; `supernote.md` records both |
| Own lasso with a transparent view | Medium: gestures, hit tests, the note hidden below | Depends on pen input reaching the view, an [inference] not yet measured |
| Native overlay window | Medium to large: native code, a permission, no documented call | High: it relies on `PluginHostService` internals and on the overlay appop |
| Launcher icon in the sidebar | Small, but it opens an app, not a panel | Depends on Customize Sidebar, a host screen |

Every row but the first two rests on a host detail Ratta may change without notice [inference].

## Recommendation

Keep option B of [#716](https://github.com/martonpaulo/ink-tools/issues/716): short lists, a «More…» row and
one plugin view, all on documented calls. Do not build an own lasso or an overlay: the gain over
«More…» is one tap, the cost is a second native layer. If the owner wants the own lasso anyway, the first
step is a measurement of pen input in a transparent plugin view
([#226](https://github.com/martonpaulo/ink-tools/issues/226)), which needs the tablet.
