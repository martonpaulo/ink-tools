#!/usr/bin/env python3
"""Check that every plugin reaches the Supernote and outside services only through their adapters (#101).

    boundaries.py [--root DIR]

The rules are `docs/architecture.md` › Layer rules:

- `sdk`: only `packages/sn-adapter/src/official/` imports `sn-plugin-lib`, so an SDK change is fixed
  in one place. Tests and Jest mocks may import it to drive its mock.
- `vendor`: no code names a Supernote internal (a `com.ratta.` package, provider, activity or
  broadcast, a private `.data/` path, a vendor class or the language broadcast) outside the registry
  of internals (#294): `registry/items/` is the allowlist, and a tool reads the name through its
  generated reader (`registry_readers.READERS`, or the registry block inside inkctl). Read in
  TypeScript and JavaScript, Java and Kotlin, Swift and the host tools' Python. Tests may name one.
- `service`: no code outside `packages/sync-core/src/` names a service host (`api.todoist.com`,
  `www.googleapis.com`, `oauth2.googleapis.com`), and no code outside `packages/sync-core/` imports a
  service client module (`todoist`, `google`, `ics`, `http`) by its path: a plugin takes the
  provider-neutral `@ink-tools/sync-core`.
- `pack`: no code outside `packages/pack-store/src/` names the language pack catalog URL or the
  pack store's path (the shared folder's name, then the store's folder) as a literal: both are
  values of `packages/pack-store/src/values.json` and the registry's `storage.shared-folder`, read
  through `@ink-tools/pack-store` (#503). Read in every language this script reads; tests may name one.
- `shared-folder`: no code outside the generated registry readers names the shared folder's name
  or one of its file names (each `…File` value of the registry's `storage.shared-folder`, such as
  the My languages file) as a literal: a tool reads them through its reader (#726). Read in every
  language this script reads; tests may name one.
- `layer`: `packages/sn-adapter` imports no other `@ink-tools/` package, so no cycle joins it to
  `ink-core`; `packages/ui-kit` imports no plugin outside `renders/`, its dev harness (#491).
- `purpose`: a plugin imports a shared package only for the purpose it serves (#623): only the
  plugins that insert pictures, `PICTURE_PLUGINS`, import `@ink-tools/picture-search` or require a
  path in `packages/picture-search/` (its plugin config, its Java); every other plugin takes its
  files and settings from `@ink-tools/plugin-files`. Read in every script of the plugin, its tests
  and build scripts too. shortcut: the purpose is a list, not inferred from the code; a new picture
  plugin adds itself.
- `dictionary`: no code outside `packages/ink-core/src/` names a dictionary host (`wiktionary.org`):
  a plugin takes the provider-neutral `DictionaryProvider` of `@ink-tools/ink-core` (#115).
- `url`: no code that runs on the tablet (a plugin's or package's `src/`, a plugin's `index.js`)
  constructs a `URL` or reads `searchParams`: React Native's `URL` throws on `protocol`, `host` and
  every other getter but `href`; take `parseUrl` of `@ink-tools/sync-core` (#209).
- `controls`: no plugin view (its `src/`, its root `App.tsx` and `index.js`) draws its own native control: a switch (a `Button` with `selected`, a
  view with role `switch` or `radio`), a list row (`shared.listRow`, a dotted border), or a title
  bar, pager or chevron glyph (‹ › ◀ ▶ × ✕ in a string); it takes the component of
  `@ink-tools/ui-kit` (#273). The files that still do are `PENDING_CONTROLS`, which #274 empties: a
  listed file that no longer draws one is a finding too, so the list only shrinks.
- `buttons`: no plugin declares its own sn-plugin-lib button, show or lasso-data value (a constant
  named `BUTTON_TYPE_…`, `SHOW_…VIEW`, `EDIT_DATA_…`, `SIDEBAR`, `LASSO`, `NO_VIEW` or
  `ANY_LASSO_DATA`); it imports them from `@ink-tools/sn-adapter/official` or `/buttons` (#295).
- `elements`: no tablet code outside sn-adapter declares its own sn-plugin-lib element type, pen type
  or pressure (a `STROKE`, `PICTURE`, `TEXT` or `GEOMETRY` constant, with or without `_TYPE`, a
  `FINELINER…`, `…PEN_TYPE…` or `…PRESSURE` constant set to a number, or a `penType:` number); it
  imports them from `@ink-tools/sn-adapter/official` (#295).
- `page-text`: no plugin declares its own text-box typography (a `CHAR_WIDTH`, `CHAR_SHARE`,
  `LINE_SHARE` or `LINE_HEIGHT` constant set to 0.55, 1.5 or a font size times 1.5); it imports
  `charsPerLine`, `lineHeight` and `TEXT_FONT_SIZE` from `@ink-tools/ink-core` (#295).
- `close`: every full view of a plugin shows ui-kit's one Close (#245, #259). In a plugin view's
  `.tsx`, each `<TitleBar` element passes `onClose=`, and a file that binds Back with `useBackKey(`,
  which every full view does (#204), passes `onClose=` to a `TitleBar`, `ErrorView`, `Needs` or
  `LoadingView`. The title bar's × is the one Close (#526): a `<Button` whose `label` is ui-kit's
  Close word (`CLOSE_TEXT`, the literal «Close» or a copy key named `close`) or whose `onPress` is
  the handler a `TitleBar`'s `onClose` runs in the same file is a finding, and so is a reason line that says
  «Close, then» instead of ui-kit's `closeThen`.
- `toast`: no failure path of a plugin view ends in a toast alone (#245, #259): a failure stays on
  screen in ui-kit's Error or Needs state. A failure toast is a toast call (`ToastAndroid.show`,
  `showToast` or a `toast` port) inside a `catch`, or whose text names a failure (`error`, `fail`,
  `refus`, `permission`), or whose block then returns a failure value (`ok: false`, as a `stop(`
  helper does, #438). It passes when the rest of its block hands the failure to a held state
  (`hold(`, `fail(`, `needs(`, `ask(`, `throw`, or a `set…Problem(` or `set…Error(` call). The
  toasts that still stood alone when this landed are `PENDING_TOASTS` counts, which only go down.
  A send's failure is typed (Device Link's `Failure`, whose `failure` line these words catch).
  shortcut: elsewhere a failure is told by its words, its `catch` and an `ok: false` it returns; a
  toast of a failure line returned from another function passes; upgrade to a typed failure port
  when one slips through.
- `toast-entry`: no code under `plugins/` or `packages/` names `ToastAndroid` but ui-kit's one toast
  entry, `packages/ui-kit/src/toast.ts`, and its own test (#775): a passing result is ui-kit's
  `showToast`, so every plugin shows the same native toast, and a test spies on that entry.
- `kit-word`: no plugin's copy module (`plugins/<name>/src/copy.ts`, or a module's own
  `copy.ts` under `src/`, #719) writes a word ui-kit owns as its
  own value (#529): the string constants of `packages/ui-kit/src/controlsCopy.ts` and `problem.ts`,
  and the `word` values of its `tokens.json` (Cancel, Close, Done, Remove, Retry and the rest). The
  copy module imports the word from `@ink-tools/ui-kit/controlsCopy` or `/problem` instead.
- `notice`: a problem that leaves a plugin view usable is ui-kit's `Notice` with `error`, never a `<Text
  accessibilityRole="alert">` of the view's own (#528).
- `failure-text`: a full view (a plugin view's `.tsx` that passes `onClose=`) never ends in a failure
  drawn as a plain `<Text>` beside its Close (#528): ui-kit's `ErrorView` shows what failed, the
  reason and Retry. A failure `Text` is one whose children name a failure: a string or copy key
  with `fail`, `error`, «could not» or «cannot», or an expression naming `message`, `error` or
  `failure`. shortcut: a failure is told by its words; upgrade to a typed failure value when one
  slips through.

- `settings`: every plugin's Settings composes ui-kit's `SplitSettings` and draws no Settings frame of
  its own (#719). A Settings view is a plugin view's `.tsx`, not a test, that names ui-kit's
  `SETTINGS_ID`, the mark the renders' one-screen rule reads (#715), or a plugin's root `App.tsx`
  that draws a `<TitleBar` and saves settings (`save…Settings(` or `remember…Settings(`). It fails
  unless it draws `<SplitSettings`. A picker or game page that uses `RowGroup` or `SwitchRow` is no
  Settings view. The Settings that stood when this landed are `PENDING_SETTINGS`: a listed file that
  now composes `SplitSettings`, or is no Settings view, is a finding too, so the list only shrinks.
  shortcut: a Settings view is told by its mark or by a root view that saves settings; upgrade to a
  typed screen kind when an unmarked Settings in `src/` slips through.
- `kit-parts`: no plugin view draws again a part of the Image Editing design that ui-kit owns (#719):
  a segmented or tab row (a view with role `tab` or `tablist`, or ui-kit's `segmentGroup` styles,
  which also draw the history pill), an option card (`metrics.optionCard`) or a status line
  (`shared.statusLine`); it takes `SegmentedTabs`, `HistoryPill`, `OptionCard` or `StatusLine`. A
  file still listed in `PENDING_KIT_PARTS` (empty since `StatusLine` keeps two lines, owner D174 B)
  that no longer draws one is a finding too, so the list only shrinks. shortcut: a part is told by the role or kit style it
  draws with; upgrade to a typed part when a plugin draws one with styles of its own.

- `language-code`: no tool code (under `plugins/`, `packages/`, `apps/`, `cli/`) writes a language
  code of the language registry as a string literal, alone (`'pt'`) or with a region (`'pt-BR'`,
  `"pt_BR"`), outside the registry's readers and its generated copies, `LANGUAGE_OWNERS` (#500): it
  takes the code from the reader. The files that still did when this landed are `PENDING_LANGUAGE`
  counts, which only go down. shortcut: a literal is a code by its letters, so the short English
  words and HTML tags that are codes too (`'id'`, `'ms'`, `'tr'`) are `NOT_LANGUAGE`; upgrade to a
  typed language value when one slips through.
- `platform-language`: no tool code calls the platform's language facts (`android.icu`, `Intl.`,
  `Locale(`) outside the adapters, `PLATFORM_OWNERS` (#500); a fixed formatting locale
  (`en_US_POSIX`) is no language fact. The calls that stood when this landed are `PENDING_PLATFORM`
  counts, which only go down.

- `shell`: no file of `apps/ink-pages/extension/` outside `shells/extension/` and its tests calls the
  extension's own interface (`chrome.` or `browser.` followed by a property): the page asks `shell.js`
  and an adapter of `shells/` answers (#997). shortcut: a text match on the call, comments left out;
  upgrade to a parser when the extension gets a lint step.
- `extension-code`: every file of `apps/ink-pages/extension/*.js` parses as a module, as the browser
  loads it: `node --check` reads it, so a name declared twice fails here, not first in Brave. No object
  literal there writes one key twice, which JavaScript allows and which keeps only the last value: the
  words of `copy.js` lost three this way. shortcut: the keys are read by a small tokenizer, not a parser;
  a `/` after `}` is taken as a division; upgrade to a parser when the extension gets a lint step.

- `ink-pages-layers`: the parts of Ink Pages name only parts below them (#928, #965 › Rules for every
  Ink Pages issue, 1 and 2). The file reader, `NoteFormat/Sources/`, imports neither the rules
  (`InkPagesKit`) nor the WebAssembly door (`page_reader`) and names no connection (a `…Connection` or
  `…Destination` type, Device Link's `BrowserLink`). The core, the reader and `Sources/InkPagesKit/`, names
  no browser (`chrome`, `indexedDB`, `localStorage`, `navigator`, JavaScriptKit's types, Brave,
  `browser`) and imports no door. A connection of the extension, `INK_PAGES_CONNECTIONS`, imports no file
  of another connection and no file of the page; each module `destinations.js` imports, but the contract
  `connection.js`, is the first file of a connection there, so a new one is listed before it lands.
  shortcut: names are matched as words on code lines, comments left out; upgrade to a parser when a word
  of the list turns up in honest code.

The host tools' Python under `cli/<tool>/src/` (inkctl is one extensionless file, read by its `#!`
line, #295) is read for `vendor`, `service` and `dictionary`. The values inkctl still names when
this landed are `PENDING_HOST` counts, which #295's value moves lower: a count above its row names
each line, and a count below it is a finding too, so the counts only go down.

`plugins/ink-tools-probe/` is exempt from every rule but `url`, `vendor`, `buttons`, `close` and `toast`: it exists to call the SDK
directly, and reads the internals it probes through its readers like every tool (#294). Only code is
read (`.ts`, `.tsx`, `.js`, `.jsx`, `.cjs`, `.mjs`, and `.java`, `.kt` and `.swift` for `vendor`), never a
comment-only mention in a document. Prints one `path:line: rule: text` line per finding.
Exit 0 with none, 1 with findings, 2 on a bad root.
"""
import argparse
import json
import re
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import registry_readers  # noqa: E402  the registry block's markers have one owner

