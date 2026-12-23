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
import os
import pathlib
import re
import subprocess
import tempfile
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
                "apps/ink-pages/Sources/note-facts/", "apps/ink-pages/Sources/page-reader/",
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


class CloudSwiftTest(unittest.TestCase):
    """scripts/cloud-swift.sh, with each tool that reaches the network or the system replaced."""

    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.prefix = pathlib.Path(folder.name) / "prefix"
        self.tools = pathlib.Path(folder.name) / "tools"
        self.tools.mkdir()
        self.tool("timeout", 'shift; [[ $1 == curl ]] || exit 0; exec "$@"')
        self.tool("uname", 'case $1 in -s) echo Linux ;; -m) echo x86_64 ;; esac')
        # The token on standard output, the layer in the file that -o names.
        self.tool("curl", 'out=; while (( $# )); do [[ $1 == -o ]] && out=$2; shift; done\n'
                          'if [[ -n $out ]]; then echo "not the toolchain" >"$out"; else echo \'{"token": "t"}\'; fi')

    def tool(self, name, body):
        path = self.tools / name
        path.write_text(f"#!/usr/bin/env bash\n{body}\n")
        path.chmod(0o755)

    def install(self, script="cloud-swift.sh"):
        env = dict(os.environ, PATH=f"{self.tools}:{os.environ['PATH']}", CLOUD_SWIFT_PREFIX=str(self.prefix),
                   CLOUD_SWIFT_UBUNTU="24.04")
        return subprocess.run(["bash", str(ROOT / "scripts" / script)], env=env, capture_output=True, text=True)

    def test_the_image_is_the_one_ci_tests_in(self):
        script = (ROOT / "scripts/cloud-swift.sh").read_text()
        image = re.search(r'^IMAGE="(.+)"$', script, re.M)[1]
        for name in ("validate-ink-pages-core.yml", "validate-ink-pages-wasm.yml"):
            workflow = (ROOT / ".github/workflows" / name).read_text()
            self.assertEqual(image, re.search(r"^ +container: (\S+)$", workflow, re.M)[1], name)

    def test_a_download_with_another_checksum_installs_nothing(self):
        done = self.install()
        self.assertEqual(done.returncode, 1, done.stdout + done.stderr)
        self.assertIn("does not match its SHA-256", done.stderr)
        self.assertFalse(self.prefix.exists())

    def test_a_failed_install_is_said_and_the_setup_goes_on(self):
        done = self.install("cloud-setup.sh")
        self.assertEqual(done.returncode, 0, done.stderr)
        self.assertIn("the gate ink-pages-core cannot run", done.stderr)

    def test_the_pinned_release_is_not_installed_twice(self):
        swift = self.prefix / "swift/usr/bin/swift"
        swift.parent.mkdir(parents=True)
        swift.write_text('#!/usr/bin/env bash\necho "Swift version 6.4.4 (swift-6.4.4-RELEASE)"\n')
        swift.chmod(0o755)
        self.tool("curl", "exit 9")
        done = self.install()
        self.assertEqual((done.returncode, done.stdout), (0, "cloud-swift: Swift 6.4.4 is installed\n"), done.stderr)

    def test_a_mac_installs_nothing(self):
        self.tool("uname", 'case $1 in -s) echo Darwin ;; -m) echo arm64 ;; esac')
        done = self.install()
        self.assertEqual(done.returncode, 0, done.stderr)
        self.assertIn("nothing to install", done.stdout)
        self.assertFalse(self.prefix.exists())


if __name__ == "__main__":
    unittest.main()
