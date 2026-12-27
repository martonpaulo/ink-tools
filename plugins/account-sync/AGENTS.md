# Bridge — agent guidance

Scoped guidance for `plugins/account-sync/`. Inherits the repository root `../../AGENTS.md`; this file holds
only what is specific here. A `CLAUDE.md` symlink points at this file.

## Status

**Scaffolded** ([#27](https://github.com/martonpaulo/supernote-tools/issues/27)): settings-only plugin shell (Settings entry, no note button), build to
`Bridge.snplg`, `npm run validate` green. Modules land with their own issues: sn-adapter ([#43](https://github.com/martonpaulo/supernote-tools/issues/43)),
calendar ([#28](https://github.com/martonpaulo/supernote-tools/issues/28), [#29](https://github.com/martonpaulo/supernote-tools/issues/29), [#30](https://github.com/martonpaulo/supernote-tools/issues/30)), to-do ([#44](https://github.com/martonpaulo/supernote-tools/issues/44)), Settings ([#40](https://github.com/martonpaulo/supernote-tools/issues/40)). Layers: `../../docs/architecture.md`; shared
code in `../../packages/`. Every size and color of a screen comes from `@ink-tools/ui-kit`, never a literal, and each screen's test runs its `screenBreaks` size rule ([#93](https://github.com/martonpaulo/supernote-tools/issues/93)). Validate with `npm run validate`. CI consolidation: [#38](https://github.com/martonpaulo/supernote-tools/issues/38).

## What it is

A Supernote device plugin (React Native + `sn-plugin-lib`, pinned as the PluginHost runtime fixes
them, like every plugin here) that syncs Google, iCloud (CalDAV) and ICS calendars with the **native**
Supernote Calendar via the `com.ratta.supernote.calendar.provider` content provider.

## Load-bearing facts (from device investigation, 2026-11-13)

- A plugin runs as the system user but **cannot** read another app's data dir — the framework guard
  blocks `File`, SQLite and native `Os.open`. So Bridge uses its **own** Google login, not
  the Supernote Calendar app's stored session.
- The calendar content provider is reachable with no plugin permission; events live in `data_info`
  with columns `id, calendarId, eventId, tag, state, readOnly, isAllDay, isSelf, title, content,
  startTime, endTime, startDate, endDate, lastModifiedTime, status, recurrence, recurringEventId,
  originalStartTime, originalStartDate`.
- Write aggregated events as `tag=task` rows (the native Google sync reads only `tag=event`, so our
  rows are shown but never re-synced or duplicated). Expand recurrences into per-day rows.
- The four plugin permissions are `FILE:READ`, `FILE:WRITE`, `FILE:DELETE`, `INTERNET`. Network is
  gated but grantable.
- **Permissions** ([#83](https://github.com/martonpaulo/ink-tools/issues/83)): each one Bridge declares names its user here;
  `scripts/plugin-config.test.cjs` fails on one that is not listed.
  - `plugin.permission.INTERNET`: the calendar and to-do providers (Google, iCloud, ICS, Todoist), and the phone's sign-in page on the Wi-Fi ([#791](https://github.com/martonpaulo/ink-tools/issues/791)).
  - `plugin.permission.FILE:READ`: the Settings file, `settings.json` in the private plugin folder
    ([#40](https://github.com/martonpaulo/ink-tools/issues/40)). Supernote's Plugin Permissions page says that folder needs no permission; it stays
    until a tablet round shows the read works without it.
  - `plugin.permission.FILE:DELETE`: the sign-in drop file in `SECRET_DROP_FOLDER`, shared storage,
    deleted once its secret is moved in ([#116](https://github.com/martonpaulo/ink-tools/issues/116)). Without it the host refused the delete
    (`has no DELETE permission`, beta 7), so the secret stayed in shared storage.
  - `plugin.permission.FILE:WRITE`: Developer Tools' «Export Logs» and «Verify Sync»'s counts, the files Bridge writes in
    shared storage (`EXPORT`, [#766](https://github.com/martonpaulo/ink-tools/issues/766), [#790](https://github.com/martonpaulo/ink-tools/issues/790)); without it the host refused the write
    (`has no WRITE permission on sdcard`, beta 31). The private folder needs none (beta 7 saved the
    moved secret there with only `FILE:READ`). `__tests__/secretStore.test.ts` checks that the permissions cover every file call the secrets mover makes.
- **Settings storage** ([#40](https://github.com/martonpaulo/ink-tools/issues/40)): `settings.json` in the folder `getPluginDirPath()` returns, read
  and written through `BridgeFiles`, plugin-files' file module under Bridge's name ([#623](https://github.com/martonpaulo/ink-tools/issues/623)), built by
  `scripts/native-build.cjs` as Lookup's is. No file is the default settings; an unreadable one is
  an error on the screen, never a silent reset.
- **Device probe** ([#43](https://github.com/martonpaulo/ink-tools/issues/43)): `BridgeProviders`, a Java module beside `BridgeFiles`, is sn-adapter's
  `DeviceReader` over ContentResolver (`src/deviceReader.ts`); every URI and column comes from the
  descriptor. The probe never inserts: its test write is an update selected by `id = -1`, which
  matches no row; a refused update is «cannot write». Only a sync pass probes, only the modules
  that are on, and a module it clears is not probed again while the host lives; the load pass and a
  Settings open never probe, and Settings shows the last pass's answer. A module it does not clear
  stays blocked with the reason.
- **Sync runner** ([#28](https://github.com/martonpaulo/ink-tools/issues/28), [#44](https://github.com/martonpaulo/ink-tools/issues/44)): `src/sync.ts` runs sync-core's `runBridgeSync`, one
  pass when PluginHost loads Bridge (`index.js`), one every Background Interval (`todoIntervals` in Settings, 5 minutes by default, [#764](https://github.com/martonpaulo/ink-tools/issues/764)) while the host
  lives, and every open interval while the To-Do app is open, paced by sync-core's one scheduler (`scheduler.ts`, bound in `src/autoSync.ts`: one pass at a time, a backoff after errors, none offline), on the native `BridgeTicks` timer, since a JS timer stops while no view shows
  ([#283](https://github.com/martonpaulo/ink-tools/issues/283)), the same runner behind Settings' «Sync Now» and inkctl's `plugin action account-sync sync`
  (`src/actions.ts`, a request in the sign-in drop folder, [#283](https://github.com/martonpaulo/ink-tools/issues/283)), and one after a tablet edit:
  `src/providerWatch.ts` asks the scheduler for a pass on `BridgeProviders`' change event, a `ContentObserver` on the
  Calendar and To-Do, debounced and blind to our own writes (`ChangeGate`, JVM tests in
  `native/tests/`), beside the timer, never instead ([#296](https://github.com/martonpaulo/ink-tools/issues/296)). The load pass moves the sign-in drops in
  and runs nothing, since it never probes. The Calendar and To-Do are written through
  `BridgeProviders`' query, insert, update and delete (`src/deviceRows.ts`, `src/deviceStores.ts`),
  and a removal sends its rows as lists of row ids, `updateIdsPerCall` to one `updateIn` call ([#685](https://github.com/martonpaulo/ink-tools/issues/685));
  a Calendar event is removed by `status='cancelled'`, never a delete, which that provider ignores. The Google OAuth client is its own file,
  `google-client.secret`, from `inkctl secret set google-client` ([#200](https://github.com/martonpaulo/ink-tools/issues/200)); iCloud reads the `icloud` sign-in, `<Apple ID>:<app-specific password>`, finds its calendars by CalDAV discovery from `services.json`'s `icloudCalDav` each pass and gets the CalDAV writer; ICS reads the `icsFeeds` addresses in `settings.json`, read-only ([#30](https://github.com/martonpaulo/ink-tools/issues/30)); Settings adds and removes them under Calendar (`src/IcsFeeds.tsx`), each row named by its place and the calendar name the feed gave at the last pass, else its host (`icsFeedLabel`), while the tablet calendar keeps `icsFeedName` ([#433](https://github.com/martonpaulo/ink-tools/issues/433)). Not yet run on the tablet.
  Outside Test Mode, To-Do and Calendar always send the items made on the tablet (owner, 2026-12-09,
  [#768](https://github.com/martonpaulo/ink-tools/issues/768)); inside it, each module's «Send Tablet-Only Items» switch decides (sync-core's `sendsTabletOnly`).
  An event made on the tablet goes to Settings' «Calendar for New Tablet Events», `defaultCalendarId` in
  `settings.json`, chosen among the Google and iCloud calendars the last pass listed (`ModuleRun.calendars`);
  with none chosen it stays on the tablet and is reported ([#29](https://github.com/martonpaulo/ink-tools/issues/29)).
  «Remove What Account Sync Wrote» ([#89](https://github.com/martonpaulo/ink-tools/issues/89), [#423](https://github.com/martonpaulo/ink-tools/issues/423)), offered under an off Calendar or To-Do, is the
  runner's `removeWritten`, run between passes: sync-core's cleanup removes the Calendar rows tagged
  `task` and the To-Do tasks made from the service, proved by their link or, after a restart, by
  their `inktoolsrt` id (`fromService`). The Calendar's sync time then moves past the removal, so
  the next pass never sends a canceled row to the service as a delete.
  **Verify Sync** ([#790](https://github.com/martonpaulo/ink-tools/issues/790)): a Developer Tools row (`src/VerifySync.tsx`), the runner's `verify` between passes: it reads Todoist and the To-Do of the mode on now, pairs them as the pass does (sync-core's `verify.ts`), writes to neither side, and saves only counts to `EXPORT/account-sync-verify-<stamp>.txt`. It reads on its own copy of the Todoist cache and reads the done linked tasks through `doneAmong`, a bounded number of requests; a link past that bound counts as `unread` ([#813](https://github.com/martonpaulo/ink-tools/issues/813)). **Copy Diagnostics** ([#778](https://github.com/martonpaulo/ink-tools/issues/778)): the row beside it (`src/developerTools.tsx`) copies plugin-files' `diagnosticsText`, each module's need ids and states and last run counts; no token, account, task text or log line is an input.
  **Test Mode** ([#768](https://github.com/martonpaulo/ink-tools/issues/768), replacing D176 A of [#423](https://github.com/martonpaulo/ink-tools/issues/423)): a page of the Developer Tools (`src/TestMode.tsx`),
  `testMode` in `settings.json`. While on, To-Do sees only the Todoist project `testObjectName` (sync-core's
  `services.json`) and its lists, Calendar only the calendars of that name (`scope.ts`, no repair); a pass with no
  such project fails before any write. The page holds both «Send Tablet-Only Items», Fill and Clear Test Project, Forget
  Sync State and Last Sync; a banner shows over every page, and the Calendar removal is refused. A device round sets the
  switch with `inkctl plugin action account-sync settings --set testMode=true`; `--restore` puts it back (an old round
  file's `todoistProject` too), and the Settings switch writes `settings.json` as read from disk.
- **Sync state on disk** ([#765](https://github.com/martonpaulo/ink-tools/issues/765)): `src/syncState.ts` keeps, per mode (normal, and
  Test Mode while `testMode` is on), `sync-state.<mode>.json` (links, the deleted record, the
  Todoist writes not confirmed yet, the Calendar's times) and `sync-cache.<mode>.json` (Todoist's
  items and sync token, at most `SYNC_CACHE_MAX_BYTES`) in the private folder, through plugin-files'
  durable store: each write goes to `<file>.tmp`, then `moveFile` over the file, one save of a file at a time, and a read takes a `.tmp` a crash left before the file ([#811](https://github.com/martonpaulo/ink-tools/issues/811), [#815](https://github.com/martonpaulo/ink-tools/issues/815)). The runner reads
  them once per mode, writes the state after each pass and each removal, and the outbox writes it
  before a Todoist command is sent, so a restart re-sends the same command id and Todoist runs it once.
  A state file that does not read stops the sync with its reason; a cache that does not read is
  removed and Todoist is read in full. Settings › Storage shows «Sync State» (kept) and «Todoist
  Cache», which Free removes.
- **The app in front** ([#771](https://github.com/martonpaulo/ink-tools/issues/771)): `src/foreground.ts` reads Ink Tools Helper's foreground file
  through sn-adapter's adapter and `BridgeFiles`, whose roots already hold the shared folder, so no
  permission is new. Settings reads it once as it opens; without Helper, the To-Do group, while on,
  says the faster sync needs it, and the pace stays the background one. `index.js` watches it and feeds the scheduler's `foreground` ([#764](https://github.com/martonpaulo/ink-tools/issues/764)).
- **Progress and timing** ([#675](https://github.com/martonpaulo/ink-tools/issues/675)): sync-core reports each Calendar step with its count
  (`progress.ts`), and `src/progress.ts` wraps the To-Do calls for theirs; a pass logs one `[Bridge] timing:` line,
  each step's time in the order it ran. Settings shows the step («Sending to Google, 12 of 40») in the running module's
  ui-kit `ModuleRow`, its count as a thin bar, redrawn at most once a second, and the last error in one sentence in its module's row until a pass ends with none; every other line goes to the row of the module it blocks (`src/moduleLive.ts`), and a passing result is ui-kit's toast ([#774](https://github.com/martonpaulo/ink-tools/issues/774), [#775](https://github.com/martonpaulo/ink-tools/issues/775)).
- **Digest writer** ([#42](https://github.com/martonpaulo/ink-tools/issues/42)): `src/digestStore.ts` writes `DigestEntry` items into the
  tablet's Digest over the same `BridgeProviders` calls, counted by identifier, then inserted or
  updated, never deleted (the provider refuses a plugin's delete); paths and rules are in
  `../../docs/research/2026-11-digest-provider.md`. `savedCollection` finds or makes the «Saved» collection once; `src/savedMessages.ts` syncs
  Telegram «Saved Messages» both ways over a `SavedMessagesClient` (TDLib, D182 A), each send written down first so it never comes back. Digest's one provider is Telegram: the runner's `digest` module is `SyncDevice.savedMessages`' `receive`, and a Digest with no connection is not run (`telegram-signed-out`); Telegram's «Connect…» says why it cannot connect until the TDLib client lands, its session key then `telegram.secret` (`TABLET_SECRETS`, never a drop file). The probe's Digest test write updates an identifier no entry carries. Not yet run on the tablet.
- **Sign-in secrets** ([#90](https://github.com/martonpaulo/supernote-tools/issues/90), owner D16 A): one file per provider (`secretFileName` in
  `packages/sync-core/src/secrets.ts`) in Bridge's private plugin folder. Settings shows no part of a
  secret: a connected row names its account as its trailing value ([#433](https://github.com/martonpaulo/ink-tools/issues/433), [#779](https://github.com/martonpaulo/ink-tools/issues/779)), with a «Log Out» per provider,
  confirmed once more, that deletes the file and forgets the account. A sync pass reads the account
  with the existing sign-in (Todoist `GET /user`, Google's primary calendar id under
  `calendar.readonly`, each ICS feed's `X-WR-CALNAME`) and keeps it only in `settings.json`'s
  `accounts`, never in the log; iCloud's is the Apple ID of its sign-in. A read that fails keeps the
  earlier name, or the row says «Connected», and the log says why.
  A person connects **iCloud** (Apple ID and app-specific password) on
  the tablet: «Connect…» opens `src/ConnectForm.tsx`, whose fields `src/signInForms.ts` declares,
  and the secret store writes the file ([#487](https://github.com/martonpaulo/ink-tools/issues/487)). **Todoist** connects from the phone by OAuth with PKCE, or a pasted API token, as `todoist.secret` ([#770](https://github.com/martonpaulo/ink-tools/issues/770)): its «Connect…» shows the QR code of a one-time page on the Wi-Fi (`src/handover/`, `native/com/bridge/handover/`, the module `BridgeHandover`, one page at a time; rules in `../../docs/security.md` › Tokens sent from the phone), and the sign-in it takes is saved through the same `onConnect` as a typed one, before the phone is told ([#791](https://github.com/martonpaulo/ink-tools/issues/791)); an OAuth sign-in is
  sync-core's credential document (`oauth.ts`, `todoistSignIn.ts`), refreshed before it expires and written back with `replace`
  (a temporary file, then a move) before the new token is used, and a read takes the `.tmp` a crash left, the newer sign-in, which Connect and the drop-file import delete before they write ([#808](https://github.com/martonpaulo/ink-tools/issues/808), [#815](https://github.com/martonpaulo/ink-tools/issues/815)); writes to one sign-in file run one at a time ([#811](https://github.com/martonpaulo/ink-tools/issues/811)), and a `replace` finding no sign-in throws, so a pass's refresh never writes one back after Log Out ([#809](https://github.com/martonpaulo/ink-tools/issues/809)); Log Out revokes it at Todoist first (`signOutOf`). **Google** connects the same way, as `google.secret`
  ([#788](https://github.com/martonpaulo/ink-tools/issues/788)): its credential keeps the «Web application» client's secret, which Google's refresh asks
  (`googleSignIn.ts`), so Account Sync holds no copy; only a build whose `src/handover/googleWebClient.ts` the prerelease workflow wrote from `GOOGLE_WEB_CLIENT` offers it, and the committed file stays `null`; Log Out revokes it at Google first, and the developer route's raw refresh
  token still refreshes with `google-client.secret`. The developer route, `inkctl secret set <provider>` on the Mac, writes the same files
  ([#116](https://github.com/martonpaulo/ink-tools/issues/116)), and its Google refresh token is its own sign-in ([#64](https://github.com/martonpaulo/supernote-tools/issues/64)).
  No user-facing text names `inkctl`. On that route `adb` cannot write the private folder, so the value arrives as a one-shot drop
  file in `SECRET_DROP_FOLDER` (`src/secretStore.ts`, hidden, unsynced, allowed by the plugin file
  guard); each sync pass, at start and on «Sync Now», moves it in and deletes the drop file at once
  (an assumption the owner may override, [`docs/decisions.md`](../../docs/decisions.md#decision-index)). Not yet run on the
  tablet. A file in `MyStyle/` is never a route, as it syncs to Supernote Cloud ([#23](https://github.com/martonpaulo/supernote-tools/issues/23)).
- **On the Mac, the secrets wait in the login Keychain** (owner, 2026-11-16, [#30](https://github.com/martonpaulo/supernote-tools/issues/30), [#44](https://github.com/martonpaulo/supernote-tools/issues/44)): service
  `ink-tools`, one account per secret, named and described in
  [Account Sync sign-in secrets](../../docs/security.md#account-sync-sign-in-secrets) ([#277](https://github.com/martonpaulo/ink-tools/issues/277)).
  An agent pipes each one from there into `inkctl secret set <provider>`, which reads standard
  input ([#116](https://github.com/martonpaulo/supernote-tools/issues/116)); no secret goes into an argument or a file.
- **Google sign-in client** ([#124](https://github.com/martonpaulo/supernote-tools/issues/124)): the OAuth client created for the device-code flow is of the «TVs and
  Limited Input devices» type, which has no redirect URIs, so the loopback sign-in of
  `inkctl google login` needs a new client of the «Desktop app» type in the same Google Cloud
  project; the owner creates it. The app is published («In production», owner, 2026-11-26,
  [#372](https://github.com/martonpaulo/ink-tools/issues/372)), so a refresh token issued after that does not expire after 7 days;
  one issued while the app was in «Testing» kept its 7-day life, so the owner signed in again once. The
  consent screen shows «Google hasn't verified this app», and the app is capped at 100 users;
  verification is not planned, as the owner is the one user.
- The private design and device-study notes live in the workbench research folder.

## Reuse

Scaffold and patterns come from the first plugin, removed in [#288](https://github.com/martonpaulo/ink-tools/issues/288) (same runtime, build and release shape).