# The generated readers, where the registry's names are written (#294).
READER_FILES = frozenset(reader.path for reader in registry_readers.READERS if not reader.block)

SKIP = {"node_modules", ".git", ".scratch", ".claude", "build", "android", ".toolchain"}
SCRIPT = {".ts", ".tsx", ".js", ".jsx", ".cjs", ".mjs"}
NATIVE = {".java", ".kt"}
EXEMPT = ("plugins/ink-tools-probe/",)
TEST_PARTS = {"__tests__", "__mocks__", "tests"}

# An import target: `from 'x'`, `import 'x'`, `require('x')`, `import('x')`, `jest.mock('x'`.
IMPORT = re.compile(r"""(?:\bfrom\s+|\bimport\s+|\brequire\(\s*|\bimport\(\s*|\bjest\.mock\(\s*)['"]([^'"]+)['"]""")
# A Supernote internal: a vendor package (and so its providers, activities and broadcasts), a
# private folder of the shared storage, a vendor class reached by name, or the language broadcast.
VENDOR = re.compile(
    r"com\.ratta\.|(?:^|[\s/'\"(])\.data/(?:dictionary|plugin)\b|\bhw_type_change\b"
    r"|\b(?:IPluginSetting|PluginSettingService|HWLanguageSetting|NoteInsidePagesActivity)\b")
VENDOR_TEXT = "names the Supernote internal %s outside the registry; add it to registry/items and read it through the tool's reader"
SWIFT = {".swift"}
# Test code may name an internal, in each language's own test folder.
VENDOR_TEST_PARTS = {"Tests", "native-tests", "testing"}
HOST = re.compile(r"\b(?:api\.todoist\.com|www\.googleapis\.com|oauth2\.googleapis\.com)\b")
DICTIONARY_HOST = re.compile(r"\bwiktionary\.org\b")
CLIENT = re.compile(r"(?:^|/)sync-core/(?:src/)?(?:todoist|google|ics|http)(?:\.ts)?$")
URL_USE = re.compile(r"\bnew\s+URL\s*\(|\.searchParams\b")
TABLET = re.compile(r"^(?:plugins|packages)/[^/]+/(?:src/|index\.(?:js|jsx|ts|tsx)$)")
# A plugin's views: its `src/`, and the root `App.tsx` and `index.js` the host mounts (#274).
PLUGIN_VIEW = re.compile(r"^plugins/[^/]+/(?:src/|App\.tsx$|index\.(?:js|jsx|ts|tsx)$)")
OWN_CONTROLS = (
    (re.compile(r"\bselected=\{"), "a switch drawn as a Button with selected; take Switch"),
    (re.compile(r"""accessibilityRole=\{?['"](?:switch|radio)['"]"""), "its own switch or radio; take Switch or Radio"),
    (re.compile(r"\bshared\.listRow\b"), "its own list row; take ListRow"),
    (re.compile(r"""borderStyle:\s*['"]dotted['"]"""), "its own dotted separator; take ListRow or NavList"),
    (re.compile(r"""(['"`])[^'"`]*[‹›◀▶×✕][^'"`]*\1"""), "its own title bar, pager or chevron glyph; take TitleBar, Pager or Chevron"),
)
# The plugin files that drew their own controls when the kit's components landed (#273); #274 moves each.
PENDING_CONTROLS: frozenset[str] = frozenset()
# A plugin's own copy of an SDK button value (#295): sn-adapter's buttonValues.ts owns each one.
OWN_BUTTON_VALUE = re.compile(
    r"\b(?:const|let|var)\s+(?:BUTTON_TYPE_\w+|SHOW_\w*VIEW|EDIT_DATA_\w+|SIDEBAR|LASSO|NO_VIEW|ANY_LASSO_DATA)\s*=")
