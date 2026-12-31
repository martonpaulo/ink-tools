"""Tests of boundaries.py over fixture trees (#101): each rule passes once and fails once."""
import sys
import tempfile
import unittest
from pathlib import Path

sys.dont_write_bytecode = True  # no __pycache__ beside the root scripts, which no gate rule names
sys.path.insert(0, str(Path(__file__).resolve().parent))
import boundaries  # noqa: E402


class Boundaries(unittest.TestCase):
    def tree(self, files, pending=frozenset(), pending_host=None, pending_toasts=None, pending_language=None,
             pending_platform=None, pending_settings=frozenset(), pending_parts=frozenset()):
        """A fixture tree of {relative path: text}; returns the findings as (path, rule) pairs."""
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            for rel, text in files.items():
                path = root / rel
                path.parent.mkdir(parents=True, exist_ok=True)
                path.write_text(text, encoding="utf-8")
            return [(rel, rule) for rel, _number, rule, _text in boundaries.findings(
                root, pending, pending_host or {}, pending_toasts or {}, pending_language or {}, pending_platform or {},
                pending_settings, pending_parts)]

    def test_sdk_only_in_the_official_tier(self):
        self.assertEqual(self.tree({
            "packages/sn-adapter/src/official/note.ts": "import {PluginNoteAPI} from 'sn-plugin-lib';\n",
            "plugins/a/__tests__/x.test.ts": "import {PluginManager} from 'sn-plugin-lib';\n",
            "plugins/a/__mocks__/sn-plugin-lib.ts": "jest.mock('sn-plugin-lib');\n",
            "plugins/ink-tools-probe/index.js": "import {PluginManager} from 'sn-plugin-lib';\n",
            "plugins/a/src/flow.ts": "/** sn-plugin-lib's code for a missing permission. */\n",
        }), [])
        self.assertEqual(self.tree({
            "plugins/a/index.js": "import {PluginManager} from 'sn-plugin-lib';\n",
            "plugins/a/src/b.ts": "const lib = require('sn-plugin-lib');\n",
        }), [("plugins/a/index.js", "sdk"), ("plugins/a/src/b.ts", "sdk")])

    def test_layers_hold_no_cycle_and_ui_kit_imports_no_plugin(self):
        self.assertEqual(self.tree({
            "packages/sn-adapter/src/official/page.ts": "import type {Size} from './model';\n",
            "packages/ink-core/src/lasso.ts": "import type {Rect} from '@ink-tools/sn-adapter/official';\n",
            "packages/ui-kit/renders/screens.tsx": "import App from '../../../plugins/smart-pen/App';\n",
        }), [])
        self.assertEqual(self.tree({
            "packages/sn-adapter/src/official/page.ts": "import type {Size} from '@ink-tools/ink-core';\n",
            "packages/ui-kit/src/Row.tsx": "import App from '../../../plugins/smart-pen/App';\n",
        }), [("packages/sn-adapter/src/official/page.ts", "layer"), ("packages/ui-kit/src/Row.tsx", "layer")])

    def test_only_picture_plugins_import_picture_search(self):
        # A plugin with no pictures takes plugin-files; one that inserts pictures takes both (#623).
        self.assertEqual(self.tree({
            "plugins/smart-pen/src/profile.ts": "import {setPluginProfile} from '@ink-tools/plugin-files';\n",
            "plugins/lasso-actions/src/profile.ts": "import {setPictureProfile} from '@ink-tools/picture-search/storage';\n",
            "plugins/lasso-actions/scripts/native-build.cjs": "const p = require('../../../packages/picture-search/plugin-config');\n",
            "plugins/smart-pen/src/notes.ts": "// picture-search is Lookup's, not ours\n",
        }), [])
        self.assertEqual(self.tree({
            "plugins/smart-pen/src/actions.ts": "import {readText} from '@ink-tools/picture-search/storage';\n",
            "plugins/smart-pen/metro.config.js": "const p = require('../../packages/picture-search/plugin-config');\n",
            "plugins/account-sync/scripts/native-build.cjs": "const {nativeSources} = require('../../../packages/picture-search/plugin-config');\n",
            "plugins/smart-pen/__tests__/a.test.ts": "import {x} from '@ink-tools/picture-search';\n",
        }), [
            ("plugins/account-sync/scripts/native-build.cjs", "purpose"),
            ("plugins/smart-pen/__tests__/a.test.ts", "purpose"),
            ("plugins/smart-pen/metro.config.js", "purpose"),
            ("plugins/smart-pen/src/actions.ts", "purpose"),
        ])

    def test_a_vendor_name_only_in_the_registry(self):
        # Allowed: a generated reader, Ink Tools Probe's own included, tests and comments (#294).
        self.assertEqual(self.tree({
            "packages/sn-adapter/src/registry.generated.ts": "  authority: 'com.ratta.supernote.task.provider',\n",
            "apps/ink-tools-helper/src/com/martonpaulo/inktools/bridge/Registry.java": "String A = \"com.ratta.supernote.pluginhost\";\n",
            "apps/ink-pages/NoteFormat/Sources/NoteFormat/Registry.swift": "let a = \"com.ratta.supernote.note\"\n",
            "plugins/ink-tools-probe/native/src/com/probe/providers/Registry.java": "String A = \"com.ratta.supernote.task.provider\";\n",
            "plugins/ink-tools-probe/native/tests/com/probe/providers/PTest.java": "String a = \"com.ratta.supernote.task.provider\";\n",
            "plugins/a/__tests__/a.test.ts": "expect(uri).toContain('com.ratta.supernote.task.provider');\n",
            "apps/x/Tests/XTests/A.swift": "let a = \"com.ratta.settings\"\n",
            "apps/x/Sources/X/B.swift": "// com.ratta.settings is only a comment here\n",
        }), [])

    def test_a_hard_coded_internal_fails_in_each_language(self):
        self.assertEqual(self.tree({
            "plugins/a/src/a.ts": "const uri = 'content://com.ratta.supernote.calendar.provider/data_info';\n",
            "plugins/a/native/src/F.java": "String page = \"com.ratta.settings.input.HWLanguageSetting\";\n",
            "apps/x/Sources/X/B.swift": "let folder = \"/sdcard/.data/dictionary\"\n",
            "cli/t/src/t": "#!/usr/bin/env python3\nCHANGED = \"hw_type_change\"\n",
            "packages/sn-adapter/src/internals/todo.ts": "const a = 'com.ratta.supernote.task.provider';\n",
            # Ink Tools Probe reads the internals it probes through its readers too (#294).
            "plugins/ink-tools-probe/native/src/P.java": "String a = \"com.ratta.supernote.task.provider\";\n",
            "plugins/ink-tools-probe/src/p.ts": "const uri = 'content://com.ratta.supernote.task.provider';\n",
        }), [("apps/x/Sources/X/B.swift", "vendor"), ("cli/t/src/t", "vendor"), ("packages/sn-adapter/src/internals/todo.ts", "vendor"),
             ("plugins/a/native/src/F.java", "vendor"), ("plugins/a/src/a.ts", "vendor"),
             ("plugins/ink-tools-probe/native/src/P.java", "vendor"), ("plugins/ink-tools-probe/src/p.ts", "vendor")])

    def test_service_clients_stay_in_sync_core(self):
        self.assertEqual(self.tree({
            "packages/sync-core/src/todoist.ts": "const BASE = 'https://api.todoist.com/rest/v2';\n",
            "packages/sync-core/src/index.ts": "export * from './todoist';\n",
            "plugins/a/src/run.ts": "import {syncTasks} from '@ink-tools/sync-core';\n",
            "plugins/a/scripts/fetch.sh": "curl https://www.googleapis.com/x\n",
        }), [])
        self.assertEqual(self.tree({
            "plugins/a/src/run.ts": "import {todoistProvider} from '../../../packages/sync-core/src/todoist';\n",
            "plugins/a/src/call.ts": "fetch('https://www.googleapis.com/calendar/v3');\n",
        }), [("plugins/a/src/call.ts", "service"), ("plugins/a/src/run.ts", "service")])

    def test_dictionary_hosts_stay_in_ink_core(self):
        self.assertEqual(self.tree({
            "packages/ink-core/src/wiktionary.ts": "const url = `https://${language}.wiktionary.org/w/api.php`;\n",
            "packages/ink-core/__tests__/w.test.ts": "expect(url).toMatch(/pt.wiktionary.org/);\n",
        }), [])
        self.assertEqual(self.tree({
            "plugins/a/src/define.ts": "fetch('https://pt.wiktionary.org/w/api.php');\n",
        }), [("plugins/a/src/define.ts", "dictionary")])

    def test_pack_literals_only_in_the_pack_store(self):
        owners = {
            "packages/pack-store/src/values.json": '{"catalogUrl": "https://packs.example/catalog.json", "storeFolder": "packs"}\n',
            "registry/items/storage.json": '{"items": [{"id": "storage.shared-folder", "values": {"folder": "/sdcard/x/inktools-shared"}}]}\n',
        }
        self.assertEqual(self.tree({
            **owners,
            "packages/pack-store/src/config.ts": "const url = 'https://packs.example/catalog.json';\n",
            "plugins/a/__tests__/p.test.ts": "expect(path).toBe('/sdcard/x/inktools-shared/packs/en-1.pack');\n",
            "plugins/a/src/packs.ts": "// the store, inktools-shared/packs, through @ink-tools/pack-store\n",
        }), [])
        self.assertEqual(self.tree({
            **owners,
            "plugins/a/src/packs.ts": "fetch('https://packs.example/catalog.json');\n",
            "apps/b/src/Packs.java": 'String store = base + "/inktools-shared/packs";\n',
            "cli/c/src/c.py": 'STORE = "inktools-shared/packs"\n',
        }), [("apps/b/src/Packs.java", "pack"), ("cli/c/src/c.py", "pack"), ("plugins/a/src/packs.ts", "pack")])

    def test_shared_folder_names_only_in_the_readers(self):
        owner = {"registry/items/storage.json": '{"items": [{"id": "storage.shared-folder", "values": '
                 '{"folder": "/sdcard/x/inktools-shared", "languagesFile": "my-languages.json"}}]}\n'}
        self.assertEqual(self.tree({
            **owner,
            "packages/sn-adapter/src/registry.generated.ts": "folder: '/sdcard/x/inktools-shared',\nlanguagesFile: 'my-languages.json',\n",
            "packages/ink-core/__tests__/m.test.ts": "expect(path).toBe('/sdcard/x/inktools-shared/my-languages.json');\n",
            "packages/ink-core/src/m.ts": "// the My languages file, my-languages.json, through the reader\nconst path = REGISTRY.storageSharedFolder.languagesFile;\n",
        }), [])
        self.assertEqual(self.tree({
            **owner,
            "plugins/a/src/languages.ts": "const path = `${base}/my-languages.json`;\n",
            "apps/b/src/Shared.java": 'String folder = base + "/inktools-shared";\n',
        }), [("apps/b/src/Shared.java", "shared-folder"), ("plugins/a/src/languages.ts", "shared-folder")])

    def test_no_url_class_in_tablet_code(self):
        self.assertEqual(self.tree({
            "packages/sync-core/src/http.ts": "// never `new URL(url).protocol` (#209)\nconst p = parseUrl(url);\n",
            "packages/sync-core/src/google.ts": "const form = (o) => new URLSearchParams(o).toString();\n",
            "plugins/a/__tests__/u.test.ts": "expect(new URL(u).host).toBe('x');\n",
            "plugins/a/scripts/release.cjs": "const u = new URL(process.argv[2]);\n",
            "plugins/a/metro.config.js": "const u = new URL('file:///x');\n",
            "plugins/a/src/relay.ts": "const pinned = device.protocol === 'https';\n",
        }), [])
        self.assertEqual(self.tree({
            "packages/sync-core/src/http.ts": "if (new URL(url).protocol !== 'https:') throw e;\n",
            "packages/ink-core/src/w.ts": "const q = link.searchParams.get('q');\n",
            "plugins/a/index.js": "const u = new URL(x);\n",
            "plugins/ink-tools-probe/src/p.ts": "const host = new URL(x).host;\n",
        }), [("packages/ink-core/src/w.ts", "url"), ("packages/sync-core/src/http.ts", "url"),
             ("plugins/a/index.js", "url"), ("plugins/ink-tools-probe/src/p.ts", "url")])

    def test_plugins_take_the_kits_controls(self):
        self.assertEqual(self.tree({
            "plugins/a/src/Form.tsx": "import {Switch, ListRow} from '@ink-tools/ui-kit';\n<Switch value={on} />\n",
            "plugins/a/src/notes.ts": "// a 53 × 52 rect, the ‹ glyph\nconst size = 3; // 4 × 5\n",
            "plugins/a/__tests__/Form.test.tsx": "<Button selected={on} />\n",
            "packages/ui-kit/src/TitleBar.tsx": "<GlyphButton glyph=\"×\" />\nstyle={shared.listRow}\n",
            "plugins/ink-tools-probe/src/View.tsx": "<Button selected={on} />\n",
        }), [])
        self.assertEqual(self.tree({
            "plugins/a/src/A.tsx": "<Button label=\"Sync\" selected={on} />\n",
            "plugins/a/src/B.tsx": "<Pressable accessibilityRole=\"switch\" />\n",
            "plugins/a/src/C.tsx": "<View style={shared.listRow}>\n",
            "plugins/a/src/D.tsx": "const s = {borderStyle: 'dotted'};\n",
            "plugins/a/src/copy.ts": "  'nav.next': '▶',\n",
        }), [("plugins/a/src/A.tsx", "controls"), ("plugins/a/src/B.tsx", "controls"),
             ("plugins/a/src/C.tsx", "controls"), ("plugins/a/src/D.tsx", "controls"),
             ("plugins/a/src/copy.ts", "controls")])

    def test_a_plugins_root_view_takes_the_kits_controls_too(self):
        # The root App.tsx drew the switches #273's rule did not read (#274); its config files stay out.
        self.assertEqual(self.tree({
            "plugins/a/App.tsx": "<Button label=\"On\" selected={on} />\n",
            "plugins/a/index.js": "const back = '‹ Back';\n",
            "plugins/a/metro.config.js": "const s = {borderStyle: 'dotted'};\n",
        }), [("plugins/a/App.tsx", "controls"), ("plugins/a/index.js", "controls")])

    def test_plugins_take_the_sdk_button_values_from_sn_adapter(self):
        # Allowed: sn-adapter's owner file, an import, a test (#295).
        self.assertEqual(self.tree({
            "packages/sn-adapter/src/official/buttonValues.ts": "export const BUTTON_TYPE_SIDEBAR = 1;\n",
            "plugins/a/index.js": "import {BUTTON_TYPE_LASSO} from '@ink-tools/sn-adapter/official';\n",
            "plugins/a/__tests__/b.test.ts": "const SHOW_NO_VIEW = 0;\n",
        }), [])
        # The Probe is exempt from most rules, not this one.
        self.assertEqual(self.tree({
            "plugins/a/index.js": "const BUTTON_TYPE_LASSO = 2;\n",
            "plugins/ink-tools-probe/src/register.ts": "const NO_VIEW = 0;\n",
            "plugins/b/src/c.ts": "const EDIT_DATA_STROKES = 0;\n",
        }), [("plugins/a/index.js", "buttons"), ("plugins/b/src/c.ts", "buttons"),
             ("plugins/ink-tools-probe/src/register.ts", "buttons")])

    def test_tablet_code_takes_the_sdk_element_values_from_sn_adapter(self):
        # Allowed: sn-adapter's owner file, an import, a plain width, a test (#295).
        self.assertEqual(self.tree({
            "packages/sn-adapter/src/official/elementValues.ts": "export const STROKE_TYPE = 0;\n",
            "plugins/a/src/b.ts": "import {FINELINER_PEN_TYPE} from '@ink-tools/sn-adapter/elements';\nconst THICKNESS = 400;\n",
            "plugins/a/__tests__/b.test.ts": "const element = {penType: 10};\n",
        }), [])
        # The Probe is exempt from most rules, not this one; a package is held to it too.
        self.assertEqual(self.tree({
            "plugins/ink-tools-probe/src/noteApi.ts": "const PICTURE = 200;\nconst FINELINER = 10;\n",
            "packages/c/src/d.ts": "export const PEN = {penType: 10};\nconst DEFAULT_PRESSURE = 2000;\n",
        }), [("packages/c/src/d.ts", "elements"), ("packages/c/src/d.ts", "elements"),
             ("plugins/ink-tools-probe/src/noteApi.ts", "elements"), ("plugins/ink-tools-probe/src/noteApi.ts", "elements")])

    def test_plugins_take_the_page_text_typography_from_ink_core(self):
        # Allowed: ink-core's owner file, an import, a derived line height, a test (#295).
        self.assertEqual(self.tree({
            "packages/ink-core/src/pageText.ts": "export const LINE_SHARE = 1.5;\n",
            "plugins/a/src/b.ts": "const LINE_HEIGHT = lineHeight(TEXT_FONT_SIZE);\n",
            "plugins/a/__tests__/b.test.ts": "const CHAR_WIDTH = 0.55;\n",
        }), [])
        self.assertEqual(self.tree({
            "plugins/a/src/b.ts": "const CHAR_WIDTH = 0.55;\n",
            "plugins/c/src/d.ts": "const LINE_HEIGHT = Math.round(FONT_SIZE * 1.5);\n",
        }), [("plugins/a/src/b.ts", "page-text"), ("plugins/c/src/d.ts", "page-text")])

    def test_every_full_view_shows_the_kits_close(self):
        # Allowed: a bar with onClose on one line or several, a full view on the Error state (#259).
        self.assertEqual(self.tree({
            "plugins/a/App.tsx": "useBackKey(close);\nreturn <TitleBar title={t} onClose={close} />;\n",
            "plugins/a/src/Sub.tsx": "<TitleBar\n  title={t}\n  onClose={busy ? undefined : leave}\n/>\n",
            # An editor's bar: Cancel at the leading edge in place of the × (#672).
            "plugins/a/src/Editor.tsx": "<TitleBar\n  title={t}\n  cancel={{label: c, onPress: leave}}\n  action={done}\n/>\n",
            "plugins/a/src/Failed.tsx": "useBackKey(close);\nreturn <ErrorView problem={p} onClose={close} />;\n",
            "plugins/a/__tests__/v.test.tsx": "<TitleBar title='x' />\n",
            "packages/ui-kit/src/ProblemView.tsx": "useBackKey(onClose);\n",
        }), [])
        self.assertEqual(self.tree({
            "plugins/a/src/Bar.tsx": "<TitleBar\n  title={t}\n  onBack={back}\n/>\n<Text>{t}</Text>\n",
            "plugins/a/App.tsx": "useBackKey(close);\nreturn <View><Button onPress={close} /></View>;\n",
            "plugins/ink-tools-probe/App.tsx": "useBackKey(close);\nreturn <TitleBar title={t} />;\n",
        }), [("plugins/a/App.tsx", "close"), ("plugins/a/src/Bar.tsx", "close"),
             ("plugins/ink-tools-probe/App.tsx", "close"), ("plugins/ink-tools-probe/App.tsx", "close")])

    def test_the_title_bars_x_is_the_one_close(self):
        # Refused (#526): a «Close» button beside the ×, one bound to the ×'s handler, a «Cancel» that runs it.
        self.assertEqual(self.tree({
            "plugins/a/src/Editor.tsx": (
                "<TitleBar title={t} onClose={closeDisabled ? undefined : onClose} />\n"
                "<View>\n  <Button\n    label={copy['editor.close']}\n    disabled={closeDisabled}\n"
                "    onPress={onClose}\n  />\n</View>\n"),
            "plugins/a/src/Styles.tsx": "<TitleBar title={t} onClose={leave} />\n<Button label={CLOSE_TEXT} onPress={done} />\n",
            "plugins/b/App.tsx": (
                "<TitleBar\n  title={t}\n  onClose={ready ? onCancel : undefined}\n/>\n"
                "<Button label={copy.cancel} onPress={onCancel} />\n"),
        }), [("plugins/a/src/Editor.tsx", "close"), ("plugins/a/src/Styles.tsx", "close"), ("plugins/b/App.tsx", "close")])
        # Refused (#526): a reason line that says «Close, then» beside the ×.
        self.assertEqual(self.tree({
            "plugins/a/src/copy.ts": "  'convert.failedReason': 'Close, then lasso it again.',\n",
        }), [("plugins/a/src/copy.ts", "close")])
        # Allowed: the × alone, beside an action that is no close (Stop, a pen mode's Cancel).
        self.assertEqual(self.tree({
            "plugins/a/src/Editor.tsx": (
                "<TitleBar title={t} onClose={closeDisabled ? undefined : onClose} />\n"
                "<Button label={copy.stop} onPress={stop} />\n<Button label={copy['crop.cancel']} onPress={dropMarks} />\n"),
            "plugins/a/src/Shell.tsx": "useBackKey(close);\nreturn <ErrorView problem={p} onClose={close} />;\n",
        }), [])

    def test_a_plugin_copy_never_writes_a_ui_kit_word(self):
        kit = {
            "packages/ui-kit/src/controlsCopy.ts": "export const CANCEL_TEXT = 'Cancel';\n",
            "packages/ui-kit/src/problem.ts": "export const RETRY_TEXT = 'Retry';\n",
            "packages/ui-kit/src/tokens.json": '{"word": {"close": {"value": "Close"}}}\n',
        }
        # Refused (#529): a copy value equal to a ui-kit constant or token word.
        self.assertEqual(self.tree({**kit, "plugins/a/src/copy.ts": (
            "export const copy = {\n  cancel: 'Cancel',\n  'button.retry': 'Retry',\n  'x.close': 'Close',\n"
            "  'working.failed': 'Sample Tool stopped with an error.',\n} as const;\n")}),
            [("plugins/a/src/copy.ts", "kit-word")] * 4)
        # Allowed: the imported word, a longer line that holds it, a word outside a copy module.
        self.assertEqual(self.tree({**kit,
            "plugins/a/src/copy.ts": "export const copy = {\n  cancel: CANCEL_TEXT,\n  'remove.cancel': 'Cancel the sync',\n};\n",
            "plugins/a/src/View.tsx": "const label = 'Cancel';\n",
        }), [])
        # Refused too (#719): a module's own copy file under src/, as Smart Pen's Gestures copy.
        self.assertEqual(self.tree({**kit, "plugins/a/src/modules/gestures/copy.ts": "export const copy = {\n  cancel: 'Cancel',\n};\n"}),
                         [("plugins/a/src/modules/gestures/copy.ts", "kit-word")])

    def test_a_full_view_never_shows_its_failure_as_a_plain_text(self):
        # Refused (#528): a failure as a plain Text beside the Close, by its words or its message.
        self.assertEqual(self.tree({
            "plugins/a/src/Styles.tsx": (
                "<TitleBar title={t} onClose={close} />\n<View>\n"
                "  <Text style={shared.body}>\n    {copy['styles.failed']}\n  </Text>\n</View>\n"),
            "plugins/b/App.tsx": "useBackKey(close);\n<EditorScreen onClose={close}>\n  <Text>{state.message}</Text>\n</EditorScreen>\n",
        }), [("plugins/a/src/Styles.tsx", "failure-text"), ("plugins/b/App.tsx", "failure-text")])
        # Allowed: ErrorView with its reason, a plain status Text, a failure Text in a view with no Close.
        self.assertEqual(self.tree({
            "plugins/a/src/Styles.tsx": (
                "<ErrorView problem={{what: copy['styles.failed'], reason: why}} onRetry={retry} onClose={close} />\n"
                "<TitleBar title={t} onClose={close} />\n<Text>{copy['styles.making']}</Text>\n"),
            "plugins/a/src/Row.tsx": "<Text>{copy['row.failed']}</Text>\n",
            "plugins/a/__tests__/Styles.test.tsx": "<TitleBar onClose={close} />\n<Text>Could not</Text>\n",
        }), [])

    def test_an_inline_problem_is_the_shared_notice(self):
        # Refused (#528): an alert Text of the view's own. Allowed: ui-kit's Notice, and a status Text.
        self.assertEqual(self.tree({"plugins/a/src/Form.tsx": "<View>\n  <Text\n    accessibilityRole=\"alert\" style={s}>\n    {problem}\n  </Text>\n</View>\n"}),
                         [("plugins/a/src/Form.tsx", "notice")])
        self.assertEqual(self.tree({"plugins/a/src/Form.tsx": "<Notice text={problem} error />\n<Text accessibilityLiveRegion=\"polite\">{status}</Text>\n"}), [])

    def test_a_failure_never_ends_in_a_toast_alone(self):
        # Allowed: a notice, a toast whose block holds the failure, the port and helper declarations.
        self.assertEqual(self.tree({
            "plugins/a/src/run.ts": (
                "host.toast(copy['collection.added'](count));\n"
                "if (missing) {\n  deps.toast(copy['press.permission']);\n  await deps.ask();\n}\n"
                "} catch (error) {\n  toast(copy.failed);\n  throw error;\n}\n"
                "export function showToast(text: string): void {\n  show(text);\n}\n"
                "type Deps = {\n  toast(line: string): void;\n};\n"
                "// toast(copy.failed) is only a comment\n"),
            "plugins/a/__tests__/run.test.ts": "toast(copy['error.unplaced']);\n",
            "packages/ui-kit/src/working.ts": "ports.toast(ports.copy.failed);\n",
        }), [])
        self.assertEqual(self.tree({
            "plugins/a/src/run.ts": (
                "if (!ok) {\n  (deps.toast ?? showToast)(copy['error.unplaced']);\n  return null;\n}\n"
                "try {\n  await go();\n} catch (error) {\n  host.toast(copy.title);\n}\n"
                "go().catch(error => ToastAndroid.show(String(error), ToastAndroid.SHORT));\n"
                "this.host.toast(\n  copy['toast.failed'],\n);\n"),
            "plugins/a/App.tsx": "const done = () => showToast(copy.refused);\n",
        }), [("plugins/a/App.tsx", "toast"), ("plugins/a/src/run.ts", "toast"), ("plugins/a/src/run.ts", "toast"),
             ("plugins/a/src/run.ts", "toast"), ("plugins/a/src/run.ts", "toast-entry"), ("plugins/a/src/run.ts", "toast")])

    def test_only_ui_kit_s_entry_calls_the_system_toast(self):
        # #775: one native toast; a plugin, its test or another package names ToastAndroid only in a comment.
        self.assertEqual(self.tree({
            "packages/ui-kit/src/toast.ts": "import {ToastAndroid} from 'react-native';\nToastAndroid.show(text, ToastAndroid.SHORT);\n",
            "packages/ui-kit/__tests__/toast.test.ts": "jest.spyOn(ToastAndroid, 'show');\n",
            "plugins/a/src/notes.ts": "// never ToastAndroid.show here\n/** not `ToastAndroid` itself */\n",
            "plugins/a/src/run.ts": "import {showToast} from '@ink-tools/ui-kit/toast';\nshowToast(copy.synced);\n",
        }), [])
        self.assertEqual(self.tree({
            "plugins/a/index.js": "import {AppRegistry, ToastAndroid} from 'react-native';\n",
            "plugins/a/__tests__/run.test.ts": "jest.spyOn(ToastAndroid, 'show');\n",
            "packages/b/src/c.ts": "ToastAndroid.show(copy.synced, 0);\n",
            "plugins/ink-tools-probe/src/d.ts": "import {ToastAndroid} from 'react-native';\n",
        }), [("packages/b/src/c.ts", "toast-entry"), ("plugins/a/__tests__/run.test.ts", "toast-entry"),
             ("plugins/a/index.js", "toast-entry"), ("plugins/ink-tools-probe/src/d.ts", "toast-entry")])

    def test_a_toast_of_a_variable_line_that_returns_a_failure_is_found(self):
        # #438: Collection's `stop(` toasted every failure by a variable line the words never named.
        self.assertEqual(self.tree({
            "plugins/a/src/run.ts": (
                "function stop(host, why, text) {\n  host.toast(text);\n  return {ok: false, why};\n}\n"
                "function held(host, why, problem) {\n  host.fail(problem);\n  return {ok: false, why};\n}\n"
                "function added(host, count) {\n  host.toast(copy.added(count));\n  return {ok: true, count};\n}\n"),
        }), [("plugins/a/src/run.ts", "toast")])

    def test_a_toast_of_a_typed_send_failure_is_found(self):
        # #840: a send's failure line is its `failure` field, which only the Error state takes.
        self.assertEqual(self.tree({
            "plugins/a/src/run.ts": "if (outcome.kind === 'failed') {\n  deps.toast(outcome.failure);\n}\n",
            "plugins/a/src/ok.ts": "deps.toast(outcome.text);\ndeps.fail(outcome);\n",
        }), [("plugins/a/src/run.ts", "toast")])

    def test_pending_toasts_only_shrink(self):
        files = {"plugins/a/src/run.ts": "toast(copy['error.unplaced']);\n"}
        self.assertEqual(self.tree(files, pending_toasts={"plugins/a/src/run.ts": 1}), [])
        self.assertEqual(self.tree(files, pending_toasts={"plugins/a/src/run.ts": 2}), [("plugins/a/src/run.ts", "toast")])
        self.assertEqual(self.tree({"plugins/a/src/run.ts": "toast(copy['error.unplaced']);\ntoast(copy.failed);\n"},
                                   pending_toasts={"plugins/a/src/run.ts": 1}),
                         [("plugins/a/src/run.ts", "toast"), ("plugins/a/src/run.ts", "toast")])

    def test_pending_controls_only_shrink(self):
        files = {"plugins/a/src/A.tsx": "<View style={shared.listRow}>\n", "plugins/a/src/B.tsx": "const b = 1;\n"}
        self.assertEqual(self.tree(files, frozenset({"plugins/a/src/A.tsx"})), [])
        self.assertEqual(self.tree(files, frozenset({"plugins/a/src/A.tsx", "plugins/a/src/B.tsx"})),
                         [("plugins/a/src/B.tsx", "controls")])

    def test_every_settings_composes_split_settings(self):
        # Marked Settings that compose SplitSettings, and picker and game pages with RowGroup, pass (#719).
        split = "import {SETTINGS_ID, SplitSettings, TitleBar} from '@ink-tools/ui-kit';\nconst a = SETTINGS_ID;\n<SplitSettings title={t} />\n"
        picker = "import {RowGroup, SwitchRow, TitleBar} from '@ink-tools/ui-kit';\n<TitleBar onClose={c} />\n<RowGroup />\n"
        self.assertEqual(self.tree({
            "plugins/a/src/SettingsShell.tsx": split,
            "plugins/a/src/PickDevice.tsx": picker,
            "plugins/a/src/Collection.tsx": "<TitleBar onClose={c} />\nsaveSettings(next);\n",
            "plugins/b/App.tsx": "<SplitSettings title={t} />\nsaveSettings(next);\n",
            "plugins/c/src/Note.tsx": "// Marked as SETTINGS_ID once it moves (#715).\n<TitleBar onClose={c} />\n",
        }), [])
        # A marked view with no SplitSettings, and a root view that saves settings under its own TitleBar, fail.
        self.assertEqual(self.tree({
            "plugins/a/src/SettingsView.tsx": "<View nativeID={SETTINGS_ID}>\n<TitleBar onClose={c} />\n<RowGroup />\n",
            "plugins/b/App.tsx": "<TitleBar title={t} onClose={c} />\nrememberSettings(next);\n",
        }), [("plugins/a/src/SettingsView.tsx", "settings"), ("plugins/b/App.tsx", "settings")])

    def test_pending_settings_only_shrink(self):
        own = {"plugins/b/App.tsx": "<TitleBar title={t} onClose={c} />\nrememberSettings(next);\n"}
        self.assertEqual(self.tree(own, pending_settings=frozenset({"plugins/b/App.tsx"})), [])
        moved = {"plugins/b/App.tsx": "<SplitSettings title={t} />\nrememberSettings(next);\n"}
        self.assertEqual(self.tree(moved, pending_settings=frozenset({"plugins/b/App.tsx"})),
                         [("plugins/b/App.tsx", "settings")])

    def test_a_plugin_takes_the_kit_parts_and_draws_none_again(self):
        # Composing the kit's parts passes, in a view and at a root App.tsx; a comment naming one too (#719).
        self.assertEqual(self.tree({
            "plugins/a/src/Editor.tsx": "<SegmentedTabs items={tabs} />\n<HistoryPill onUndo={u} />\n<OptionCard label={l} />\n<StatusLine text={t} />\n",
            "plugins/a/App.tsx": "// Not shared.statusLine: StatusLine keeps its two lines.\n<StatusLine text={t} />\n",
            "plugins/a/__tests__/Editor.test.tsx": "<View accessibilityRole=\"tab\" />\n",
        }), [])
        # A tab role, the segmented group's styles, the option card's size and the status line style fail.
        self.assertEqual(self.tree({
            "plugins/a/src/Tabs.tsx": "<View accessibilityRole=\"tablist\">\n<Pressable accessibilityRole='tab' />\n",
            "plugins/a/src/Pill.tsx": "<View style={segmentGroup.group} />\n",
            "plugins/a/src/Card.tsx": "const card = {width: metrics.optionCard};\n",
            "plugins/a/App.tsx": "<Text style={[shared.text, shared.statusLine]} />\n",
        }), [("plugins/a/App.tsx", "kit-parts"), ("plugins/a/src/Card.tsx", "kit-parts"), ("plugins/a/src/Pill.tsx", "kit-parts"),
             ("plugins/a/src/Tabs.tsx", "kit-parts"), ("plugins/a/src/Tabs.tsx", "kit-parts")])

    def test_pending_kit_parts_only_shrink(self):
        own = {"plugins/a/src/Edit.tsx": "<Text style={[shared.text, shared.statusLine]} />\n"}
        self.assertEqual(self.tree(own, pending_parts=frozenset({"plugins/a/src/Edit.tsx"})), [])
        moved = {"plugins/a/src/Edit.tsx": "<StatusLine text={t} />\n"}
        self.assertEqual(self.tree(moved, pending_parts=frozenset({"plugins/a/src/Edit.tsx"})),
                         [("plugins/a/src/Edit.tsx", "kit-parts")])

    def test_a_host_tools_python_is_read_even_without_a_suffix(self):
        # inkctl is one extensionless file (#295): it was never read before.
        tool = ("#!/usr/bin/env python3\n# com.ratta.supernote.task.provider in a comment is not a finding\n"
                "TASKS = \"content://com.ratta.supernote.task.provider/tasks\"\n"
                "SCOPE = \"https://www.googleapis.com/auth/calendar.events\"\n")
        files = {"cli/t/src/t": tool, "cli/t/src/notes.txt": tool, "cli/t/README.md": tool}
        self.assertEqual(self.tree(files), [("cli/t/src/t", "vendor"), ("cli/t/src/t", "service")])
        self.assertEqual(self.tree(files, pending_host={("cli/t/src/t", "vendor"): 1, ("cli/t/src/t", "service"): 1}), [])
        self.assertEqual(self.tree(files, pending_host={("cli/t/src/t", "vendor"): 2, ("cli/t/src/t", "service"): 1}),
                         [("cli/t/src/t", "vendor")])

    def test_a_host_tools_registry_block_is_not_a_finding(self):
        # The block is written from the registry, where an internal may be named (#294).
        tool = ("#!/usr/bin/env python3\n%s\n    \"tasksUri\": \"content://com.ratta.supernote.task.provider/tasks\",\n%s\n"
                "TASKS = \"content://com.ratta.supernote.task.provider/tasks\"\n" % (boundaries.registry_readers.BLOCK_START, boundaries.registry_readers.BLOCK_END))
        self.assertEqual(self.tree({"cli/t/src/t": tool}), [("cli/t/src/t", "vendor")])

    LANGUAGES = '{"languages": {"pt": {}, "es": {}, "id": {}}}'

    def test_language_codes_come_from_the_registry_reader(self):
        # #500: a code literal outside the readers and generated copies is a finding.
        self.assertEqual(self.tree({
            "registry/languages/languages.json": self.LANGUAGES,
            "packages/ink-core/src/languages.ts": "const pt = 'pt-BR';\n",
            "packages/ink-core/src/flow.ts": "const key = 'id';\n// the 'pt' pack\nconst word = 'ptx';\n",
            "plugins/a/__tests__/x.test.ts": "expect(tag('pt')).toBe('pt-BR');\n",
            "apps/x/Tests/XTests/A.swift": "let t = \"pt_BR\"\n",
        }), [])
        self.assertEqual(self.tree({
            "registry/languages/languages.json": self.LANGUAGES,
            "packages/ink-core/src/pairs.ts": "const pair = ['es', 'pt'];\n",
            "apps/h/src/C.java": "String[] cycle = {\"pt_BR\"};\n",
            "cli/t/src/t": "#!/usr/bin/env python3\nLANG = \"es-ES\"\n",
        }), [("apps/h/src/C.java", "language-code"), ("cli/t/src/t", "language-code"),
             ("packages/ink-core/src/pairs.ts", "language-code"), ("packages/ink-core/src/pairs.ts", "language-code")])

    def test_language_codes_ratchet_per_file(self):
        files = {"registry/languages/languages.json": self.LANGUAGES, "packages/a/src/b.ts": "const l = 'pt';\n"}
        self.assertEqual(self.tree(files, pending_language={"packages/a/src/b.ts": 1}), [])
        self.assertEqual(self.tree(files, pending_language={"packages/a/src/b.ts": 2}), [("packages/a/src/b.ts", "language-code")])

    def test_platform_language_calls_only_in_the_adapters(self):
        self.assertEqual(self.tree({
            "packages/sn-adapter/native/com/x/Names.java": "android.icu.util.ULocale l = null;\n",
            "apps/n/Sources/K/Retarget.swift": "formatter.locale = Locale(identifier: \"en_US_POSIX\")\n",
        }), [])
        self.assertEqual(self.tree({
            "plugins/a/src/b.ts": "const n = new Intl.DisplayNames(['en'], {type: 'language'});\n",
            "apps/h/src/C.java": "return new Locale(code).getDisplayName();\n",
            "apps/n/Sources/K/Name.swift": "let l = Locale(identifier: tag)\n",
        }), [("apps/h/src/C.java", "platform-language"), ("apps/n/Sources/K/Name.swift", "platform-language"),
             ("plugins/a/src/b.ts", "platform-language")])

    def test_extension_code_loads_as_a_module_with_each_key_once(self):
        # Brave loads every file as a module: a name declared twice is refused there, and a key written twice
        # keeps only its last value (#970).
        loads = {
            "apps/ink-pages/extension/copy.js": (
                "import { A } from './a.js'\n"
                "export const COPY = { open: 'Open', 'opened': `Opened ${ { once: 1 }.once }`, get size() { return 1 },\n"
                "  set size(value) {}, find: (text) => ({ text }), pattern: /[{]/g }\n"
                "switch (A) { case 1: { const open = 1; break } default: {} }\n"),
            "apps/ink-pages/extension/test/twice.mjs": "const a = 1\nconst a = 2\n",
        }
        refused = {
            "apps/ink-pages/extension/page.js": "import { A } from './a.js'\nfunction show() {}\nfunction show() {}\n",
            "apps/ink-pages/extension/copy.js": "export const COPY = {\n  open: 'Open',\n  failures: { open: 'a', 'open': 'b' },\n  open: 'Shut',\n}\n",
        }
        self.assertEqual(self.tree(loads), [])
        self.assertEqual(self.tree(refused), [
            ("apps/ink-pages/extension/copy.js", "extension-code"), ("apps/ink-pages/extension/copy.js", "extension-code"),
            ("apps/ink-pages/extension/page.js", "extension-code")])

    def test_extension_interface_is_called_in_its_adapter_only(self):
        # The page asks shell.js; only shells/extension/ calls chrome.* (#997).
        ok = {
            "apps/ink-pages/extension/shells/extension/page-shell.js": "chrome.runtime.sendMessage({})\n",
            "apps/ink-pages/extension/page.js": "// chrome.runtime is the adapter's\nconst chromeless = 1\n",
        }
        bad = {
            "apps/ink-pages/extension/queue.js": "await chrome.runtime.sendMessage({})\n",
            "apps/ink-pages/extension/shells/plain/page-shell.js": "browser.tabs.create({})\n",
        }
        self.assertEqual(self.tree(ok), [])
        self.assertEqual(self.tree(bad), [
            ("apps/ink-pages/extension/queue.js", "shell"),
            ("apps/ink-pages/extension/shells/plain/page-shell.js", "shell")])

    def test_ink_pages_parts_name_only_the_parts_below_them(self):
        # #928: the file reader names no connection, the core no browser, and no connection another.
        ext = "apps/ink-pages/extension/"
        reader = "apps/ink-pages/NoteFormat/Sources/NoteFormat/"
        rules = "apps/ink-pages/Sources/InkPagesKit/"
        connections = {
            ext + "destinations.js": "import { cloudConnection } from './cloud.js'\nimport { connected } from './connection.js'\n"
                                     "import { tabletConnection } from './paired.js'\n",
            ext + "paired.js": "import { callTablet } from './tablet.js'\nimport { answer } from './store.js'\n",
            ext + "tablet.js": "export const callTablet = 1\n",
            ext + "cloud.js": "import { md5 } from './md5.js'\nimport { ConnectionError } from './connection.js'\n",
            ext + "md5.js": "export const md5 = 1\n",
        }
        ok = {
            **connections,
            reader + "NoteFile.swift": "import PortableFoundation\n/// A note the tablet connection sends, read in a browser.\nlet window = 4\n",
            rules + "WritePath.swift": "import PortableFoundation\npublic protocol TabletConnection {}\n",
        }
        self.assertEqual(self.tree(ok), [])
        bad = {
            **connections,
            ext + "cloud.js": "import { md5 } from './md5.js'\nimport { callTablet } from './tablet.js'\n",
            ext + "md5.js": "import { COPY } from './copy.js'\n",
            reader + "NoteFile.swift": "import InkPagesKit\nlet sent: any NoteDestination\n",
            rules + "Store.swift": "import PortableFoundation\nlet kept = localStorage\n",
            "apps/ink-pages/Sources/page-reader/Exports.swift": "let link = JSObject.global\n",
        }
        self.assertEqual(sorted(set(self.tree(bad))), [
            (reader + "NoteFile.swift", "ink-pages-layers"),
            (rules + "Store.swift", "ink-pages-layers"),
            (ext + "cloud.js", "ink-pages-layers"),
            (ext + "md5.js", "ink-pages-layers"),
        ])
        self.assertEqual(len([one for one in self.tree(bad) if one[0] == reader + "NoteFile.swift"]), 2)
        unlisted = {**connections, ext + "destinations.js": "import { cableConnection } from './cable.js'\n"}
        self.assertEqual(self.tree(unlisted), [(ext + "destinations.js", "ink-pages-layers")])

    def test_build_folders_are_skipped(self):
        self.assertEqual(self.tree({
            "plugins/a/node_modules/x/index.js": "require('sn-plugin-lib');\n",
            "plugins/a/android/app/F.java": "String a = \"com.ratta.supernote.task.provider\";\n",
        }), [])

    def test_the_repository_passes(self):
        root = Path(__file__).resolve().parent.parent
        self.assertEqual(boundaries.findings(root), [])


if __name__ == "__main__":
    unittest.main()
