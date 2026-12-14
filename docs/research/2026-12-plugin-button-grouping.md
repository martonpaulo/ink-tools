# Grouping a plugin's buttons under one menu

Status: research for [#667](https://github.com/martonpaulo/ink-tools/issues/667), 2026-12-14. Measured on
the Manta, firmware `Chauvet.E103.2610191001.2559_release` (3.31.45), PluginHost 1.00.2610150,
`sn-plugin-lib` 0.2.3, with a temporary Ink Tools Probe build (0.0.2 beta 15). The test note lived
under `Note/Tests/` and was removed; the original Probe build was installed again. Vendor material
stays in the session scratch and never in the repository.

**Answer: no.** No shipped call gives a plugin a menu of its own buttons on this firmware. The lasso
menu rule of [#716](https://github.com/martonpaulo/ink-tools/issues/716) is therefore option B: a cap per
module with Settings switches, one tap per row.

## Contents

- [Method](#method)
- [Q1: can a plugin register a parent with child buttons?](#q1-can-a-plugin-register-a-parent-with-child-buttons)
- [Q2: call sequence, surfaces and limits](#q2-call-sequence-surfaces-and-limits)
- [Q3: the fallback view](#q3-the-fallback-view)
- [Q4: recommendation and follow-ups](#q4-recommendation-and-follow-ups)

## Method

The [native survey](2026-11-native-paths.md) found three leads: a `parentId` key in the SDK's button
keys, an `expandMenuItem` key for sidebar buttons, and, in the plugin host's device data, a per-button
list of sub-menu items with a call that registers a sub-button (`registerSubButtonRes`). No
`sn-plugin-lib` call reaches that last one: the plugin's JavaScript bridge offers only register,
modify and unregister.

A temporary Probe build registered four buttons beside its own «Run Command» sidebar button (id 300)
and lasso row (id 301), logged every button press, and removed the four after seven minutes:

| Id | How it was registered | Meant to test |
| :--- | :--- | :--- |
| 310 | `registerButton(1, …)` with `expandMenuItem: 1` (pen) | a button inside the pen menu |
| 311 | `registerButton(2, …)` with `parentId: 301` | the SDK's parent key |
| 312 | the host's sub-button call, parent 301, from Probe's native module | a lasso sub-menu |
| 313 | the host's sub-button call, parent 300, from Probe's native module | a sidebar sub-menu |

All four registrations answered `true`. The note was then lassoed, the «⋯» list opened, and each
parent and row pressed through `inkctl`, with a screenshot after each press.

## Q1: can a plugin register a parent with child buttons?

No.

- `parentId` through `registerButton` is ignored: button 311 showed as its own top-level row, «Probe
  Child Via SDK», after «Run Command» [measured].
- A sub-button registered through the host's own call is stored, but not shown: button 312 added no
  row to the «⋯» list, and a press of its parent «Run Command» opened no menu. The list closed, only
  the lasso toolbar stayed on the screen, and the plugin received the parent's own press (id 301).
  The child cannot be reached [measured].
- The same holds in the sidebar: the note's toolbar Plugins panel showed no «Probe Sub Sidebar», and
  a press of the parent fired id 300 with no menu [measured].
- `expandMenuItem: 1` put button 310 in the toolbar Plugins panel as a normal button, and its press
  reached the plugin [measured]. Whether it also shows inside the pen menu was not opened on the
  screen. In the Note app's device data, no code that builds the pen, eraser, layer, template or
  thumbnail menus reads that key, so it is [inference] that it never does.
- The Note app's lasso list gives a row that has sub-menu items the same press handler as any other
  row, and no code builds a sub-menu view from that list [inference, device data]. This matches the
  measured press above.

Even the host's own call is not a path for a plugin: no `sn-plugin-lib` call reaches it, and the Note
app never shows what it stores.

## Q2: call sequence, surfaces and limits

Not applicable: no surface (toolbar Plugins panel, lasso «⋯» list, sidebar) shows a child button.
Removing a child id (`unregisterButton`) answered `true` and also removes it from its parent's list
[measured]. After the four were removed and the original Probe installed again, the «⋯» list was
back to its 24 rows, ending «Image Editing…», «Run Command» [measured].

## Q3: the fallback view

The fallback the owner set on 2026-12-01: each plugin opens one view listing its actions. For Lasso
Actions it would be one «Lasso Actions…» row whose press opens a full-screen list, one row per
enabled action (name and icon), grouped by module, with the plugin's title bar and its × to close.
A tap on a row runs the action on the kept lasso and closes the view.

The owner did not choose it for the lasso menu: on 2026-12-13 he chose B over this view (option C of
[#716](https://github.com/martonpaulo/ink-tools/issues/716)), as it costs a second tap and a full
screen for every action, where B keeps the one-tap rule.

## Q4: recommendation and follow-ups

- The lasso menu takes [#716](https://github.com/martonpaulo/ink-tools/issues/716) option B: a cap per
  module and Settings switches, only the most used actions on by default, one tap per row.
- Build it: [#860](https://github.com/martonpaulo/ink-tools/issues/860).
- The sidebar and toolbar keep one button per action, as today.
- Check again on a firmware or `sn-plugin-lib` release that documents sub-menus; until then, a
  plugin never sets `parentId` or `expandMenuItem`.
