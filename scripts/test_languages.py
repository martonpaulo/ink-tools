"""The Python reader of the language registry runs the shared case table (#500)."""
import json
import pathlib
import sys
import unittest

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import languages  # noqa: E402

CASES = json.loads((pathlib.Path(__file__).resolve().parent.parent / "registry" / "languages" / "cases.json")
                   .read_text(encoding="utf-8"))


class Cases(unittest.TestCase):
    def test_folding(self):
        for case in CASES["fold"]:
            with self.subTest(**case):
                self.assertEqual(languages.fold(case["text"], case["language"]), case["grid"])

    def test_accents(self):
        for case in CASES["accents"]:
            with self.subTest(**case):
                self.assertEqual(languages.without_accents(case["text"]), case["plain"])

    def test_codes(self):
        for case in CASES["codes"]:
            with self.subTest(**case):
                code = case["language"]
                self.assertEqual(languages.tag(code), case["tag"])
                self.assertEqual(languages.tablet(code), case["tablet"])
                self.assertEqual(languages.wikipedia(code), case["wikipedia"])
                self.assertEqual(languages.apertium(code), case["apertium"])
                self.assertEqual(languages.label(code), case["label"])

    def test_pairs(self):
        for case in CASES["pairs"]:
            with self.subTest(**case):
                self.assertEqual(languages.pair(case["from"], case["to"]), case["id"])

    def test_resolve(self):
        for case in CASES["resolve"]:
            with self.subTest(why=case["why"]):
                inputs = dict(feature=case["feature"], note=case["note"], my_languages=case["myLanguages"],
                              system=case["system"], off=case.get("off", []))
                if case["result"] is None:
                    with self.assertRaises(ValueError):
                        languages.resolve_languages(**inputs)
                else:
                    self.assertEqual(languages.resolve_languages(**inputs), case["result"])

    def test_a_refused_value_names_its_source(self):
        with self.assertRaisesRegex(ValueError, "^note xx_YY: not in the language registry$"):
            languages.resolve_languages(note="xx_YY")

    def test_a_language_outside_the_registry_is_named(self):
        with self.assertRaises(KeyError):
            languages.fold("x", "zz")


class MyLanguages(unittest.TestCase):
    """The My languages file (#502): the shared case table, then reading, writing and creating it."""

    PATH = "/storage/emulated/0/.data/plugin/inktools-shared/my-languages.json"

    def test_reading(self):
        for case in CASES["myLanguages"]:
            with self.subTest(**case):
                try:
                    read = languages.parse_my_languages(case["text"])
                except ValueError:
                    read = None
                self.assertEqual(read, case["languages"])

    def test_writing(self):
        for case in CASES["myLanguagesWritten"]:
            with self.subTest(**case):
                self.assertEqual(languages.serialize_my_languages(case["languages"]), case["text"])

    def test_the_path_comes_from_the_registry(self):
        self.assertEqual(languages.my_languages_path(), self.PATH)

    def test_read_write_and_create(self):
        files: dict[str, str] = {}
        writes: list[str] = []

        def write(path, text):
            writes.append(path)
            files[path] = text

        self.assertIsNone(languages.read_my_languages(files.get))
        self.assertEqual(languages.ensure_my_languages(files.get, write, ["pt"]), ["pt-BR"])
        self.assertEqual(languages.ensure_my_languages(files.get, write, ["en"]), ["pt-BR"])
        self.assertEqual(writes, [self.PATH])
        self.assertEqual(languages.write_my_languages(write, ["de", "pt"]), ["de-DE", "pt-BR"])
        self.assertEqual(languages.read_my_languages(files.get), ["de-DE", "pt-BR"])

    def test_a_bad_list_or_file_raises(self):
        writes: list[str] = []
        with self.assertRaises(ValueError):
            languages.write_my_languages(lambda path, text: writes.append(path), ["xx"])
        self.assertEqual(writes, [])
        with self.assertRaisesRegex(ValueError, "my-languages.json: not JSON"):
            languages.read_my_languages(lambda path: "not json")


if __name__ == "__main__":
    unittest.main()
