"""Tests of architecture_tree.py: a missing folder or ink-core user fails, a full tree passes."""
import sys
import tempfile
import unittest
from pathlib import Path

sys.dont_write_bytecode = True  # no __pycache__ beside the root scripts, which no gate rule names
sys.path.insert(0, str(Path(__file__).resolve().parent))
import architecture_tree  # noqa: E402

PAGE = """# Architecture

## Shared packages

```text
ink-tools/
  packages/
    ink-core/       # recognise (shared by Smart Pen and Device Link)
  plugins/
    smart-pen/      # live conversion
{more}```
"""


def repository(folder):
    root = Path(folder)
    for path in ("packages/ink-core", "plugins/smart-pen", "plugins/device-link"):
        (root / path).mkdir(parents=True)
        (root / path / "package.json").write_text("{}\n", encoding="utf-8")
    (root / "plugins/smart-pen/App.tsx").write_text("import '@ink-tools/ink-core';\n", encoding="utf-8")
    (root / "plugins/device-link/App.tsx").write_text("import '@ink-tools/ink-core';\n", encoding="utf-8")
    return root


class Tree(unittest.TestCase):
    def test_a_folder_missing_from_the_tree_fails(self):
        with tempfile.TemporaryDirectory() as folder:
            root = repository(folder)
            self.assertEqual(
                architecture_tree.findings(root, PAGE.format(more="")),
                ["plugins/device-link: missing from the tree"],
            )

    def test_a_plugin_importing_ink_core_missing_from_its_line_fails(self):
        with tempfile.TemporaryDirectory() as folder:
            root = repository(folder)
            page = PAGE.format(more="    device-link/\n").replace("Smart Pen and Device Link", "Device Link")
            self.assertEqual(
                architecture_tree.findings(root, page),
                ["plugins/smart-pen: imports ink-core, missing from the ink-core line's «shared by»"],
            )

    def test_a_full_tree_passes(self):
        with tempfile.TemporaryDirectory() as folder:
            self.assertEqual(architecture_tree.findings(repository(folder), PAGE.format(more="    device-link/\n")), [])

    def test_a_page_with_no_tree_is_none(self):
        with tempfile.TemporaryDirectory() as folder:
            self.assertIsNone(architecture_tree.findings(Path(folder), "# Architecture\n"))

    def test_this_repository_passes(self):
        root = Path(__file__).resolve().parent.parent
        self.assertEqual(architecture_tree.main(["--root", str(root)]), 0)


if __name__ == "__main__":
    unittest.main()
