"""Tests of undo_map.py (#849): a feature or an Ink Pages edit command with no row fails, and so does an unknown
cell; the repository's map is whole."""
import json
import sys
import tempfile
import unittest
from pathlib import Path

sys.dont_write_bytecode = True  # no __pycache__ beside the root scripts, which no gate rule names
sys.path.insert(0, str(Path(__file__).resolve().parent))
import undo_map  # noqa: E402

HEAD = "| Action | Key | What it changes | Tablet's Undo | Own undo | Evidence |\n| :--- | :--- | :--- | :--- | :--- | :--- |\n"
PAGE = (
    "const ARROWS = { ArrowLeft: [-1, 0], ArrowUp: [0, -1] }\n"
    "const COMMANDS = [\n"
    "  { name: 'cut', keys: 'Control+X', run: () => remove() },\n"
    "  ...Object.keys(ARROWS).map((arrow) => ({ name: `move${arrow.slice(5)}`, run: () => nudge(arrow) })),\n"
    "]\n"
    "const INSERTS = [{ name: 'picture', run: () => choose() }]\n"
)
TOOLS = [{"name": "Smart Pen", "features": [{"name": "Smart Shapes"}, {"name": "Table", "status": "Coming soon"}]}]


class Map(unittest.TestCase):
    def check(self, table, tools=TOOLS, page=PAGE):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            for rel, text in {undo_map.MAP: table, undo_map.TOOLS: json.dumps(tools), undo_map.PAGE: page}.items():
                (root / rel).parent.mkdir(parents=True, exist_ok=True)
                (root / rel).write_text(text, encoding="utf-8")
            return undo_map.problems(root)

    def whole(self):
        return HEAD + "".join([
            "| Smart Pen › Smart Shapes | - | replaces a stroke | to check | none | device step 1 |\n",
            "| Smart Pen › Table | - | inserts lines | to check when it ships | none | Coming soon |\n",
            "| Ink Pages › Cut | `cut` | removes | to check | Undo | a test |\n",
            "| Ink Pages › Move Left | `moveLeft` | moves | to check | Undo | a test |\n",
            "| Ink Pages › Move Up | `moveUp` | moves | to check | Undo | a test |\n",
            "| Ink Pages › Insert Picture | `picture` | inserts | to check | Undo | a test |\n",
        ])

    def test_a_whole_map_passes(self):
        self.assertEqual(self.check(self.whole()), [])

    def test_a_feature_with_no_row_fails_whatever_its_status(self):
        table = self.whole().replace("| Smart Pen › Table | - | inserts lines | to check when it ships | none | Coming soon |\n", "")
        self.assertEqual(self.check(table), [("missing-feature", "Smart Pen › Table")])

    def test_an_edit_command_with_no_row_fails(self):
        page = PAGE.replace("]\nconst INSERTS", "  { name: 'delete', keys: 'Delete', run: () => remove() },\n]\nconst INSERTS")
        self.assertEqual(self.check(self.whole(), page=page), [("missing-command", "delete")])
        table = self.whole().replace("`moveUp`", "-")
        self.assertEqual(self.check(table), [("missing-command", "moveUp")])

    def test_an_unknown_or_empty_cell_fails(self):
        table = self.whole().replace("| to check | none | device step 1 |", "| Unknown | none | device step 1 |")
        self.assertEqual(self.check(table), [("unknown", "Smart Pen › Smart Shapes")])
        table = self.whole().replace("| removes | to check |", "|  | to check |")
        self.assertEqual(self.check(table), [("unknown", "Ink Pages › Cut")])

    def test_the_repository_map_is_whole(self):
        root = Path(__file__).resolve().parent.parent
        self.assertEqual(undo_map.problems(root), [])


if __name__ == "__main__":
    unittest.main()
