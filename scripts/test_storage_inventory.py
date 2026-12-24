"""Tests of storage_inventory.py over fixture trees (#485)."""
import sys
import tempfile
import unittest
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
import storage_inventory  # noqa: E402


class StorageInventory(unittest.TestCase):
    def tree(self, files):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            for rel, text in files.items():
                path = root / rel
                path.parent.mkdir(parents=True, exist_ok=True)
                path.write_text(text, encoding="utf-8")
            return storage_inventory.findings(root)

    def test_a_listed_store_passes(self):
        self.assertEqual(self.tree({
            "docs/storage.md": "| Puzzles pages | `plugins/a/src/pages.ts` |\n",
            "plugins/a/src/pages.ts": "export const PAGES = `${pluginDataFolder('inktools-a')}/pages`;\n",
            "plugins/a/src/view.ts": "export const view = 1;\n",
            "plugins/a/__tests__/pages.test.ts": "writeText('/tmp/x', 'y');\n",
            "plugins/a/src/note.ts": "// writeText( in a comment stores nothing\n",
            "apps/b/.build.noindex/out/Derived/entry.swift": "try data.write(to: url)\n",
        }), [])

    def test_a_new_store_fails_until_listed(self):
        self.assertEqual(self.tree({
            "docs/storage.md": "| none |\n",
            "plugins/a/native/Cache.java": "OutputStream out = new FileOutputStream(file);\n",
            "apps/b/Sources/B/Folders.swift": "let url = files.url(for: .applicationSupportDirectory, in: .userDomainMask)\n",
            "cli/c/src/c": "#!/usr/bin/env python3\nHISTORY = Path.home() / '.cache/inkctl/history.jsonl'\n",
        }), [
            ("apps/b/Sources/B/Folders.swift", "stores data but docs/storage.md does not list it; add its row (#485)"),
            ("cli/c/src/c", "stores data but docs/storage.md does not list it; add its row (#485)"),
            ("plugins/a/native/Cache.java", "stores data but docs/storage.md does not list it; add its row (#485)"),
        ])

    def test_a_preferences_store_fails_until_listed(self):
        """Android and Mac preferences are stores too (#486): Handwriting Language's were in no row."""
        self.assertEqual(self.tree({
            "docs/storage.md": "| Ink Pages | `apps/b/Sources/B/Route.swift` |\n",
            "apps/a/src/Prefs.java": "store = context.getSharedPreferences(FILE, Context.MODE_PRIVATE);\n",
            "apps/b/Sources/B/Route.swift": "init(store: RoutePinStore = UserDefaults.standard) {}\n",
            "apps/b/Sources/B/Other.swift": "let pins = UserDefaults.standard\n",
        }), [
            ("apps/a/src/Prefs.java", "stores data but docs/storage.md does not list it; add its row (#485)"),
            ("apps/b/Sources/B/Other.swift", "stores data but docs/storage.md does not list it; add its row (#485)"),
        ])

    def test_a_browser_database_fails_until_listed(self):
        """An extension's IndexedDB database is a store too (#971); a test folder's stand-in is not."""
        files = {"docs/storage.md": "| Ink Pages' extension | `apps/b/extension/store.js` |\n"}
        for name in ("store", "other", "test/fake"):
            files[f"apps/b/extension/{name}.js"] = f"const request = indexedDB.open('{name}', 1)\n"
        unlisted = [path for path, _ in self.tree(files)]
        self.assertEqual(unlisted, ["apps/b/extension/other.js"])

    def test_browser_private_files_fail_until_listed(self):
        """The origin private file system of a browser is a store too (#333)."""
        files = {"docs/storage.md": "| Ink Pages' extension | `apps/b/extension/covers.js` |\n"}
        for name in ("covers", "other"):
            files[f"apps/b/extension/{name}.js"] = "const root = await navigator.storage.getDirectory()\n"
        self.assertEqual([path for path, _ in self.tree(files)], ["apps/b/extension/other.js"])

    def test_no_inventory_fails(self):
        self.assertEqual(self.tree({}), [("docs/storage.md", "the storage inventory is missing")])


if __name__ == "__main__":
    unittest.main()
