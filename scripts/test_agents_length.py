"""Tests of agents_length.py: the route map's caps are read, each file fails over its own."""
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

sys.dont_write_bytecode = True  # no __pycache__ beside the root scripts, which no gate rule names
sys.path.insert(0, str(Path(__file__).resolve().parent))
import agents_length  # noqa: E402

ROUTE_MAP = "keeps them in its own `AGENTS.md` of at most 3 lines, and this file stays at most 5 lines and 1,000 bytes.\n"


def lines(count):
    return "line\n" * count


class Caps(unittest.TestCase):
    def test_the_caps_come_from_the_route_map(self):
        self.assertEqual(agents_length.caps(ROUTE_MAP), (5, 3, 1000))
        self.assertIsNone(agents_length.caps("no caps here"))

    def test_this_repositorys_route_map_states_every_cap(self):
        root = Path(__file__).resolve().parent.parent
        self.assertIsNotNone(agents_length.caps((root / "AGENTS.md").read_text(encoding="utf-8")))

    def test_files_at_their_caps_pass(self):
        self.assertEqual(agents_length.over({"AGENTS.md": lines(5), "apps/a/AGENTS.md": lines(3)}, 5, 3), [])

    def test_a_module_and_the_root_over_their_caps_fail(self):
        """apps/ink-pages/AGENTS.md reached 175 lines with no gate seeing it."""
        self.assertEqual(
            agents_length.over({"AGENTS.md": lines(6), "apps/a/AGENTS.md": lines(4)}, 5, 3),
            [("AGENTS.md", 6, 5), ("apps/a/AGENTS.md", 4, 3)])

    def test_a_fixture_and_other_files_never_count(self):
        self.assertEqual(agents_length.over({
            "apps/a/Tests/Fixtures/AGENTS.md": lines(9), "apps/a/README.md": lines(9),
        }, 5, 3), [])

    def test_a_named_docs_path_must_exist(self):
        """AGENTS.md named docs/answered-suspicions.md while the file did not exist."""
        text = "Read `docs/answered-suspicions.md`, [a](docs/a.md#x), docs/sub/ and docs/gone.md."
        self.assertEqual(agents_length.missing_docs(text, ["docs/a.md", "docs/sub/b.md"]),
                         ["docs/answered-suspicions.md", "docs/gone.md"])
        self.assertEqual(agents_length.missing_docs("see docs/a.md.", ["docs/a.md"]), [])

    def test_main_fails_on_a_missing_docs_path(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            subprocess.run(["git", "init", "-q", str(root)], check=True)
            (root / "AGENTS.md").write_text(ROUTE_MAP + "Read `docs/gone.md`.\n", encoding="utf-8")
            subprocess.run(["git", "-C", str(root), "add", "AGENTS.md"], check=True)
            self.assertEqual(agents_length.main(["--root", str(root)]), 1)

    def test_main_fails_on_a_root_file_over_its_byte_cap(self):
        """AGENTS.md reached 23,984 bytes with only its lines counted here (#795)."""
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            subprocess.run(["git", "init", "-q", str(root)], check=True)
            for size, code in ((1000, 0), (1001, 1)):
                text = ROUTE_MAP + "x" * (size - len(ROUTE_MAP))
                (root / "AGENTS.md").write_text(text, encoding="utf-8")
                subprocess.run(["git", "-C", str(root), "add", "AGENTS.md"], check=True)
                self.assertEqual(agents_length.main(["--root", str(root)]), code)

    def test_reads_only_tracked_files(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            subprocess.run(["git", "init", "-q", str(root)], check=True)
            (root / "AGENTS.md").write_text(ROUTE_MAP, encoding="utf-8")
            (root / "tool").mkdir()
            (root / "tool" / "AGENTS.md").write_text(lines(4), encoding="utf-8")
            subprocess.run(["git", "-C", str(root), "add", "AGENTS.md"], check=True)
            self.assertEqual(agents_length.main(["--root", str(root)]), 0)
            subprocess.run(["git", "-C", str(root), "add", "tool/AGENTS.md"], check=True)
            self.assertEqual(agents_length.main(["--root", str(root)]), 1)


if __name__ == "__main__":
    unittest.main()
