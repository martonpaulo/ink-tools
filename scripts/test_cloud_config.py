"""`.github/cloud.json` names real gates and keeps the Mac-only gates off the cloud list (#301).

Workbench's `cloud_ready.py` reads `cloud.json` to tell whether a cloud session can finish an issue:
a gate outside its `cloud` list sends the issue back to the Mac. A gate renamed or added in
`gates.json` without this file would silently move every issue that selects it off the cloud, so
each gate is either a cloud gate or a Mac gate: the two Android app builds, whose toolchain download
gets a 403 from dl.google.com in the cloud. Ink Pages' gates run in CI (`AGENTS.md`, `Gates on CI:`),
so a cloud session may change its reader and its rules (#905); the app's own folders need a Mac to
build and to look at, and are the Mac paths. `apps/note-editor/` is the app's folder before #931: open
issues still name it, and a path the tree no longer has selects no app gate.
"""

import fnmatch
import json
import pathlib
import subprocess
import unittest

ROOT = pathlib.Path(__file__).resolve().parent.parent
MAC_GATES = {"handwriting-language", "ink-tools-helper"}


class CloudConfigTest(unittest.TestCase):
    def setUp(self):
        self.config = json.loads((ROOT / ".github" / "cloud.json").read_text())
        self.gates = {gate["name"] for gate in json.loads((ROOT / "gates.json").read_text())["gates"]}

    def test_every_gate_is_a_cloud_gate_or_a_mac_gate(self):
        cloud = set(self.config["gates"]["cloud"])
        self.assertEqual(cloud - self.gates, set(), "cloud.json names a gate gates.json lacks")
        self.assertEqual(self.gates - cloud, MAC_GATES)

    def test_the_mac_paths_hold_the_swift_app_and_not_its_core(self):
        # Every Swift file is the app's or a Mac script's, so a Mac path, or the core's (#905).
        core = ("apps/ink-pages/NoteFormat/", "apps/ink-pages/Sources/InkPagesKit/",
                "apps/ink-pages/Tests/InkPagesKitTests/", "apps/ink-pages/Tests/InkPagesTestSupport/",
                "apps/ink-pages/Package.swift")
        files = subprocess.run(["git", "-C", str(ROOT), "ls-files", "*.swift"], check=True, capture_output=True,
                               text=True).stdout.splitlines()
        for folder in core:
            self.assertTrue(any(file.startswith(folder) for file in files), folder)
        for file in files:
            mac = any(file.startswith(path) if path.endswith("/") else fnmatch.fnmatchcase(file, path)
                      for path in self.config["mac_paths"])
            self.assertEqual(mac, not file.startswith(core), file)

    def test_the_gate_command_runs_the_selector(self):
        command = self.config["gates"]["command"]
        self.assertEqual(command[-1], "-")
        self.assertTrue((ROOT / command[1]).is_file())


if __name__ == "__main__":
    unittest.main()
