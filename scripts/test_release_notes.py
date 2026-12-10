"""Tests of release_notes.py (#373): notes come from the plugin's data, and data that would lie fails."""
import json
import sys
import tempfile
import unittest
from pathlib import Path

sys.dont_write_bytecode = True  # no __pycache__ beside the root scripts, which no gate rule names
sys.path.insert(0, str(Path(__file__).resolve().parent))
import release_notes  # noqa: E402

READ = "plugin.permission.FILE:READ"
NET = "plugin.permission.INTERNET"


class Notes(unittest.TestCase):
    def setUp(self):
        self.root = Path(tempfile.mkdtemp())
        (self.root / "docs").mkdir()
        (self.root / release_notes.RISK_NOTICE).write_text("**Unofficial.** Use at your own risk.\n")
        self.tools = [{"name": "Pen", "status": "Beta", "network": []}, {"name": "Probe", "status": "Beta", "section": "developer"}]
        self.plugin("pen", "Pen", [READ])
        self.plugin("probe", "Probe", [NET, "plugin.permission.CAMERA"])

    def plugin(self, folder, name, permissions):
        path = self.root / "plugins" / folder
        path.mkdir(parents=True, exist_ok=True)
        config = {"name": name, "versionName": "0.1.0", "uses-permissions": permissions}
        (path / "PluginConfig.json").write_text(json.dumps(config))

    def save_tools(self):
        (self.root / release_notes.TOOLS).write_text(json.dumps({"tools": self.tools}))

    def test_notes_hold_the_notice_permissions_and_network(self):
        self.save_tools()
        text = release_notes.notes(self.root, "plugins/pen")
        self.assertTrue(text.startswith("Pen 0.1.0, an independent plugin"))
        self.assertIn("**Unofficial.** Use at your own risk.", text)
        self.assertIn(f"- {release_notes.PERMISSIONS[READ][0]}", text)
        self.assertIn("- None: it sends nothing over the network.", text)
        self.assertIn(release_notes.INSTALL_GUIDE, text)

    def test_the_internet_without_a_network_entry_fails(self):
        self.plugin("pen", "Pen", [READ, NET])
        self.save_tools()
        with self.assertRaisesRegex(ValueError, "asks for the internet: True, but its network list has 0"):
            release_notes.notes(self.root, "plugins/pen")

    def test_a_network_entry_without_the_internet_fails(self):
        self.tools[0]["network"] = ["Example service"]
        self.save_tools()
        self.assertEqual(len(release_notes.check(self.root)), 1)

    def test_an_unknown_permission_fails(self):
        self.tools[1]["section"] = "tools"
        self.tools[1]["network"] = ["Example"]
        self.save_tools()
        self.assertEqual(release_notes.check(self.root), [
            "plugins/probe: permission plugin.permission.CAMERA has no words in release_notes.py PERMISSIONS"])

    def test_a_developer_tool_is_not_checked(self):
        self.save_tools()
        self.assertEqual(release_notes.check(self.root), [])

    def test_a_plugin_missing_from_tools_fails(self):
        self.plugin("other", "Other", [READ])
        self.save_tools()
        self.assertEqual(release_notes.check(self.root), ["plugins/other: no entry named 'Other' in docs/tools.json"])

    def test_a_plugin_shown_under_a_target_name_or_merged_is_found(self):
        # #787, #816: the pages show the target product; a plugin matches by its tabletName or as a `merging`
        # plugin, which no page shows but which holds its own network list.
        self.plugin("other", "Other", [READ])
        self.plugin("merged", "Merged", [READ])
        self.tools[0]["tabletName"] = "Other"
        (self.root / release_notes.TOOLS).write_text(json.dumps(
            {"tools": self.tools, "merging": [{"name": "Merged", "into": "Pen", "issue": 717, "network": []}]}))
        self.assertEqual(release_notes.check(self.root), [])

    def release(self, folder, prefix, file_cell):
        """A prerelease workflow writing `<prefix>-<version>.snplg`, and the guide's row for it."""
        workflows = self.root / ".github" / "workflows"
        workflows.mkdir(parents=True, exist_ok=True)
        (workflows / f"prerelease-{folder}.yml").write_text(
            f'          asset="build/outputs/{prefix}-${{TAG#{folder}-v}}.snplg"\n')
        (self.root / release_notes.INSTALL_DOC).write_text(
            "| Tool | Stable release | File | Why not yet |\n| :--- | :--- | :--- | :--- |\n"
            f"| Pen | yes, from `0.1.0` | {file_cell} | |\n| Probe | no release | | internal |\n")

    def test_the_notes_name_the_file_the_release_ships(self):
        # Device round 7 (#373): Device Link's release carried Relay-0.1.0.snplg, an older name.
        self.save_tools()
        self.release("pen", "Relay", "`Relay-<version>.snplg`")
        self.assertIn("Download `Relay-0.1.0.snplg` below", release_notes.notes(self.root, "plugins/pen"))
        self.assertEqual(release_notes.check(self.root), [])

    def test_a_guide_naming_another_file_fails(self):
        self.save_tools()
        self.release("pen", "Relay", "`DeviceLink-<version>.snplg`")
        self.assertEqual(release_notes.check(self.root), [
            "docs/install.md: Pen's file is `DeviceLink-<version>.snplg`, but its release ships `Relay-<version>.snplg`"])


if __name__ == "__main__":
    unittest.main()
