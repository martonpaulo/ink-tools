"""Tests of catalog_keys.py: a localized key left out of the String Catalog fails the gate."""

import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import catalog_keys  # noqa: E402

SOURCE = '''
enum Copy {
    // A comment naming String(localized:) is no call.
    static let paste = String(localized: "Paste")
    static func pages(_ count: Int) -> String { String(localized: "\\(count) pages") }
    static func edit(_ words: [String]) -> String {
        String(localized: "\\(words.joined(separator: ", ")) stopped")
    }
    static let help = String(
        localized: """
            Select ink on a note \\
            opened from the tablet.
            """)
    static let quoted = String(localized: "Saved as \\u{201C}copy\\u{201D}.")
}
'''

KEYS = {"Paste", "%lld pages", "%@ stopped", "Select ink on a note opened from the tablet.", "Saved as “copy”."}


class CatalogKeysTests(unittest.TestCase):
    def check(self, keys: set[str]) -> list[str]:
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder, "Copy+Menus.swift")
            path.write_text(SOURCE, encoding="utf-8")
            return catalog_keys.missing([path], keys)

    def test_every_key_in_the_catalog_passes(self) -> None:
        self.assertEqual(self.check(KEYS), [])

    def test_a_key_left_out_of_the_catalog_fails(self) -> None:
        for key in sorted(KEYS):
            with self.subTest(key=key):
                problems = self.check(KEYS - {key})
                self.assertEqual(len(problems), 1, problems)
                self.assertIn("make strings", problems[0])

    def test_a_key_that_is_not_a_literal_fails(self) -> None:
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder, "Copy+Menus.swift")
            path.write_text("let x = String(localized: name)\n", encoding="utf-8")
            self.assertIn("not a string literal", catalog_keys.missing([path], set())[0])

    def test_the_app_words_are_only_in_the_copy_folder(self) -> None:
        """Every word of the app is in Sources/InkPages/Copy/, one file per area (#693)."""
        app = Path(__file__).resolve().parent.parent / "Sources/InkPages"
        copy = app / "Copy"
        self.assertTrue(copy.is_dir())
        outside = [
            f"{path.relative_to(app)}:{line}"
            for path in sorted(app.rglob("*.swift"))
            if copy not in path.parents
            for line, _ in catalog_keys.calls(path.read_text(encoding="utf-8"))
        ]
        self.assertEqual(outside, [], "a visible word goes in a Copy+<Area>.swift file of Sources/InkPages/Copy/")

    def test_the_app_sources_match_their_catalog(self) -> None:
        root = Path(__file__).resolve().parent.parent
        self.assertEqual(catalog_keys.main(["--catalog", str(root / "Support/Localizable.xcstrings"), str(root / "Sources")]), 0)


if __name__ == "__main__":
    unittest.main()
