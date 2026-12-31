# Architecture

How the tools in this monorepo are named and layered, and why. Current rules live here; the decision
history is in [`decisions.md`](decisions.md).

## Contents

- [Why layers](#why-layers)
- [The layers](#the-layers)
- [Shared packages](#shared-packages)
- [The plugins (on device)](#the-plugins-on-device)
- [The tablet apps](#the-tablet-apps)
- [The host tools](#the-host-tools)
- [Device builds](#device-builds)
- [What this means for the cloud agent](#what-this-means-for-the-cloud-agent)
- [Repository layout](#repository-layout)
- [CI workflows](#ci-workflows)
- [Gates and checks](#gates-and-checks)

## Why layers

Two things under the plugins change outside our control, so neither may be hardcoded in feature code:

1. **Supernote's internal APIs.** Content-provider authorities and columns, the `tag=task` write
   rule, the To-Do and Digest database schemas, and the Supernote Cloud endpoints are all
   undocumented and can change with a firmware update. They were learned from observed device behavior, not a
   contract.
2. **The external services.** Today to-do syncs with Todoist and the calendar with Google; tomorrow
   it could be another task app or another calendar. The dictionary and translation back-ends are
   likewise swappable.

So every plugin is built in layers, and the volatile parts live behind interfaces that can be
updated or swapped without touching the feature logic. **Every plugin's features are opt in/out in
its own Settings** — a user turns on only the modules, sources and language pairs they want.

## The layers

```
  Feature logic (per module/mode, each opt in/out)
        |                                   |
   Provider layer                     Device adapter layer
   (external services)                (Supernote internals)
        |                                   |
   Todoist, Google, iCloud/CalDAV,     content providers, DB schemas,
   ICS, dictionary/translation APIs    cloud endpoints, handwrite/lasso/insert hooks
```

- **Device adapter layer (`sn-adapter`).** The single place that knows Supernote internals. It
  exposes typed operations (read/write calendar events, read/write To-Do, read/write Digest, insert
  on a page) over a **descriptor** — authorities, column maps and rules as *data*, not code — so a
  firmware change is a descriptor update, ideally shippable without a full plugin release.
  **Adapt on/off:** on start the adapter probes that the descriptor still matches the device (the
  provider answers, the columns exist). On a mismatch it reports the feature unavailable and the
  plugin **disables that module** rather than writing against a changed schema and corrupting data.
- **Provider layer.** Each external service sits behind an interface (`CalendarProvider`,
  `TaskProvider`, `DictionaryProvider`, …). Google, iCloud (CalDAV) and ICS are three
  `CalendarProvider` implementations; Todoist is one `TaskProvider`. Adding a service is a new
  implementation, not a change to the feature.
- **Feature logic.** Diffing, recurrence expansion, mapping, word recognition and orchestration —
  pure, testable, unaware of both the device internals and the concrete service. This is what the
  cloud agent can build and unit-test without a device or a live account.

### Layer rules

The owner's rules for keeping each part replaceable (2026-11-14):

- **Our own model, in our words.** Feature logic reads and writes only this repository's types (a
  task, an event, a picture result), never a service's or the device's shapes. Each adapter
  translates at its edge.
- **Every outside service is an adapter.** Todoist is one `TaskProvider`; moving to Google Tasks is
  a new implementation, and a field one service lacks is decided then, not built in advance.
- **The device side has five levels, by how fragile they are** (owner, 2026-11-25; the rule for
  choosing among them is «The highest dependency level that serves» below):

  | Level | What | Breaks when | Impact | Public name | Public examples | Tested by |
  | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
  | 1 | `sn-plugin-lib`, public Android API, our own code | rarely, with Ratta's notice | the person | Official plugin API | lasso, insert an image, pages, files, buttons, dialogs | Mac tests, with the simulated adapter |
  | 2 | Internal data: content providers, private files and folders, the `.note` format | any firmware update; the probe sees it | the person | Device data | Calendar, To-Do and Digest entries; the handwriting language; the note file format | a tablet probe of fields, paths and versions |
  | 3 | Internal vendor code and screens: classes, activities, deep links, broadcasts, the host binder | any firmware update; a call fails | the person | System screens and components | native switches and bars, the helper app, Settings shortcuts | a tablet probe that loads and checks each one |
  | 4 | Screen automation: `inkctl` finds controls by text and id | any interface change; a step fails | our tests only | Screen automation | find buttons by their text in Settings and in notes | `inkctl doctor` before each test round |
  | 5 | Observed device behavior that no API states (Back key routing, pen units, the Calendar and To-Do reading rules) | silently | the person | Observed device behavior | the Back key, pen units, how Calendar and To-Do read entries | an effect test: write, read back, compare |

  The README's level table reads the last five columns: `scripts/readme_figures.py` writes it, with
  the registry's item count per level, so those columns hold only what the public README may say
  ([#407](https://github.com/martonpaulo/ink-tools/issues/407)).

- **The language registry** ([#500](https://github.com/martonpaulo/ink-tools/issues/500)), beside the registry of internals and apart from its
  levels and probes: `scripts/language_registry.py` generates `registry/languages/languages.json`
  from the Unicode CLDR release `registry/languages/sources.json` pins (each language's ISO 639-3
  code, likely script and region, grid letters, and its own folding), with `exceptions.json`, the
  facts no CLDR file gives, each with its source. The `registry` gate fails when the committed file
  differs from a fresh generation. The readers fold and convert codes the same way and run
  `registry/languages/cases.json`: TypeScript `@ink-tools/ink-core/languages` (its data generated as
  `src/languages.generated.ts`), Python `scripts/languages.py`, the plugins' Java
  `com.inktools.languages.Languages` in `packages/sn-adapter/native/` (its data generated as
  `LanguageData.java`), which Handwriting Language compiles and tests too, and Ink Pages' Swift
  `Languages` in `apps/ink-pages/NoteFormat/` (its data generated as `LanguageData.swift`). Picture Search, whose search core
  imports nothing outside its folder, folds through a generated copy of the Latin-ASCII table alone,
  `packages/picture-search/src/data/latin-ascii.json`, which its OpenMoji index builder reads too
  (owner D115 A). Inside, a language is BCP 47
  (`pt-BR`); a translation direction's key is `es-ES>pt-BR`. The `language-code` rule of
  `scripts/boundaries.py` fails on a code literal outside the readers and their generated copies,
  and `platform-language` on a call to `android.icu`, `Intl.` or `Locale(` outside the adapters,
  each ratcheted per file; `scripts/dry_cross.py` counts a registry value named as a constant in two
  tools however short it is. The `shared-folder` rule fails on the shared folder's name or one of
  its file names, such as the My languages file, written outside the generated registry readers
  ([#726](https://github.com/martonpaulo/ink-tools/issues/726)).
- **Target: one registry of internals, four adapters** ([#294](https://github.com/martonpaulo/ink-tools/issues/294)). Every internal lives in one
  registry, data and not code, with one JSON Schema: per item its level, impact, owning tool,
  reason when below level 1, evidence (the vendor class or method, app versionCode, date), the path
  to a higher level, when it was last verified, and its probe. It lives in
  [`registry/`](../registry/schema.json): the schema, the header with the ratchet's ceiling per level
  (a ceiling only goes down), and one file per device area in `registry/items/`;
  `scripts/registry.py` checks it in the `registry` gate and writes `sn-adapter`'s `descriptor.json`
  from its three provider items. Readers for TypeScript, Java, Python
  and Swift are generated from the registry with a staleness check (`scripts/registry_readers.py`):
  `sn-adapter`'s `src/registry.generated.ts`, a `Registry.java` in each Android app, a block inside
  `cli/inkctl/src/inkctl` (a single file by design) and NoteFormat's `Registry.swift`; each holds
  only the items its tools read. The limits of one edit request to Device Link's helper, their
  refusal sentences and example requests, valid and invalid, are one more file of ours,
  `registry/edit-requests.json`: `scripts/edit_requests.py` writes one copy for each side that reads
  no file at run time (Device Link's TypeScript and Java, Ink Pages' Swift and extension, `inkctl`), the
  same `registry` gate fails a stale one, and every side's tests run every example ([#894](https://github.com/martonpaulo/ink-tools/issues/894)). There are four Supernote adapters,
  one per runtime, sharing the registry and the common rules, not code: TypeScript (`sn-adapter`,
  the plugins), Java (the apps and the plugins' native code), Python (`inkctl`) and Swift (Ink
  Pages). Inside each, one module per level the runtime needs; a module exists only when a
  tool needs it. Each operation is a port named in our words (`writeTask`, `setLanguage`,
  `readPage`) with one implementation per level, and the registry names the active one: moving a
  part to a higher level adds the new implementation beside the old one, the port's shared contract
  tests run on both, and the old one leaves once the new passes; no tool changes. Before acting, a
  module checks its item's status and kill switch; after acting, it reads back. Built so far
  ([#293](https://github.com/martonpaulo/ink-tools/issues/293)): `sn-adapter`'s `port()` (`src/port.ts`), which
  Account Sync's Calendar, To-Do and Digest stores go through, with their contract tests in
  `__tests__/devicePorts.test.ts`; Handwriting Language's `LanguageFiles.port`; NoteFormat's
  `NoteReader` port, which `NoteFile(bytes:)` reads through; the Helper's `HostCalls.PluginCalls` port, picked by `pluginhost.setting-service`'s `active`, and its check of its three host-call items before a call; and inkctl's
  `PORTS`, one per item it owns, each command running the operation of the implementation the
  item's `active` names after its kill switch, with the contract check over every implementation in
  `tests/inkctl.test.sh` (`READ_ITEMS` reads only the kill switch of an item another tool owns;
  `status`, `firmware` and `logs` stay out). Plugins reach the
  internal providers through their native Java. A boundary check fails on a vendor name
  (`com.ratta.`, a provider URI, a vendor class, a private path) written outside the registry: the
  `vendor` rule of `scripts/boundaries.py`, over TypeScript, Java, Swift and inkctl's Python, with the
  generated readers and inkctl's registry block as the only places a name may stand.
- **Target: the firmware watch** ([#293](https://github.com/martonpaulo/ink-tools/issues/293)). It runs one probe per registry item when the
  environment fingerprint changes (`Build.FINGERPRINT`, every vendor app's `versionCode`, the
  registry version; versions are labels, never gates), in the Ink Tools Helper app and when `inkctl`
  connects, since a plugin may never see a first start. Each item reads `ok`, `broken` or
  `unprobed` (no safe probe, with its reason and accepted risk; probes only read or make a provable
  no-op). Each module has a kill switch in the registry, with a review date: off stops the module
  and says so. One card per run lists what broke, updated by a stable id, and each run feeds a
  compatibility table per fingerprint. Recorded fixtures per fingerprint run in CI against the
  adapters. Built so far: the Helper's `watch` op and boot run (`apps/ink-tools-helper/AGENTS.md`
  › The firmware watch), `inkctl firmware check` and its fingerprint check on connect
  (`cli/inkctl/README.md`), the `off` field of the registry, whose review date fails the
  `registry` gate once passed, and the compatibility table: a device round copies the run's
  `~/.cache/inkctl/watch/<fingerprint>.json` into `registry/watch/`, and
  `python3 scripts/registry.py --write` writes `docs/compatibility.md` from every file there. The plugins tell a user with neither the Helper nor `inkctl` ([#492](https://github.com/martonpaulo/ink-tools/issues/492)): at start, Device Link, Image Editing, Smart Pen, Lasso Actions and Puzzles read the kill switch of the items they use (`sn-adapter`'s `brokenFeatures`, each plugin's `src/firmware.ts`) and show ui-kit's `firmwareProblem` as a Needs state naming the feature and what still works; with every item on, nothing shows. Prior art: [`research/2026-11-architecture-prior-art.md`](research/2026-11-architecture-prior-art.md).
- **No fallback for a Supernote internal.** A broken internal stops its module and says so; it never
  takes a hidden second path. Outside services may keep a second source, such as the offline then
  online dictionary or a second translator (owner, 2026-11-25).
- **One owner per value** ([#295](https://github.com/martonpaulo/ink-tools/issues/295)). Device facts live in the registry, visual values in
  `ui-kit` tokens, copy in each tool's copy module, cross-language contracts in one shared file,
  plugin identity in `PluginConfig.json`; the DRY guard reads TypeScript, Java, Python and Swift,
  and the same value in two places passes only with a registered owner: `scripts/dry_cross.py`
  reads Java and Swift beside the Skill Deck copy `scripts/dry_check.py`, and fails a constant
  value two tools name unless a `twins` row of `dry-check.json` names its owner; its counts only go
  down. `scripts/plugin-version.cjs --identity` checks that each plugin's names agree, that
  `versionCode` rises, and that the plugins pin one `react`, `react-native` and `sn-plugin-lib`.
- **No hand-written queries or column names.** Code asks for an operation (`completedTasks()`,
  `writeEvent(event)`); only `sn-adapter` knows the authority, the table and the column names, and
  those come from `descriptor.json`, which `scripts/registry.py` writes from the registry, not
  from strings in the code.
- **Imports go one way.** Feature logic never imports `sn-plugin-lib`, names a content provider or
  imports a service client; `scripts/boundaries.py` enforces it in the `boundaries` gate and in CI
  ([#101](https://github.com/martonpaulo/ink-tools/issues/101)). It reads inkctl too, for the provider and
  service-host rules; inkctl's existing names are counts that only go down
  ([#295](https://github.com/martonpaulo/ink-tools/issues/295)). `plugins/ink-tools-probe` is exempt from
  the SDK and service rules, since it exists to call internals directly, but names each internal it
  probes only through its registry readers, as every tool does
  ([#294](https://github.com/martonpaulo/ink-tools/issues/294)).
- **Packages sit in layers, lowest first** ([#491](https://github.com/martonpaulo/ink-tools/issues/491)): `sn-adapter`, then `ink-core` and the other packages, then the tools. A package imports only a lower one, so no cycle joins two packages: the shapes both sides use (`Rect`, `Size`, `Outcome`) live in `sn-adapter`, and `ink-core` re-exports them. `packages/ui-kit/src` imports no plugin; its `renders/` harness may, since it draws the plugins' screens and ships on no tablet. The `layer` rule of `scripts/boundaries.py` checks both.
- **The highest dependency level that serves.** As with high-level and low-level languages,
  level 1 is the highest and level 5 the lowest. Use the highest level that delivers the outcome at
  acceptable cost and quality (owner, [#287](https://github.com/martonpaulo/ink-tools/issues/287)). The levels, from the highest to the lowest and so the most fragile: 1, the
  official `sn-plugin-lib` or our own code; 2, the device's internal data, such as its content
  providers; 3, the vendor's internal code and screens, such as a class loaded from another app;
  4, screen automation; 5, observed device behavior that no API states, which changes silently and is
  the most fragile. Impact is marked apart: level 4 affects only our tests, the others affect the
  person. Every part below level 1 records why no higher level serves and has a probe in the
  firmware watch ([#293](https://github.com/martonpaulo/ink-tools/issues/293)), so it never breaks silently. Move a part up when we touch it or when the
  watch flags it, never as a rewrite campaign; before moving a part to a higher level, check why
  it was built its way (a decision, an issue, a need the higher path lacks) and record that check. The lower the level and the higher the impact, the
  stronger the reason must be; level 5 only when nothing else works, always with an effect test. Our own
  code is level 1 but not free: rebuilding a whole feature the device already does well can cost
  more than using the native one under a probe. The controls are level 1: our own measured copies,
  built on the ideas learned from the vendor UI library ([`packages/ui-kit/README.md`](../packages/ui-kit/README.md)).
- **A failure reads as a sentence.** Every firmware or internal failure shows the person one
  friendly sentence that says what failed and what to do next, never a class name; the log carries
  every detail an agent needs: the class or provider, the method, the firmware version, the app
  versions, the exception's class and message, and the stack trace (owner, [#287](https://github.com/martonpaulo/ink-tools/issues/287)). In the TypeScript adapter it is `InternalFailure` of `sn-adapter`'s `src/failure.ts`: a registry
  item, the method, a copy key for the sentence, the firmware fingerprint, the app versions and the
  cause chain; in the Java adapter it is `InternalFailure.java`, which `scripts/registry.py` writes
  beside the `Registry.java` of the Ink Tools Helper and of Handwriting Language, and in the Python
  adapter `InternalFailure` of `cli/inkctl/src/inkctl`
  ([#294](https://github.com/martonpaulo/ink-tools/issues/294)).
- **No `URL` getter on the tablet.** React Native's `URL` throws on `protocol`, `host` and the
  rest, so tablet code parses with `parseUrl` of `sync-core`; the `url` rule of
  `scripts/boundaries.py` covers every plugin, `plugins/ink-tools-probe` included
  ([#209](https://github.com/martonpaulo/ink-tools/issues/209)).
- **Every full view closes, and no failure is a toast alone.** Each full view of a plugin shows
  ui-kit's Close, and each failure stays on screen in ui-kit's Error or Needs state; the `close`
  and `toast` rules of `scripts/boundaries.py` cover every plugin, `plugins/ink-tools-probe`
  included, and `PENDING_TOASTS` is empty since
  [#428](https://github.com/martonpaulo/ink-tools/issues/428) ([#259](https://github.com/martonpaulo/ink-tools/issues/259)).

## Shared packages

The tree names every subproject folder; `scripts/architecture_tree.py` (gate `docs`) fails when one is missing, or when the `ink-core` line misses a plugin that imports it ([#622](https://github.com/martonpaulo/ink-tools/issues/622)).

```text
ink-tools/
  packages/
    sn-adapter/     # Supernote adapter: official sn-plugin-lib tier + internals tier (descriptor, adapt-on/off probe)
    sync-core/      # diff, recurrence expansion, mapping, module orchestration (provider-agnostic)
    ink-core/       # handwrite -> recognise -> lasso -> insert-on-page (shared by Lasso Actions, Device Link, Image Editing, Smart Pen, Puzzles, Account Sync)
    picture-search/ # the picture search core and its pure-Java pixel measures (for Lasso Actions and Image Editing)
    plugin-files/   # a plugin's profile, small text files, settings store, run log and native file module, with no picture code (#623; for Smart Pen, Account Sync, Lasso Actions and Image Editing, and its Storage report for Device Link, #645)
    puzzle-core/    # Puzzles: seeded generators with one solution and a difficulty rating, and the page drawing in 16 greys as a PNG background (for Puzzles, later the editor)
    pack-store/     # the one store of language packs in the shared folder: catalog, hash check, size-first download (#503)
    base64/         # the one encoder of bytes to base64, read by puzzle-core and sync-core (#535)
    ui-kit/         # the Settings look: tokens, shared styles, Button (imported by every plugin)
  plugins/
    account-sync/   # to-do + calendar + digest, each module and provider opt in/out
    lasso-actions/    # write a word -> insert an image, a definition or a translation (each mode and pair opt in/out); edit a lassoed picture (Image Editing module, #717)
    device-link/ # send a page or a lasso selection to an iPhone or a Mac over LocalSend
    ink-tools-probe/ # permanent on-device investigation plugin
    smart-pen/      # Real-Time Text, Smart Shapes and Gestures on the pen
    puzzles/        # puzzle pages drawn as the note's background, checked from the ink
  cli/
    inkctl/          # the ADB control CLI (formerly supernote-adb, then inkctl)
  apps/
    handwriting-language/ # sideloaded tablet app: switch the handwriting language tablet-wide
    ink-tools-helper/ # sideloaded helper app: lets inkctl install, enable and permit plugins
    ink-pages/ # Ink Pages: a .note reader and editor; its Swift core, and the browser extension in extension/
```

## The plugins (on device)

### Plugin grouping

The tablet enables at most 10 plugins and every enabled plugin loads into one PluginHost process
([`supernote.md`](supernote.md#plugins)), so plugins group by surface of use (owner, 2026-11-25,
[#304](https://github.com/martonpaulo/ink-tools/issues/304)):

- A new feature becomes an opt-in/out module of an existing plugin; a new plugin only when it needs its own surface.
- At most 8 of Ink Tools' plugins are enabled, so third-party plugins keep room; the target is five user plugins (owner, 2026-12-03, [#713](https://github.com/martonpaulo/ink-tools/issues/713), [`plugin-scope.md`](plugin-scope.md#plugin-grouping)).
- Not one superplugin (one crash or update would take everything), not one plugin per feature.

| Plugin | Modules | Surface | Status |
| :--- | :--- | :--- | :--- |
| Smart Pen | Smart Shapes, Real-Time Text, Gestures ([#270](https://github.com/martonpaulo/ink-tools/issues/270)) | the pen while writing | Built ([#305](https://github.com/martonpaulo/ink-tools/issues/305)); Gestures not yet |
| Lasso Actions | Lookup, Headings, Merge, Image Editing | any lassoed item | Built ([#306](https://github.com/martonpaulo/ink-tools/issues/306)): Lookup, Headings and Merge ([#712](https://github.com/martonpaulo/ink-tools/issues/712)); Image Editing moves in ([#717](https://github.com/martonpaulo/ink-tools/issues/717)) |
| Image Editing | Enhance, Lighter, Darker, Document, Erase, Crop | a lassoed picture | Becomes a Lasso Actions module; the plugin is retired ([#717](https://github.com/martonpaulo/ink-tools/issues/717)) |
| Import & Export, formerly Device Link ([#718](https://github.com/martonpaulo/ink-tools/issues/718)) | send, receive, the Ink Pages helper | the page, notes and files | Built; renamed in its display name only |
| Account Sync | to-do, calendar, digest | outside services | unchanged |
| Puzzles | the games ([#376](https://github.com/martonpaulo/ink-tools/issues/376)) | its own view and a new page | Shell built ([#453](https://github.com/martonpaulo/ink-tools/issues/453)) with the maze ([#386](https://github.com/martonpaulo/ink-tools/issues/386)), not yet on the device |

Ink Tools Probe stays a developer tool, off day to day. The conversion engine is shared package code,
`ink-core`'s `@ink-tools/ink-core/conversion` ([#305](https://github.com/martonpaulo/ink-tools/issues/305)): Smart Pen keeps live conversion and «Undo Conversion». A lassoed paragraph becomes text with the tablet's own «Recognize as Text», which gives the same text box, so Ink Tools has no lasso «Convert to Text» ([#609](https://github.com/martonpaulo/ink-tools/issues/609)). The table below lists the plugins as they ship today.

Each plugin is named here by its display name ([product › Display names](product.md#display-names)).
Older code names stay in npm packages, `pluginKey`, log prefixes, data folders and older issues:

| Display name | Folder | Code name |
| :--- | :--- | :--- |
| Account Sync | `plugins/account-sync/` | `bridge` (npm package, `BridgeFilesPackage`) |
| Lasso Actions | `plugins/lasso-actions/` | `lookup` (`pluginKey` `Lookup`, kept from Word Lookup so the tablet updates it in place, [#306](https://github.com/martonpaulo/ink-tools/issues/306)) |
| Import & Export | `plugins/device-link/` | `relay` |
| Ink Tools Probe | `plugins/ink-tools-probe/` | `probe` |
| Smart Pen | `plugins/smart-pen/` | `RealTimeConversion` (`pluginKey`, kept from Real-Time Conversion so the tablet updates it in place, [#305](https://github.com/martonpaulo/ink-tools/issues/305)) |
| Puzzles | `plugins/puzzles/` | `Puzzles` (`pluginKey`, [#453](https://github.com/martonpaulo/ink-tools/issues/453)) |

«Bridge» alone never names the helper app: that is the Ink Tools Helper app,
[`apps/ink-tools-helper/`](#the-tablet-apps).

- **Account Sync** — brings external services onto the device. Three modules, each opt in/out: **to-do**
  (Todoist <-> native To-Do), **calendar** (Google / iCloud / ICS <-> native Calendar), **digest**
  (two-way sync between the native Digest and the owner's Telegram «Saved Messages» through Telegram's official API, pending feasibility). Each provider is a separate toggle. One
  plugin, not a bundle of separate plugins.
  - **Settings-only, no note surface.** Account Sync is pure configuration plus background sync; it has
    nothing to do with a note's canvas. The plugin API supports this: a note plugin's `index.js` (Lasso Actions's, for one) registers
    the note buttons (`registerButton(..., ['NOTE'], ...)`) and the plugin's Settings entry
    (`registerConfigButton()` + `startConfigQueue()`) **independently**. Account Sync registers only the
    config button and no NOTE buttons, so it appears only in the plugin settings, never in notes.
    (API-confirmed from the first note plugin; to confirm on device via Ink Tools Probe.)
  - **A change made on both sides between two syncs** ([#87](https://github.com/martonpaulo/ink-tools/issues/87), owner D14 A): on both
    modules an item is merged field by field against what both sides held after the last pass, kept
    in the sync state ([#680](https://github.com/martonpaulo/ink-tools/issues/680), [#769](https://github.com/martonpaulo/ink-tools/issues/769)): each field comes from the side that changed it, and
    only a field changed on both sides to different values compares the two change times, the later
    winning and a tie going to the service. One rule serves both, `packages/sync-core/src/merge.ts`,
    and each module names its fields: a task's title, notes, date, done state and list
    (`tasks.ts`), an event's title, notes and time, its start, end and all-day flag moving as one
    field (`push.ts`). To-Do reads the two `modified` times, and a delete on either side wins, with a
    warning naming the task. Calendar compares the tablet row's `lastModifiedTime` with the source's
    change time (Google's `updated`); a source that has none, such as ICS, wins, and an event hidden
    on the tablet while the source changed it is decided whole. Each field changed on both sides
    goes into the module run's warnings, which Settings and the log show, with the value that lost.
  - **Turning a module or a provider off** ([#89](https://github.com/martonpaulo/ink-tools/issues/89), owner D15 A): every row Account Sync wrote
    stays on the tablet, and sync stops updating it. A module that is off offers one
    «Remove what Account Sync wrote» button in Settings, which asks once more before it deletes. It
    removes only what Account Sync wrote (`packages/sync-core/src/cleanup.ts`): on **calendar**, every
    `tag=task` row; on **to-do**, the tasks Account Sync imported from the service (a link with
    `origin: 'service'`), soft-deleted, never a task the owner wrote on the tablet and never the
    service's copy; **digest** writes nothing yet. A provider has no button of its own: its rows go
    with the module's.
  - **Background lifecycle** ([#370](https://github.com/martonpaulo/ink-tools/issues/370), [#283](https://github.com/martonpaulo/ink-tools/issues/283)). Every enabled plugin lives in
    the PluginHost process with no view open, and a native event reaches its JavaScript then (the
    provider observer's pass ran from the home screen), but a JS timer does not fire. So the
    automatic sync and the action channel tick on a native timer, sn-adapter's `TickModule` (level
    1: Android's `Handler`); it counts uptime, so it waits while the tablet sleeps. Whether the
    process survives a long sleep is a device check of [#370](https://github.com/martonpaulo/ink-tools/issues/370).
  - **Google sign-in cannot use the device-code flow.** Google's OAuth flow for limited-input
    devices allows only `openid`, `email`, `profile`, two Drive scopes and two YouTube scopes; no
    Calendar scope (read 2026-11-14,
    [#64](https://github.com/martonpaulo/ink-tools/issues/64)). `packages/sync-core`
    therefore has no device-code sign-in ([#124](https://github.com/martonpaulo/ink-tools/issues/124)). **Account Sync connects
    its accounts on the tablet** ([#487](https://github.com/martonpaulo/ink-tools/issues/487)): «Connect» in its Settings takes
    the Apple ID with its app-specific password, typed on the tablet, from the
    form `src/signInForms.ts` declares, and saves each in Account Sync's private plugin folder, one
    file per provider. Todoist and Google sign in from the phone: Account Sync's Connect page shows
    the QR code of the service's own sign-in page, takes the result on the Wi-Fi and saves it the same
    way ([#770](https://github.com/martonpaulo/ink-tools/issues/770), [#788](https://github.com/martonpaulo/ink-tools/issues/788), [#791](https://github.com/martonpaulo/ink-tools/issues/791)); Google's
    «Web application» client reaches only Account Sync's release build, and `sync-core`'s
    `googleSignIn.ts` owns its client and calls (`docs/security.md` › Tokens sent from the phone).
    The developer route stays: an `inkctl` command runs Google's
    installed-app flow with a loopback redirect, which allows the Calendar scopes, in the Mac's
    browser, and `inkctl secret set <provider>` writes the same files over ADB
    ([#116](https://github.com/martonpaulo/ink-tools/issues/116), owner D39 A, [#64](https://github.com/martonpaulo/ink-tools/issues/64)). The plugin only
    refreshes access tokens. Never chosen: read-only Google through its secret iCal address and the
    ICS provider ([#30](https://github.com/martonpaulo/ink-tools/issues/30)), which makes writing back
    ([#29](https://github.com/martonpaulo/ink-tools/issues/29)) impossible.

    Any OAuth route: while the OAuth client's consent screen is in «Testing», Google's refresh
    tokens expire after 7 days; «In production» without verification keeps them, behind an
    «unverified app» warning and a cap of 100 users. The app is published, so its tokens do not
    expire after 7 days (owner, 2026-11-26, [#372](https://github.com/martonpaulo/ink-tools/issues/372); it was in «Testing» from 2026-11-16,
    [#124](https://github.com/martonpaulo/ink-tools/issues/124)). The loopback flow needs an OAuth client of the «Desktop app» type:
    the existing client is a «TVs and Limited Input devices» one, with no redirect URIs.
- **Lasso Actions** (formerly Word Lookup) — actions on lassoed handwriting, each a module switched on or off in its Settings ([#306](https://github.com/martonpaulo/ink-tools/issues/306)). Its Lookup module: write a word, lasso it, insert an **illustration**, a **photo**, a **definition**
  or a **translation**; each mode opt in/out, and each language pair opt in/out under the
  translation. A new plugin with its own `pluginID` (owner D40, [#110](https://github.com/martonpaulo/ink-tools/issues/110)); it replaced the
  first picture plugin, which is retired, uninstalled from the tablet ([#45](https://github.com/martonpaulo/ink-tools/issues/45)) and removed
  from the repository ([#288](https://github.com/martonpaulo/ink-tools/issues/288)).
- **Import & Export** (formerly Device Link, [#718](https://github.com/martonpaulo/ink-tools/issues/718)) — sends the current page or a lasso selection as a PNG to an iPhone or a Mac over
  LocalSend v2, and will receive from them ([#98](https://github.com/martonpaulo/ink-tools/issues/98), [#49](https://github.com/martonpaulo/ink-tools/issues/49)). Its network half is a native
  Java module, as Ink Tools Probe's listener is.
- **Image Editing** — edit an image already on the page: lasso it and tap Enhance, Lighter, Darker, Undo or
  Restore original ([#136](https://github.com/martonpaulo/ink-tools/issues/136)). Its pixel work is a native Java module that reuses
  `picture-search`'s `Decolor` and `EinkPixels`.
- **Ink Tools Probe** — a minimal plugin for on-device investigation (provider reachability,
  permission checks), reused whenever a device question comes up.
- **Smart Pen** — the pen features, each a module switched on or off in its Settings ([#305](https://github.com/martonpaulo/ink-tools/issues/305)):
  Real-Time Text turns handwriting into a text box as each word ends, with an Undo Conversion
  ([#144](https://github.com/martonpaulo/ink-tools/issues/144)), and Smart Shapes turns a stroke held still at its end into a clean triangle, circle,
  square, rectangle or arrow, as the native Smart Straight Line does ([#253](https://github.com/martonpaulo/ink-tools/issues/253)); its guidance is
  [`plugins/smart-pen/AGENTS.md`](../plugins/smart-pen/AGENTS.md).

Lasso Actions, Device Link, Image Editing and Smart Pen share `ink-core` (the handwrite -> recognize -> lasso -> insert-on-page
gesture). Account Sync's three modules share `sync-core`. All of them are to go through `sn-adapter` for
any Supernote access. Every plugin's Settings look comes from `ui-kit`
([#93](https://github.com/martonpaulo/ink-tools/issues/93)): Metro bundles it from `packages/` into each `.snplg`, and
`sn-adapter`, `ink-core` and `picture-search` the same way. Every plugin calls `sn-plugin-lib` only
through `sn-adapter`'s official tier ([#101](https://github.com/martonpaulo/ink-tools/issues/101)). The first picture plugin was the seed of `ink-core` and of Lasso Actions's picture modes; it is retired and removed ([#288](https://github.com/martonpaulo/ink-tools/issues/288)), and Lasso Actions
finds stickers, pictures and text (owner D45, [#125](https://github.com/martonpaulo/ink-tools/issues/125)). Its picture search core and pixel
measures are `packages/picture-search`. A plugin's files and settings, with the native file module, are
`packages/plugin-files`, which Smart Pen and Account Sync take alone and the picture plugins beside
`picture-search`; Device Link takes only its Storage report, over its own module's listing ([#645](https://github.com/martonpaulo/ink-tools/issues/645)); `scripts/boundaries.py`'s `purpose` rule keeps picture-search to the plugins that
insert pictures ([#623](https://github.com/martonpaulo/ink-tools/issues/623)).

### Developer Tools

Every plugin with Settings ends About with «Show
Developer Tools», off by default; while it is on, a «Developer Tools» section follows About with
Export Logs, the Logs page, the plugin's own test rows and «Turn Off Developer Tools», and Detailed
Logs where the plugin's calls go through plugin-files' `logged` (Lasso Actions, Smart Pen). Hiding
the section, from either control, turns its options off. ui-kit's `useDeveloperTools` draws it
once; plugin-files' `developerTools` keeps the switch in `developer-tools.json` and writes the
export to `EXPORT`, over the plugin's own file module; `captureConsole` in each `index.js` copies
the console lines into the run log. A plugin adds its test rows through `rows` and turns them off
in `onTurnOff`, as Image Editing's «Save Edit Input» does
([#766](https://github.com/martonpaulo/ink-tools/issues/766)). Handwriting Language draws the same
switch and section natively on its About page, a second page, as its first page has no room left
(`AboutActivity`, `RunLog`, `apps/handwriting-language/AGENTS.md`); its words equal ui-kit's,
which `DeveloperCopyTest` checks.

## The tablet apps

- **Lingo** (`apps/handwriting-language/`) — a sideloaded Android app, not a plugin, that switches the
  handwriting recognition language of the whole tablet from its sidebar entry ([#740](https://github.com/martonpaulo/ink-tools/issues/740))
  ([#157](https://github.com/martonpaulo/ink-tools/issues/157), [#160](https://github.com/martonpaulo/ink-tools/issues/160)). It is plain Java with no plugin host, so it does not use `sn-adapter` or
  `ink-core`; its pure cycle and file switch are unit-tested on the JVM.
- **Ink Tools Helper** (`apps/ink-tools-helper/`) — a sideloaded helper app with no screen that binds
  PluginHost's exported `PluginSettingService` and runs one install, enable, disable, uninstall or
  permission change per `am broadcast` from `inkctl` ([#215](https://github.com/martonpaulo/ink-tools/issues/215)). `adb` cannot hold the callback binder
  PluginHost answers through, so a live app process must. Plain Java; its call encoding is
  unit-tested on the JVM.

## The host tools

- **`inkctl`** — control a Supernote over Wi-Fi ADB with direct calls, JSON answers and stable exit
  codes, no root (formerly `supernote-adb`, then `snadb`, which still runs as a shim,
  [#173](https://github.com/martonpaulo/ink-tools/issues/173)).
- **Ink Pages** (`apps/ink-pages/`, formerly the working name `desk`) — a browser extension that reads and edits Supernote `.note` files on a computer ([#965](https://github.com/martonpaulo/ink-tools/issues/965)), over a Swift core. The macOS app that came before it is retired and its code has left ([#966](https://github.com/martonpaulo/ink-tools/issues/966)): the tag `retired/ink-pages-mac` holds it.

The browser extension of Ink Pages (`apps/ink-pages/extension/`, [#970](https://github.com/martonpaulo/ink-tools/issues/970)) is plain HTML, CSS and JavaScript with no
dependency. It reads a note through `page-reader.wasm`, built from `NoteFormat` and `InkPagesKit`, in a
worker for each note: the page never parses a `.note` byte itself. The notes it opened, their words, the waiting
edits and the backups are in the extension's own IndexedDB database, which the page and the background worker share
([#971](https://github.com/martonpaulo/ink-tools/issues/971)); the queue sends through connections that all give one contract, `connection.js`,
each in a file of its own and one line of `destinations.js` ([#903](https://github.com/martonpaulo/ink-tools/issues/903)); the first is a paired tablet over Wi-Fi ([#972](https://github.com/martonpaulo/ink-tools/issues/972)).

`trials/brave-extension/` is a developer's trial, not a tool: it proves the connections of Ink Pages as an
extension and goes when the extension has its own ([its README](../trials/brave-extension/README.md)).

More tools may follow; this layout leaves room under `plugins/`, `cli/` and `apps/`.

## Device builds

A device check installs a build of `main` made on the Mac, so the tablet never waits for a version
bump ([#310](https://github.com/martonpaulo/ink-tools/issues/310)):

```bash
python3 scripts/device_build.py plugins/<folder> --install
```

The script refuses uncommitted changes under the plugin or `packages/` and a commit that is not on
`origin/main`. The build keeps the plugin's `versionName` and `versionCode`: PluginHost updates a
plugin over an equal `versionCode` and refuses only a lower one, and the version rule has no build
suffix ([#155](https://github.com/martonpaulo/ink-tools/issues/155)). Only the file name carries the commit,
`<Plugin>-<version>-main-<commit>.snplg`. `inkctl plugin install --same-version` proves the update by
PluginHost's own `installPlugin: success` line for that file.

A change names the device checks that now wait for such a build: for each plugin whose code it
changes, with the packages it bundles, `python3 scripts/device_build.py waiting --against <base>`
lists the open issues labeled `status: needs-device-check` that name the plugin, and the gate
selector `scripts/gates.py` prints the same lines on standard error after its gates
([#310](https://github.com/martonpaulo/ink-tools/issues/310)).

### Device checks and layouts

Renders are the proof of a device check for every layout the agent cannot set on the tablet
([owner, 2026-12-09](decisions.md#decision-index)): the turned (landscape) Manta, because the
firmware resets `user_rotation` over adb ([`supernote.md`](supernote.md)), and every Supernote
model not at hand, such as the Nomad. They are the light renders at that model's or orientation's
measured size (`renders:windows`), read by the e-ink rules, with the evidence kept as
[`packages/README.md`](../packages/README.md) describes (`RENDER_EVIDENCE=<dir>`). The Manta
upright stays a real device check. An issue whose only open line is such a layout closes on its
renders, not on `status: needs-device-check`.

An issue whose code landed and whose only open lines need the tablet stays open with
`status: needs-device-check`, and its agent-driven checks join the next batched round.

The build of a version is still the `.snplg` asset of a plugin's CI prerelease
([#203](https://github.com/martonpaulo/ink-tools/issues/203)). Each `prerelease-<plugin>.yml` runs the plugin's gate, builds the package (with its
native `app.npk` where the plugin has one) and publishes `<Plugin>-<version>.snplg` under the tag
`<plugin>-v<version>`. A Mac downloads it with:

```bash
gh release download <tag> --repo martonpaulo/ink-tools --pattern '*.snplg'
```

The Ink Tools Helper app keeps its CI build: its stable signing key lives only in the repository
secrets ([#223](https://github.com/martonpaulo/ink-tools/issues/223), [`security.md`](security.md)).

## What this means for the cloud agent

Build the pure layers (`sync-core`, `ink-core`, provider implementations) and unit-test them with no
device and no secrets. The `sn-adapter` descriptor is filled from the private device-study
notes. Anything that needs the physical tablet or a live account is verified by the owner on the
Mac, not faked in the cloud.

A cloud session may also change Ink Pages' core: the reader (`NoteFormat/`) and the rules
(`InkPagesKit`), whose tests run on Linux. Outside Apple's systems a portable drawing in plain Swift draws strokes,
shapes and pictures, the same on Linux and in WebAssembly ([#973](https://github.com/martonpaulo/ink-tools/issues/973)). A test that draws text is skipped there, by name, and a
text reached there is an error, never a blank page ([#905](https://github.com/martonpaulo/ink-tools/issues/905)). The setup
command installs the Swift release of CI's image for them, pinned in `scripts/cloud-swift.conf`, read by the shared `scripts/cloud-swift.sh` ([workbench#3119](https://github.com/martonpaulo/workbench/issues/3119)); without it
the session goes on and says that the gate `ink-pages-core` cannot run.

A cloud session's work reaches `main` by `git merge --no-ff` of its hand-off branch, never by
cherry-pick: GitHub's compare counts commit IDs, so a cherry-picked commit still shows the branch
as ahead. Parallel cloud sessions race on a plugin's version: bump it right before landing, never
at the start of the work (lessons of the 2026-11-16 night rounds, [#214](https://github.com/martonpaulo/ink-tools/issues/214)).

## Repository layout

The `single-project-layout` divergence of `AGENTS.md`: the repository holds several independent subprojects under one folder per plugin in `plugins/`, `packages/`, `cli/inkctl/`, `apps/ink-pages/` (the browser extension and its Swift core, [#965](https://github.com/martonpaulo/ink-tools/issues/965)) and `apps/handwriting-language/` (the Lingo app, a sideloaded Android app, not a plugin, named for its feature as every subproject folder is, [#194](https://github.com/martonpaulo/ink-tools/issues/194), [#160](https://github.com/martonpaulo/ink-tools/issues/160): a plugin cannot write the handwriting language file, [#157](https://github.com/martonpaulo/ink-tools/issues/157)), each with its own gate, and the plugins, the apps and the CLI each with their own `AGENTS.md`, versioning and release policy; the root file carries shared policy and a route map.

## CI workflows

The `ci-pipelines` divergence of `AGENTS.md`: this is a monorepo of independent subprojects; CI lives at the root: one `validate-<subproject>.yml` per subproject, path-filtered, run in its folder, plus one `prerelease-<plugin>.yml` per plugin under `plugins/` ([#203](https://github.com/martonpaulo/ink-tools/issues/203)), `validate-site.yml` (the site gate, which also deploys `site/` to GitHub Pages from `main`, [#371](https://github.com/martonpaulo/ink-tools/issues/371)), `packs.yml` (the Puzzles language packs, by hand or monthly on GitHub's runner, published as the release `packs-<version>` that the site's `packs/catalog.json` lists unless no pack changed since the last one, [#802](https://github.com/martonpaulo/ink-tools/issues/802), [#828](https://github.com/martonpaulo/ink-tools/issues/828)), `lab.yml` (the search lab of the shared picture search, in `plugins/lasso-actions/lab/`, by hand on GitHub's runner only, [#108](https://github.com/martonpaulo/ink-tools/issues/108), [#288](https://github.com/martonpaulo/ink-tools/issues/288)), `scan.yml` (the weekly npm audit of every plugin; the text check and issue links of every Markdown file, [#77](https://github.com/martonpaulo/ink-tools/issues/77); `scripts/boundaries.py` on a package or plugin change, [#101](https://github.com/martonpaulo/ink-tools/issues/101); the icons, license and Quick check gates and `scripts/workflow_paths.py`, [#301](https://github.com/martonpaulo/ink-tools/issues/301)), `release-inkctl.yml` (a recorded exception: run only by a tag `inkctl-v<version>`, it runs the inkctl gate, stops when the tag does not name the version of `src/inkctl`, and publishes the package on PyPI with trusted publishing, [#982](https://github.com/martonpaulo/ink-tools/issues/982)) and one `dependabot.yml` ([#38](https://github.com/martonpaulo/ink-tools/issues/38)). The root `gates.json`, read by `scripts/gates.py`, maps each subproject's paths to its gate ([#75](https://github.com/martonpaulo/ink-tools/issues/75)); CI does not run the selector: `scripts/workflow_paths.py` keeps each `validate-<gate>.yml`'s push `paths` equal to that gate's rules, and each prerelease runs only when its version file changes ([#301](https://github.com/martonpaulo/ink-tools/issues/301)). A registry consumer's workflow runs on the registry files it reads and on its generated copy in its own folder, never on all of `registry/`; `scan.yml` runs `scripts/registry.py` on any `registry/` change and fails on a stale copy ([#724](https://github.com/martonpaulo/ink-tools/issues/724)). A validate workflow groups a push to `main` by its SHA, so a newer push never cancels it and every commit on `main` has a run of its own; a branch or pull request still cancels its own older run, and `workflow_paths.py` fails on a group that does not ([#577](https://github.com/martonpaulo/ink-tools/issues/577)). `validate-ink-pages-core.yml` runs the `ink-pages-core` gate in the official Swift image on Linux, pinned by digest ([#905](https://github.com/martonpaulo/ink-tools/issues/905)). `validate-ink-pages-wasm.yml` runs the `ink-pages-wasm` gate in the same image: the same two modules built with the Swift SDK for WebAssembly, whose results on the sample notes must equal the native build's; a template picture is read outside the file and given back as pixels ([#969](https://github.com/martonpaulo/ink-tools/issues/969)). Heavy gates run on GitHub-hosted runners, free for this public repository, and the Mac leaves them there through the `- Gates on CI:` line of `AGENTS.md`: `validate-renders.yml` runs the plugins' `renders` gate, one parallel job per size, beside a `screens` job that type-checks every plugin's views through `packages/ui-kit/renders/screens.tsx` in Account Sync's tsconfig, so one plugin's change does not run Account Sync's gate and Android build ([#724](https://github.com/martonpaulo/ink-tools/issues/724); on the Mac the Quick check runs the same `tsc`, [#796](https://github.com/martonpaulo/ink-tools/issues/796)) (the Manta, the turned Manta, the Nomad) sharing the node_modules and Playwright browser caches ([#792](https://github.com/martonpaulo/ink-tools/issues/792)); it keeps its pictures as the run's artifact, `plugin-renders-<size>` for the renders ([#604](https://github.com/martonpaulo/ink-tools/issues/604)).

## Gates and checks

The rules every gate and repository check follows; `AGENTS.md` › Tests and validation points here, so the file every session loads stays within its byte budget.

- Before each commit, run the full suite and repository validation when the full suite takes about 90 seconds or less; otherwise run the suites that cover a change or list its directory, let CI run the full suite, and read its result with `bench-github-publishing`'s `scripts/ci_result.py <sha>` before reporting done. Use a real integration only when local tests cannot prove the contract ([#795](https://github.com/martonpaulo/ink-tools/issues/795) moved this rule here).

- With more than one gate, choose them with the gate selector `scripts/gates.py` over `gates.json`, every gate for a path no rule names; CI runs path-filtered workflows whose paths `scripts/workflow_paths.py` keeps equal to `gates.json` ([#301](https://github.com/martonpaulo/ink-tools/issues/301)).
- The gates share no state, so `gates.json` sets `"parallel": true` and a `"budgetSeconds"` that `land.py finish` reports a landing past. Land with `BENCH_JOBS=2`, which `land.py` reads from the environment only, so two gates run at once and the Mac stays light ([#796](https://github.com/martonpaulo/ink-tools/issues/796)).
- A checker runs in the gate of the data it reads, on every change to that data; its own unit tests, over fixtures, run in the `checker-tests` gate, only when a checker or its test changes. A rule a test checked on the repository's real files moves into its checker, so no rule leaves its data's gate. The `packages` gate is selected by each shared package but ui-kit, of which it reads only `plugin-config.js`; `scripts/workflow_paths.py` fails when a workspace of `packages/package.json` does not select it ([#796](https://github.com/martonpaulo/ink-tools/issues/796)).
- Every test browser starts through `scripts/test-browser.cjs`: Workbench's `bench-browser` where it is installed, which draws on the graphics card, waits for a free place and holds one CPU limit, else the browser itself, as on CI. A test that compares pixels asks for software drawing ([#1049](https://github.com/martonpaulo/ink-tools/issues/1049)).
- `make` in `apps/ink-pages` builds with the Swift release of CI: this computer's own, or the one of CI's image through Podman (`apps/ink-pages/scripts/bin/swift`), so `ink-pages-core` and `ink-pages-wasm` run on a Linux computer with another Swift ([#1046](https://github.com/martonpaulo/ink-tools/issues/1046)).
- Repository-wide rules live in one discovery-based checker that accepts `--root` and is tested over fixtures, never in scattered one-off scripts.
- The gate runs unchanged copies of `bench-setup`'s `assets/text_check.py` and, with shell suites, `assets/run_suites.sh`; the `text-check` and `suite-runner` rules of `check_repository_conventions.py` check both ([martonpaulo/skill-deck#797](https://github.com/martonpaulo/skill-deck/issues/797)). In shell, no backslash escape in a `grep` pattern, no `$?` read after a pipeline, and no numeric compare of captured output before checking it is a number.
- With code, the gate runs an unchanged copy of `bench-setup`'s `assets/dry_check.py` over a root `dry-check.json`, whose counts only go down (`references/dry-checks.md`, the `dry-gate` rule, [martonpaulo/skill-deck#722](https://github.com/martonpaulo/skill-deck/issues/722)). `scripts/dry_cross.py` imports that copy and adds what this monorepo needs: Java, one constant value named in two tools ([#295](https://github.com/martonpaulo/ink-tools/issues/295)), and one copy of each shared script, which a subproject runs by its path ([#624](https://github.com/martonpaulo/ink-tools/issues/624)).
