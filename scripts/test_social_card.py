"""social-card.sh names the exact install command when the pinned browser build is missing.

martonpaulo/workbench#3133: the script pins a Playwright version, whose browser build may be absent
from the cache; it then stops, leaves the card as it was, and prints the pinned install command.
"""
from __future__ import annotations

import os
import pathlib
import shutil
import subprocess
import tempfile
import unittest

SCRIPT = pathlib.Path(__file__).resolve().parent / "social-card.sh"
MISSING = "Error: Executable doesn't exist at /cache/chromium_headless_shell-1243/chrome-headless-shell"


class MissingBrowserTest(unittest.TestCase):
    def run_with_npx(self, body: str) -> subprocess.CompletedProcess[str]:
        """Run a copy of the script in a scratch tree, with a stand-in `npx` first on PATH."""
        with tempfile.TemporaryDirectory() as folder:
            root = pathlib.Path(folder)
            (root / "scripts").mkdir()
            shutil.copy(SCRIPT, root / "scripts/social-card.sh")
            (root / "design/social-card").mkdir(parents=True)
            (root / "site").mkdir()
            tools = root / "bin"
            tools.mkdir()
            for name, text in {"npx": body, "magick": "exit 0\n"}.items():
                tool = tools / name
                tool.write_text("#!/usr/bin/env bash\n" + text, encoding="utf-8")
                tool.chmod(0o755)
            env = {**os.environ, "PATH": f"{tools}{os.pathsep}{os.environ['PATH']}"}
            result = subprocess.run(
                ["bash", str(root / "scripts/social-card.sh")],
                capture_output=True, text=True, env=env, check=False,
            )
            self.assertFalse((root / "site/social-card.jpg").exists(), "a failed render wrote a card")
            return result

    def test_missing_build_names_the_pinned_install_command(self) -> None:
        result = self.run_with_npx(f'echo "{MISSING}" >&2\nexit 1\n')
        self.assertEqual(result.returncode, 1)
        self.assertIn(MISSING, result.stderr)
        self.assertIn("npx --yes playwright@1.63.0 install --only-shell chromium", result.stderr)

    def test_other_failure_prints_no_install_hint(self) -> None:
        result = self.run_with_npx('echo "Error: net::ERR_FILE_NOT_FOUND" >&2\nexit 1\n')
        self.assertEqual(result.returncode, 1)
        self.assertIn("ERR_FILE_NOT_FOUND", result.stderr)
        self.assertNotIn("install", result.stderr)


if __name__ == "__main__":
    unittest.main()
