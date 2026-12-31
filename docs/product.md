# Ink Tools — product definition

Type: product definition. Current rules only; decision history lives in `docs/decisions.md`.

## Contents

- [What it is](#what-it-is)
- [Who it is for](#who-it-is-for)
- [The job](#the-job)
- [What it does](#what-it-does)
- [What it will never do](#what-it-will-never-do)
- [How we know it worked](#how-we-know-it-worked)
- [Constraints](#constraints)
- [Limits the owner set](#limits-the-owner-set)
- [Accepted evidence gaps](#accepted-evidence-gaps)
- [Display names](#display-names)
- [Product versioning](#product-versioning)
- [Release channels](#release-channels)
- [Landing page](#landing-page)
- [README header](#readme-header)
- [README tables](#readme-tables)

## What it is

A monorepo of independent tools for Supernote e-ink tablets. Each subproject stands
alone, with its own `AGENTS.md`, versioning and releases. They come in four kinds:

- **Plugins**, which run inside the tablet's plugin host on `sn-plugin-lib`:
  - **Lasso Actions** (`plugins/lasso-actions`, formerly Word Lookup) holds the actions on lassoed handwriting, each a module
    switched on or off in its Settings ([#306](https://github.com/martonpaulo/ink-tools/issues/306)); its **Lookup** module turns a lassoed handwritten word into an inserted illustration, photo, short
    definition or translation. It replaces the first picture plugin, retired and uninstalled from
    the tablet ([#45](https://github.com/martonpaulo/ink-tools/issues/45)) and removed from the repository ([#288](https://github.com/martonpaulo/ink-tools/issues/288)), and the **lingo** plugin, removed now that translation is Lookup's
    «Translate Español → Português» buttons ([#174](https://github.com/martonpaulo/ink-tools/issues/174), [#158](https://github.com/martonpaulo/ink-tools/issues/158), [#161](https://github.com/martonpaulo/ink-tools/issues/161)).
  - **Account Sync** (`plugins/account-sync`) syncs the owner's to-dos and his Google, Apple and ICS calendars with the native
    Supernote apps.
  - **Image Editing** makes a picture on the page readable on e-ink; it is a Lasso Actions module (`plugins/lasso-actions/src/image-editing`), and its plugin was retired ([#717](https://github.com/martonpaulo/ink-tools/issues/717)).
  - **Import & Export** (`plugins/device-link`, formerly Device Link, [#718](https://github.com/martonpaulo/ink-tools/issues/718)) moves pictures and text between the tablet and the
    owner's iPhone and Mac over LocalSend, and hosts Ink Pages' tablet helper.
  - **Lasso Actions** has its Headings module, one button «Make Heading…» that opens its level choice ([#252](https://github.com/martonpaulo/ink-tools/issues/252), [#820](https://github.com/martonpaulo/ink-tools/issues/820)), and its Collection module, buttons «Add to Collection», «Cut to Collection», «Paste Collection» ([#249](https://github.com/martonpaulo/ink-tools/issues/249)). A lassoed paragraph becomes text with the tablet's own «Recognize as Text», so it has no «Convert to Text» ([#609](https://github.com/martonpaulo/ink-tools/issues/609)). One plugin per surface of use, as Smart Pen already does for the pen ([#304](https://github.com/martonpaulo/ink-tools/issues/304), [architecture](architecture.md#plugin-grouping)).
  - **Ink Tools Probe** (`plugins/ink-tools-probe`) is a developer-only plugin for device
    experiments.
  - **Smart Pen** (`plugins/smart-pen`, 0.1.0, installed on the tablet) holds the pen features, each a module switched on or off
    in its Settings ([#305](https://github.com/martonpaulo/ink-tools/issues/305)): **Real-Time Text** turns each handwritten word into typed text with no
    lasso, from its sidebar button «Real-Time Text», with an undo of the last word conversion
    ([#144](https://github.com/martonpaulo/ink-tools/issues/144), [#184](https://github.com/martonpaulo/ink-tools/issues/184), [#250](https://github.com/martonpaulo/ink-tools/issues/250)); **Smart Shapes** turns a stroke held still at its end into a
    clean triangle, circle, square, rectangle or arrow, and never changes a figure under its minimum
    size ([#253](https://github.com/martonpaulo/ink-tools/issues/253)).
- **A tablet app**, sideloaded with `adb install` because a plugin cannot do the job: **Handwriting Language** (the Lingo app,
  `apps/handwriting-language`) switches the handwriting recognition language of the whole tablet with one tap
  ([#157](https://github.com/martonpaulo/ink-tools/issues/157), [#160](https://github.com/martonpaulo/ink-tools/issues/160)).
- **A Mac CLI**: **inkctl** drives the tablet over Wi-Fi ADB.
- **A browser extension, in development**: **Ink Pages** is to read and edit Supernote `.note` files in Brave, on macOS
  and Linux, with no program to install. It opens, shows and searches a note today ([#970](https://github.com/martonpaulo/ink-tools/issues/970)); it is not published yet
  ([#965](https://github.com/martonpaulo/ink-tools/issues/965), [research](research/2026-12-browser-extension.md)). The macOS app that did this
  ([#48](https://github.com/martonpaulo/ink-tools/issues/48)) is retired for good and its code has left ([#966](https://github.com/martonpaulo/ink-tools/issues/966), owner, 2026-12-23). Its published beta stays up,
  with no fix to come.

The user plugins are five, each named by the kind of action it holds: Lasso Actions, Smart Pen,
Import & Export, Account Sync and Puzzles; Image Editing joins Lasso Actions
(owner, 2026-12-03, [#713](https://github.com/martonpaulo/ink-tools/issues/713)). Each plugin's scope, built and planned features:
[`plugin-scope.md` › Plugin grouping](plugin-scope.md#plugin-grouping).

«Supernote» is Ratta's trademark, so a tool's name, icon and look carry no brand. The brand appears
only as a referential use, to say what the tools work with: «Plugins and computer tools for
your Supernote», «for Supernote notebooks» in a description
([#175](https://github.com/martonpaulo/ink-tools/issues/175), [#177](https://github.com/martonpaulo/ink-tools/issues/177)).

Each tool shows a feature name in Supernote's own wording, and its buttons read like the tablet's
(«New Sticker»): a verb and a noun in title case. A name says what the tool can do, not which
window it opens: «Image Editing», not «Image Editor». Each folder, gate, workflow and new tag prefix takes the feature name
([#194](https://github.com/martonpaulo/ink-tools/issues/194)); npm packages, `pluginID`s and data folders keep the short internal names. A `pluginID` is random, never shown and never changes, so the tablet keeps
a plugin's settings and grants across a rename ([#176](https://github.com/martonpaulo/ink-tools/issues/176)). What each one is for is in [`plugin-scope.md`](plugin-scope.md).

## Who it is for

The owner first, and Supernote power users who want capabilities Ratta does not ship, without
rooting or modifying the device.

## The job

Give a Supernote owner reliable, scriptable control over calendars, pictures, words and the device,
using only sanctioned, documented channels (Android content providers, the plugin SDK, ADB, and an
app installed the way Android allows).

## What it does

- lookup: recognizes a lassoed word and inserts a picture from Openclipart, Wikimedia Commons or
  OpenMoji, a definition, or a translation for each language pair switched on. Pictures come set
  up as the owner uses them ([#105](https://github.com/martonpaulo/ink-tools/issues/105)): one small size, a style fixed by the button, and only Picture
  sources and Data saver to choose in Settings.
- bridge: aggregates every calendar into the native Calendar and carries edits back, within
  the limits the native app and the plugin sandbox impose.
- Lingo: replaces the one file that names the active recognition language and tells the tablet,
  as the Settings app does; lasso convert and plugin recognition read the new language.
- inkctl: exposes the tablet's intents, providers and files as direct calls with JSON output.

## What it will never do

- Root the device, modify firmware, or use exploits — the tools stay within sanctioned interfaces.
- Reach another app's private data — proven blocked by the device's framework guard (see
  bridge's design notes); the tools use open content providers and their own accounts.
- Impersonate Ratta or Supernote Cloud, or claim affiliation.

## How we know it worked

Each subproject's own tests and device checks. For bridge, a calendar event written by the
plugin appears in the native Calendar, and an edit on the tablet reaches the source calendar.

## Constraints

- The Supernote plugin runtime fixes React Native and `sn-plugin-lib` versions; plugins obey the
  framework file/network guard and the four plugin permissions (`FILE:READ/WRITE/DELETE`, `INTERNET`).
- The native Calendar app reads one Google account's primary calendar only; bridge works
  around this by writing aggregated events directly through the calendar content provider.
- Every feature that writes to disk, holds a large amount of memory or downloads data discloses it
  ([#485](https://github.com/martonpaulo/ink-tools/issues/485)): it shows how much it uses in its
  own Settings or status, asks before a download or before a cache grows past a stated bound, and
  frees that space in one action. Any tool's Settings shows the shared folder's space item by item,
  and uninstalling one tool never deletes what another uses. Every place is a row of the
  [storage inventory](storage.md), which the `boundaries` gate keeps complete.

## Limits the owner set

| Limit | Value | Set |
| :--- | :--- | :--- |
| Time of one Lasso Actions heading press, tap to typed heading, on the Manta | Under 3 s | Owner, 2026-12-10 ([#755](https://github.com/martonpaulo/ink-tools/issues/755)) |
| Time of one Lasso Actions heading press, tap to typed heading, on the Manta | Under 2 s: replaced by the 3 s row, as recognition alone takes about 1.5 s | Acceptance line, 2026-12-07 ([#755](https://github.com/martonpaulo/ink-tools/issues/755)) |
| Backups of notes that Ink Pages keeps in the browser | 500 MB in all, at most 10 for one note (`LIMITS` in `apps/ink-pages/extension/backups.js`) | Owner, 2026-12-15 ([#890](https://github.com/martonpaulo/ink-tools/issues/890)) |
| Space left for Ink Pages when it says that little is left | 2 GB (`LOW_SPACE` in the same file) | Set with [#523](https://github.com/martonpaulo/ink-tools/issues/523) |
| Memory that Ink Pages keeps after a note of 100 pages was read and another opened | At most 150 MB over the start (`MARGIN` in `apps/ink-pages/extension/test/light.test.mjs`) | Set with [#523](https://github.com/martonpaulo/ink-tools/issues/523) |

## Accepted evidence gaps

- Manual screen-reader passes are not run on the device plugins; the view code is the accessibility
  evidence, per the fleet rule.

## Display names

Decided in [#176](https://github.com/martonpaulo/ink-tools/issues/176): each tool shows a feature name in Supernote's own wording and its buttons read like the tablet's (a verb and a noun in title case): `plugins/lasso-actions` is Lasso Actions (formerly Word Lookup, its Lookup module's buttons unchanged, [#306](https://github.com/martonpaulo/ink-tools/issues/306); its Headings module's button «Make Heading…», [#252](https://github.com/martonpaulo/ink-tools/issues/252), [#820](https://github.com/martonpaulo/ink-tools/issues/820), its Collection module's «Add to Collection», «Cut to Collection», «Paste Collection», [#249](https://github.com/martonpaulo/ink-tools/issues/249)), Image Editing a Lasso Actions module since [#717](https://github.com/martonpaulo/ink-tools/issues/717), `plugins/device-link` Import & Export (formerly Device Transfer, then Device Link, its pluginID, pluginKey and folder unchanged, [#369](https://github.com/martonpaulo/ink-tools/issues/369), [#718](https://github.com/martonpaulo/ink-tools/issues/718)), `plugins/account-sync` Account Sync, `plugins/smart-pen` Smart Pen (its modules Real-Time Text and Smart Shapes, [#305](https://github.com/martonpaulo/ink-tools/issues/305)), `plugins/puzzles` Puzzles (its button «Puzzles», [#453](https://github.com/martonpaulo/ink-tools/issues/453)), the Lingo app (`apps/handwriting-language`) Handwriting Language, the browser extension (`apps/ink-pages`) Ink Pages (formerly Ink Notebook Editor, then Note Editor, [#461](https://github.com/martonpaulo/ink-tools/issues/461), [#931](https://github.com/martonpaulo/ink-tools/issues/931)), and the developer tools, one family: **Ink Tools Control** (the CLI, command `inkctl`, [#173](https://github.com/martonpaulo/ink-tools/issues/173)), **Ink Tools Helper** (`apps/ink-tools-helper`, formerly Ink Tools Bridge) and **Ink Tools Probe** (`plugins/ink-tools-probe`, formerly Plugin Diagnostics), each keeping its `pluginID`, `pluginKey` and Android package ([#303](https://github.com/martonpaulo/ink-tools/issues/303)). Planned, not shipped yet ([#304](https://github.com/martonpaulo/ink-tools/issues/304), [#713](https://github.com/martonpaulo/ink-tools/issues/713)): the gestures of [#270](https://github.com/martonpaulo/ink-tools/issues/270) become a Smart Pen module; Image Editing becomes a Lasso Actions module, its button «Image Editing…» unchanged ([#717](https://github.com/martonpaulo/ink-tools/issues/717)); until each merge lands, today's plugins ship under today's names, and the buttons keep their names. A name carries no brand. Display names live in `PluginConfig.json` `name`, the visible copy and the docs, and each subproject's folder, gate, workflow and new tag prefix use the feature name in kebab case ([#194](https://github.com/martonpaulo/ink-tools/issues/194)); npm packages, `pluginID`, `pluginKey`, log prefixes and data folders keep the short internal names, and tags made before the rename keep theirs.

### Button kinds

Every plugin button says by its look what a press does, as macOS menus do (owner, 2026-12-01, [#666](https://github.com/martonpaulo/ink-tools/issues/666)):

1. **Opens a view**: the name ends with one ellipsis character, «Choose Image…». A no-view press that opens the view itself once it read the lasso counts as one.
2. **Toggle**: the icon shows On or Off, swapped by unregistering the button and registering it again with the other icon; the name stays the same, as Smart Pen's «Real-Time Text» ([#614](https://github.com/martonpaulo/ink-tools/issues/614), [#632](https://github.com/martonpaulo/ink-tools/issues/632)).
3. **Acts at once**: a plain verb and noun, no ellipsis.
4. **Settings**: only from Supernote's Settings, through `registerConfigButton`; no plugin has a «Settings» button on the note.

The buttons of the user plugins, by kind: opens a view: Import & Export's «Send Page…», «Send Selection…», «Send Note…» and «Send File…» (each opens a view after the press: the device list, or Settings or the Needs state when none can be listed; «Send File…» opens the tablet's file picker first), «Send Text…», «Receive…», «Insert Picture…» and «Insert PDF Page…» (the tablet's file picker), Image Editing's «Image Editing…» (lasso and toolbar), Lasso Actions' «Choose Image…» and «Paste Collection…», and «Puzzles…»; toggle: Smart Pen's «Real-Time Text»; acts at once: every other button. A button that gains «…» keeps its `id`, so a pinned toolbar button stays pinned. sn-adapter's `registerButton` refuses a name that breaks kinds 1, 3 or 4 (`buttonNameProblem`), and each plugin's tests run the same check (`buttonKindProblem`) over every button it registers, Device Link's and Puzzles' by loading their `index.js`, so a mismatch fails the plugin's gate; and Ink Tools Probe, a developer tool, keeps its own buttons.

## Product versioning

Every plugin uses SemVer with a numbered beta ([#155](https://github.com/martonpaulo/ink-tools/issues/155)): `package.json`, the Git tag `<plugin>-v<version>` and the GitHub prerelease read `0.2.0-beta.3` for a test build and `0.2.0` for a release; the tablet's `versionName` in `PluginConfig.json` derives from it (`0.2.0 beta 3`, `0.2.0`), checked by `scripts/plugin-version.cjs`; `versionCode` is a hidden integer that rises on every build and never resets, which `plugin-version.cjs --identity` checks over the Git history ([#295](https://github.com/martonpaulo/ink-tools/issues/295)). A plugin renamed to a new folder keeps its `pluginID`, so its next build takes a `versionName` and `versionCode` no earlier folder name used: `--identity` checks it over the history and tags of every folder, which needs a full clone (`git fetch --unshallow --tags`), and each prerelease workflow refuses such a version with `--published`, naming the earlier tag ([#410](https://github.com/martonpaulo/ink-tools/issues/410)). A version with no beta suffix is a stable release: its prerelease workflow creates it as a draft whose notes `scripts/release_notes.py` writes (the risk notice of `docs/risk-notice.md`, the permissions, the network services of `docs/tools.json`, the [install guide](install.md)), and the owner publishes it; a tool gets one only when it is ready, as the install guide's table says ([#373](https://github.com/martonpaulo/ink-tools/issues/373)). A fix after a release raises PATCH; a new feature raises MINOR and starts again at beta 1. No `-dev.N` suffix. The Lingo app follows the same rule, its version in `apps/handwriting-language/app.json` and its tag `handwriting-language-v<version>` ([#157](https://github.com/martonpaulo/ink-tools/issues/157), [#160](https://github.com/martonpaulo/ink-tools/issues/160)). inkctl uses SemVer with no beta: `__version__` in `cli/inkctl/src/inkctl`, the tag `inkctl-v<version>`, which `release-inkctl.yml` publishes on PyPI, and an entry in `cli/inkctl/CHANGELOG.md` ([#982](https://github.com/martonpaulo/ink-tools/issues/982)). The monorepo is unversioned.

## Release channels

A plugin's beta ships a GitHub prerelease with its `.snplg`, a stable version a draft the owner
publishes ([#373](https://github.com/martonpaulo/ink-tools/issues/373)). A device check installs a
build of `main` ([Device builds](architecture.md#device-builds),
[#310](https://github.com/martonpaulo/ink-tools/issues/310)). inkctl ships as source. The Lingo app
ships prereleases signed with its own key. `make package` in `apps/ink-pages/` checks and writes the
browser extension's ZIP; the owner uploads and publishes it ([#974](https://github.com/martonpaulo/ink-tools/issues/974)). No monorepo-wide release.

## Landing page

Static pages in `site/`, with the privacy policy at `/privacy/`. `validate-site.yml` checks them and
deploys them to GitHub Pages ([#371](https://github.com/martonpaulo/ink-tools/issues/371)).

Workbench's site library builds every page from `site-source/`: `site.json` holds the pages, header,
footer and look, `fragments/` the content, and `site/styles/site.css` what is Ink Tools' own
([#988](https://github.com/martonpaulo/ink-tools/issues/988)). Never edit a built page. To change one:

1. Edit its fragment. The lists of tools, packs, downloads and credits come from
   `python3 scripts/site_figures.py --root .`, the gallery from `python3 scripts/site_media.py write`, and
   the help of Ink Pages from `node apps/ink-pages/scripts/site-help.mjs` ([#910](https://github.com/martonpaulo/ink-tools/issues/910)).
2. Run `node ~/proj/workbench/workbench/skills/bench-setup/scripts/site.mjs build`.
3. Run `node plugins/account-sync/scripts/site-assets.cjs`, which gives the tablet's sign-in result page the same look.

The deploy has no library: `site_figures.py --refresh` writes the tools and packs again between the home
page's `refresh` comments, from the newest releases.

Beside the library's `/scripts/main.js`, which every page loads, the site runs two client scripts and no other. The Todoist and Google sign-ins' forwarding pages under `/callback/` share one
([#770](https://github.com/martonpaulo/ink-tools/issues/770)). The home page's demonstration under
`/scripts/` has the other, which stores and sends nothing
([#986](https://github.com/martonpaulo/ink-tools/issues/986)). `/ink-pages/` opens the Ink Pages card
of the home page ([#931](https://github.com/martonpaulo/ink-tools/issues/931)).

## README header

`product.json` holds the header's colors, sentence, store listings, ways to install and facts ([#984](https://github.com/martonpaulo/ink-tools/issues/984)).

- Never edit by hand the part of `README.md` between its two `header:` markers, `docs/readme/header/` or the last line of `design/social-card/social-card.html`. Change the record, then run Workbench's `readme_header.py write --root .` and `readme_header.py check --root .`.
- CI has no copy of that script, so its check runs on the maintainer's computer.
- A store shows in the header and on the social card only when its listing's `state` is `published`: a person with no account can open its page.
- When the card's last line changes, run `scripts/social-card.sh`, then `readme_header.py write --card-drawn --root .`.
- The download count is a picture the site's deploy writes with `scripts/render-download-count.sh`, the home page's number too: one total of the release files a person installs, for every tool, and the PyPI downloads of `inkctl`, which `scripts/store_counts.py` reads ([workbench#3351](https://github.com/martonpaulo/workbench/issues/3351)). A source that fails keeps the last published total.
- pypistats.org shows 180 days only, so the `record` job of `validate-site.yml` keeps each day's PyPI downloads in `days.json` on the `download-record` branch ([workbench#3363](https://github.com/martonpaulo/workbench/issues/3363)). Never delete that branch or edit the file by hand.

## README tables

The status values are AGENTS.md's `- README Status values:` line, its one source.

- A tool has one of three statuses: `Stable`, `Beta` or `Coming soon`. One status table, `STATUSES` in `scripts/readme_figures.py`, gives both pages their colors: green Stable, yellow Beta, gray Coming soon. Both pages show one standard, written by the scripts from one record per tool in `docs/tools.json` and its release in `docs/releases.json` through one shared model, the same fields in the same order: the icon, name and kind (the same words on both); the version; the download; the features as bullets; the «Coming» features as bullets below (owner, 2026-12-10, [#816](https://github.com/martonpaulo/ink-tools/issues/816)). In the README Name cell each item is on its own line, with no `·`: icon, name, kind, version, then the status with its dot linked to the download (🟢 Stable, 🟡 Beta; ⚪ Coming soon has no link and no version), and nothing else but the Broken warning. Every other README table cell that lists several values shows them as bullets, never as bare lines; `readme_figures.py --check` fails on one that does not (owner, 2026-12-10, [#816](https://github.com/martonpaulo/ink-tools/issues/816)). The landing page shows no status pill: the action carries it, a green «Download» for Stable, a yellow «Download Beta» for Beta, with no dot, and the dashed gray «Coming soon» box for a tool with no release; the meta line under the name is the kind and the version, a beta's without its pre-release suffix (`v0.2.0`), the full version staying in the button's name and the release notes. A tool whose features are all coming lists them gray with no «Coming» heading, on both pages. `scripts/readme_figures.py --check` fails on a Name cell with other text or a status without its dot, and `scripts/site_figures.py --check` on a pill or a Download word that does not match its status ([#787](https://github.com/martonpaulo/ink-tools/issues/787)); both fail on a page that differs from a fresh generation. There is no `Internal` status, because the Developer tools section already says it, and no Status legend anywhere.
- Both pages show only the target tools, under their target names: the five plugins of [`plugin-scope.md` › Plugin grouping](plugin-scope.md#plugin-grouping), plus the apps and the computer's pieces. A plugin that is being retired or merged has no row and no card. A feature that today ships only in a separate plugin is a «Coming» feature of its target tool, naming the merge issue in `docs/tools.json` only, until that issue closes: today Enhance, Crop, Erase, Remove Background, Make Sticker and Document of Lasso Actions, from Image Editing ([#717](https://github.com/martonpaulo/ink-tools/issues/717)). `docs/tools.json` › `merging` keeps only what the separate plugin's releases and `docs/feature-defaults.md` need, and no page reads it. `readme_figures.py --check` fails on a plugin row that is not a target plugin, on a target plugin with no row, and on a `merging` entry whose issue is closed (owner, 2026-12-10, [#816](https://github.com/martonpaulo/ink-tools/issues/816)). Import & Export shows as its target name, Send & Insert ([#761](https://github.com/martonpaulo/ink-tools/issues/761), [#787](https://github.com/martonpaulo/ink-tools/issues/787)).
- The kind under the name (plugin, app, browser extension; no parentheses) links to the piece's own releases when it has them, else to its folder (owner, 2026-11-25, [#268](https://github.com/martonpaulo/ink-tools/issues/268)).
- `scripts/readme_figures.py` checks it in the `docs` gate ([#798](https://github.com/martonpaulo/ink-tools/issues/798)), and writes the tool tables, the tool map (a top-to-bottom Mermaid flowchart that draws each part once, tools grouped by where they run, with a table of the same facts) and the level table (levels as keycaps) from `docs/tools.json`, between marker comments, and that gate fails when they fall behind or a row has no icon; the README holds no diagram image (owner, 2026-11-26, [#407](https://github.com/martonpaulo/ink-tools/issues/407), [#412](https://github.com/martonpaulo/ink-tools/issues/412)).
- A feature has two states, the same in the README and on the landing page: available, with no mark, and coming. Its own `status` in `docs/tools.json` is `Coming soon` for a coming one, else it follows its tool's. A feature that came after the version the tool's Download offers names its first version in `since` (`0.2.0-beta.2`), and both pages list it as coming until the offered version holds it ([#979](https://github.com/martonpaulo/ink-tools/issues/979)). The available features are listed first, one bullet each, then a separate «Coming» list of the coming ones, grayed on the page. The landing page shows the list always, with no toggle, in two masonry columns that stack below 820 px. A coming feature names its open issue in `docs/tools.json` only, and the `docs` gate checks it there; neither page shows the issue, and an available feature names none. `docs/tool-facts.json` (written by `scripts/tool_facts.py`) holds the state of each such issue, and the `docs` gate fails when one is closed while its feature is still coming; run `tool_facts.py` after an issue closes. Neither page shows a former name of [Display names](#display-names); the `docs` gate fails on each ([#781](https://github.com/martonpaulo/ink-tools/issues/781)).
- Broken is not a status. It is never typed in `docs/tools.json`: a released tool (Stable or Beta) shows a warning line with its reason and a link to the issue, in the README Name cell and under the landing page's tool name, only while a registry item it reads is switched off (the firmware watch's record) or an open issue labeled `regression` names it in its title; its status stays. `scripts/tool_facts.py` writes those issues to `docs/tool-facts.json` ([#436](https://github.com/martonpaulo/ink-tools/issues/436), [#781](https://github.com/martonpaulo/ink-tools/issues/781)).
