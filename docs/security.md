# Security

The monorepo's security rules that every subproject shares. The retired picture plugin's answer to
each item of the application-security standard is archived in
[`research/plugin-brief/security.md`](research/plugin-brief/security.md) ([#288](https://github.com/martonpaulo/ink-tools/issues/288)).

## Contents

- [Dependency audit](#dependency-audit)
- [Native file paths](#native-file-paths)
- [Wi-Fi ADB after a restart](#wi-fi-adb-after-a-restart)
- [Android signing keys](#android-signing-keys)
- [Language pack releases](#language-pack-releases)
- [Account Sync sign-in secrets](#account-sync-sign-in-secrets)
- [Tokens sent from the phone](#tokens-sent-from-the-phone)
- [The app in front](#the-app-in-front)
- [The Ink Pages extension](#the-ink-pages-extension)
- [Ink Pages over Wi-Fi](#ink-pages-over-wi-fi)
- [Ink Pages over Supernote Cloud](#ink-pages-over-supernote-cloud)
- [Note names in logs](#note-names-in-logs)

## Dependency audit

The weekly `Scan` workflow runs [`scripts/npm_audit.py`](../scripts/npm_audit.py) in every plugin and
in `packages/`. It runs `npm audit --omit=dev` and fails on every advisory, whatever its severity,
except the ones [`audit-exceptions.json`](../audit-exceptions.json) names
([#154](https://github.com/martonpaulo/ink-tools/issues/154)).

- A dependency gets fixed by an upgrade first: a patch release, then an `overrides` entry, only when
  React Native 0.79.2 and the build stay unchanged. PluginHost on the tablet fixes that React Native
  version.
- When the fixed version is a new major whose API a build or test tool of React Native 0.79.2 cannot
  call, the `overrides` entry installs it and [`scripts/npm_patches.cjs`](../scripts/npm_patches.cjs),
  run by each `postinstall`, rewrites that one call site to the new API. It fails the install when
  the line moves. Today: Metro's `image-size` 2 and Jest's `glob` 14
  ([#721](https://github.com/martonpaulo/ink-tools/issues/721), [#723](https://github.com/martonpaulo/ink-tools/issues/723)).
- An exception is allowed only when no fixed version fits React Native 0.79.2. It names one advisory
  and the package it reaches, with its reason.
- Every exception today is in the React Native build tooling (the CLI and Metro). That code runs on
  the developer's machine and in CI on the project's own files. It is never packaged in a `.snplg`
  and never runs on the tablet.
- Remove an exception as soon as a fix fits. When React Native moves past 0.79.2, re-run the audit
  and remove each entry it no longer reports.

To check one subproject on the Mac:

```bash
python3 scripts/npm_audit.py plugins/lasso-actions
```

## Native file paths

The shared native file and image modules of `packages/picture-search` touch only the plugin's own
folders (owner, 2026-11-26, [#302](https://github.com/martonpaulo/ink-tools/issues/302)): its private
folder, `EXPORT` and its own folder under `MyStyle`, plus a folder of its own the plugin names, such
as Account Sync's sign-in drop folder. `SafePaths.Roots` refuses every other path with
`OUTSIDE_ROOTS`, after it refuses an empty, `.` or `..` segment with `BAD_PATH` and resolves every
link, so a link out of a folder is refused too. Each plugin's package names its folders; the
registry item `pluginhost.file-sandbox` holds the device's folder names.

## Wi-Fi ADB after a restart

The route the owner chose for [#1](https://github.com/martonpaulo/ink-tools/issues/1) (Inbox D74 A, 2026-11-25) keeps Wi-Fi ADB on
across restarts, with no USB cable:

- Only the Ink Tools Helper holds `WRITE_SECURE_SETTINGS`, granted once by the owner with
  `adb shell pm grant` over the cable. Its boot receiver runs only on boot and writes only
  `adb_wifi_enabled`.
- The exposure the owner accepted: the Manta's ADB asks no computer for authorization
  (`ro.adb.secure` is 0, firmware Chauvet.E103.2610191001.2559), so while Wireless debugging is on,
  any computer on the home Wi-Fi can read and delete every note and install apps. It is on from each
  boot until it is turned off in Settings › Developer options.
- `inkctl` follows a port from `adb mdns services` only when the row's address is exactly the stored
  one, so another device's announcement cannot redirect its commands. The run log masks the new
  address as it masks the stored one.
- To close it: turn Wireless debugging off, and revoke the grant with
  `adb shell pm revoke com.martonpaulo.inktools.bridge android.permission.WRITE_SECURE_SETTINGS`.

## Android signing keys

The Ink Tools Helper prerelease signs its APK with one stable key, so each build updates the last
one on the tablet ([#223](https://github.com/martonpaulo/ink-tools/issues/223)). The rule and the fallback are in
[`apps/ink-tools-helper/AGENTS.md`](../apps/ink-tools-helper/AGENTS.md#versioning-and-signing).

- The keystore and its password are two repository secrets, `INKTOOLS_BRIDGE_KEYSTORE_BASE64` and
  `INKTOOLS_BRIDGE_KEYSTORE_PASSWORD`. Only `prerelease-ink-tools-helper.yml` reads them, in the
  env of its build step. It runs on a push to `main` or by hand, never on a pull request, so a
  fork never reaches them. No validate workflow reads a stored secret.
- The keystore is decoded under `RUNNER_TEMP`, outside the checkout, and removed after the build.
  The password reaches apksigner by variable name, never on a command line or in the log.
- It is a test key for a sideloaded developer app, not a release key. A leaked key lets someone
  sign an APK that updates the bridge, which still needs `adb` on the tablet. To rotate it, make a
  new keystore, set both secrets again and uninstall the bridge once on the tablet.
- Handwriting Language (the Lingo app) signs its prereleases with its own release key, the secrets
  `INKTOOLS_LINGO_KEYSTORE_BASE64` and `INKTOOLS_LINGO_KEYSTORE_PASSWORD`, read only by
  `prerelease-handwriting-language.yml` in the same way. Unlike the Helper it is a user release: with
  no key the workflow fails and publishes nothing, and a leaked key lets someone sign an update that
  a tablet with Sideloading on would accept, so a leak means a new key, new secrets and one uninstall
  on every tablet ([#494](https://github.com/martonpaulo/ink-tools/issues/494)). Both apps choose their key through
  `packages/native-build/signing.cjs`.

## Language pack releases

The `Packs` workflow, `.github/workflows/packs.yml`, builds the Puzzles language packs and publishes
them as the GitHub Release `packs-<version>` ([#802](https://github.com/martonpaulo/ink-tools/issues/802)).

- It runs only by hand, reads no stored secret, and its one job holds `contents: write` through the
  workflow's own token, to create that release.
- It downloads only over HTTPS from `downloads.tatoeba.org`, `kaikki.org` and `registry.npmjs.org`;
  `packages/puzzle-core/scripts/pack_sources.py` refuses any other host, and CLDR's packages are
  checked against the SHA-256 pins of `registry/languages/sources.json`.
- It publishes nothing unless every language built and each pack matches its manifest's size and
  SHA-256. The tablet checks the SHA-256 again before it installs a pack ([#503](https://github.com/martonpaulo/ink-tools/issues/503)).

## Account Sync sign-in secrets

Account Sync's sign-in secrets wait on the Mac in the login Keychain, service `ink-tools`, and reach
the tablet through `inkctl secret set <provider>`, which reads standard input, or, for a person
with no Mac, from the phone as [Tokens sent from the phone](#tokens-sent-from-the-phone) says. Each account is
the secret's name and each item's comment is its description: what uses it, where the value lives,
how to rotate it ([#277](https://github.com/martonpaulo/ink-tools/issues/277)). `inkctl` writes the Google comments itself.

| Account | What uses it | To rotate |
| :--- | :--- | :--- |
| `ACCOUNT_SYNC_TODOIST_TOKEN` | Todoist tasks, through `inkctl secret set todoist`; the test project of `inkctl sandbox todoist` ([#297](https://github.com/martonpaulo/ink-tools/issues/297)) | Regenerate it in Todoist Settings › Integrations › Developer, store it here, send it again. |
| `ACCOUNT_SYNC_ICLOUD_APPLE_ID` | The iCloud CalDAV sign-in, through `inkctl secret set icloud` | It changes only with the Apple ID; store the new one here, send it again. |
| `ACCOUNT_SYNC_ICLOUD_PASSWORD` | The iCloud CalDAV sign-in (an app-specific password), through `inkctl secret set icloud`, which takes `<Apple ID>:<password>` from the two items on one line ([#30](https://github.com/martonpaulo/ink-tools/issues/30)) | Revoke it at account.apple.com, create a new one, store it here, send it again. |
| `ACCOUNT_SYNC_GOOGLE_OAUTH_CLIENT` | `inkctl google login` and `inkctl secret set google-client` | Create a new «Desktop app» client in the Google Cloud console, store its JSON here, delete the old client the same day. |
| `ACCOUNT_SYNC_GOOGLE_REFRESH_TOKEN` | Written by `inkctl google login`, sent by `inkctl secret set google`; with `calendar.app.created`, `inkctl sandbox google` makes and deletes only the calendars it made ([#297](https://github.com/martonpaulo/ink-tools/issues/297)) | Revoke it at myaccount.google.com/permissions, then run `inkctl google login`. The Google app is published, so the token does not expire after 7 days ([#372](https://github.com/martonpaulo/ink-tools/issues/372)); the consent screen shows «Google hasn't verified this app», and the app is capped at 100 users. |
| `ACCOUNT_SYNC_GOOGLE_WEB_CLIENT_ID`, `ACCOUNT_SYNC_GOOGLE_WEB_CLIENT_SECRET` | The «Web application» client of Google's sign-in from the phone; their one-line JSON is the Actions secret `GOOGLE_WEB_CLIENT`, which `prerelease-account-sync.yml` writes into the build ([#788](https://github.com/martonpaulo/ink-tools/issues/788), [#791](https://github.com/martonpaulo/ink-tools/issues/791)) | Add a new secret to the client in the Google Cloud console, store it here and in `GOOGLE_WEB_CLIENT`, build Account Sync, then delete the old secret: each sign-in keeps the secret it was made with, so its person connects Google again. |

Account Sync's sync state files, `sync-state.<mode>.json` and `sync-cache.<mode>.json` in the
private plugin folder, hold task titles, ids and the Todoist sync token, never a sign-in secret: the
cache names its account by a digest of the token (`accountKey`), so a changed token reads Todoist
in full and nothing is written in its place ([#765](https://github.com/martonpaulo/ink-tools/issues/765)).
Each file is read through a versioned codec that checks every field, and one that does not read
stops the sync with its reason instead of starting with no links.

## Tokens sent from the phone

Todoist connects with nothing typed on the tablet and no server of ours ([#770](https://github.com/martonpaulo/ink-tools/issues/770), which replaces
D173 B's «no OAuth» of [#714](https://github.com/martonpaulo/ink-tools/issues/714)): Account Sync ›
Settings › To-Do › Todoist › Connect opens a one-time page on the tablet's Wi-Fi address and shows
the QR code of Todoist's own sign-in page ([#791](https://github.com/martonpaulo/ink-tools/issues/791)). Account Sync saves the result in its private folder, and
only then answers the phone with its result page, so the sign-in never crosses shared storage on
this route. «Use an API Token Instead» shows the same page's code, where the person pastes a
personal token ([#714](https://github.com/martonpaulo/ink-tools/issues/714)'s route, kept as the fallback). One page runs at a time: a start closes the page
before it, whose address and `state` then answer nothing. Until [#791](https://github.com/martonpaulo/ink-tools/issues/791)'s Import & Export beta is published, a
released Import & Export still writes the result as Account Sync's sign-in drop file, which Account
Sync moves in and deletes when its Settings open or a sync starts, as it does for `inkctl secret set`.

- **OAuth as a public client.** Todoist's authorization code flow with PKCE (S256) and no client
  secret: the client id is the `tdd_` id Todoist's Dynamic Client Registration gave (RFC 7591,
  `services.json`, [#789](https://github.com/martonpaulo/ink-tools/issues/789)); it is public, has no
  secret and does not expire. The scopes are
  `data:read_write,data:delete`, and the grant must hold `data:read_write`: a «Read-only» grant is
  revoked at once and refused. The verifier comes from `SecureRandom` in `Handover.java` and stays in
  memory; Todoist's facts are in `docs/research/2026-12-todoist-oauth.md`.
- **The redirect.** Todoist accepts only an HTTPS redirect, so it goes to the static page
  `https://inktools.martonpaulo.com/callback/todoist/`. Its `site/callback/forward.js`, the home page's
  demonstration and the site library's `main.js` (both in `site/scripts/`) are the only client scripts, and
  `scripts/site_privacy.py` checks them. The `state` is
  the listener's address and the one-time page's secret, `<IPv4>.<port>.<path>`; the script forwards
  `code` or `error` with it to `http://<IPv4>:<port>/callback/todoist`, only to a private IPv4 address
  and a 32-hex secret, and stores and sends nothing else. The listener takes one redirect, and only
  one whose state ends with its secret; Account Sync checks that `state` is its own again, exchanges
  the code, saves the sign-in, and answers the phone with its result page (`src/handover/signInStates.json`). Paths,
  states and pages follow Workbench's [URL standard](https://github.com/martonpaulo/workbench/blob/main/skills/bench-project-standards/references/url-standard.md)
  ([workbench#2547](https://github.com/martonpaulo/workbench/issues/2547)).
- **Rotation.** An access token lives 3600 s; each refresh rotates the refresh token, and a used one
  sent again after 60 s revokes every token of the person for the app. So Account Sync writes the
  new sign-in over the old one atomically (a temporary file, then a move, the durable store's write of
  [#765](https://github.com/martonpaulo/ink-tools/issues/765)) before it uses the new access token, and
  one refresh runs at a time; a refused refresh reads «connect Todoist again».

- **Clear text on the local network.** The page is plain HTTP, not HTTPS: the tablet's self-signed
  certificate makes a phone browser show a full-page warning. So the token crosses the Wi-Fi in clear
  for one request, and anyone who can read that network's traffic at that moment can read it.
- **Its bounds.** The page's path holds 128 random bits, so only the phone that scanned the code
  reaches it; any other path answers 404, and a peer off the local network 403. The page listens only while its view shows, 5 minutes at
  most, takes one token or one redirect and stops: a second one answers 410, a body over 4 KB 413.
  Nothing logs the body, the path, a code, a verifier or a token
  (`plugins/account-sync/native/com/bridge/handover/Handover.java`, `src/handover/handover.ts`, with the
  request reading every listener shares, `packages/sn-adapter/native/com/inktools/http/HttpRequests.java`).
  The code crosses the Wi-Fi in clear too, but it is worthless without the verifier, which never
  leaves the tablet.
- **Log Out.** Account Sync's Log Out asks Todoist to revoke an OAuth sign-in (`POST /api/v1/revoke`
  with Basic `client_id:` and an empty secret, one route only), then deletes it from the tablet; a
  revoke that fails still deletes it, logs only the revoke's status and shows one line: remove Ink
  Tools in Todoist › Settings › Integrations. A client id with a colon is refused before anything is
  sent, as Basic cannot carry it; a sign-in of the earlier URL client
  (`site/oauth/todoist.json`, kept for released betas) has ended, and sync asks to connect again
  ([#789](https://github.com/martonpaulo/ink-tools/issues/789)). A personal token has no revoke call, so Log Out
  deletes it from the tablet only, and its question says to reset it in Todoist › Settings ›
  Integrations › Developer to stop it working.

Google Calendar connects the same way, from Account Sync › Settings › Calendar › Google › Connect
([#788](https://github.com/martonpaulo/ink-tools/issues/788), owner D196 A, [#791](https://github.com/martonpaulo/ink-tools/issues/791)), with these differences:

- **A confidential client in a public build.** Google's «Web application» client needs its secret
  in the code exchange and each refresh, beside PKCE (S256), as `client_secret` in the form. The
  secret never enters the repository: the committed `plugins/account-sync/src/handover/googleWebClient.ts`
  exports `null` (a test fails on anything else), and `prerelease-account-sync.yml` writes the
  Actions secret `GOOGLE_WEB_CLIENT` into its own checkout before the build. A build without it does
  not offer Google, and its page says so. The secret ships inside the built plugin, so anyone with
  the `.snplg` can read it: accepted (D196), as it lets no one act for a person without that
  person's own consent and its redirect goes only to our callback page. The sign-in keeps the
  client's id and secret in its credential document, so Account Sync refreshes with no copy of its
  own; Log Out deletes both.
- **Scopes.** `calendar.events` and `calendar.readonly`, with `access_type=offline` and
  `prompt=consent` so each sign-in answers a refresh token; a grant without `calendar.events` is
  revoked at once and refused. The redirect is `https://inktools.martonpaulo.com/callback/google/`,
  the same `forward.js`.
- **Log Out.** Account Sync posts the refresh token to `https://oauth2.googleapis.com/revoke`,
  with no Basic header, then deletes the sign-in; a revoke that fails still deletes it and shows
  one line: remove Ink Tools at myaccount.google.com/connections. The developer route's raw refresh
  token is deleted from the tablet only.

## The app in front

Ink Tools Helper's accessibility service tells plugins which app is in front
([#771](https://github.com/martonpaulo/ink-tools/issues/771)), so a plugin such as Account Sync can
sync faster while To-Do is open.

- **What it can see.** An accessibility service may read every window's content and act on the
  screen; this one asks for neither. Its config (`res/xml/foreground_service.xml`) asks for window
  state events only, with `canRetrieveWindowContent="false"`, so Android sends it no text and no
  view tree. Its code reads three fields of each event: the type, the package name and the class
  name (`ForegroundService.java`; `ForegroundTest` fails on any other read).
- **What it keeps.** One file, `foreground.json` in the shared folder: the package and class name of
  the app in front and the time it came in front, overwritten at each change, or `off` when the
  service is turned off. A name that is not a plain package or class name is skipped, so no other
  text reaches the file. The `InkToolsBridge` log gets one line per change with the same two names.
  Every Ink Tools plugin with `FILE:READ` can read the file; so can any app with all-files access.
  Which app the person has open is a small privacy fact; the file holds no history.
- **The permissions it adds.** `MANAGE_EXTERNAL_STORAGE`, to write that file, granted over ADB with
  `appops`, as Handwriting Language's is; with it, Helper could read and write all of shared storage,
  and it touches only the shared folder. The service itself is turned on in Settings › Accessibility
  or over ADB, and only the system can bind it (`BIND_ACCESSIBILITY_SERVICE`). No plugin gets a new
  permission.
- **Off.** Turning the service off writes `off`, and plugins fall back to their slower defaults;
  uninstalling Helper while the service is on leaves its last file in place, which plugins read as
  on until a new Helper replaces it (a `shortcut:` in `foreground.ts`).

## The Ink Pages extension

What Ink Pages' browser extension keeps, asks for and ships, apart from its two connections below
([#965](https://github.com/martonpaulo/ink-tools/issues/965)). Code: `apps/ink-pages/extension/`; its rules:
[`extension/AGENTS.md`](../apps/ink-pages/extension/AGENTS.md).

- **Storage.** One IndexedDB database of the extension's own origin (`store.js`): each note opened, its words,
  stars, backups and waiting edits, their history and sends, the settings, the pairing and the cloud session.
  The pictures of first pages are in the origin's private file system (`covers.js`). Nothing is kept outside the
  browser's profile, and removing the extension removes all of it. `unlimitedStorage` lifts the browser's limit so
  that a full store cannot lose a waiting edit; the backups stay within 500 MB and 10 per note
  ([#890](https://github.com/martonpaulo/ink-tools/issues/890)). Anyone who can read the Brave profile reads the
  notes kept there.
- **Pairing.** Two Web Crypto keys that cannot be exported, and each request's counter, in the store `tablets`;
  «Forget» deletes them. The protocol: [Ink Pages over Wi-Fi](#ink-pages-over-wi-fi).
- **The cloud session.** The token, the email, a device id and the date in the store `sessions`, never the
  password; Sign Out deletes them. The rules: [Ink Pages over Supernote Cloud](#ink-pages-over-supernote-cloud).
- **Permissions and code.** Two permissions, `unlimitedStorage` and `declarativeNetRequestWithHostAccess`, and
  Supernote Cloud's two sites as optional ones, asked for only when the person turns that connection on. The
  content security policy allows only the package's own scripts and its WebAssembly reader, and requests only to
  port 53318 and those two sites; no code loads from the network. `browser.test.mjs` and `tablet.test.mjs` fail on
  any other permission or site.
- **The store package** ([#974](https://github.com/martonpaulo/ink-tools/issues/974)). `store/package.mjs` writes the
  file the owner uploads only from a built extension that asks for nothing without a reason in
  `store/listing.json`, for no site at install, and for no code from outside the package, and writes none while an
  access waits for a decision. The owner uploads it; no workflow holds a store key.
- **Logs.** The console, and the lines Developer Tools keep for Export Logs, with no note name, path or search: [Note names in logs](#note-names-in-logs).

## Ink Pages over Wi-Fi

Ink Pages' browser extension reaches the tablet through Device Link with no cable and no `adb`
([#972](https://github.com/martonpaulo/ink-tools/issues/972)). An extension cannot listen on a port
and Brave refuses the tablet's self-signed certificate, so the answer is the body of the same
request, over plain HTTP, and the content is encrypted with a key the pairing makes. Code:
`plugins/device-link/native/src/com/relay/localsend/BrowserLink.java` and
`apps/ink-pages/extension/tablet.js`; the attacker in each line below is on the same Wi-Fi, records
every byte and can send, drop and change packets.

- **The listener.** Port 53318, open only while Device Link receives, for private IPv4 and loopback
  peers. Before a body is read, it refuses an `Origin` other than none or `chrome-extension://`
  followed by 32 letters a to p, so a web page in the person's Brave is refused, and a `Host` other
  than the address and port the connection reached, so a name that rebinds to the tablet is refused.
  One connection at a time; each read within 15 s and each request within 30 s; a pairing body of
  fixed length, a request of at most 1 MiB, a pulled note of at most 30 MiB.
- **Pairing.** ECDH on P-256, then the six-digit code the tablet shows is proven one bit at a time
  with commitments, the passkey method of Bluetooth's Secure Simple Pairing (Core Specification,
  Vol 3, Part H, 2.3.5.6.3) with HMAC-SHA256. A recording gives the code only after it is used up,
  and never the key, which comes from ECDH. A plain hash or a stretched key of six digits would be
  guessed offline in seconds. Someone who answers for one side must commit to each bit before he
  sees it, so he wins with probability 2^-20 per pairing, and the tablet shows a code nobody asked
  for. A code lives 2 minutes; three wrong codes stop pairing until Receive starts again.
- **What a paired extension can ask** ([#493](https://github.com/martonpaulo/ink-tools/issues/493)): the paths of the notes under `Note/` (`list`, at most one answer of 60 KiB), a note's SHA-256 (`look`), a whole note (`pull`), the open page, an edit (with the PNG of a picture it moves or inserts, kept as a file only while the edit runs, [#264](https://github.com/martonpaulo/ink-tools/issues/264)) and its ledger, and the end of the pairing. Each runs only after the request decrypts; a path outside `Note/` or not a `.note` is refused.
- **Requests.** AES-256-GCM both ways, with keys from HKDF-SHA256 of the pairing's key. Each request
  carries a counter, which moves only once the request decrypts, and is on disk before it runs: a
  replay is refused with 409 and a forged counter changes nothing. The answer's additional data
  names the request's counter, so a recorded answer never fits another request, and the extension
  takes an answer that does not decrypt as an answer lost, never as data.
- **The keys.** The tablet keeps each pairing in `browser-pairings.txt` in Device Link's private
  folder, at most 4, beside its TLS identity; anyone who reads that folder reads the notes too. The
  extension keeps two Web Crypto keys that cannot be exported, in its own database.
- **The end of a pairing.** «Forget» from the extension deletes both keys; a fifth pairing replaces
  the one used longest ago; removing Device Link or the extension deletes its side.
- **What it does not stop.** An attacker can block the route, as by jamming the Wi-Fi, and can lock
  pairing with three wrong codes. An edit whose answer he drops stays in doubt until the ledger of
  [#888](https://github.com/martonpaulo/ink-tools/issues/888) settles it. The extension's manifest
  allows requests to port 53318 on any address, since `connect-src` cannot name a private network:
  `tablet.js` refuses an address outside RFC 1918 and loopback before each request leaves.

## Ink Pages over Supernote Cloud

Ink Pages' browser extension signs in to the person's own Supernote Cloud account, lists the notes, opens
one and saves it back whole ([#363](https://github.com/martonpaulo/ink-tools/issues/363)). The requests are the ones the
trial of [#967](https://github.com/martonpaulo/ink-tools/issues/967) made with a real account
([research note](research/2026-12-browser-extension.md)). Code: `apps/ink-pages/extension/cloud.js`, tested
against the stand-in `extension/test/fake-cloud.mjs`; no test reaches the service.

- **The password.** It is typed in the sign-in sheet of Settings and given to one call: the sign-in sends
  only hex(SHA-256(hex(MD5(password)) + salt)), with a salt the service gives for that call. The field is
  emptied as the request starts, and when the sheet closes. No storage area keeps it: `cloud.test.mjs` reads
  every database, key store, cache and file of the extension, and every file of the Brave profile, after a
  refusal, a closed sheet and a sign-in.
- **The session.** The token, the email, a device id and the date, in the store `sessions` of the extension's
  own database, and nowhere else. It is sent to the service only, never to the file storage. A session the
  service ended (401, `E0712`, `E0085`) deletes the token here; the page then says «Sign in again», and the
  notes kept and the edits waiting stay.
- **Sign Out.** The service is asked to end the session, and the extension deletes it in any case, with no
  network too. The trial saw the service keep a token valid after its sign-out, so the deletion here is the
  part that counts. Sign Out also gives back the cloud's sites.
- **The sites.** `https://*.supernote.com/*` and `https://*.amazonaws.com/*`, the file storage the service links
  to, are optional sites: Brave asks for them only from the press of Sign In… or of the switch that turns the
  connection on ([#974](https://github.com/martonpaulo/ink-tools/issues/974)). A refusal sends nothing.
- **`Origin`.** The service refuses a request that names the page it came from. Once the sites are allowed,
  one dynamic rule of `declarativeNetRequest` removes the `Origin` header from requests to
  `viewer.supernote.com` that Ink Pages itself starts (its own id as the initiator), and from no other page's.
  This steps around a check of the service, even on the person's own account; the research note says why
  that is fragile, and the store gets this connection only after Ratta's answer or the owner's decision.
- **A save.** It writes only the note the edit was made on, at the path it was read from, through `save.js`:
  the bytes go to the file storage the service names for that one upload, and the service makes them the note,
  in place, only after Ink Pages read the note there again and found the copy the edit was made on, and looked
  once more by its MD5. A note that changed there is never written over: both copies stay in the extension
  ([#360](https://github.com/martonpaulo/ink-tools/issues/360)). The service checks the upload by its MD5 and size.
- **What it does not stop.** Anyone who can read the Brave profile can use the token until the service ends
  the session, about 30 days. A download is checked against the MD5 the service declares, so a changed or cut
  file is refused, never opened. The service has no upload that names the copy it replaces, so a change the
  tablet makes in the one request between the last look and the upload's end is written over.

## Note names in logs

No log line of Ink Pages' browser extension or of `inkctl` holds a note's name, a path or a search, so a
person can send a log without reading it first ([#908](https://github.com/martonpaulo/ink-tools/issues/908)).

- **The extension.** Its one log is the browser's console, and every line goes through `logFailure` of
  `apps/ink-pages/extension/log.js`: the error's class, its kind and its frames, for it and for each cause,
  and never a message, which can come from the browser, the reader or a connection. `extension/test/log.test.mjs`
  writes failures with a marked name, path and search and finds none of them, and fails on any other file that
  writes to the console. The status line's events keep a reason code, never a text of the note (`sync.js`).
- **`inkctl`.** The run log, `~/.cache/inkctl/history.jsonl`, keeps the command's name, each ADB call's verb, its
  time and exit code, and an error's kind, never its message; `--trace` prints the same lines. Only
  `--log-paths`, which the person passes, keeps a call's arguments, with the address and any credential still
  masked. A failure's sentence goes to the terminal and names what the person asked for there.
  `tests/inkctl.test.sh` runs open, search, edit, a send, a pull and their failures with a marked name and
  finds it in no line.
- **Export Logs.** The extension's Developer Tools ([#767](https://github.com/martonpaulo/ink-tools/issues/767)) keep,
  only while they are shown, the same failure lines and, while Detailed Logs are on, `logStep` lines of codes and
  numbers only: a value with a digit, a space or a dot is left out, so an edit's key, a path or a name never passes.
  The exported file adds the version, the browser and the system. `extension/test/developer.test.mjs` exports
  failures and steps that carry a marked name, text and key and finds none of them. The bug report of
  [#659](https://github.com/martonpaulo/ink-tools/issues/659) follows the same rule.