# Tablet code's own copy of an SDK element type, pen type or pressure (#295): sn-adapter owns each one.
OWN_ELEMENT_VALUE = re.compile(
    r"\b(?:const|let|var)\s+(?:(?:STROKE|PICTURE|TEXT|GEOMETRY)(?:_TYPE)?|FINELINER\w*|\w*PEN_TYPE\w*|\w*PRESSURE)\s*=\s*\d"
    r"|\bpenType:\s*\d")
ELEMENT_OWNER = "packages/sn-adapter/"
# A plugin's own copy of the text-box typography (#295): ink-core's pageText.ts owns it.
OWN_PAGE_TEXT = re.compile(
    r"\b(?:const|let|var)\s+(?:CHAR_WIDTH|CHAR_SHARE|LINE_SHARE|LINE_HEIGHT)\s*=\s*"
    r"(?:0\.55\b|1\.5\b|Math\.round\(\s*\w+\s*\*\s*1\.5\s*\))")
PLUGIN_CODE = re.compile(r"^plugins/[^/]+/")
TITLE_BAR = re.compile(r"<TitleBar\b")
ON_CLOSE = re.compile(r"\bonClose=")
# A bar's leading Cancel takes the ×'s place and leaves the view, as an editor's does (#719, #672).
BAR_CANCEL = re.compile(r"\bcancel=")
BACK_KEY = re.compile(r"\buseBackKey\(")
BUTTON = re.compile(r"<Button\b")
# A reason line that says «Close, then», as if a Close button stood beside the ×; ui-kit's
# `closeThen` names the × (#526).
CLOSE_THEN = re.compile(r"['\"`]Close, then\b")
# One JSX attribute's braced expression, at most one level of nested braces.
ATTRIBUTE = r"\b{}=\{{((?:[^{{}}]|\{{[^{{}}]*\}})*)\}}"
# ui-kit's Close word as a label: its constant, the literal word, or a copy key named `close`.
CLOSE_LABEL = re.compile(r"\bCLOSE_TEXT\b|^\s*['\"`]Close['\"`]\s*$|\.close\b|\[['\"][\w.]*\bclose['\"]\]")
HANDLER = re.compile(r"[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*")
NOT_HANDLERS = {"undefined", "null", "true", "false"}
# `(deps.toast ?? showToast)(text)` calls the port or its default.
TOAST_CALL = re.compile(r"\b(?:ToastAndroid\.show|showToast|toast)\s*\)?\s*\(")
# A declaration of the port or the helper, never a call: `toast(line: string)`, `function showToast(`.
TOAST_DECLARATION = re.compile(r"\bfunction\s+$")
DECLARED_ARGUMENT = re.compile(r"\s*\w+\s*:\s*\w")
# How many lines a toast call's argument may span, its own line included.
ARGUMENT_LINES = 4
FAILURE_WORD = re.compile(r"error|fail|refus|permission", re.IGNORECASE)
# A failure value the toast's block returns, such as a `stop(` helper's `{ok: false, why}` (#438).
FAILURE_VALUE = re.compile(r"\bok\s*:\s*false\b")
HELD = re.compile(r"\b(?:hold|fail|needs|ask)\(|\bthrow\b|\bset\w*(?:Problem|Error)\(")
STRING = re.compile(r"""'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|`(?:\\.|[^`\\])*`""")
# React Native's toast module, used (`ToastAndroid.show`, an import), not named in a comment (#775).
TOAST_MODULE = re.compile(r"\bToastAndroid\b\s*[.,}]")
# ui-kit's one toast entry and its test, the only code that calls the system toast (#775).
TOAST_OWNERS = {"packages/ui-kit/src/toast.ts", "packages/ui-kit/__tests__/toast.test.ts"}
TOAST_SCOPE = ("plugins/", "packages/")
# The plugin files whose failure toasts stood alone when the toast rule landed (#259); #428 emptied it.
PENDING_TOASTS = {}
# A plugin's Settings (#719): ui-kit's Settings mark, a root view's settings save, and the split layout.
SETTINGS_MARK = re.compile(r"\bSETTINGS_ID\b")
SETTINGS_SAVE = re.compile(r"\b(?:save|remember)\w*Settings\(")
SPLIT_SETTINGS = re.compile(r"<SplitSettings\b")
ROOT_VIEW = re.compile(r"^plugins/[^/]+/App\.tsx$")
# The plugin Settings that drew their own frame when the settings rule landed (#719); #715 moves each.
# The kit parts of the Image Editing design a plugin draws itself (#719), with the rule's text.
OWN_KIT_PARTS = (
    (re.compile(r"""accessibilityRole=\{?['"]tab(?:list)?['"]"""), "its own segmented or tab row; take SegmentedTabs or Tabs"),
    (re.compile(r"\bsegmentGroup\b"), "its own segmented group; take SegmentedTabs or HistoryPill"),
    (re.compile(r"\bmetrics\.optionCard\b"), "its own option card; take OptionCard"),
    (re.compile(r"\bshared\.statusLine\b"), "its own status line; take StatusLine"),
)
# The plugin views that drew a kit part when the rule landed (#719): their two-line status lines.
PENDING_KIT_PARTS = frozenset()
PENDING_SETTINGS = frozenset()
# ui-kit's own words (#529): its copy modules' string constants and its tokens' `word` values.
# The Error title of an action that stopped, which ui-kit writes once as `stoppedText` (#529).
STOPPED_SUFFIX = " stopped with an error."
KIT_WORD_FILES = ("packages/ui-kit/src/controlsCopy.ts", "packages/ui-kit/src/problem.ts")
KIT_TOKENS = "packages/ui-kit/src/tokens.json"
KIT_CONSTANT = re.compile(r"^export const [A-Z_]+ = '([^'\\]+)';", re.M)
# A plugin's copy module and one of its plain string values: `key: 'Value',` or `'a.key': 'Value',`.
# A plugin's copy module, and a module's own copy file under src/ (#719: Smart Pen's Gestures copy).
COPY_MODULE = re.compile(r"^plugins/[^/]+/src/(?:.+/)?copy\.ts$")
COPY_VALUE = re.compile(r"^\s*(?:'[^']+'|\w+)\s*:\s*'([^'\\]*)',?\s*$")
# A `<Text>` element and its children, read across lines (#528).
TEXT_ELEMENT = re.compile(r"<Text\b[^>]*>(.*?)</Text>", re.S)
# Children that name a failure: its words in a string or copy key, or a failure-named expression.
FAILURE_CHILDREN = re.compile(r"fail|error|could ?not|couldNot|cannot|\{[^}]*\b(?:message|failure)\b[^}]*\}", re.IGNORECASE)
ALERT_TEXT = re.compile(r'<Text\b[^>]*accessibilityRole="alert"')
LINE_COMMENT = re.compile(r"^\s*(?://|\*|/\*)")
PYTHON_COMMENT = re.compile(r"^\s*#")
HOST_TOOL = re.compile(r"^cli/[^/]+/src/")
PYTHON = ".py"
# The (path, rule) counts inkctl held when boundaries.py first read it (#295); they only go down.
# inkctl's two providers moved into its registry block (#294).
PENDING_HOST = {}


