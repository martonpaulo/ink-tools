<div align="center">

# inkctl

Let an agent control a Supernote e-ink tablet over Wi-Fi ADB with direct calls, JSON answers and stable exit codes, without root.

[![Validate](https://img.shields.io/github/actions/workflow/status/martonpaulo/ink-tools/validate-inkctl.yml?branch=main&style=flat&labelColor=30363d&label=validate)](https://github.com/martonpaulo/ink-tools/actions/workflows/validate-inkctl.yml)

</div>

**One command, `inkctl`, reaches the tablet the way a program calls an API.** Direct calls come first: Android intents, broadcasts, content providers and files. Element references from a screen snapshot come next, and coordinates are the last resort.

**This is an independent project.** It is not affiliated with or endorsed by Ratta. "Supernote" is a trademark of its owner and is used here only to name the device. These were checked on a Manta (A5 X2) with firmware 3.31.45:

- the commands that only read, with `snapshot --all`;
- `click`, and the refusal of a stale reference;
- `note open` and `note new`;
- `files push`;
- `sync tasks`.

The other commands that change the tablet are covered by contract tests and still wait for a check on a device. Other models and firmware can differ.

---

<br />

## 🌱 Quick Start

Needs macOS or Linux, Python 3.9 or later, `adb` on your `PATH`, and Sideloading turned on in the tablet's settings ([how](docs/research/2026-11-adb-on-supernote.md#steps)). Windows is not supported.

Install the package with [pipx](https://pipx.pypa.io/):

```bash
pipx install inkctl
inkctl --version
```

For development, use a clone and one link instead; the link runs the clone's own `src/inkctl`:

```bash
git clone https://github.com/martonpaulo/ink-tools
ln -s "$PWD/ink-tools/cli/inkctl/src/inkctl" ~/.local/bin/inkctl
```

Then connect the tablet:

```bash
export SUPERNOTE_ADDRESS=192.0.2.10
inkctl wifi on     # over USB; a restart of the tablet turns it off
inkctl status
inkctl wifi off    # when the work ends
```

Keep the address in `~/.config/inkctl/address` instead of the variable, if you prefer.

When one authorized tablet is attached by USB, every command goes over the cable, even with an address recorded and with the tablet's Wi-Fi off; no address is needed then. Without a cable, or with two USB devices, commands go over Wi-Fi ADB. `inkctl status` names the link.

The command was called `snadb` until 2026-11-16 ([#173](https://github.com/martonpaulo/supernote-tools/issues/173)). `src/snadb` still runs `inkctl`, after one line that asks for the new name. An address in `~/.config/snadb/address` is still read.

<br />

## 🛠 Commands

| Command | What it does |
| :--- | :--- |
| `make validate` | Runs the full gate: text, duplication and the command's contract tests. |
| `inkctl --help` | Lists every command and exit code. |
| `inkctl status` | Shows connection, firmware, screen size, battery, the app in front, the link in use (`usb` or `wifi`) and whether Wi-Fi ADB is on. |
| `inkctl firmware` | Shows the installed and the newest official firmware. `--download` copies the newest one to `EXPORT`, after the checks it names. The tablet's build id holds no public version, so pass `--installed X.Y.Z` from Settings > About. |
| `inkctl routes [PACKAGE]` | Lists, read-only, each exported entry point with its filters and permission, and which job each route does. |
| `inkctl doctor` | Checks, read-only, that each call this command makes still exists. Run it after a firmware update. |
| `inkctl firmware check` | Runs every probe of the registry of internals once, read-only, with the Ink Tools Helper's own checks on the tablet, and prints each item as `ok`, `broken` (with what changed) or `unprobed` (with the reason). Exits 10 when one is broken. Each result is kept in `~/.cache/inkctl/watch/`; a device round commits it to `registry/watch/` for the [compatibility table](../../docs/architecture.md#layer-rules). Any command that connects checks the tablet's fingerprint (firmware and vendor app versions) and runs this once when it changed since the last run ([#293](https://github.com/martonpaulo/ink-tools/issues/293)). |
| `inkctl note open PATH --page N` | Opens a note at a page, counted from 1. The note app ignores the page for a note it opened before, so with `--page` it then presses the Probe's «Run Command» to jump to the page, then reads the page counter «N / total» on the screen, and fails with exit 9 and the page the note shows when they differ ([#220](https://github.com/martonpaulo/ink-tools/issues/220)). A note already open is saved first through Device Link's `save-note`, since opening another note does not save it; a failed save stops the switch ([#426](https://github.com/martonpaulo/ink-tools/issues/426)). This also holds for `note new` and `fixture`. |
| `inkctl fixture NAME` | Opens the test fixtures note, `Note/Tests/Fixtures.note`, at that fixture's page and proves the page the same way. `--lasso ITEM` then lassoes one of the fixture's rects, as `lasso rect` does. `fixture --list` prints each fixture's page, rects and the issues it serves, from the one table in `src/inkctl` (`FIXTURES`), with no tablet. The command never creates the note: when it is missing, it says so and links the [page map](https://github.com/martonpaulo/ink-tools/issues/214#issuecomment-6936338459). |
| `inkctl note new PATH` | Creates a blank portrait note and opens it. It never replaces a file. |
| `inkctl files ls\|pull\|push` | Lists and copies files. A push never replaces a file without `--overwrite`. |
| `inkctl files stage LOCAL PATH` | Copies a new version of `PATH` to a hidden part beside it and proves the copy by its SHA-256, which `--json` answers as `sha256`. `PATH` itself stays as it is ([#891](https://github.com/martonpaulo/ink-tools/issues/891)). |
| `inkctl files swap PATH --part SHA256 --replaces SHA256\|absent` | Puts the staged part in the place of `PATH` in one step, only while `PATH` still has that SHA-256, or does not exist for `absent`. Else it stops with exit code 7 and the error `note_changed`, and replaces nothing. A part that is not the one named stops with `part_changed`. |
| `inkctl files unstage PATH` | Removes the part that `files stage` left beside `PATH`. |
| `inkctl font install FILE...` | Copies `.ttf` or `.otf` fonts to `MyStyle/fonts`, where the Note app's text-box font menu reads them, and never replaces one without `--overwrite`. The menu lists each file by its name without the extension, after it is closed once or the Note app restarts ([#247](https://github.com/martonpaulo/ink-tools/issues/247)). |
| `inkctl font list\|remove NAME` | Lists the installed fonts by the menu's name, or removes one; `remove` only names the files until it gets `--yes`. |
| `inkctl sync tasks` | Starts a To-do sync and waits until it has run. |
| `inkctl sync calendar` | Asks the Calendar app to sync. The app must be open, and the answer does not prove a sync ran. |
| `inkctl sidebar press BUTTON` | Presses a plugin's sidebar button in the open note by its name, such as Device Link's «Send Page…»: it opens the note's Plugins panel when the button is not on the screen and scrolls the panel's list to it. A button that is not in the panel exits 4 ([#414](https://github.com/martonpaulo/ink-tools/issues/414)). |
| `inkctl lasso rows` | Opens the lasso «⋯» list when it is closed and reads every row once, in list order. It swipes only inside the list's own bounds, read again before each swipe, because the list moves with the lasso. |
| `inkctl lasso press ROW` | Opens the list, scrolls inside it until the named row shows whole, and presses it. Without a lasso toolbar both stop before any press (exit 9); a row that is not in the list exits 4. A press after which the screen stays the same for `--step-timeout` seconds exits 15: the screen tree marks a grayed row, such as Device Link's «Send Selection» for a mixed lasso, `enabled="true"` like an active one, so a still screen is the only sign the row is disabled ([#643](https://github.com/martonpaulo/ink-tools/issues/643)). |
| `inkctl lasso rect X Y W H` | Lassoes that page rectangle with no pen, through the «Run Command» button of the Probe plugin, which must be installed with its file permissions on «Always Allow». A lasso already on the page is cleared first with a tap on the pen tool, and the lasso the tablet then holds is read back: the command fails, naming both rectangles, when it is not the asked one ([#646](https://github.com/martonpaulo/ink-tools/issues/646)). |
| `inkctl lasso last-insert` | Lassoes the page's last element, such as the ink `ink write` just put there or a picture another plugin inserted. |
| `inkctl ink write TEXT --at X Y` | Writes the text as synthetic pen strokes (lowercase letters, digits and the Portuguese, Spanish and Esperanto accents), its top-left corner at `X Y` and its x-height `--size` px. Only on a note under `Note/Tests/`, unless `--allow-notes`. Whether handwriting recognition reads these strokes is measured in `docs/supernote.md`. It then saves the note through Device Link's `save-note`, about 0.2 s, since Back closed the note without the strokes; a failed save fails the command ([#572](https://github.com/martonpaulo/ink-tools/issues/572)). |
| `inkctl ink strokes FILE --at X Y` \| `ink save FILE` | Inserts a saved stroke sample and saves the note, as `ink write` does, or saves the lassoed strokes as one, so a round can replay real handwriting. |
| `inkctl ink record start\|stop [FILE] --plugin smart-pen` \| `ink replay FILE --plugin smart-pen` | Records the real pen once in a pen-driven plugin and saves its pen tape, then plays the tape to the plugin's own pen listeners on the open test note, so a round tests conversion and shapes with no pen ([#298](https://github.com/martonpaulo/ink-tools/issues/298)). `start` notes the recorder on in `~/.cache/inkctl/pen-recording/`, and `scripts/device_build.py --install` turns it on again after an install, which restarts the plugin host ([#647](https://github.com/martonpaulo/ink-tools/issues/647)). Not yet run on the tablet. |
| `inkctl batch FILE` | Runs a JSON list of steps through Probe in one push and one press: `{"steps": [{"do": "ink write", "text": "...", "at": [X, Y], "size": N}, {"do": "ink strokes", "file": "sample.json", "at": [X, Y]}, {"do": "lasso rect", "rect": [X, Y, W, H]}, {"do": "lasso last-insert"}]}`, at most 64 steps. Each step is checked as its own command checks it before anything is sent, and prints its own line. Probe stops at the first refused step; the failure names it and still prints the steps before it ([#286](https://github.com/martonpaulo/ink-tools/issues/286)). It waits for Probe 20 s and 1.5 s a step, unless `--timeout` says; 50 words took 55 s in all on the Manta, press included, and one `ink write` with Probe listening 2.1 to 2.6 s (2026-12-05). A plugin's answer is read every 0.1 s, and a plugin that has not answered in 2 s is checked once against the plugin list, so one turned off is refused in seconds and its request removed. |
| `inkctl note png PAGE LOCAL` | Saves the tablet's own PNG of a page of the open test note, through Probe, the reference Ink Pages' reader is checked against ([#261](https://github.com/martonpaulo/ink-tools/issues/261)). It removes the tablet's copy. That PNG leaves out every picture element, so the command says how many the page holds ([#263](https://github.com/martonpaulo/ink-tools/issues/263)). |
| `inkctl note insert-picture FILE` \| `note insert-text TEXT --at X Y --size W H` \| `note insert-page TEMPLATE --page N` | Places a picture, adds a text box or inserts a page with a system template on the open test note, through Probe, to make test notebooks ([#261](https://github.com/martonpaulo/ink-tools/issues/261)). `insert-page` saves the note first, since an insert drops the unsaved ink, and inserts nothing when the save fails ([#263](https://github.com/martonpaulo/ink-tools/issues/263)). |
| `inkctl note move-page PATH FROM TO [--template T]` | Moves a page of a closed test note through Probe's file API calls while another note is open: a new page at TO with the page's elements and template, then the old page removed. Built for the write-back measures of [#263](https://github.com/martonpaulo/ink-tools/issues/263); not yet run on the tablet. |
| `inkctl note digest PATH` | Has Probe read a saved test note through the plugin file API (`FileUtils.getFileMD5`) and compares that MD5 with the tablet's own `md5sum` of the file; equal, a plugin can read the note's bytes. A different MD5 fails, as the note may have been saved in between. Built for the measurement of [#522](https://github.com/martonpaulo/ink-tools/issues/522); not yet run on the tablet. |
| `inkctl note edit PATH OPS.json` | Applies Ink Pages' operations to one test note, open or not, through Device Link's editor helper, with no screen tap and no developer tool ([#312](https://github.com/martonpaulo/ink-tools/issues/312)). It tells the helper whether NOTE is on screen, so a note closed with Back goes by path and is never taken for the open note ([#316](https://github.com/martonpaulo/ink-tools/issues/316)): insert, move or resize, and delete elements; insert and remove pages. `OPS.json` is a JSON list of operations, as [`operations.ts`](../../plugins/device-link/src/editor/operations.ts) defines them; each picture named by a local `file` is copied to the helper's folder first. It prints the number applied and the open note's path; exit 2 is a named refusal (`not-a-note`, `page-out-of-range`, `no-element`, `pen-down`, `save-failed`, `bad-request`, `ledger-failed`, `edit-unknown`, `no-note-open`), 1 a call the tablet refused (`tablet-refused`), 6 no answer. `OPS.json` may also be `{"edit": "<32 hex characters>", "ops": [...]}`: a repeat of that id gets the first answer and is never applied twice. An error's JSON carries the helper's `refusal`, `step`, `written`, `partial` and `edit`, and always `outcome`: `not-sent`, `refused` or `unknown`, where the edit may have been applied ([#888](https://github.com/martonpaulo/ink-tools/issues/888)). Not yet run on the tablet. |
| `inkctl note edit-result ID` | Says what became of the edit sent with ID, for an edit whose `outcome` is `unknown`, from the ledger Device Link keeps of its last 50 edits: `done` or `refused`, with the saved `answer`, `started` when it never ended, `none` when the ledger does not hold it, or `no-ledger` when there is no ledger to read ([#888](https://github.com/martonpaulo/ink-tools/issues/888)). It changes nothing, so it runs under `--read-only`. An older Device Link refuses it with exit 2. Not yet run on the tablet. |
| `inkctl note templates` | Lists the tablet's page templates through Device Link's helper, each by the value `note insert-page` and the editor's `insertPage` take: the system templates by name (`style_white`), the PNGs straight in `MyStyle/` by full path ([#451](https://github.com/martonpaulo/ink-tools/issues/451)). It changes nothing, so it runs under `--read-only`; `--json` answers `{"system": [{"name"}], "custom": [{"name", "path"}]}`. Not yet run on the tablet. |
| `inkctl note element PATH --page N --num K` | Reads one element of a note back through Device Link's `readElement`: its type, layer and number, and a text box's text, size, rect and style (`textBold`, `textItalics`, `textAlign`, `fontPath`) as the tablet keeps them ([#404](https://github.com/martonpaulo/ink-tools/issues/404)). Page and number count from 1. It writes no element, so it runs under `--read-only`; Device Link saves an open note first. Not yet run on the tablet. |
| `inkctl note current [--no-wake]` | Answers the note open on the tablet and the page on screen, counted from 1, through Device Link's helper, for Ink Pages' Follow Tablet ([#320](https://github.com/martonpaulo/ink-tools/issues/320)). It changes nothing, so it runs under `--read-only`; `--json` answers `{"note", "page"}`, both null with no note open, at once when no note is on screen, as Device Link then reads no request. With `--no-wake`, a sleeping tablet that shows a note stays asleep and the answer adds `"asleep": true`, naming no note ([#316](https://github.com/martonpaulo/ink-tools/issues/316)). On the tablet it followed a note and its page in about 2 s per call (tablet row 155, 2026-11-28). |
| `inkctl lang get\|set CODE\|cycle` | Reads or switches the handwriting recognition language of the whole tablet. `set` refuses a pack that is not installed, writes the new code file before it deletes the old one, tells the system with `hw_type_change` and reads the folder back. `cycle` goes `pt_BR`, `en_US`, `es_ES` among the installed packs. |
| `inkctl screen FILE.png` | Saves what the screen shows. |
| `inkctl snapshot` | Lists the screen's elements with short references, marks each list that can scroll, and gives a paged screen's page and page count. `--all` reads each list and page to its end. `--find X` scrolls or turns pages until an element appears. After turning pages it does not return to the first page yet: take a new snapshot. |
| `inkctl click TARGET` | Presses `@eN` from the last snapshot, or `id:X`, `desc:X`, `text:X`. |
| `inkctl wait activity \| file \| element X` | Waits for a condition, with a time limit. |
| `inkctl wait log PATTERN [--since T]` | Waits for a device log line that matches the regular expression, in any case, and returns it: the lines since `--since` (a period such as `40s`, or a device time), else since the wait started. A capture step waits this way for a plugin's own line after a press, such as Lasso Actions' «Insert Sticker (no view): done» ([#414](https://github.com/martonpaulo/ink-tools/issues/414)). |
| `inkctl wait toast TEXT` | Catches a short on-screen message (a toast) that holds TEXT, in any case, and returns its text, package and event time. It reads the toast's accessibility event through `uiautomator events`, since logcat and `dumpsys notification` carry no toast text on Android 11, so it sees only toasts shown after it starts: start it in the background, then do the step that shows the message. That step is a `tap`: one `uiautomator` call runs at a time, so a `click` or `snapshot` during the wait either fails with «no screen tree came back» or stops the wait, which then fails with «uiautomator events ended early» (seen on the Manta on 2026-11-27, [#532](https://github.com/martonpaulo/ink-tools/issues/532)). Run on the Manta against Real-Time Conversion's «Real-Time Text on» and «off» toasts ([#297](https://github.com/martonpaulo/ink-tools/issues/297)). |
| `inkctl apps` | Lists installed packages. |
| `inkctl plugin list\|push` | Lists plugins from PluginHost's content provider (`plugin ls` is the same), or copies one to `MyStyle`. |
| `inkctl plugin install FILE.snplg` | Copies a plugin, installs or updates it, and proves it from the plugin list: through the bridge app when it is installed (`"route": "bridge"`), else through named elements (`"route": "screen"`). `--same-version` updates a plugin installed at the same version, such as a build of `main` ([#310](https://github.com/martonpaulo/ink-tools/issues/310)), and proves it by PluginHost's own `installPlugin: success` line for that file. It refuses, before any copy, while a plugin view is open, since PluginHost then answers error 100 ([#418](https://github.com/martonpaulo/ink-tools/issues/418)), and it reads the plugin list again while PluginHost restarts after an install, up to `--timeout` ([#419](https://github.com/martonpaulo/ink-tools/issues/419)). A first install that PluginHost refuses with error 100 can still leave its row in the list with no toolbar button, so inkctl restarts PluginHost, installs once more and proves it by PluginHost's own `installPlugin: success` line ([#533](https://github.com/martonpaulo/ink-tools/issues/533)). Once the list proves the install, it removes the copied package from `MyStyle/`, which syncs to Supernote Cloud, and reads it back (`"removed": true`); a failed install keeps it for a retry ([#409](https://github.com/martonpaulo/ink-tools/issues/409)). An update of a plugin with native code is proven loaded: a PluginHost process newer than the one that ran the update holds the plugin's React threads (`"native": {"restarted": "host"}`); a host that kept its process is restarted first (`"restarted": "inkctl"`), and a plugin that does not start again fails the install, so a half-updated plugin never reads as updated ([#286](https://github.com/martonpaulo/ink-tools/issues/286)). |
| `inkctl plugin enable\|disable NAME` | Turns a plugin on or off through the Ink Tools Helper app ([`apps/ink-tools-helper/`](../../apps/ink-tools-helper/)), and proves it from the plugin list. Without the bridge app it stops with exit code 14. Not yet run on the tablet ([#215](https://github.com/martonpaulo/ink-tools/issues/215)). |
| `inkctl plugin action PLUGIN ACTION` | Runs a plugin's own action with no screen and no press, and prints the line the plugin logs for it: `account-sync sync` («Sync Now»; `--module calendar` or `todo` for one module), `account-sync settings` (`--set KEY=VALUE`, repeatable, sets `defaultCalendarId`, `testMode`, `sendTabletOnly.calendar`, `sendTabletOnly.todo` or `modules.todo` for a device round and keeps what it replaced; `testMode=true` is the Test Mode of Account Sync's Developer Tools, which syncs only the «teste ink-tools» project and calendars; `--restore` puts that back; no value is logged, [#29](https://github.com/martonpaulo/ink-tools/issues/29), [#768](https://github.com/martonpaulo/ink-tools/issues/768)) `lasso-actions settings` (`--set headings.moveFirstWaitMs=MS`, 0 to 1000, or `null` to clear it: Headings' measuring flag, which has no Settings row and lives in the plugin host's private folder that adb cannot write, [#252](https://github.com/martonpaulo/ink-tools/issues/252)), `ink-tools-probe run-probe` («Run Probe»), `ink-tools-probe digest-entry` (counts the Digest round's one test entry, `inktools-saved-test-digest`, inserts it when it is not there, else updates it, and prints the count before and after; a plugin cannot delete it, so the owner deletes it on the tablet, [#42](https://github.com/martonpaulo/ink-tools/issues/42)) and `smart-pen fail-next-convert` (Smart Pen's next Real-Time Text word conversion fails once, so a device round sees its failure; a restart clears it, [#257](https://github.com/martonpaulo/ink-tools/issues/257)). It writes `action.json` with the tablet's time in the plugin's folder (the sign-in drop folder, Probe's folder; both in the hidden `.data/plugin/`), which the plugin reads on a timer, and waits for the answer: exit 0 done, 1 the action failed, 2 refused, 6 no answer, 7 stale ([#283](https://github.com/martonpaulo/ink-tools/issues/283)). Run on the Manta with no plugin view open: `account-sync sync` answered in 12.2 s and `run-probe` in 1.8 s (device round 6, 2026-11-26). |
| `inkctl plugin allow NAME [PERM...]` | Sets the named permissions, by default every one the plugin uses, to «Always Allow» (status 2) through the bridge app, and proves each from the single-plugin row's `usesPermissions`. Not yet run on the tablet ([#215](https://github.com/martonpaulo/ink-tools/issues/215)). |
| `inkctl plugin permissions NAME [always]` | Opens Settings › Apps › Plugins › the plugin › Permissions through named elements and lists each permission and its state. With `always`, it sets each permission the page lists to «Allow» and reads the states back. After each choice the tablet stays on that permission's own page, and Back closes Settings, so the command walks the path again for the next row ([#537](https://github.com/martonpaulo/ink-tools/issues/537)). `NAME` is the name the plugin list shows, its `pluginKey` or its `pluginID`. The texts of these screens are not measured on the tablet yet ([#191](https://github.com/martonpaulo/ink-tools/issues/191)). |
| `inkctl plugin uninstall NAME` | Uninstalls a plugin through the bridge app when it is installed, else from its Settings page through named elements, presses the confirmation only after it reads «Its data will also be deleted», and proves the uninstall from the plugin list. The plugin's data on the tablet is deleted. Not yet run on the tablet ([#191](https://github.com/martonpaulo/ink-tools/issues/191)). |
| `inkctl logs` | Shows the recent device log with credentials masked. It filters by time, level, package, process and text, follows new lines with a time limit, and shows only what is new with `--since-last`. `--plugin NAME` keeps one plugin's lines and every denied permission: `NAME` is the name the plugin list shows, its `pluginKey` or its `pluginID`. A plugin logs under the tag `ReactNativeJS`, not its own name, so `--tag` with a plugin's name finds nothing and says to use `--plugin`. |
| `inkctl history` | Reads what this command did: `--failures`, `--command NAME`, `--since 2h`. |
| `inkctl tap\|swipe` | Presses by coordinates, the last resort. |
| `inkctl stroke X,Y X,Y ...` | Draws one pen stroke in Image Editing's editor view with stylus motion events, for Crop and Erase marks; it refuses a stroke that starts outside the editor canvas, and sends nothing with no canvas on the screen. |
| `inkctl wifi on` | Over the USB cable, turns Wi-Fi ADB on (`adb tcpip 5555`) and connects to it. |
| `inkctl wifi off` | Turns Wi-Fi ADB and Android's Wireless debugging off (it reads `adb_wifi_enabled` back as 0 and checks that the tablet no longer announces itself by mDNS) over the cable, which keeps working after it, and says how to turn it on again. With no cable it refuses, unless `--leave-unreachable` says the work has ended. Off is the safe state: leave Wi-Fi ADB off when no work runs. |
| `inkctl secret set PROVIDER` | Writes a sign-in secret for the Bridge plugin (`todoist`, `icloud` or `google`) from standard input, or, for `google-client`, the «Desktop app» OAuth client's `client_id` and `client_secret` from the login Keychain item that `google login` reads ([#200](https://github.com/martonpaulo/ink-tools/issues/200)), as a one-shot drop file in the folder `inktools-account-sync` of `/storage/emulated/0/.data/plugin/`: `adb` cannot write Bridge's private plugin folder, so Account Sync moves the value there and deletes the drop file on its next start or «Sync Now». The value never goes into an argument, the log or the history, and no part of it is shown ([#433](https://github.com/martonpaulo/ink-tools/issues/433)). Not yet run on the tablet ([#116](https://github.com/martonpaulo/ink-tools/issues/116)). |
| `inkctl secret remove PROVIDER` | Takes back a drop file Account Sync has not taken yet. A secret already moved in is signed out in Account Sync Settings. |
| `inkctl secret status` | Says which providers have a drop file waiting, never any part of the secret. |
| `inkctl sandbox todoist \| google \| icloud create \| list \| clean` | Makes, lists or deletes the test project in Todoist or the test calendar in Google or iCloud, named «teste ink-tools», with the token or sign-in in the login Keychain. It finds the object by that exact name and touches nothing else; each write is read back. `--read-only` allows only `list`. Google needs `calendar.app.created`: a token from before that scope fails with `api_refused` and the next step `inkctl google login` ([#297](https://github.com/martonpaulo/ink-tools/issues/297)). |
| `inkctl localsend receive\|send\|stop` | A headless LocalSend peer on this Mac, with no window, through [LocalGo](https://github.com/bethropolis/localgo) (MIT, LocalSend v2.2; the command that installs it is below this table). `receive` starts it as «teste ink-tools», auto-accepting into `~/Downloads/inkctl/`, or `.scratch/localsend-received/` when it runs from a clone (or `--folder`), over https or, with `--http`, plain http as LocalSend with Encryption off; it fails when the port already answers, such as with the LocalSend app open. `send FILE... --to ALIAS` or `--ip HOST[:PORT]` sends to another device; `send --text TEXT` sends one LocalSend text message, with its preview, as a phone does (a `.txt` file has no preview, so Device Link refuses it, [#289](https://github.com/martonpaulo/ink-tools/issues/289)). `stop` ends the peer by its recorded process and lists what came in. LocalGo was chosen over the official `localsend-cli`, which asks a key for each sender that is not paired over https, and `localsnd`, which has no https. With the macOS firewall on, macOS asks once whether `localgo` may accept incoming connections ([#297](https://github.com/martonpaulo/ink-tools/issues/297)). |
| `inkctl google login` | Signs Account Sync in to Google Calendar in this Mac's browser, with Google's installed-app flow: a redirect to `127.0.0.1`, `state` and PKCE, scopes `calendar.readonly` and `calendar.events`, and `calendar.app.created` for `sandbox google`, which it asks but does not require. It reads the «Desktop app» client from the login Keychain and stores the refresh token there, and prints only the token's length and the command that sends it to the tablet through `inkctl secret set google`. The browser then shows a success or failure page ([#124](https://github.com/martonpaulo/ink-tools/issues/124)) in the Ink Tools site's look: it inlines the stylesheets of `site/styles/` and the icon, links the privacy policy at the host `site/CNAME` names, and loads nothing from the network, since the page stays on `127.0.0.1` ([#413](https://github.com/martonpaulo/ink-tools/issues/413)). |
| `inkctl shell COMMAND...` | Runs a command on the tablet. |

Install LocalGo, which `inkctl localsend` uses:

```bash
go install github.com/bethropolis/localgo/cmd/localgo@latest
```

`--read-only` or `SUPERNOTE_READ_ONLY` refuses every command that changes the tablet. `files pull` refuses the notes folder, and `screen` refuses a note on the screen. Pass `--allow-notes` to allow both. Test notes under `Note/Tests/` need no flag: a pull of a path inside that folder, and a capture when the title the note shows names a note there and no note outside it.

Every command takes `--json`. A failure in JSON has `cause` and `next`, the next command to try. `--trace` prints each ADB call to stderr as it runs. `--time` prints the run's own time on stderr at its end, the same time `inkctl history` keeps ([#286](https://github.com/martonpaulo/ink-tools/issues/286)).

### Commands that need a plugin

Most commands need nothing on the tablet. These need one of the Ink Tools plugins:

| Plugin | Commands |
| :--- | :--- |
| Ink Tools Probe ([`ink-tools-probe`](https://github.com/martonpaulo/ink-tools/releases?q=ink-tools-probe&expanded=true)) | `note open --page`, `fixture`, `note png`, `note insert-picture`, `note insert-text`, `note insert-page`, `note move-page`, `note digest`, `lasso rect`, `lasso last-insert`, `ink write`, `ink strokes`, `ink save`, `batch`, `plugin action ink-tools-probe` |
| Import & Export ([`device-link`](https://github.com/martonpaulo/ink-tools/releases?q=device-link&expanded=true)) | `note edit`, `note edit-result`, `note element`, `note templates`, `note current`, `ink write`, `ink strokes`, `plugin action device-link`; and `note open`, `note new`, `fixture` when a note is already open, to save it first |
| Account Sync ([`account-sync`](https://github.com/martonpaulo/ink-tools/releases?q=account-sync&expanded=true)) | `secret set`, `plugin action account-sync` |
| Smart Pen ([`smart-pen`](https://github.com/martonpaulo/ink-tools/releases?q=smart-pen&expanded=true)) | `ink record`, `ink replay`, `plugin action smart-pen` |
| Lasso Actions ([`lasso-actions`](https://github.com/martonpaulo/ink-tools/releases?q=lasso-actions&expanded=true)) | `stroke`, `plugin action lasso-actions` |

Download the plugin's `.snplg` file from its link, then install it:

```bash
inkctl plugin install FILE.snplg
```

Without the plugin, the command stops with exit code 16 and says which plugin it needs and where to get it. With `--json`, the error is `plugin_missing`. Three more fields hold the plugin's folder name, its name on the tablet and its download page. The command asks the tablet for its plugin list only after the plugin gave no answer, so an installed plugin costs no extra time. `secret set` asks first, so no secret waits on a tablet that has no Account Sync.

`sidebar press` needs the plugin whose button it presses, and exits 4 when the button is not there.

<br />

## 🔐 Secrets and variables

`inkctl secret set` passes a Bridge sign-in secret from standard input to the tablet and keeps no
copy. `inkctl google login` keeps the Google sign-in in the login Keychain, service `ink-tools`.

These are environment variables, but for the last, a file on your computer:

| Name | What for |
| :--- | :--- |
| `SUPERNOTE_ADDRESS` | The tablet's address. It wins over the address file. |
| `SUPERNOTE_READ_ONLY` | When set, refuses every command that changes the tablet. |
| `INKCTL_POLL_SECONDS` | The sleep between the reads of every wait, from 0.05 to 5 seconds (default 0.5); any other value is a usage error ([#286](https://github.com/martonpaulo/ink-tools/issues/286)). |
| `INKCTL_BROWSER` | A program that `google login` runs with the consent address, instead of the system browser. The tests set it to a stub. |
| `INKCTL_SERVICES` | A JSON file in place of [`services.json`](../../packages/sync-core/src/services.json), the one owner of the Todoist and Google addresses, scopes and the test objects' name. The tests point it at a fake server. |
| `~/.config/inkctl/address` | The tablet's address, on its first line. |

These are items of the login Keychain, service `ink-tools`:

| Keychain item | What for |
| :--- | :--- |
| `ACCOUNT_SYNC_TODOIST_TOKEN` | The Todoist token `sandbox todoist` uses. |
| `ACCOUNT_SYNC_ICLOUD_APPLE_ID`<br>`ACCOUNT_SYNC_ICLOUD_PASSWORD` | The iCloud sign-in `inkctl secret set icloud` sends and `sandbox icloud` reads, joined as `<Apple ID>:<app-specific password>`: it finds the calendar home over CalDAV, then makes, lists or deletes only the calendar named «teste ink-tools» there ([#566](https://github.com/martonpaulo/ink-tools/issues/566)). A missing item or a 401 names `inkctl secret set icloud`. |
| `ACCOUNT_SYNC_GOOGLE_OAUTH_CLIENT` | The JSON of the Google OAuth client of type «Desktop app», which `google login` reads. |
| `ACCOUNT_SYNC_GOOGLE_REFRESH_TOKEN` | The Google refresh token `google login` writes. The Google app is published, so it does not expire after 7 days; one issued before 2026-11-26 lasts 7 days. |

Every Keychain item's name, description and rotation is in [Account Sync sign-in secrets](../../docs/security.md#account-sync-sign-in-secrets).

---

<br />

## Scope

[`docs/product.md`](docs/product.md) says what belongs here and what never will. [`docs/research/`](docs/research/) holds the notes behind it.

---

<br />

## Limitations

- **Turned on by hand, until the Bridge does it.** Wi-Fi ADB needs one USB command, and again after each restart of the tablet. Android 11's Wireless debugging turns itself off at every boot, and its port changes each time it starts (measured on a Manta, firmware Chauvet.E103.2610191001.2559, [#1](https://github.com/martonpaulo/ink-tools/issues/1)). The route the owner chose keeps the cable out of it: the [Ink Tools Helper](../../apps/ink-tools-helper/README.md#wi-fi-adb-after-a-restart) turns Wireless debugging on again at each boot, and when the stored port refuses, `inkctl` reads `adb mdns services`. It takes the `_adb-tls-connect._tcp` row whose address is exactly the stored one, and connects once to its port. A row of another device or address is never used, and with no matching row the error still names the USB route. The `inkctl` half is covered by contract tests; the Bridge half and the whole route wait for a check on the tablet.
- **A sleeping tablet may not answer.** With the global setting `wifi_sleep_policy` at `2`, a Manta on firmware 3.31.45 kept answering while asleep for the 15 minutes measured, and lost 1% of battery with one port check a minute. Over a longer sleep, about 2 hours on battery with Wi-Fi kept on, the tablet's own battery history shows about 1% lost per 2 hours (0.5–0.9% an hour at 1% resolution), so a full charge lasts about 4 to 8 days asleep ([#4](https://github.com/martonpaulo/ink-tools/issues/4)). That window does not show whether the tablet answered `adb` while asleep, and the cost with Wi-Fi allowed to sleep is not measured. The error says whether the tablet is asleep, restarted, or off the network, and names what restores it. A stale local `adb` server is restarted by the command when the port still answers.
- **A locked tablet is not tested.** The owner runs the tablet with no lock code, so what `input keyevent WAKEUP` and `screencap` do behind a lock screen is not known. The command never bypasses a lock code or PIN.
- **Changing a plugin needs the Ink Tools Helper app, or the screen.** `adb` cannot call PluginHost's settings service, so a small sideloaded app does ([#215](https://github.com/martonpaulo/ink-tools/issues/215)). With it, installing and uninstalling touch no screen (`"route": "bridge"`), and a plugin can be turned on, turned off and given its permissions. Without it, the install, the permissions and the uninstall press named elements and stop on a screen they do not expect. The bridge route is not yet run on the tablet.
- **The tablet is told when a command runs.** Each command that reaches the tablet sends the Ink Tools Helper one `activity` broadcast after it connects, with the state «start», and one when it ends, with the state «end», so the Helper can show that inkctl drives the tablet ([#430](https://github.com/martonpaulo/ink-tools/issues/430)). A signal waits at most 3 s, and an answer that is missing or refused never changes the command's result or exit code. The Helper does not show the mark yet.
- **Files sync by themselves.** On firmware 3.31.45 the tablet's own watcher picks up a copied file, and Android refuses the app's sync broadcast from ADB, so there is no `sync file` command.
- **Private interfaces.** The intents and broadcasts are not documented by Ratta. A firmware update can change them, so run `inkctl firmware check` after one. It proves a call exists, not that it still works.
- **ADB has wide access.** The Manta's ADB asks no computer for authorization (`ro.adb.secure` is 0, measured on firmware Chauvet.E103.2610191001.2559, [#1](https://github.com/martonpaulo/ink-tools/issues/1)): over the cable, and over Wi-Fi while it is on, any computer can read and delete every note, and Wi-Fi mode opens a port on your network until `inkctl wifi off`. See [`SECURITY.md`](SECURITY.md).

<br />

## Device rounds

Notes for an agent that drives the tablet in a test round, learned in the rounds of 2026-11-16 and 2026-11-17 ([#214](https://github.com/martonpaulo/ink-tools/issues/214)):

- **Name the device for raw `adb`.** With the USB cable and Wi-Fi ADB both attached, `adb` refuses a call with more than one device; pass `-s <serial>`. `inkctl` picks the link itself.
- **Query the Calendar provider with a projection and a filter.** A plain `adb shell content query` of `content://com.ratta.supernote.calendar.provider/data_info` was reported to fail with a null pointer error (not re-measured). The form with `--projection` and `--where` returned rows ([#43](https://github.com/martonpaulo/ink-tools/issues/43)).
- **Test with real handwriting and no pen.** Copy a word the owner wrote on a note under `Note/Tests/` to the test page. For example, run `ink save`, then `ink strokes`. Lasso it with `lasso last-insert`, and press rows with `lasso press` ([#148](https://github.com/martonpaulo/ink-tools/issues/148), [#189](https://github.com/martonpaulo/ink-tools/issues/189)). A ready word, picture or blank page is one call away: `fixture NAME --lasso ITEM` ([#220](https://github.com/martonpaulo/ink-tools/issues/220)).
- **Delete the older build.** Each install leaves its `.snplg` in `MyStyle/`; delete the older build after a newer one is installed.
- **Stop each log capture by its PID.** Capture the PID of every `adb logcat` you start and stop that PID, never a name pattern.
- **Read a log from your own start line.** `adb shell logcat -c` did not always clear the buffer, and `logcat -d -T` with the device's time printed nothing in a script; read the whole buffer and filter by text, from the line your step logged first.
- **Make the log buffer larger in a long round.** After about 20 minutes the tablet's log drops the plugin host's lines (`chatty … expire`), and inkctl then says «Probe gave no answer in 20 s» for a step that worked. Run `adb shell logcat -b main -G 16M` first and `-G 2M` at the end (Manta, 2026-12-31).
- **Keep the pen as the second button of the toolbar.** `lasso rect` clears an old lasso with a tap at that fixed place, so another button there opens its panel over the note.
- **Wake the tablet before each step.** It sleeps between long steps and a press then does nothing; send `input keyevent 224` first. After `inkctl wifi on`, wait for the device: USB answers «device not found» for a few seconds while adbd restarts.
- **Parse `content query` rows with free text last.** A column can hold commas, so put the free-text column last in `--projection`.
- **Keep the fixtures note.** `Note/Tests/Fixtures.note` holds one fixture per page, copied from the owner's real handwriting with no pen; never delete it. Its pen steps left are «coffee» on page 5 and a small drawing on page 9 ([#148](https://github.com/martonpaulo/ink-tools/issues/148), [#214](https://github.com/martonpaulo/ink-tools/issues/214)).
- **Wait about 4 s after a page jump.** The next press of the plugins button after `jumpToPage` is lost; 1.5 s is too short on a page with a picture.
- **Lasso again before a press.** A Probe command run after a Lasso Actions or Device Link insert clears the inserted picture's lasso; lasso it by its rect before `lasso press`.
- **Know which helper holds Ink Tools Probe's `pluginID`.** `fixture` and `ink write` press Ink Tools Probe's «Run Command», so they fail with «text:Run Command is not on the screen» while the Probe helper is installed in its place. With Probe, insert synthetic text as a Probe `strokes` command. Build it with `text_strokes(text, left, top, size)` from `src/inkctl`. Python's `SourceFileLoader` loads that file.
- **Press a plugin's buttons yourself.** Run «Sync Now» and «Run Probe» with `inkctl plugin action` ([#283](https://github.com/martonpaulo/ink-tools/issues/283)). A plugin action with no command yet is pressed with `inkctl click` on its named element, or `lasso press` for a lasso row; never ask the owner to tap a button.
- **Batch the helper steps.** Many writing and lasso steps go in one `inkctl batch FILE`, one press for them all. After each answer Probe reads its command file again for 120 s, so the next Probe command within that window needs no press; past it, inkctl presses «Run Command» again ([#286](https://github.com/martonpaulo/ink-tools/issues/286)). Probe's timer kept reading its command file between presses on the Manta (device round 13). Within that window inkctl reads no screen: the test-note check goes into the command as a first `requireNote` step, which checks the open note's own path and runs nothing outside `Note/Tests/`. The wake key is sent only when `dumpsys power` does not read the screen on ([#286](https://github.com/martonpaulo/ink-tools/issues/286)).
- **Expect a slow `lasso press`.** It scrolls the «⋯» list from the top, so a press takes 30 to 60 s with about 40 rows, every Ink Tools plugin on.
- **Close a plugin's Settings view first.** It stays over Settings after `am force-stop com.ratta.settings`, and `plugin install`'s screen path then fails with «text:Apps is not on the screen». Back closes it.
- **Read the detail page's title before a tap.** A plugin with no config button has «Uninstall» where another plugin has «Settings»; read `plugin_detail_title` first.
- **Test another permission state through the bridge.** `plugin allow` always writes status 2. Send the bridge `allow` with `--ei status 0` (or 1, -1) for one permission. Read it back from `content://com.ratta.supernote.pluginhost/plugins/<id>`, then restore with `inkctl plugin allow <id>`.
- **Read the plugin list after a bridge `failed`.** An install can land while the callback fails ([#225](https://github.com/martonpaulo/ink-tools/issues/225)); `plugin list` is the proof.
- **Run one session per tablet.** Two agents on the tablet at once gave phantom page changes and Settings windows over the note (2026-11-17). On one Mac, inkctl holds each resource for one run at a time: a plugin's request file from the push to the answer ([#471](https://github.com/martonpaulo/ink-tools/issues/471)), and the screen (`input`, `am`) and uiautomator (a screen dump) for each call. `wait toast` takes no lock, so a `click` by selector during it still ends it. A run that needs a busy resource waits instead of failing, and runs on different resources go at once ([#286](https://github.com/martonpaulo/ink-tools/issues/286)).


### Install guide checks

A device round checks the steps of the user [install guide](../../docs/install.md) with inkctl
for every step a command can do, and by hand for the pen and screen steps
([#373](https://github.com/martonpaulo/ink-tools/issues/373)):

| Step | Checked with |
| :--- | :--- |
| Copy the file | `inkctl plugin push FILE.snplg` |
| Install and update | `inkctl plugin install FILE.snplg`, then `inkctl plugin list` |
| Allow permissions | `inkctl plugin permissions NAME` |
| Turn on | `inkctl plugin enable NAME` |
| Remove | `inkctl plugin uninstall NAME` |
| **Select Plugin Package** and the permission prompt on screen | by hand, in the device round |

<br />

## License

[GPL-3.0-or-later](LICENSE) © 2026 Marton Paulo.
