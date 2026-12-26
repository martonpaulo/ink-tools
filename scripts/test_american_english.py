"""Tests of american_english.py (#932): a British form in the visible copy of a tracked file fails, with the
American form to write; code values, names, comments, tests and the fixed phrases pass."""
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

sys.dont_write_bytecode = True  # no __pycache__ beside the root scripts, which no gate rule names
sys.path.insert(0, str(Path(__file__).resolve().parent))
import american_english  # noqa: E402


class Hits(unittest.TestCase):
    """Each test writes its files into a new Git repository and reads what the check finds there."""

    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = Path(folder.name)
        subprocess.run(["git", "init", "-q", str(self.root)], check=True)

    def track(self, path, text):
        """Writes `text` at `path` and adds it to the repository's index, as a tracked file."""
        (self.root / path).parent.mkdir(parents=True, exist_ok=True)
        (self.root / path).write_text(text, encoding="utf-8")
        subprocess.run(["git", "-C", str(self.root), "add", "--", path], check=True)

    def found(self):
        return [(path, form) for path, _line, form in american_english.hits(self.root)]

    def test_a_british_form_in_the_copy_of_each_part_fails(self):
        self.track("plugins/smart-pen/src/copy.ts", "export const COPY = { pen: 'Choose a pen colour' }\n")
        self.track("apps/handwriting-language/src/Copy.java", 'String hint = "The text is grey on paper";\n')
        self.track("cli/inkctl/src/inkctl", '#!/usr/bin/env python3\nprint("the page centre holds writing")\n')
        self.track("site-source/fragments/home.html", "<p>Ink Tools recognises your handwriting.</p>\n")
        self.track("apps/ink-pages/extension/copy.js", "const said = `The edit was cancelled on ${route}`\n")
        self.assertEqual(sorted(self.found()), [
            ("apps/handwriting-language/src/Copy.java", "grey"),
            ("apps/ink-pages/extension/copy.js", "cancelled"),
            ("cli/inkctl/src/inkctl", "centre"),
            ("plugins/smart-pen/src/copy.ts", "colour"),
            ("site-source/fragments/home.html", "recognises"),
        ])

    def test_the_american_form_is_named(self):
        self.assertEqual(american_english.american("Colours"), "Colors")
        self.assertEqual(american_english.american("recognised"), "recognized")
        self.assertEqual(american_english.american("centred"), "centered")

    def test_code_values_names_comments_and_fixed_phrases_pass(self):
        self.track("plugins/device-link/src/run.ts", (
            "// the colour of a stroke, in a comment\n"
            "const state = 'cancelled'\n"
            "const page = `<section aria-labelledby=\"title\">${title}</section>`\n"
            "const file = `${page + 1}.grey`\n"
            "const tone = { eraserColour: 255 }\n"
        ))
        self.track("apps/ink-pages/scripts/lib/png.mjs", "throw new Error(`a PNG of colour type ${kind}`)\n")
        self.track("apps/ink-pages/extension/page.html", '<div class="grey-box" aria-labelledby="name">Open a note</div>\n')
        self.track("packages/ui-kit/src/tokens.json", '{"hint": {"colour": "context", "source": "a hint in the context gray"}}\n')
        self.assertEqual(self.found(), [])
        self.track("apps/ink-pages/src/Shown.swift", 'let said = "a PNG of colour type 6"\n')
        self.assertEqual(self.found(), [], "a fixed phrase passes anywhere in the copy")

    def test_tests_documents_and_untracked_files_are_not_read(self):
        self.track("plugins/puzzles/__tests__/words.test.ts", "expect(say('a grey square')).toBe(true)\n")
        self.track("apps/ink-pages/NoteFormat/Tests/NoteFormatTests/Tone.swift", 'let name = "the grey tone"\n')
        self.track("docs/supernote.md", "The sixteen greys of the screen.\n")
        (self.root / "plugins/puzzles/src").mkdir(parents=True)
        (self.root / "plugins/puzzles/src/copy.ts").write_text("const a = 'a grey square'\n", encoding="utf-8")
        self.assertEqual(self.found(), [])

    def test_the_repository_passes(self):
        root = Path(__file__).resolve().parent.parent
        self.assertEqual(american_english.hits(root), [])


if __name__ == "__main__":
    unittest.main()
