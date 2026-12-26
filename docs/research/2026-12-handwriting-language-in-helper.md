# Handwriting Language's switch in Ink Tools Helper, with its screen in a plugin

Status: research for [#858](https://github.com/martonpaulo/ink-tools/issues/858), 2026-12-26. A desk study of the
repository on `main` at `f1177c81`: the two apps' code and guidance, the recorded device facts and decisions. No
tablet was used, so the channel of point 1 is not measured; [What the tablet must answer](#what-the-tablet-must-answer)
lists the round that measures it. No code moved, as the issue's non-goal asks.

Marks, as in [`../supernote.md`](../supernote.md): **[measured]** a device fact recorded there or in an earlier study,
with its date; **[code]** read in the repository; **[decision]** a row of [`../decisions.md`](../decisions.md);
**[inference]** reasoned, not run.

## Contents

- [Answer in short](#answer-in-short)
- [Sources](#sources)
- [1. Can the Helper write the language for a plugin](#1-can-the-helper-write-the-language-for-a-plugin)
- [2. Which plugin would hold the screen and the button](#2-which-plugin-would-hold-the-screen-and-the-button)
- [3. What a person installs](#3-what-a-person-installs)
- [4. What it costs the Helper](#4-what-it-costs-the-helper)
- [5. The effect on open work](#5-the-effect-on-open-work)
- [6. The options side by side](#6-the-options-side-by-side)
- [What the tablet must answer](#what-the-tablet-must-answer)
- [Outcomes](#outcomes)

## Answer in short

- **Recommendation: keep the app (option A).** Moving the switch saves an app only for a person who already installs
  the Helper, and each other option costs more than that.
- **A plugin screen with the Helper doing the write (option B) breaks two recorded rules**: «no user tool requires
  another» (2026-11-27) and «the Helper stays optional, every tool works without it» (2026-12-10). It also moves the
  button from the sidebar, which every app shows, into NOTE's Plugins menu.
- **The switch folded into the Helper with its own screen (option C)** keeps the first rule, but makes the Helper
  required for the switch, and the person loses the app's settings and grant once. It fits best after
  [#827](https://github.com/martonpaulo/ink-tools/issues/827) gives the Helper a screen.
- **The channel is likely but not proven**: a plugin writes a request into the shared folder and wakes the Helper with
  an explicit broadcast. A plugin has never sent a broadcast on the tablet, so this stays [inference].

## Sources

Each read on 2026-12-26, in the repository; no outside source was needed.

| Source | What it gave |
| --- | --- |
| [`apps/handwriting-language/AGENTS.md`](../../apps/handwriting-language/AGENTS.md), `src/com/supernotetools/lingo/` | the switch: `LanguageFiles.set`, `Switcher`'s `hw_type_change`, one permission, about 1,900 lines of Java of which the switch is `LanguageFiles`, `LanguageCycle` and `Switcher` |
| [`apps/ink-tools-helper/AGENTS.md`](../../apps/ink-tools-helper/AGENTS.md), `src/com/martonpaulo/inktools/bridge/` | the Helper: no launcher entry, the DUMP-guarded receiver, the boot receiver, the accessibility service that writes `foreground.json` |
| [`../supernote.md`](../supernote.md) › Handwriting recognition language and › Files and sync | the language file, the plugin file guard, the shared folder read by two plugins, routes outside the plugin file API |
| [`2026-11-handwriting-language-route.md`](2026-11-handwriting-language-route.md) | the tablet's own route; a plugin's native module may send the broadcast [inference] |
| [`../storage.md`](../storage.md) | the shared folder and its owners |
| [`../decisions.md`](../decisions.md), rows of 2026-11-25, 2026-11-27, 2026-12-06, 2026-12-10 and 2026-12-15 | the rules the options meet or break |
| [#825](https://github.com/martonpaulo/ink-tools/issues/825), [#494](https://github.com/martonpaulo/ink-tools/issues/494), [#727](https://github.com/martonpaulo/ink-tools/issues/727), [#729](https://github.com/martonpaulo/ink-tools/issues/729), [#669](https://github.com/martonpaulo/ink-tools/issues/669), [#780](https://github.com/martonpaulo/ink-tools/issues/780), [#827](https://github.com/martonpaulo/ink-tools/issues/827), [#934](https://github.com/martonpaulo/ink-tools/issues/934) | the open work the options change |

## 1. Can the Helper write the language for a plugin

What is known:

- A plugin's own file calls cannot write `/sdcard/.data/dictionary/default/`: the plugin file guard denies it
  [measured, 2026-11-16]. A child process and the system Documents provider did write it, but such a route suits one
  device and would likely fail review ([`../supernote.md`](../supernote.md), [#6](https://github.com/martonpaulo/ink-tools/issues/6)).
- An app with All-files access writes it and broadcasts `hw_type_change` in 6 to 10 ms [measured, 2026-11-16]. The
  Helper holds that access already, for `foreground.json` [code].
- Every plugin with the file permissions reads and writes the shared folder `.data/plugin/inktools-shared/`
  [measured, 2026-11-27, [#499](https://github.com/martonpaulo/ink-tools/issues/499)], and every plugin reads the
  Helper's `foreground.json` there ([#771](https://github.com/martonpaulo/ink-tools/issues/771)). So the folder already
  carries data from the Helper to the plugins. The other way, a plugin to the Helper, has never run.

The three channels the issue names:

| Channel | How | Wakes a stopped Helper | Who else can use it | Verdict |
| --- | --- | --- | --- | --- |
| A shared file the Helper watches | the plugin writes `language-request.json`; a `FileObserver` in the Helper reads it | no: a watcher needs a live process, and the Helper lives only while its accessibility service is on | plugins and apps with All-files access | works only for a person who turned the service on [inference] |
| A broadcast | the plugin's native module sends an explicit broadcast to a new Helper receiver, with `FLAG_INCLUDE_STOPPED_PACKAGES` as `inkctl` does | yes | any app, since the receiver cannot be guarded against apps as `CommandReceiver` is by DUMP | works if PluginHost lets a native module send it [inference, never run] |
| A bound service | the plugin binds to a Helper service | yes | any app | more code than a broadcast for one call with no answer [inference] |

The best form is the two together: the plugin writes the code into a request file in the shared folder, which only
plugins and apps with All-files access can write, then sends a broadcast with no data, which only wakes the Helper.
The Helper then reads the file, checks the code as `LanguageFiles` does today (`^[a-z]{2}_[A-Z]{2}$`, an installed
pack), writes the language and broadcasts `hw_type_change`. A forged request can at most pick another installed
language.

Delay from the press to the new language: not measured. The parts known are 6 to 10 ms for the write and the broadcast;
a broadcast that starts a stopped process usually adds a few hundred milliseconds on Android [inference].

## 2. Which plugin would hold the screen and the button

- **Smart Pen** (stale in the issue: its Real-Time Text, which depended on the language, leaves Smart Pen,
  [#934](https://github.com/martonpaulo/ink-tools/issues/934), decision of 2026-12-15). It is still the plugin that
  acts on the pen while writing (decision of 2026-11-25), and the recognition language is about writing. It is the
  best fit.
- **Lasso Actions** acts on a lassoed item. A language switch has no lasso, so it breaks the grouping rule.
- **A Settings row** alone is reached in three or more taps, slower than today's sidebar tap.

Either way the button moves: a plugin's button shows in NOTE's toolbar «Plugins» menu [measured, 2026-11-25], while
the app's icon is in the sidebar, which opens over every app, Email and To-Do included [measured, 2026-11-16]. The
switch would no longer be reachable outside NOTE.

## 3. What a person installs

| Person | Today | Option B | Option C |
| --- | --- | --- | --- |
| Uses only the switch | Handwriting Language, 1 app | Smart Pen and the Helper, 1 plugin and 1 app | the Helper, 1 app |
| Uses the switch and the Helper's parts (the app in front, the firmware check) | 2 apps | 1 plugin and 1 app | 1 app |
| Has Handwriting Language installed | — | must uninstall it, else two apps write the one file | the same |

A person who has Handwriting Language installed loses its settings (the languages in the cycle) and its All-files
grant once, as for the id change of [#825](https://github.com/martonpaulo/ink-tools/issues/825): Android sees a new
app. The Helper's grant carries over.

## 4. What it costs the Helper

- **Stale in the issue**: «a developer tool today». The decision of 2026-12-10 already makes the Helper an optional user
  tool with a status screen ([#827](https://github.com/martonpaulo/ink-tools/issues/827)). What stays true: the Helper
  has no screen and no launcher entry today, and its build fails when one is added [code].
- Option B adds one receiver and the language write, about 320 lines with `LanguageFiles`, `LanguageCycle` and `Switcher` moved, and makes every user
  of the switch install the Helper. It breaks «no user tool requires another» and «the Helper stays optional»: the
  owner would have to change both rows.
- Option C adds the same, plus the screen and a launcher entry named «Handwriting Language» beside the Helper's. A
  person who wants only the switch then installs an app that also holds a boot receiver, an accessibility service
  (off until turned on) and the PluginHost bridge. Each part asks for nothing more, but it is more code to trust.
- The Helper's package `com.martonpaulo.inktools.bridge` stays, never renamed [code].

## 5. The effect on open work

| Issue | Option A | Option B or C |
| --- | --- | --- |
| [#825](https://github.com/martonpaulo/ink-tools/issues/825), the new id | goes on | not needed: its work, size S, is lost if done first |
| [#494](https://github.com/martonpaulo/ink-tools/issues/494), install with no adb | goes on | moves to the Helper, whose screen must open the All-files screen as Handwriting Language's does |
| [#727](https://github.com/martonpaulo/ink-tools/issues/727), follow «My languages» | goes on, in Java | B: the plugin reads the list in TypeScript, so the Java reader is not needed; C: in the Helper's Java |
| [#729](https://github.com/martonpaulo/ink-tools/issues/729), read the pack store | goes on | moves with the switch |
| [#669](https://github.com/martonpaulo/ink-tools/issues/669), the sidebar entry | goes on | B: no sidebar entry, so it closes; C: moves to the Helper's second entry |
| [#780](https://github.com/martonpaulo/ink-tools/issues/780), the Settings standard | goes on | B: the plugin's ui-kit screen meets it already; C: the Helper's screen needs it |

## 6. The options side by side

| | A: keep the app | B: plugin screen, Helper writes | C: switch inside the Helper |
| --- | --- | --- | --- |
| A real example | the sidebar's «Handwriting Language» opens its screen; «Switch to Next Language» writes `pt_BR` | in a note, Plugins › Smart Pen › «Switch to Next Language»; the Helper writes `pt_BR` | the sidebar's «Handwriting Language» opens the Helper's screen, which writes `pt_BR` |
| Apps for a switch-only person | 1 | 2 (a plugin and an app) | 1 |
| Reachable from | every app | NOTE only | every app |
| Recorded rules | meets all | breaks two rows of [`../decisions.md`](../decisions.md) | meets them; the Helper is no longer optional for the switch |
| Not proven | nothing | the plugin's broadcast and the delay | nothing new: the write is today's code |
| Migration | none | uninstall the app, lose its settings | the same |
| Work | none | about 320 lines in the Helper, a plugin screen, a device round | about 320 lines and a screen in the Helper, after [#827](https://github.com/martonpaulo/ink-tools/issues/827) |

The best reason against the recommendation: C would leave the owner, who has both apps, with one fewer app. If that
matters more than the migration, C is the choice, built after
[#827](https://github.com/martonpaulo/ink-tools/issues/827).

## What the tablet must answer

Only for option B, on the Manta, with test files under `Note/Tests/` only:

1. A plugin's native module sends an explicit broadcast to a test receiver of the Helper with
   `FLAG_INCLUDE_STOPPED_PACKAGES`: does the receiver run, with the Helper stopped and with it running?
2. The Helper reads a request file a plugin wrote in the shared folder.
3. The time from the button's press to the new code file, read from both logs, ten presses.

## Outcomes

- **The recommendation**: [#858](https://github.com/martonpaulo/ink-tools/issues/858) stays open for it: where Handwriting Language's
  switch lives, in its own app, in a plugin screen with the Helper, or in the Helper. One owner decision with the three options above; the vision artifact
  carries it, as the project's process rule says.
- **The channel on the Manta** (the issue's second criterion): nothing to adopt: the round above is needed only if the
  owner picks B; it waits for the Mac, which drives the tablet.
- **Stale lines of the issue**: nothing to adopt in code. Point 2 names Real-Time Text, which leaves Smart Pen
  ([#934](https://github.com/martonpaulo/ink-tools/issues/934)); point 4 calls the Helper a developer tool, which the
  decision of 2026-12-10 changed; «plugins and the Helper already share data through files» is true only from the
  Helper to the plugins ([#771](https://github.com/martonpaulo/ink-tools/issues/771)).
- **Comments on the issues of point 5**: nothing to adopt now: the issue asks for them once the owner decides.
