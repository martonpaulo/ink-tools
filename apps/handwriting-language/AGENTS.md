# Lingo app — agent guidance

Scoped guidance for `apps/handwriting-language/`. Inherits the repository root `../../AGENTS.md`. A `CLAUDE.md`
symlink points at this file.

## What it is

A small sideloaded Android app, not a plugin ([#157](https://github.com/martonpaulo/supernote-tools/issues/157), the owner's choice in
[#151](https://github.com/martonpaulo/supernote-tools/issues/151)), that switches the tablet's
handwriting recognition language for every app. Its internal name is «Lingo» (owner,
[#160](https://github.com/martonpaulo/supernote-tools/issues/160)); it was «Dialect» until `0.1.0-beta.1`. The tablet shows the feature name «Handwriting
Language» and «Handwriting Language Settings» ([#176](https://github.com/martonpaulo/supernote-tools/issues/176)). The folder, gate, workflow
and tag prefix say `handwriting-language` ([#194](https://github.com/martonpaulo/ink-tools/issues/194)).
Its one surface is the app's screen, with its About page ([#740](https://github.com/martonpaulo/ink-tools/issues/740), owner, 2026-12-06); Git history keeps the
overlay surface removed there.

- **The app's screen** (`SettingsActivity`, the one launcher entry, «Handwriting Language»,
  with its icon `res/drawable/ic_launcher.xml`): the sidebar lists it by itself and opens it
  ([#246](https://github.com/martonpaulo/ink-tools/issues/246)). It is drawn with the Supernote's
  native controls, as the plugins' ui-kit draws them ([#275](https://github.com/martonpaulo/ink-tools/issues/275)):
  the black title bar with the drawn × to close at the leading edge (Back closes it too) and the
  title centered on its full width, the native text style of each role in regular weight, the
  active language as a value row with «Switch to Next Language» as an action row of its group
  ([#272](https://github.com/martonpaulo/ink-tools/issues/272)), a chevron row «Languages in the Cycle» showing how many are in it, «3 of 6», which opens
  `CycleActivity`, a page of its own with a switch row (the native pill with «ON» or «OFF» beside it) for each installed
  language, since six of them do not fit the Nomad beside the other rows ([#793](https://github.com/martonpaulo/ink-tools/issues/793)); the row is gray and does not open while the
  languages are not read, and the note under it says why; a chevron row that opens Settings › Handwriting Recognition
  Language, a missing permission as ui-kit's Needs state (what is missing in the row-title role, why in the hint style, one primary
  button to the system screen that grants it, [#258](https://github.com/martonpaulo/ink-tools/issues/258)), and a failed switch as its Error state (what failed, the reason, what to try, Retry and Close; the words in `Copy`, `ProblemStatesTest` checks them against `problem.ts`). Another error shows in ink beside the control whose action failed. It is a plain sentence with the
  next step, from `Copy`; the detail stays in the `LingoApp` log line, an `InternalFailure` log for a failed read or write of
  the language folder ([#280](https://github.com/martonpaulo/ink-tools/issues/280), [#294](https://github.com/martonpaulo/ink-tools/issues/294)). A tap redraws only its own rows; the
  page is rebuilt when it shows again or an error or note comes or goes
  ([#281](https://github.com/martonpaulo/ink-tools/issues/281)). Each section is one group,
  as ui-kit's `RowGroup` draws it: the caption, smaller and gray, at the bottom of its box, its rows of the
  native height with the light dotted line between two of them, its note under the last row,
  and the solid line after the group; permissions and errors follow under the group. The page
  keeps the native side margin. A language shows only its
  name, never its code such as `pt_BR`, which stays in the log and the preferences (owner,
  [#275](https://github.com/martonpaulo/ink-tools/issues/275)). The one-tap switch with nothing on screen is gone (owner,
  2026-11-25).
- **My Languages** (`MyLanguagesActivity`, [#727](https://github.com/martonpaulo/ink-tools/issues/727)), a chevron row in the cycle's group: the one list every Ink Tools tool
  follows, as ui-kit's `MyLanguages.tsx` draws it (owner, 2026-12-06): each language with «Move Up» and «Remove», then
  «Add Language» (`AddLanguageActivity`, the installed handwriting languages not in the list). The words are ui-kit's,
  checked by `MyLanguagesCopyTest`; the file is `MyLanguagesFile`, its text sn-adapter's `MyLanguages`, the Java twin
  of ink-core's reader that runs the shared case table.
- **The About page** (`AboutActivity`, a second page opened by the first page's last row «About»,
  since the first page has no room left and never scrolls, [#766](https://github.com/martonpaulo/ink-tools/issues/766)): the version and
  «Show Developer Tools», off by default and kept in `Prefs`; while it is on, the plugins'
  Developer Tools: Logs (`LogsActivity`, the run log newest first in one bordered box that scrolls),
  Export Logs (`/sdcard/EXPORT/handwriting-language-logs-<yyyymmdd-hhmmss>.txt`, under All-files
  access, its path or the failure in the group's note) and Turn Off Developer Tools. Detailed Logs
  is left out: no call answer here for it to widen. Every log line goes through `AppLog`, to logcat
  and to `RunLog` (pure Java, `RunLogTest`), in plugin-files' format, header and file name; the words
  are ui-kit's `DEVELOPER_TEXT`, checked by `DeveloperCopyTest`.

## How the switch works

The device facts live in [`../../docs/supernote.md`](../../docs/supernote.md#handwriting-recognition-language)
and the study [`../../docs/research/2026-11-handwriting-language.md`](../../docs/research/2026-11-handwriting-language.md).
In short: the active language is one empty file named with its code in
`/sdcard/.data/dictionary/default/`; recognition reads it on each call.

- `LanguageFiles.set` creates the new file first, then deletes every other code file, so the folder
  is never empty (an empty folder reads as `en_US`). A file whose name is not a code is left alone.
- Only an installed pack (a code folder in `/sdcard/.data/dictionary/resources/`) can be set.
- After the write, `Switcher` broadcasts `hw_type_change`, as the Settings app does.
- The cycle order: the languages of My Languages first, in the person's order, then the fixed
  `LanguageCycle.DEFAULT` (`pt_BR`, `en_US`, `es_ES`), then the other installed codes alphabetically; the
  cycle page chooses which codes are in it ([#727](https://github.com/martonpaulo/ink-tools/issues/727)).
- Each switch logs one line with the tag `LingoApp`, through `AppLog`:
  `surface=screen from=pt_BR to=en_US ms=6`, or `surface=screen error=…`.

## Permissions

One special permission, All-files access (no network permission, no other app's data), granted on the
system screen its button opens, with no computer ([#494](https://github.com/martonpaulo/ink-tools/issues/494)); the README's developer section grants it over ADB.
`build.cjs --test` fails when the manifest asks for an overlay, boot or accessibility part ([#740](https://github.com/martonpaulo/ink-tools/issues/740)).

The app writes only inside `/sdcard/.data/dictionary/default/`, and only a name that matches
`^[a-z]{2}_[A-Z]{2}$` and has its pack installed; the My languages file of the shared folder (registry
`storage.shared-folder`), through a temporary file and one rename, only on a press in My Languages; and, on a press of Export Logs, one new log file in
`/sdcard/EXPORT/`, which Supernote Cloud uploads to the person's own account. The log holds only
the `LingoApp` lines logcat holds, never a secret ([#766](https://github.com/martonpaulo/ink-tools/issues/766)).

## Build and test

No Gradle: the same light toolchain as the plugins' native code (`javac`, D8, `aapt2`, then
`zipalign` and `apksigner`) from the checkout's one `.toolchain/`, which `scripts/toolchain.sh` fills through `../../packages/native-build/native-toolchain.sh --sdk-only` with pinned SHA-1 checks, or from `ANDROID_HOME` on a CI runner ([#682](https://github.com/martonpaulo/ink-tools/issues/682)). A JDK is found by `../../packages/native-build/host-tools.cjs`, the one JDK locator ([#295](https://github.com/martonpaulo/ink-tools/issues/295)).

```sh
node scripts/build.cjs --test   # JVM tests of the cycle, the file switch, the copy and the look check
node scripts/build.cjs          # build/outputs/lingo-app-<version>.apk, signed and verified
```

- The gate (`gates.json` › `handwriting-language`, CI `validate-handwriting-language.yml`) runs both, with `javac -Werror`: a new warning fails the build. It does not run the renders:
  `RENDER_EVIDENCE=<dir> node scripts/renders.cjs` draws the real screen off screen, with no device, on Robolectric's native graphics (JVM; first run downloads about 400 MB into `.toolchain/renders/`): the first page's four states and six installed languages, the cycle page with one language off and with six, the errors (a failed switch, the last language kept, no language screen, no permission screen, the folder not read) and the About and Logs pages, at three widths, `renders/ScreenRenders.java`, each failing when the page is taller than one screen, as no Settings page scrolls or pages ([#715](https://github.com/martonpaulo/ink-tools/issues/715)), asked for by the root `AGENTS.md` › Interface paths ([#285](https://github.com/martonpaulo/ink-tools/issues/285)); its font is not the tablet's. `node scripts/look-check.cjs --screen NAME --ours PNG --out SHEET.png` measures a render against the native values and draws the side-by-side sheet ([`native-catalog.md`](../../packages/ui-kit/native-catalog.md#look-check), [#299](https://github.com/martonpaulo/ink-tools/issues/299)).
- Logic with no Android import goes in `LanguageCycle` or `LanguageFiles` and gets a JVM test;
  the Android classes stay thin.
- All visible copy is in `Copy.java`; the native controls (title bar, list row, switch,
  caption, button, small filled button, the lines) and the text roles (`Ink.Role`) in `Ink.java`, drawn only from `Tokens`: `scripts/build.cjs` writes that
  class before `javac` from ui-kit's `packages/ui-kit/src/tokens.json` with
  `packages/ui-kit/android-tokens.cjs`, the one source the plugins read too, so a token changes
  there alone; `TokensTest` fails when `Tokens` differs from it
  ([#275](https://github.com/martonpaulo/ink-tools/issues/275)). The launcher label lives in the manifest that
  `scripts/build.cjs` writes.
- No XML layouts: the views are built in code. The one resource is the icon,
  `res/drawable/ic_launcher.xml` (a vector in the native outline style, generated by `scripts/icons.py`, [#246](https://github.com/martonpaulo/ink-tools/issues/246), [#271](https://github.com/martonpaulo/ink-tools/issues/271)).

## Versioning and signing

- SemVer with a numbered beta, as the root `AGENTS.md` › Product versioning sets for plugins
  ([#155](https://github.com/martonpaulo/supernote-tools/issues/155)): `app.json` `version`
  `0.1.0-beta.15` gives the `versionName` `0.1.0 beta 15` (derived by `scripts/plugin-version.cjs`);
  `versionCode` rises on every build sent to the tablet and never resets. A tag, when one is cut,
  is `handwriting-language-v<version>`.
- A push to `main` that changes `app.json` publishes the `handwriting-language-v<version>` prerelease with
  its APK (`prerelease-handwriting-language.yml`), signed with the release key of the
  `INKTOOLS_LINGO_KEYSTORE_BASE64` and `_PASSWORD` secrets; with no key the workflow fails and publishes
  nothing ([#494](https://github.com/martonpaulo/ink-tools/issues/494), `docs/security.md` › Android signing keys).
- A local build is signed with a debug key in `.toolchain/lingo-app-debug.keystore`, outside Git and unique
  to each checkout, so the tablet needs an uninstall (which drops the app's settings and grants) between
  builds of two keys.
- The applicationId changed with the name (`com.supernotetools.dialect` to
  `com.supernotetools.lingo`, [#160](https://github.com/martonpaulo/supernote-tools/issues/160)): Android installs the new id beside the old app, so
  uninstall Dialect first (`adb uninstall com.supernotetools.dialect`), or both write the language
  file. The settings and the `appops` grant do not carry over; grant it again.
- The applicationId `com.supernotetools.lingo` stays on purpose, so the installed app keeps its settings
  and grants ([#179](https://github.com/martonpaulo/ink-tools/issues/179)). A new app takes `com.martonpaulo.inktools.<app>`.
