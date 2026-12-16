"""Tests of retired_words.py: a visible sentence with a retired word fails the gate."""

import contextlib
import io
import json
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import retired_words  # noqa: E402

RETIRED = (
    "Insert Picture",
    "2 pictures, left as they are",
    "Fill Colour",
    "Dark Grey",
    "shown in the tablet's greys.",
    "Centre the box",
    "The copy was cancelled.",
    "Send & Insert is turned off on the tablet.",
    "Tablet Settings…",
    "Recognised words",
)

KEPT = (
    "Insert Image",
    "Fill Color",
    "Dark Gray",
    "Center",
    "The copy was canceled.",
    "Import & Export is turned off on the tablet.",
    "Ink Pages Settings…",
    "Cancel Crop or Image",
    "otherwise, raise the promise",
)


class RetiredWordsTests(unittest.TestCase):
    def run_on(self, strings: dict[str, object]) -> tuple[int, str]:
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder, "Localizable.xcstrings")
            path.write_text(json.dumps({"sourceLanguage": "en", "strings": strings}), encoding="utf-8")
            errors = io.StringIO()
            with contextlib.redirect_stderr(errors):
                return retired_words.main(["--catalog", str(path)]), errors.getvalue()

    def test_each_retired_word_fails_and_names_the_word_to_use(self) -> None:
        for sentence in RETIRED:
            with self.subTest(sentence=sentence):
                code, errors = self.run_on({sentence: {}})
                self.assertEqual(code, 1)
                self.assertIn(sentence, errors.replace("\\'", "'"))
                self.assertIn(": use ", errors)

    def test_the_words_the_app_uses_pass(self) -> None:
        self.assertEqual(self.run_on({sentence: {} for sentence in KEPT}), (0, ""))

    def test_a_retired_word_in_a_plural_form_fails(self) -> None:
        plural = {"variations": {"plural": {"one": {"stringUnit": {"state": "translated", "value": "1 picture"}}}}}
        code, errors = self.run_on({"%lld items": {"localizations": {"en": plural}}})
        self.assertEqual(code, 1)
        self.assertIn("1 picture", errors)

    def test_the_app_catalog_uses_none(self) -> None:
        catalog = Path(__file__).resolve().parent.parent / "Support/Localizable.xcstrings"
        self.assertEqual(retired_words.main(["--catalog", str(catalog)]), 0)


if __name__ == "__main__":
    unittest.main()