# The plugins that insert pictures, the only ones that import picture-search (#623).
PICTURE_PLUGINS = ("lasso-actions",)
PICTURE_SEARCH = re.compile(r"^@ink-tools/picture-search(?:/|$)|(?:^|/)packages/picture-search(?:/|$)")
PLUGIN_NAME = re.compile(r"^plugins/([^/]+)/")
PACK_CONFIG = "packages/pack-store/src/values.json"
PACK_OWNER = "packages/pack-store/src/"
SHARED_FOLDER_ITEMS = "registry/items/storage.json"
SHARED_FOLDER_ID = "storage.shared-folder"


# The language registry (#500) and the files that may write its codes or call the platform's.
LANGUAGES = "registry/languages/languages.json"
LANGUAGE_SCOPE = ("plugins/", "packages/", "apps/", "cli/")
LANGUAGE_OWNERS = frozenset({
    "packages/ink-core/src/languages.ts",
    "packages/ink-core/src/languages.generated.ts",
    "packages/sn-adapter/native/com/inktools/languages/Languages.java",
    "packages/sn-adapter/native/com/inktools/languages/LanguageData.java",
    "apps/ink-pages/NoteFormat/Sources/NoteFormat/Languages.swift",
    "apps/ink-pages/NoteFormat/Sources/NoteFormat/LanguageData.swift",
})
PLATFORM_OWNERS = ("packages/sn-adapter/", "packages/ink-core/src/languages.ts",
                   "apps/ink-pages/NoteFormat/Sources/NoteFormat/Languages.swift")
LANGUAGE_LITERAL = re.compile(r"""(['"`])([a-z]{2,3})(?:[-_](?:[A-Z]{2}|[A-Z][a-z]{3}))?\1""")
# Codes that are also short English words, units or HTML tags a tool writes for that meaning.
NOT_LANGUAGE = frozenset({"am", "an", "as", "at", "be", "he", "hi", "id", "in", "is", "it", "la", "ms", "my",
                          "no", "on", "or", "os", "se", "so", "th", "to", "tr", "us", "we"})
PLATFORM_LANGUAGE = re.compile(r"\bandroid\.icu\b|\bIntl\.|\bLocale\((?!identifier: \"en_US_POSIX\")")
# The files that held language-code literals or platform calls when the rules landed (#500).
PENDING_LANGUAGE = {
    "apps/handwriting-language/renders/ScreenRenders.java": 3,
    "apps/handwriting-language/src/com/supernotetools/lingo/LanguageCycle.java": 3,
    "apps/handwriting-language/src/com/supernotetools/lingo/Registry.java": 1,
    "cli/inkctl/src/inkctl": 5,
    "packages/ink-core/src/dictionary.ts": 3,
    "packages/ink-core/src/pairs.ts": 4,
    "packages/ink-core/src/translation.ts": 1,
    "packages/ink-core/src/wiktionary.ts": 4,
    "packages/picture-search/scripts/build-openmoji-index.cjs": 7,
    "packages/picture-search/src/adapters/openmoji.ts": 1,
    "packages/picture-search/src/query.ts": 4,
    "packages/puzzle-core/src/words.ts": 6,
    "plugins/lasso-actions/src/pictureLanguages.ts": 1,
}
# The browser extension's code, which only Brave runs: `extension-code` (#970).
EXTENSION_CODE = re.compile(r"^apps/ink-pages/extension/(?:[^/]+|shells/[^/]+/[^/]+)\.js$")
# `shell`: the one folder that may call the extension's own interface, and what that looks like (#997).
EXTENSION_SHELL = "apps/ink-pages/extension/shells/extension/"
EXTENSION_CALL = re.compile(r"\b(?:chrome|browser)\s*\.\s*[A-Za-z_$]")
# `ink-pages-layers` (#928): the parts of Ink Pages, lowest first: the file, the rules, the door, the
# connections, the page.
INK_PAGES_READER = "apps/ink-pages/NoteFormat/Sources/"
INK_PAGES_CORE = (INK_PAGES_READER, "apps/ink-pages/Sources/InkPagesKit/")
INK_PAGES_EXTENSION = "apps/ink-pages/extension/"
# Each connection of the extension, its own file first, then the files only it imports.
INK_PAGES_CONNECTIONS = {
    "tablet": ("paired.js", "tablet.js"),
    "cloud": ("cloud.js", "md5.js"),
}
# The files of the page, which only the page loads; a connection names none.
INK_PAGES_PAGE = ("page.js", "settings.js", "undo.js", "note-worker.js", "copy.js")
INK_PAGES_DESTINATIONS = INK_PAGES_EXTENSION + "destinations.js"
INK_PAGES_CONTRACT = "connection.js"
SWIFT_IMPORT = re.compile(r"^\s*(?:@testable\s+)?import\s+(\w+)")
READER_HIGHER = {"InkPagesKit", "page_reader"}
CORE_HIGHER = {"page_reader"}
CONNECTION_WORD = re.compile(r"\b(?:\w*Connection|\w*Destination|BrowserLink)\b")
# `window` and `document` are left out: the core has a Deflate window and an edit named document.
BROWSER_WORD = re.compile(
    r"\b(?:JavaScriptKit|JavaScriptEventLoop|JSObject|JSValue|JSPromise|chrome|indexedDB|IndexedDB|localStorage"
    r"|navigator|Brave|browser)\b")
LOCAL_IMPORT = re.compile(r"""\bfrom\s+['"](?:\./|\.\./\.\./)([\w.-]+\.js)['"]""")
# How long Node may take to read one file, in seconds.
NODE_CHECK_SECONDS = 60
NODE_LINE = re.compile(r"^\[stdin\]:(\d+)", re.M)
JS_TOKEN = re.compile(r"""(?P<space>\s+)|(?P<comment>//[^\n]*|/\*.*?\*/)
    |(?P<string>'(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*")|(?P<name>[A-Za-z_$][\w$]*)|(?P<number>\.?\d[\w.]*)
    |(?P<punct>\.\.\.|=>|\?\?|\?\.|&&|\|\||.)""", re.S | re.X)
# After one of these, `{` starts an object and `/` a regular expression.
OBJECT_AFTER = {"(", "[", ",", "=", ":", "?", "??", "||", "&&", "!", "return", "..."}
REGEX_AFTER = {"return", "typeof", "case", "in", "of", "new", "delete", "void", "throw", "instanceof", "yield", "await", "else", "do"}
ACCESSORS = {"get", "set", "async", "static"}
PENDING_PLATFORM = {
    "apps/handwriting-language/src/com/supernotetools/lingo/LanguageCycle.java": 1,
}


def language_codes(root):
    """The base codes of the language registry; none in a tree without it."""
    path = root / LANGUAGES
    return frozenset(json.loads(path.read_text(encoding="utf-8"))["languages"]) - NOT_LANGUAGE if path.is_file() else frozenset()


def language_findings(rel, lines, codes, python):
    """[(path, line number, rule, text)] for each language-code literal and platform language call."""
    found = []
    comment = PYTHON_COMMENT if python else LINE_COMMENT
    for number, line in enumerate(lines, 1):
        if comment.match(line):
            continue
        if rel not in LANGUAGE_OWNERS:
            for hit in LANGUAGE_LITERAL.finditer(line):
                if hit.group(2) in codes:
                    found.append((rel, number, "language-code", "writes the language code %s; take it from the language registry's reader" % hit.group(0)))
        if not rel.startswith(PLATFORM_OWNERS) and PLATFORM_LANGUAGE.search(line):
            found.append((rel, number, "platform-language", "calls %s outside the adapters; take the language fact from the reader" % PLATFORM_LANGUAGE.search(line).group(0)))
    return found


def pack_literals(root):
    """The literals only the pack store may write (#503): its catalog URL and its store path.

    Read from the files that own them, so the rule follows a changed value; a tree without the
    pack store's config checks nothing.
    """
    try:
        config = json.loads((root / PACK_CONFIG).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return []
    literals = [config["catalogUrl"]]
    try:
        items = json.loads((root / SHARED_FOLDER_ITEMS).read_text(encoding="utf-8"))["items"]
        shared = next(item for item in items if item["id"] == SHARED_FOLDER_ID)["values"]["folder"]
        literals.append("%s/%s" % (shared.rstrip("/").rsplit("/", 1)[-1], config["storeFolder"]))
    except (OSError, ValueError, KeyError, StopIteration):
        pass  # a tree without the registry's shared folder checks the catalog URL alone
    return literals


def shared_literals(root):
    """The shared folder's name and its file names (#726); none in a tree without the registry item."""
    try:
        items = json.loads((root / SHARED_FOLDER_ITEMS).read_text(encoding="utf-8"))["items"]
        values = next(item for item in items if item["id"] == SHARED_FOLDER_ID)["values"]
    except (OSError, ValueError, KeyError, StopIteration):
        return []
    names = [values["folder"].rstrip("/").rsplit("/", 1)[-1]] if "folder" in values else []
    return names + [value for key, value in values.items() if key.endswith("File") and isinstance(value, str)]


def shared_findings(rel, lines, literals, covered=()):
    """[(path, line number, rule, text)] for each shared-folder literal a file names outside a comment.

    A line the `pack` rule reports, through one of `covered`, is not reported twice.
    """
    return [(rel, number, "shared-folder",
             "names the shared folder's %s; read it through the tool's registry reader (#726)" % literal)
            for number, line in enumerate(lines, 1)
            if not LINE_COMMENT.match(line) and not PYTHON_COMMENT.match(line)
            and not any(pack in line for pack in covered)
            for literal in literals if literal in line]


def pack_findings(rel, lines, literals):
    """[(path, line number, rule, text)] for each pack literal a file names outside a comment."""
    return [(rel, number, "pack", "names the pack store's %s; read it from @ink-tools/pack-store (#503)" % literal)
            for number, line in enumerate(lines, 1)
            if not LINE_COMMENT.match(line) and not PYTHON_COMMENT.match(line)
            for literal in literals if literal in line]


def code_files(root):
    """Every code file under root, as (path relative to root, suffix), skipping build and tool folders."""
    stack = [root]
    while stack:
        folder = stack.pop()
        for entry in sorted(folder.iterdir()):
            if entry.is_dir():
                if entry.name not in SKIP:
                    stack.append(entry)
            elif entry.suffix in SCRIPT | NATIVE | SWIFT:
                yield entry.relative_to(root).as_posix(), entry.suffix
            elif HOST_TOOL.match(entry.relative_to(root).as_posix()) and is_python(entry):
                yield entry.relative_to(root).as_posix(), PYTHON


def is_python(path):
    """A `.py` file, or an extensionless one whose `#!` line names Python."""
    if path.suffix:
        return path.suffix == PYTHON
    try:
        with open(path, "rb") as handle:
            first = handle.readline().decode("utf-8", "replace")  # a host tool's source: a short first line
    except OSError:
        return False
    return first.startswith("#!") and "python" in first


def is_test(rel):
    return bool(TEST_PARTS & set(rel.split("/")[:-1]))


def own_controls(rel, lines):
    """[(path, line number, rule, text)] for each native control a plugin file draws itself."""
    return [(rel, number, "controls", "draws " + text)
            for number, line in enumerate(lines, 1) if not LINE_COMMENT.match(line)
            for pattern, text in OWN_CONTROLS if pattern.search(line)]


def own_kit_parts(rel, lines):
    """[(path, line number, rule, text)] for each kit part of the Image Editing design a plugin file draws itself."""
    return [(rel, number, "kit-parts", "draws " + text)
            for number, line in enumerate(lines, 1) if not LINE_COMMENT.match(line)
            for pattern, text in OWN_KIT_PARTS if pattern.search(line)]


def elements(code, start, tag):
    """[(line number, element text)] for each `<tag` element in `code`, read to its end."""
    found = []
    for at, (number, line) in enumerate(code):
        if not start.search(line):
            continue
        element = ""
        for _n, rest in code[at:]:
            element += rest[rest.find("<" + tag):] if not element else " " + rest
            if "/>" in rest or rest.rstrip().endswith(">") and element.count("<") == 1:
                break
        found.append((number, element))
    return found


def attribute(element, name):
    """The braced expression of attribute `name` in one JSX element, or None."""
    match = re.search(ATTRIBUTE.format(name), element)
    return match.group(1) if match else None


def close_handlers(expression):
    """The handlers an `onClose` expression runs: both branches of a `?:`, else its names."""
    if "?" in expression:
        expression = expression.split("?", 1)[1]
    return {name for name in HANDLER.findall(expression) if name not in NOT_HANDLERS}


def second_close(rel, code, bars):
    """[(path, line number, rule, text)] for each Button that is a second Close beside a TitleBar's × (#526)."""
    handlers = set()
    for _number, bar in bars:
        expression = attribute(bar, "onClose")
        if expression is not None:
            handlers |= close_handlers(expression)
    found = []
    for number, button in elements(code, BUTTON, "Button"):
        label, press = attribute(button, "label"), attribute(button, "onPress")
        if bars and label is not None and CLOSE_LABEL.search(label):
            found.append((rel, number, "close", "a Button labelled Close beside the TitleBar's ×; the × is the one Close"))
        elif press is not None and press.strip() in handlers:
            found.append((rel, number, "close", f"a Button that runs the TitleBar's onClose ({press.strip()}); the × is the one Close"))
    return found


def no_close(rel, lines):
    """[(path, line number, rule, text)] for each full view of a `.tsx` file that shows no Close."""
    found = []
    code = [(number, line) for number, line in enumerate(lines, 1) if not LINE_COMMENT.match(line)]
    for at, (number, line) in enumerate(code):
        if TITLE_BAR.search(line):
            element = ""
            for _n, rest in code[at:]:
                element += rest[rest.find("<TitleBar"):] if not element else rest
                if "/>" in rest or rest.rstrip().endswith(">") and element.count("<") == 1:
                    break
            if not ON_CLOSE.search(element) and not BAR_CANCEL.search(element):
                found.append((rel, number, "close", "a TitleBar with no onClose or Cancel; every full view shows ui-kit's Close"))
    back = next((number for number, line in code if BACK_KEY.search(line)), None)
    if back is not None and not any(ON_CLOSE.search(line) for _n, line in code):
        found.append((rel, back, "close", "a full view (it binds Back) that passes onClose to no TitleBar, ErrorView, Needs or LoadingView"))
    return found + second_close(rel, code, elements(code, TITLE_BAR, "TitleBar"))


def kit_words(root):
    """The words ui-kit owns (#529), or an empty set when the tree has no ui-kit."""
    words = set()
    for rel in KIT_WORD_FILES:
        path = root / rel
        if path.is_file():
            words.update(KIT_CONSTANT.findall(path.read_text(encoding="utf-8")))
    tokens = root / KIT_TOKENS
    if tokens.is_file():
        words.update(entry["value"] for entry in json.loads(tokens.read_text(encoding="utf-8")).get("word", {}).values())
    return words


def own_kit_words(rel, lines, words):
    """[(path, line number, rule, text)] for each copy value that is a word ui-kit owns (#529)."""
    found = []
    for number, line in enumerate(lines, 1):
        match = COPY_VALUE.match(line)
        if match and match.group(1) in words:
            found.append((rel, number, "kit-word", "writes ui-kit's word «%s» itself; import it from "
                          "@ink-tools/ui-kit/controlsCopy or /problem" % match.group(1)))
        elif match and match.group(1).endswith(STOPPED_SUFFIX):
            found.append((rel, number, "kit-word", "writes ui-kit's failure title itself; use "
                          "stoppedText from @ink-tools/ui-kit/controlsCopy"))
    return found


def settings_view(rel, lines):
    """(is a Settings view, draws ui-kit's SplitSettings) for a plugin view's code lines (#719)."""
    code = [line for line in lines if not LINE_COMMENT.match(line)]
    marked = any(SETTINGS_MARK.search(line) for line in code)
    saves = bool(ROOT_VIEW.match(rel)) and any(TITLE_BAR.search(line) for line in code) and any(
        SETTINGS_SAVE.search(line) for line in code)
    return marked or saves, any(SPLIT_SETTINGS.search(line) for line in code)


def failure_texts(rel, lines):
    """[(path, line number, rule, text)] for each failure a full view draws as a plain Text (#528)."""
    code = "\n".join("" if LINE_COMMENT.match(line) else line for line in lines)
    if not ON_CLOSE.search(code):
        return []
    return [(rel, code[:match.start()].count("\n") + 1, "failure-text",
             "a failure drawn as a plain Text in a full view; show it in ui-kit's ErrorView with its reason and Retry")
            for match in TEXT_ELEMENT.finditer(code) if FAILURE_CHILDREN.search(match.group(1))]


def own_notices(rel, lines):
    """[(path, line number, rule, text)] for each inline problem a view draws as its own alert Text (#528)."""
    code = "\n".join("" if LINE_COMMENT.match(line) else line for line in lines)
    return [(rel, code[:match.start()].count("\n") + 1, "notice", "an inline problem drawn as its own alert Text; use ui-kit's Notice with error")
            for match in ALERT_TEXT.finditer(code)]


def lone_toasts(rel, lines):
    """[(path, line number, rule, text)] for each failure toast whose block holds the failure nowhere."""
    found = []
    scanned = catch_regions(lines)
    for at, line in enumerate(lines):
        if LINE_COMMENT.match(line):
            continue
        call = TOAST_CALL.search(line)
        if not call or TOAST_DECLARATION.search(line[:call.start()]) or DECLARED_ARGUMENT.match(line[call.end():]):
            continue
        argument = line[call.end():]
        follow = at + 1
        while argument.count("(") + 1 > argument.count(")") and follow < len(lines) and follow < at + ARGUMENT_LINES:
            argument += lines[follow]
            follow += 1
        if not (scanned[at] or FAILURE_WORD.search(argument)
                or any(FAILURE_VALUE.search(strip(rest)) for rest in block_after(lines, at))):
            continue
        if any(HELD.search(rest) for rest in block_after(lines, at)):
            continue
        found.append((rel, at + 1, "toast", "a failure reported by a toast alone; hold it in ui-kit's Error or Needs state"))
    return found


def strip(line):
    """The line's code without its strings' text or a trailing `//` comment."""
    code = STRING.sub("''", line)
    cut = code.find("//")
    return code[:cut] if cut >= 0 else code


def catch_regions(lines):
    """Per line: whether it sits inside a `catch` block or a `.catch(` callback."""
    inside = []
    depth = 0
    opened = []  # the depth outside each open catch
    pending = None
    for line in lines:
        code = "" if LINE_COMMENT.match(line) else strip(line)
        touched = bool(opened)
        index = 0
        while index < len(code):
            if code.startswith("catch", index) and not (index and (code[index - 1].isalnum() or code[index - 1] == "_")):
                pending = depth
                index += len("catch")
                continue
            char = code[index]
            if char in "({":
                depth += 1
            elif char in ")}":
                depth -= 1
                if opened and depth == opened[-1]:
                    opened.pop()
            if pending is not None and char == "{" and depth == pending + 1:
                opened.append(pending)
                pending = None
            elif pending is not None and char == "(" and depth == pending + 1 and code[:index].rstrip().endswith(".catch"):
                opened.append(pending)
                pending = None
            touched = touched or bool(opened)
            index += 1
        inside.append(touched)
    return inside


def block_after(lines, at):
    """The lines from `at` to the end of the block that holds it."""
    depth = 0
    for line in lines[at:]:
        yield line
        code = strip(line)
        depth += code.count("{") - code.count("}")
        if depth < 0:
            return


def toast_ratchet(found, pending, rule="toast", what="lone failure toasts", name="PENDING_TOASTS"):
    """The findings above their file's pending count, and each count now too high."""
    have = {}
    for rel, _number, _rule, _text in found:
        have[rel] = have.get(rel, 0) + 1
    out = []
    for rel in sorted(set(have) | set(pending)):
        if have.get(rel, 0) > pending.get(rel, 0):
            out += [item for item in found if item[0] == rel]
        elif have.get(rel, 0) < pending.get(rel, 0):
            out.append((rel, 0, rule, "holds %d %s, %s says %d; lower it" % (have.get(rel, 0), what, name, pending[rel])))
    return out


def host_findings(rel, lines):
    """[(path, line number, rule, text)] for each Supernote provider or service host a host tool names.

    The registry block (`registry_readers.BLOCK_START` to `BLOCK_END`) is written from the registry,
    the one place an internal may be named (#294), so its lines are never findings.
    """
    found = []
    in_registry = False
    for number, line in enumerate(lines, 1):
        if line.startswith(registry_readers.BLOCK_START):
            in_registry = True
        elif line.startswith(registry_readers.BLOCK_END):
            in_registry = False
        if in_registry or PYTHON_COMMENT.match(line):
            continue
        for pattern, rule, text in (
            (VENDOR, "vendor", VENDOR_TEXT),
            (HOST, "service", "names the service host %s outside sync-core"),
            (DICTIONARY_HOST, "dictionary", "names the dictionary host %s outside ink-core"),
        ):
            hit = pattern.search(line)
            if hit:
                found.append((rel, number, rule, text % hit.group(0)))
    return found


def vendor_findings(rel, lines):
    """[(path, line number, rule, text)] for each Supernote internal a file names outside a comment."""
    return [(rel, number, "vendor", VENDOR_TEXT % VENDOR.search(line).group(0).strip(" /'\"("))
            for number, line in enumerate(lines, 1) if not LINE_COMMENT.match(line) and VENDOR.search(line)]


def host_ratchet(found, pending):
    """The host tools' findings above their `PENDING_HOST` count, and each count now too high."""
    have = {}
    for rel, _number, rule, _text in found:
        have[(rel, rule)] = have.get((rel, rule), 0) + 1
    out = []
    for key in sorted(set(have) | set(pending)):
        rel, rule = key
        if have.get(key, 0) > pending.get(key, 0):
            out += [item for item in found if (item[0], item[2]) == key]
        elif have.get(key, 0) < pending.get(key, 0):
            out.append((rel, 0, rule, "holds %d, PENDING_HOST says %d; lower it" % (have.get(key, 0), pending[key])))
    return out


def js_tokens(text):
    """The tokens of JavaScript `text` as (kind, text, line), without spaces and comments; a string, a template
    literal's text and a regular expression are one token each."""
    tokens, braces, at, line = [], [], 0, 1

    def skip_template(start):
        """From inside a template literal: the index after its end or after its next `${`."""
        index = start
        while index < len(text):
            if text[index] == "\\":
                index += 2
            elif text[index] == "`":
                return index + 1, False
            elif text.startswith("${", index):
                return index + 2, True
            else:
                index += 1
        return index, False

    def template(start):
        nonlocal at, line
        end, opened = skip_template(start)
        tokens.append(("string", text[at:end], line))
        line += text.count("\n", at, end)
        at = end
        if opened:
            braces.append("${")

    while at < len(text):
        last = tokens[-1] if tokens else None
        if text[at] == "`":
            template(at + 1)
            continue
        if text[at] == "/" and not text.startswith(("//", "/*"), at) and (
                last is None or (last[0] == "punct" and last[1] not in ")]}") or (last[0] == "name" and last[1] in REGEX_AFTER)):
            index, in_class = at + 1, False
            while index < len(text) and text[index] != "\n" and (in_class or text[index] != "/"):
                in_class = (in_class or text[index] == "[") and text[index] != "]"
                index += 2 if text[index] == "\\" else 1
            end = re.match(r"/?[a-z]*", text[index:]).end() + index
            tokens.append(("regex", text[at:end], line))
            at = end
            continue
        match = JS_TOKEN.match(text, at)
        kind, value = match.lastgroup, match.group(0)
        if kind not in ("space", "comment"):
            if value == "{":
                braces.append("{")
            elif value == "}" and braces and braces.pop() == "${":
                at = match.end()
                template(at)
                continue
            tokens.append((kind, value, line))
        line += value.count("\n")
        at = match.end()
    return tokens


def twice_keys(text):
    """[(line, key, first line)] for each key that an object literal of JavaScript `text` writes twice."""
    tokens = js_tokens(text)
    found = []
    # One entry per open bracket: its kind, and for an object its keys, by name, with their lines.
    stack = []
    expect = False
    case = False
    case_colon = False
    for index, (kind, value, line) in enumerate(tokens):
        before = tokens[index - 1][1] if index else None
        top = stack[-1] if stack else None
        if kind == "name" and value in ("case", "default") and not (top and top["object"]):
            case = True
        if kind == "punct" and value == ":":
            case_colon, case = case, False
        if kind == "punct" and value in "([{":
            is_object = value == "{" and (
                (before in OBJECT_AFTER and not (before == ":" and case_colon)) or (before or "").endswith("${") or
                (before == "default" and index > 1 and tokens[index - 2][1] == "export"))
            stack.append({"object": is_object, "keys": {}})
            expect = is_object
            continue
        if kind == "punct" and value in ")]}":
            if stack:
                stack.pop()
            expect = False
            continue
        if not (top and top["object"]):
            continue
        if kind == "punct" and value == ",":
            expect = True
            continue
        if not expect:
            continue
        expect = False
        after = tokens[index + 1][1] if index + 1 < len(tokens) else None
        if kind == "name" and value in ACCESSORS and index + 1 < len(tokens) and tokens[index + 1][0] in ("name", "string", "number"):
            expect = value not in ("get", "set")
            continue
        named = kind in ("name", "number") or (kind == "string" and value[0] in "'\"")
        shorthand = kind == "name" and after in (",", "}")
        if named and (after in (":", "(") or shorthand):
            key = value[1:-1] if kind == "string" else value
            accessor = tokens[index - 1][1] if tokens[index - 1][1] in ("get", "set") else ""
            first, first_line = top["keys"].setdefault((accessor, key), (index, line))
            if first != index:
                found.append((line, key, first_line))
    return found


def extension_findings(rel, text):
    """`extension-code` for one file of the browser extension: Node reads it as a module, and no key twice."""
    found = []
    try:
        checked = subprocess.run(["node", "--input-type=module", "--check"], input=text, capture_output=True,
                                 text=True, timeout=NODE_CHECK_SECONDS)
    except FileNotFoundError:
        return [(rel, 1, "extension-code", "Node is needed to read this file as Brave does; install Node 22 or later")]
    if checked.returncode != 0:
        where = NODE_LINE.search(checked.stderr)
        error = next((line for line in checked.stderr.splitlines() if "Error" in line), checked.stderr.strip())
        found.append((rel, int(where.group(1)) if where else 1, "extension-code", "Brave cannot load this file: %s" % error))
    for line, key, first in twice_keys(text):
        found.append((rel, line, "extension-code",
                      "the key %s is written twice in one object, first at line %d; only this one is kept" % (key, first)))
    return found


def shell_findings(rel, text):
    """`shell` for one file of the browser extension: the extension's own interface is called in its adapter only."""
    return [(rel, number, "shell", "the extension's own interface is called outside shells/extension/; ask shell.js (#997)")
            for number, line in enumerate(text.splitlines(), 1) if not line.lstrip().startswith(("*", "/*", "//")) and EXTENSION_CALL.search(line.split("//")[0])]


def code_lines(text):
    """(line number, code) of each line of a Swift or JavaScript file, with its `//` comment left out."""
    for number, line in enumerate(text.splitlines(), 1):
        if line.lstrip().startswith(("//", "*", "/*")):
            continue
        yield number, line.split(" //")[0]


def ink_pages_core_findings(rel, text):
    """`ink-pages-layers` for one Swift file of the file reader or the rules (#928)."""
    reader = rel.startswith(INK_PAGES_READER)
    higher = READER_HIGHER if reader else CORE_HIGHER
    found = []
    for number, line in code_lines(text):
        imported = SWIFT_IMPORT.match(line)
        if imported and imported.group(1) in higher:
            found.append((rel, number, "ink-pages-layers", "imports %s, a part above it; a part names only the parts below it (#928)" % imported.group(1)))
        if reader and CONNECTION_WORD.search(line):
            found.append((rel, number, "ink-pages-layers", "the file reader names the connection %s; only the rules and the connections know one (#928)" % CONNECTION_WORD.search(line).group(0)))
        if BROWSER_WORD.search(line):
            found.append((rel, number, "ink-pages-layers", "the core names the browser (%s); only the extension knows it (#928)" % BROWSER_WORD.search(line).group(0)))
    return found


def ink_pages_connection_findings(root):
    """`ink-pages-layers` for the connections of the extension (#928): none imports another or the page, and
    every connection `destinations.js` loads is listed."""
    found = []
    folder = root / INK_PAGES_EXTENSION
    destinations = root / INK_PAGES_DESTINATIONS
    if not destinations.is_file():
        return found  # a tree with no extension, as most fixture trees of the tests
    owner = {name: route for route, names in INK_PAGES_CONNECTIONS.items() for name in names}
    for route, names in INK_PAGES_CONNECTIONS.items():
        for name in names:
            rel = INK_PAGES_EXTENSION + name
            if not (folder / name).is_file():
                found.append((rel, 0, "ink-pages-layers", "INK_PAGES_CONNECTIONS lists a file that is not there; remove it"))
                continue
            for number, line in code_lines((folder / name).read_text(encoding="utf-8", errors="replace")):
                for target in LOCAL_IMPORT.findall(line):
                    if owner.get(target, route) != route:
                        found.append((rel, number, "ink-pages-layers", "the connection %s imports %s of the connection %s; a connection can be missing or off, so none names another (#928)" % (route, target, owner[target])))
                    if target in INK_PAGES_PAGE:
                        found.append((rel, number, "ink-pages-layers", "the connection %s imports %s of the page; a connection names only the parts below it (#928)" % (route, target)))
    heads = {names[0] for names in INK_PAGES_CONNECTIONS.values()}
    for number, line in code_lines(destinations.read_text(encoding="utf-8", errors="replace")):
        for target in LOCAL_IMPORT.findall(line):
            if target != INK_PAGES_CONTRACT and target not in heads:
                found.append((INK_PAGES_DESTINATIONS, number, "ink-pages-layers", "loads the connection %s, which INK_PAGES_CONNECTIONS of scripts/boundaries.py does not list with its files (#928)" % target))
    return found


def findings(root, pending=PENDING_CONTROLS, pending_host=None, pending_toasts=None,
             pending_language=None, pending_platform=None, pending_settings=None, pending_parts=None):
    """[(path, line number, rule, text)] for every broken rule under root."""
    pending_host = PENDING_HOST if pending_host is None else pending_host
    pending_toasts = PENDING_TOASTS if pending_toasts is None else pending_toasts
    pending_language = PENDING_LANGUAGE if pending_language is None else pending_language
    pending_platform = PENDING_PLATFORM if pending_platform is None else pending_platform
    pending_settings = PENDING_SETTINGS if pending_settings is None else pending_settings
    pending_parts = PENDING_KIT_PARTS if pending_parts is None else pending_parts
    own_settings = set()
    parts_drawn = set()
    codes = language_codes(root)
    languages = []
    found = []
    toasts = []
    drawn = set()
    host = []
    literals = pack_literals(root)
    shared = shared_literals(root)
    words = kit_words(root)
    for rel, suffix in code_files(root):
        if EXTENSION_CODE.match(rel):
            body = (root / rel).read_text(encoding="utf-8", errors="replace")
            found += extension_findings(rel, body)
            if not rel.startswith(EXTENSION_SHELL):
                found += shell_findings(rel, body)
        if shared and not is_test(rel) and not VENDOR_TEST_PARTS & set(rel.split("/")[:-1]) and rel not in READER_FILES:
            found += shared_findings(rel, (root / rel).read_text(encoding="utf-8", errors="replace").splitlines(), shared, literals)
        if literals and not is_test(rel) and not VENDOR_TEST_PARTS & set(rel.split("/")[:-1]) and not rel.startswith(PACK_OWNER):
            found += pack_findings(rel, (root / rel).read_text(encoding="utf-8", errors="replace").splitlines(), literals)
        if rel.startswith(LANGUAGE_SCOPE) and not is_test(rel) and not VENDOR_TEST_PARTS & set(rel.split("/")[:-1]):
            languages += language_findings(rel, (root / rel).read_text(encoding="utf-8", errors="replace").splitlines(), codes, suffix == PYTHON)
        if suffix == PYTHON:
            host += host_findings(rel, (root / rel).read_text(encoding="utf-8", errors="replace").splitlines())
            continue
        exempt = rel.startswith(EXEMPT)
        test = is_test(rel)
        if suffix in SWIFT:
            if rel.startswith(INK_PAGES_CORE):
                found += ink_pages_core_findings(rel, (root / rel).read_text(encoding="utf-8", errors="replace"))
            if not test and not VENDOR_TEST_PARTS & set(rel.split("/")[:-1]) and rel not in READER_FILES:
                found += vendor_findings(rel, (root / rel).read_text(encoding="utf-8", errors="replace").splitlines())
            continue
        tablet = suffix in SCRIPT and not test and bool(TABLET.match(rel))
        lines = (root / rel).read_text(encoding="utf-8", errors="replace").splitlines()
        if suffix in SCRIPT and not test and not exempt and PLUGIN_VIEW.match(rel):
            controls = own_controls(rel, lines)
            if controls:
                drawn.add(rel)
            if rel not in pending:
                found.extend(controls)
            parts = own_kit_parts(rel, lines)
            if parts:
                parts_drawn.add(rel)
            if rel not in pending_parts:
                found.extend(parts)
        if suffix in SCRIPT and not test and PLUGIN_VIEW.match(rel):
            if suffix == ".tsx":
                found += no_close(rel, lines)
                found += failure_texts(rel, lines)
                found += own_notices(rel, lines)
                is_settings, split = settings_view(rel, lines)
                if is_settings and not split and not exempt:
                    own_settings.add(rel)
                    if rel not in pending_settings:
                        found.append((rel, 1, "settings", "a Settings view that draws its own frame; compose ui-kit's SplitSettings"))
            toasts += lone_toasts(rel, lines)
            if COPY_MODULE.match(rel):
                found += own_kit_words(rel, lines, words)
        for number, line in enumerate(lines, 1):
            if LINE_COMMENT.match(line):
                continue
            if suffix in SCRIPT and not test and PLUGIN_CODE.match(rel) and CLOSE_THEN.search(line):
                found.append((rel, number, "close", "a reason line says «Close, then»; name the title bar's × with ui-kit's closeThen"))
            if suffix in SCRIPT and not test and PLUGIN_CODE.match(rel) and OWN_BUTTON_VALUE.search(line):
                found.append((rel, number, "buttons", "declares its own SDK button value; import it from @ink-tools/sn-adapter/official or /buttons"))
            if tablet and not rel.startswith(ELEMENT_OWNER) and OWN_ELEMENT_VALUE.search(line):
                found.append((rel, number, "elements", "declares its own SDK element or pen value; import it from @ink-tools/sn-adapter/official"))
            if suffix in SCRIPT and not test and PLUGIN_CODE.match(rel) and OWN_PAGE_TEXT.search(line):
                found.append((rel, number, "page-text", "declares its own text-box typography; import it from @ink-tools/ink-core's pageText"))
            if tablet and URL_USE.search(line):
                found.append((rel, number, "url", "uses React Native's URL, whose getters throw; take parseUrl of sync-core"))
            if VENDOR.search(line) and not test and not VENDOR_TEST_PARTS & set(rel.split("/")[:-1]) and rel not in READER_FILES:
                found.append((rel, number, "vendor", VENDOR_TEXT % VENDOR.search(line).group(0).strip(" /'\"(")))
            if suffix in SCRIPT and rel.startswith(TOAST_SCOPE) and rel not in TOAST_OWNERS and TOAST_MODULE.search(line):
                found.append((rel, number, "toast-entry", "calls ToastAndroid; show a passing result with ui-kit's showToast (@ink-tools/ui-kit/toast)"))
            if exempt:
                continue
            if suffix in SCRIPT:
                for target in IMPORT.findall(line):
                    if target == "sn-plugin-lib" and not test and not rel.startswith("packages/sn-adapter/src/official/"):
                        found.append((rel, number, "sdk", "imports sn-plugin-lib outside sn-adapter's official tier"))
                    if rel.startswith("packages/sn-adapter/") and re.match(r"@ink-tools/(?!sn-adapter\b)", target):
                        found.append((rel, number, "layer", "sn-adapter sits below every package and imports none of them; move the shared shape into sn-adapter (#491)"))
                    if rel.startswith("packages/ui-kit/") and not rel.startswith("packages/ui-kit/renders/") and re.search(r"(^|/)plugins/", target):
                        found.append((rel, number, "layer", "ui-kit imports no plugin; only its renders harness does (#491)"))
                    plugin = PLUGIN_NAME.match(rel)
                    if plugin and plugin.group(1) not in PICTURE_PLUGINS and PICTURE_SEARCH.search(target):
                        found.append((rel, number, "purpose", "imports picture-search but inserts no picture; take files and settings from @ink-tools/plugin-files (#623)"))
                    if CLIENT.search(target) and not rel.startswith("packages/sync-core/"):
                        found.append((rel, number, "service", "imports the service client %s; take @ink-tools/sync-core" % target))
                if HOST.search(line) and not test and not rel.startswith("packages/sync-core/src/"):
                    found.append((rel, number, "service", "names the service host %s outside sync-core" % HOST.search(line).group(0)))
                if DICTIONARY_HOST.search(line) and not test and not rel.startswith("packages/ink-core/src/"):
                    found.append((rel, number, "dictionary", "names the dictionary host wiktionary.org outside ink-core"))
    found += ink_pages_connection_findings(root)
    found += host_ratchet(host, pending_host)
    found += toast_ratchet(toasts, pending_toasts)
    found += toast_ratchet([item for item in languages if item[2] == "language-code"], pending_language,
                           "language-code", "language-code literals", "PENDING_LANGUAGE")
    found += toast_ratchet([item for item in languages if item[2] == "platform-language"], pending_platform,
                           "platform-language", "platform language calls", "PENDING_PLATFORM")
    for rel in sorted(pending - drawn):
        found.append((rel, 0, "controls", "draws no control of its own any more; remove it from PENDING_CONTROLS"))
    for rel in sorted(pending_parts - parts_drawn):
        found.append((rel, 0, "kit-parts", "draws no kit part of its own any more; remove it from PENDING_KIT_PARTS"))
    for rel in sorted(pending_settings - own_settings):
        found.append((rel, 0, "settings", "draws no Settings frame of its own any more; remove it from PENDING_SETTINGS"))
    return sorted(found)


def main(argv=None):
    parser = argparse.ArgumentParser(description="Check the adapter boundaries (#101).")
    parser.add_argument("--root", default=".", help="the repository's checkout (default: the current directory)")
    args = parser.parse_args(argv)
    root = Path(args.root).resolve()
    if not root.is_dir():
        print("boundaries: %s is not a folder" % args.root, file=sys.stderr)
        return 2
    found = findings(root)
    for rel, number, rule, text in found:
        print("%s:%d: %s: %s" % (rel, number, rule, text))
    return 1 if found else 0


if __name__ == "__main__":
    sys.exit(main())
