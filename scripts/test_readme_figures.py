"""Tests of readme_figures.py (#407): the README tables, tool map and level table follow their data, and --check sees drift."""
import json
import shutil
import subprocess
import sys
import tempfile
import unittest
from unittest import mock
from pathlib import Path

sys.dont_write_bytecode = True  # no __pycache__ beside the root scripts, which no gate rule names
sys.path.insert(0, str(Path(__file__).resolve().parent))
import readme_figures  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
SCRIPT = ROOT / "scripts/readme_figures.py"


def copy_inputs(target):
    """A throwaway root holding only what the generator reads, and the README it writes into."""
    for rel in ("AGENTS.md", "README.md", "plugins/account-sync/README.md", "docs/product.md", "docs/plugin-scope.md", "site/index.html", "docs/tools.json", "docs/tool-facts.json", "docs/architecture.md", "registry/items",
                "design/icons/readme", "design/icons/apps"):
        source, dest = ROOT / rel, target / rel
        dest.parent.mkdir(parents=True, exist_ok=True)
        (shutil.copytree if source.is_dir() else shutil.copy)(source, dest)
    credits = json.loads((ROOT / "docs/tools.json").read_text(encoding="utf-8"))["credits"]
    notices = subprocess.run(["git", "-C", str(ROOT), "ls-files", "*NOTICE.md"], capture_output=True, text=True,
                             check=True).stdout.split()
    for rel in notices + [row["where"] for group in credits["groups"] for row in group["rows"]]:
        dest = target / rel
        dest.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy(ROOT / rel, dest)
    track(target)


def track(root):
    """Make `root` a Git checkout with every file tracked: the NOTICE.md files are read from Git's index (#798)."""
    subprocess.run(["git", "init", "-q", str(root)], check=True)
    subprocess.run(["git", "-C", str(root), "add", "-A"], check=True)


def check(root):
    return subprocess.run([sys.executable, "-B", str(SCRIPT), "--root", str(root), "--check"],
                          capture_output=True, text=True)


class Repository(unittest.TestCase):
    def test_the_committed_files_are_current(self):
        result = check(ROOT)
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)


class Drift(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp())
        copy_inputs(self.tmp)

    def tearDown(self):
        shutil.rmtree(self.tmp)

    def edit_json(self, rel, change):
        """Apply `change` to the JSON file at `rel` of the throwaway root."""
        path = self.tmp / rel
        data = json.loads(path.read_text(encoding="utf-8"))
        change(data)
        path.write_text(json.dumps(data), encoding="utf-8")

    def assert_fails(self, message):
        result = check(self.tmp)
        self.assertEqual(result.returncode, 1)
        self.assertIn(message, result.stdout + result.stderr)

    def test_a_tool_change_without_regeneration_fails(self):
        self.edit_json("docs/tools.json", lambda data: data["tools"][0].update(status="Coming soon"))
        self.assert_fails("README.md: differs")

    def test_a_registry_change_without_regeneration_fails(self):
        self.edit_json("registry/items/pen.json",
                       lambda data: data["items"].append(dict(data["items"][0], id="pen.extra", level=4)))
        self.assert_fails("README.md: differs")

    def test_a_notice_credit_missing_from_the_credits_fails(self):
        notice = self.tmp / "plugins/smart-pen/NOTICE.md"
        notice.write_text(notice.read_text(encoding="utf-8") + "\nAdapted from https://github.com/someone/new-plugin.\n",
                          encoding="utf-8")
        self.assert_fails("plugins/smart-pen/NOTICE.md: links someone/new-plugin")

    def test_a_credits_change_without_regeneration_fails(self):
        self.edit_json("docs/tools.json", lambda data: data["credits"]["groups"][0]["rows"][0].update(text="something else"))
        self.assert_fails("README.md: differs")

    def test_regeneration_makes_the_check_pass(self):
        (self.tmp / "README.md").write_text(
            (self.tmp / "README.md").read_text(encoding="utf-8").replace("Smart Pen", "Smart Pencil"), encoding="utf-8")
        self.assertEqual(check(self.tmp).returncode, 1)
        subprocess.run([sys.executable, "-B", str(SCRIPT), "--root", str(self.tmp)], check=True)
        self.assertEqual(check(self.tmp).returncode, 0)

    def test_a_broken_tool_with_a_stable_release_keeps_its_status_and_shows_a_warning(self):
        self.edit_json("registry/items/pen.json", lambda data: data["items"][1].update(
            off={"reason": "The pen menu does not open.", "review": "2099-01-01"}, issues=[901]))
        self.edit_json("docs/tools.json", lambda data: data["tools"][0].update(status="Stable"))
        with mock.patch.object(readme_figures, "release_tags", lambda root, prefix: [f"{prefix}-v1.0.0"] if prefix == "smart-pen" else []):
            readme = readme_figures.generate(self.tmp)["README.md"]
        self.assertIn("<b>Smart Pen</b><br>", readme)
        self.assertIn("Broken: The pen menu does not open.", readme)

    def test_a_broken_status_typed_by_hand_fails(self):
        self.edit_json("docs/tools.json", lambda data: data["tools"][0].update(status="Broken"))
        self.assert_fails("Broken comes from the firmware watch or a regression issue, never by hand")


class Pieces(unittest.TestCase):
    def test_levels_come_from_the_registry_and_the_official_api(self):
        tool = {"map": {"registry": ["a"], "supernote": "ts"}}
        self.assertEqual(readme_figures.row_levels(tool, {"a": {5, 2}}), [1, 2, 5])
        tool = {"map": {"registry": ["a"], "supernote": "java"}}
        self.assertEqual(readme_figures.row_levels(tool, {"a": {3}}), [3])

    def test_the_readme_bullets_available_features_then_a_coming_list(self):
        # #781, #816: two feature states, every feature a bullet, no mark on a feature, no legend or issue link.
        tool = {"name": "A", "section": "tools", "status": "Beta", "kind": "plugin", "link": "x",
                "features": [{"name": "Lookup", "text": "looks up."},
                             {"name": "Gestures", "text": "taps.", "status": "Coming soon", "issue": 270}]}
        data = {"sections": [{"id": "tools", "title": "Tools", "intro": ""}], "tools": [tool]}
        table = readme_figures.readme_block(data, ["Stable", "Beta", "Coming soon"])
        row = table[table.index("  <tr><td"):table.index("</table>")]
        self.assertIn('<td align="center"><br><b>A</b><br><a href="x">plugin</a><br><sub><sup>\U0001F7E1</sup></sub>&nbsp;Beta<br><br></td>', row)
        self.assertIn("<td><br><ul><li><b>Lookup</b>: looks up.</li></ul><sub>COMING</sub><ul><li><b>Gestures</b>: taps.</li></ul>"
                      "<br></td>", row)
        for gone in ("planned,", "issues/270", "Status:"):
            self.assertNotIn(gone, table)

    def test_a_coming_feature_whose_issue_is_closed_fails(self):
        # #781: the page lists a feature as coming only while its issue is open.
        tool = {"name": "A", "status": "Beta", "features": [{"name": "F", "status": "Coming soon", "issue": 680},
                                                           {"name": "G", "status": "Coming soon", "issue": 764}]}
        found = readme_figures.closed_issue_problems({"tools": [tool]}, {"featureIssues": {"680": "closed", "764": "open"}})
        self.assertEqual(len(found), 1)
        self.assertIn("A › F: issue 680 is closed", found[0])
        self.assertEqual(readme_figures.closed_issue_problems({"tools": [tool]}, {}), [])

    def test_every_plugin_in_docs_tools_json_is_a_target_plugin_of_docs_plugin_scope_md(self):
        # #816 (owner, 2026-12-10): both pages show only target tools. Source: the first column of
        # docs/plugin-scope.md › Plugin grouping, which readme_figures.target_plugins reads; no interim row.
        data = json.loads((ROOT / "docs/tools.json").read_text(encoding="utf-8"))
        self.assertEqual(len(readme_figures.target_plugins(ROOT)), 5)
        self.assertEqual(readme_figures.target_problems(ROOT, data), [])
        self.assertNotIn("interim", json.dumps(data["tools"]))
        retired = dict(data["tools"][0], name="Image Editing", tabletName=None)
        found = readme_figures.target_problems(ROOT, dict(data, tools=data["tools"] + [retired]))
        self.assertEqual(len(found), 2, found)  # not a target plugin, and also a `merging` plugin
        self.assertIn("Image Editing: not a target plugin", found[0])
        lasso = next(t for t in data["tools"] if t["name"] == "Lasso Actions")
        found = readme_figures.target_problems(ROOT, dict(data, tools=[t for t in data["tools"] if t is not lasso]))
        self.assertTrue(any("Lasso Actions of docs/plugin-scope.md has no row" in p for p in found), found)

    def test_a_merging_plugin_is_removed_when_its_merge_issue_closes(self):
        data = {"tools": [], "merging": [{"name": "P", "into": "A", "issue": 717, "network": []}]}
        found = readme_figures.closed_issue_problems(data, {"featureIssues": {"717": "closed"}})
        self.assertEqual(found, ["docs/tools.json: merging P: issue 717 is closed, so the merge landed; remove it (#816)"])
        self.assertEqual(readme_figures.closed_issue_problems(data, {"featureIssues": {"717": "open"}}), [])
        tools = json.loads((ROOT / "docs/tools.json").read_text(encoding="utf-8"))
        bad = dict(tools, merging=[{"name": "P", "into": "Nobody", "issue": 717, "network": []}])
        self.assertTrue([p for p in readme_figures.target_problems(ROOT, bad) if "merging P" in p])

    def test_a_feature_status_and_its_issue_must_agree(self):
        def problems(feature):
            tool = {"name": "A", "status": "Beta", "icon": "", "features": [feature]}
            return [p for p in readme_figures.data_problems(Path(tempfile.gettempdir()), {"tools": [tool]}) if "›" in p]
        self.assertEqual(problems({"name": "F", "status": "Coming soon", "issue": 1}), [])
        self.assertEqual(problems({"name": "F"}), [])
        self.assertIn("names its open issue", problems({"name": "F", "status": "Coming soon"})[0])
        self.assertIn("names no open issue", problems({"name": "F", "issue": 1})[0])
        self.assertIn("`planned` is gone", problems({"name": "F", "status": "Coming soon", "issue": 1, "planned": True})[0])
        self.assertIn("`hidden` is gone", problems({"name": "F", "hidden": True})[0])

    def test_a_former_display_name_on_a_public_page_fails(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            (root / "docs").mkdir()
            (root / "docs/product.md").write_text(
                "## Display names\n\n`a` is Lasso Actions (formerly Word Lookup), `b` Import & Export "
                "(formerly Device Transfer, then Device Link, [#1](x)).\n\n## Next\n\nformerly Kept Name\n",
                encoding="utf-8")
            self.assertEqual(readme_figures.old_names((root / "docs/product.md").read_text(encoding="utf-8")),
                             ["Device Link", "Device Transfer", "Word Lookup"])
            found = readme_figures.old_name_problems(root, {"README.md": "the Lookup module, Device Link plugin",
                                                            "site/index.html": "Kept Name"})
            self.assertEqual(len(found), 1)
            self.assertIn("«Device Link»", found[0])

    def test_the_repository_pages_show_no_former_name(self):
        pages = {rel: (ROOT / rel).read_text(encoding="utf-8") for rel in readme_figures.PUBLIC_PAGES}
        self.assertEqual(readme_figures.old_name_problems(ROOT, pages), [])

    def test_each_status_has_its_dot(self):
        data = {"sections": [{"id": "tools", "title": "Tools", "intro": ""}],
                "tools": [{"name": n, "section": "tools", "status": status, "kind": "plugin", "link": "x",
                           "features": [{"name": "F", "text": "f."}]}
                          for n, status in (("S", "Stable"), ("B", "Beta"), ("C", "Coming soon"))]}
        rows = [line for line in readme_figures.readme_block(data, ["Stable", "Beta", "Coming soon"]).splitlines()
                if line.startswith("  <tr><td")]
        self.assertEqual([readme_figures.row_cells(row)[0].split("</a>")[1] for row in rows],
                         ["<br><sub><sup>\U0001F7E2</sup></sub>&nbsp;Stable<br><br>", "<br><sub><sup>\U0001F7E1</sup></sub>&nbsp;Beta<br><br>",
                          "<br><sub><sup>\u26aa</sup></sub>&nbsp;Coming soon<br><br>"])

    def test_a_released_tool_shows_its_version_and_links_its_status_to_the_download(self):
        # #816: the page's version and download, from the same docs/releases.json; the kind reads as the page's.
        data = {"sections": [{"id": "tools", "title": "Tools", "intro": ""}],
                "tools": [{"name": "A", "section": "tools", "status": "Beta", "kind": "app", "features": [],
                           "link": "https://github.com/martonpaulo/ink-tools/releases?q=a&expanded=true"}]}
        releases = {"a": {"tag": "a-v0.2.0-beta.3", "version": "0.2.0-beta.3", "file": "A.apk", "stable": False}}
        values = ["Stable", "Beta", "Coming soon"]
        table = readme_figures.readme_block(data, values, releases=releases)
        base = "https://github.com/martonpaulo/ink-tools/releases"
        # Each item on its own line, with no «·» between them (owner, 2026-12-10, #816).
        self.assertIn(f'>tablet app</a><br><a href="{base}/tag/a-v0.2.0-beta.3">v0.2.0</a><br><sub><sup>\U0001F7E1</sup></sub>&nbsp;'
                      f'<a href="{base}/download/a-v0.2.0-beta.3/A.apk">Beta</a><br><br></td>', table)
        self.assertEqual(readme_figures.bad_cells(table, values), (True, []) if "<img" in table else (False, []))

    def test_both_pages_read_one_view_of_each_tool(self):
        # #816: one record gives the fields both pages show, in their order, and one status table their colours.
        tool = {"name": "A", "section": "tools", "status": "Beta", "kind": "app", "icon": "i.png",
                "link": "https://github.com/martonpaulo/ink-tools/releases?q=a&expanded=true",
                "features": [{"name": "F", "text": "f."}, {"name": "G", "text": "g.", "status": "Coming soon", "issue": 1}]}
        releases = {"a": {"tag": "a-v0.2.0-beta.3", "version": "0.2.0-beta.3", "file": "A.apk", "stable": False}}
        view = readme_figures.tool_view(tool, releases)
        base = "https://github.com/martonpaulo/ink-tools/releases"
        self.assertEqual((view.icon, view.name, view.kind, view.version, view.download, view.status),
                         ("i.png", "A", "tablet app", "v0.2.0", f"{base}/download/a-v0.2.0-beta.3/A.apk", "Beta"))
        self.assertEqual(view.version_url, f"{base}/tag/a-v0.2.0-beta.3")
        self.assertEqual(([f["name"] for f in view.features], [f["name"] for f in view.coming]), (["F"], ["G"]))
        self.assertEqual({s: tuple(v) for s, v in readme_figures.STATUSES.items()},
                         {"Stable": ("\U0001F7E2", "Download", "stable"), "Beta": ("\U0001F7E1", "Download Beta", "beta"),
                          "Coming soon": ("\u26aa", None, None)})
        unreleased = readme_figures.tool_view(dict(tool, status="Coming soon", link="plugins/a/"), releases)
        self.assertEqual((unreleased.version, unreleased.download), (None, None))
        with self.assertRaises(SystemExit):
            readme_figures.tool_view(dict(tool, kind="phone app"), releases)

    def test_a_feature_newer_than_the_offered_download_is_coming(self):
        # #979: Send & Insert offered 0.1.0 and listed Send Note, which came in 0.2.0-beta.2, as available.
        tool = {"name": "A", "section": "tools", "status": "Stable", "kind": "plugin", "icon": "i.png",
                "link": "https://github.com/martonpaulo/ink-tools/releases?q=a&expanded=true",
                "features": [{"name": "F", "text": "f."}, {"name": "G", "text": "g.", "since": "0.2.0-beta.2"}]}
        names = lambda view: ([f["name"] for f in view.features], [f["name"] for f in view.coming])
        for version, shown in [("0.1.0", (["F"], ["G"])), ("0.2.0-beta.1", (["F"], ["G"])),
                               ("0.2.0-beta.2", (["F", "G"], [])), ("0.2.0", (["F", "G"], []))]:
            releases = {"a": {"tag": f"a-v{version}", "version": version, "file": "A.snplg", "stable": True}}
            self.assertEqual(names(readme_figures.tool_view(tool, releases)), shown, version)
        self.assertLess(readme_figures.version_key("0.2.0-dev.9"), readme_figures.version_key("0.2.0-beta.1"))
        problems = lambda feature: [p for p in readme_figures.data_problems(
            Path(tempfile.gettempdir()), {"tools": [dict(tool, features=[feature])]}) if "`since`" in p]
        self.assertEqual(problems({"name": "G", "since": "0.2.0-beta.2"}), [])
        self.assertTrue(problems({"name": "G", "since": "soon"}))
        self.assertTrue(problems({"name": "G", "since": "0.2.0", "status": "Coming soon", "issue": 1}))

    def test_a_cell_of_several_values_is_a_bullet_list(self):
        # Owner, 2026-12-10, #816: every table cell that lists several values shows bullets, not bare lines.
        self.assertEqual(readme_figures.cell(["a"]), "a")
        self.assertEqual(readme_figures.cell(["a", "b"]), "<ul><li>a</li><li>b</li></ul>")
        tool = {"name": "A", "status": "Beta", "kind": "plugin", "section": "tools", "link": "x", "features": [],
                "map": {"sources": [{"outside": ["LocalSend app", "Wikipedia"], "via": "LocalSend"},
                                    {"outside": ["Todoist"]}],
                        "logic": [], "supernote": "ts", "tablet": ["the page"], "registry": []}}
        row = next(line for line in readme_figures.map_block({"tools": [tool]}, {}).splitlines()
                   if line.startswith("| A |"))
        self.assertIn("| <ul><li>LocalSend app</li><li>Wikipedia</li><li>Todoist</li></ul> |", row)
        self.assertIn("| the page |", row)

    def test_the_gate_fails_on_values_on_bare_lines(self):
        table = "| Tool | Source |\n| :--- | :--- |\n| A | {} |\n"
        self.assertEqual(readme_figures.bare_line_cells(table.format("<ul><li>a</li><li>b</li></ul>")), [])
        self.assertEqual(readme_figures.bare_line_cells(table.format("a<br>b")), [(3, "a<br>b")])
        # A Tools Name cell puts its fields on their own lines (#816), and a feature cell pads its lists.
        name = ('<tr><td align="center"><br><b>A</b><br><a href="x">plugin</a><br><sub><sup>\U0001F7E1</sup></sub>&nbsp;Beta<br><br></td>'
                "<td><br><ul><li>f</li></ul><br></td></tr>")
        self.assertEqual(readme_figures.bare_line_cells(name), [])
        self.assertEqual(readme_figures.bare_line_cells((ROOT / "README.md").read_text(encoding="utf-8")), [])

    def test_an_unknown_status_stops_the_generation(self):
        data = {"sections": [{"id": "tools", "title": "Tools", "intro": ""}],
                "tools": [{"name": "A", "section": "tools", "status": "Shipped", "kind": "plugin", "link": "x", "features": []}]}
        with self.assertRaises(SystemExit):
            readme_figures.readme_block(data, ["Stable", "Beta", "Coming soon"])

    def test_the_level_table_is_read_with_its_public_columns(self):
        levels, rule = readme_figures.load_levels(ROOT)
        self.assertEqual([lv["Level"] for lv in levels], ["1", "2", "3", "4", "5"])
        self.assertTrue(all(lv["Public name"] and lv["Tested by"] for lv in levels))
        self.assertTrue(rule.startswith("Use the highest level") and "#" not in rule)

    def test_the_level_table_has_a_keycap_name_and_count_per_level(self):
        levels, rule = readme_figures.load_levels(ROOT)
        block = readme_figures.levels_block(levels, rule, {1: 0, 2: 4, 3: 0, 4: 1, 5: 9})
        rows = [line for line in block.splitlines() if line.startswith("| ") and line[2].isdigit()]
        self.assertEqual(len(rows), 5)
        self.assertTrue(rows[0].startswith("| 1\ufe0f\u20e3 Official plugin API |") and rows[0].endswith("| none needed |"))
        self.assertTrue(rows[4].endswith("| 9 |") and "**silently**" in rows[4])
        self.assertLess(block.index(rule), block.index("| Level |"))
        self.assertIn("Level 1 is the highest and the most stable", block.split("| 5\ufe0f\u20e3")[1])
        self.assertNotIn("<img", block)
        self.assertFalse(set(block) & set("🟩🟦🟨🟪🟥"))

    def test_the_tool_map_draws_each_part_once_top_to_bottom(self):
        data = {"tools": [
            {"name": "Pen", "kind": "plugin", "status": "Beta",
             "map": {"sources": [], "logic": ["shapes"], "supernote": "ts", "tablet": ["the page"], "registry": ["pen"]}},
            {"name": "Sync", "kind": "plugin", "status": "Beta",
             "map": {"sources": [{"outside": ["Todoist"], "via": "TaskProvider"},
                                 {"outside": ["Chat app"], "via": "Digest source", "planned": True}],
                     "logic": ["compare"], "supernote": "ts", "tablet": ["To-Do", "Calendar"], "registry": []}},
            {"name": "Editor", "kind": "browser extension", "status": "Coming soon",
             "map": {"sources": [{"outside": ["files", "on the Mac"]}], "logic": ["read"], "supernote": "swift",
                     "tablet": ["notes"], "registry": []}},
            {"name": "Control", "kind": "CLI", "status": "Stable",
             "map": {"sources": [], "logic": ["inkctl"], "supernote": "python", "tablet": ["screens"], "registry": ["c"]}},
            {"name": "Probe", "kind": "plugin", "status": "Beta"}]}
        block = readme_figures.map_block(data, {"pen": {5}, "c": {2, 3}})
        mermaid = block.split("```mermaid\n")[1].split("```")[0]
        self.assertTrue(mermaid.startswith("flowchart TB\n  accTitle: ") and "\n  accDescr: " in mermaid)
        # One node per adapter and one registry and tablet, however many tools use them.
        self.assertEqual(mermaid.count('a_ts["'), 1)
        self.assertEqual(mermaid.count('registry["'), 1)
        self.assertEqual(mermaid.count("--> tablet"), 1)
        self.assertNotIn("a_java", mermaid)
        self.assertNotIn("g_apps", mermaid)
        # A group with one runtime has one edge to its adapter; a mixed group one per tool.
        self.assertIn("g_plugins --> a_ts", mermaid)
        self.assertIn("t_editor --> a_swift", mermaid)
        self.assertIn("t_control --> a_python", mermaid)
        self.assertNotIn("t_pen --> a_ts", mermaid)
        # An outside group reaches its tool through its service adapter, or straight when it has none.
        self.assertIn("o_todoist --> s_taskprovider", mermaid)
        self.assertIn("s_taskprovider --> t_sync", mermaid)
        self.assertIn("o_chat_app -.-> s_digest_source", mermaid)
        self.assertIn("o_files -.-> t_editor", mermaid)
        self.assertIn('o_files["files<br/>on the Mac"]', mermaid)
        self.assertIn("class o_chat_app,s_digest_source,t_editor,o_files planned", mermaid)
        # No levels in the map; they stay in the table, as keycaps separated by spaces.
        self.assertNotIn("level", mermaid.split("accDescr")[1].split("\n", 1)[1].lower())
        self.assertNotIn("\u20e3", mermaid)
        self.assertNotIn("probe", mermaid.lower().split("accdescr")[1].split("\n", 1)[1])
        self.assertIn("| Pen | nothing from outside | sn-adapter | the page | 1\ufe0f\u20e3 5\ufe0f\u20e3 |", block)
        self.assertIn("| Sync | <ul><li>Todoist</li><li>Chat app (planned)</li></ul> | <ul><li>TaskProvider</li>"
                      "<li>Digest source (planned)</li><li>sn-adapter</li></ul> | <ul><li>To-Do</li><li>Calendar</li></ul> "
                      "| 1\ufe0f\u20e3 |", block)

    def test_a_row_without_an_icon_file_fails(self):
        data = {"tools": [{"name": "A", "icon": "design/icons/readme/none.png"}, {"name": "B"},
                          {"name": "C", "icon": "design/icons/readme/smart-pen.png"}]}
        problems = readme_figures.data_problems(ROOT, data)
        self.assertEqual(len(problems), 2)
        self.assertTrue(problems[0].startswith("docs/tools.json: A: no icon file") and "B: no icon" in problems[1])

    def test_a_list_joined_with_a_dot_fails(self):
        data = {"tools": [{"name": "A", "icon": "design/icons/readme/smart-pen.png",
                           "map": {"sources": [{"outside": ["Todoist \u00b7 Google"]}], "logic": [], "tablet": ["a"]}}]}
        problems = readme_figures.data_problems(ROOT, data)
        self.assertEqual(len(problems), 1)
        self.assertIn("give each item its own line", problems[0])

    def test_every_repository_row_has_an_icon(self):
        data = json.loads((ROOT / "docs/tools.json").read_text(encoding="utf-8"))
        self.assertEqual(readme_figures.data_problems(ROOT, data), [])

    def test_the_credits_are_one_list_with_one_line_per_repository(self):
        credits = {"intro": "Thanks.", "closing": "Licences are in NOTICE.md.", "notCredited": [], "groups": [
            {"title": "Code we use", "rows": [
                {"project": "lib", "url": "https://github.com/a/lib", "author": "A", "text": "the reader",
                 "where": "x/NOTICE.md", "version": "v1.0"}]},
            {"title": "Ideas we follow", "rows": [
                {"project": "idea", "url": "https://github.com/b/idea", "author": "B", "text": "one plugin",
                 "where": "docs/y.md"},
                {"project": "lib", "url": "https://github.com/a/lib", "author": "A", "text": "a set of games",
                 "where": "docs/y.md"}]}]}
        block = readme_figures.credits_block(credits)
        self.assertTrue(block.startswith(readme_figures.CREDITS_START) and block.endswith(readme_figures.CREDITS_END))
        lines = block.splitlines()
        items = [line for line in lines if line.startswith("- ")]
        self.assertEqual(items, ["- [a/lib](https://github.com/a/lib): the reader and a set of games.",
                                 "- [b/idea](https://github.com/b/idea): one plugin."])  # owner, #429
        self.assertIn("Licences are in NOTICE.md.", lines)
        self.assertFalse([line for line in lines if "|" in line or line.startswith("###")])

    def test_a_broken_watch_result_turns_a_tool_broken_and_back(self):
        tools = [{"name": "Pen", "status": "Stable", "map": {"registry": ["smart-pen"]}},
                 {"name": "Lab", "status": "Coming soon", "map": {"registry": ["smart-pen"]}}]
        off = [({"smart-pen"}, {"reason": "The pen menu does not open.", "review": "2026-12-01"}, [901], "pen.menu")]
        self.assertEqual(readme_figures.broken_tools(tools, {}, off), {"Pen": ("The pen menu does not open.", 901)})
        self.assertEqual(readme_figures.broken_tools(tools, {}, []), {})  # the switch back on: not broken again

    def test_an_open_regression_issue_turns_its_tool_broken(self):
        tools = [{"name": "Pen", "status": "Beta"}, {"name": "Help", "status": "Coming soon"}]
        facts = {"regressions": [{"number": 7, "title": "Pen draws nothing", "tool": "Pen"},
                                 {"number": 8, "title": "Help fails", "tool": "Help"}]}
        self.assertEqual(readme_figures.broken_tools(tools, facts, []), {"Pen": ("Pen draws nothing", 7)})

    def test_an_off_item_with_no_issue_stops_the_generation(self):
        tools = [{"name": "Pen", "status": "Stable", "map": {"registry": ["smart-pen"]}}]
        with self.assertRaises(SystemExit):
            readme_figures.broken_tools(tools, {}, [({"smart-pen"}, {"reason": "x", "review": "2026-12-01"}, [], "pen.a")])

    def test_a_broken_tool_shows_the_broken_reason_and_issue(self):
        data = {"sections": [{"id": "tools", "title": "Tools", "intro": ""}],
                "tools": [{"name": "Pen", "section": "tools", "status": "Stable", "kind": "plugin", "link": "x",
                           "features": []}]}
        block = readme_figures.readme_block(data, ["Stable", "Beta", "Coming soon"], {"Pen": ("It fails", 9)})
        self.assertIn("<b>Pen</b><br>", block)
        self.assertIn('Broken: It fails (<a href="https://github.com/martonpaulo/ink-tools/issues/9">#9</a>)', block)

    def test_a_status_behind_its_releases_fails(self):
        tools = [{"name": "Pen", "status": "Beta", "link": "https://x/releases?q=pen&expanded=true"},
                 {"name": "Edit", "status": "Coming soon", "link": "https://x/releases?q=edit"},
                 {"name": "Lab", "status": "Coming soon", "link": "https://x/releases?q=lab"},
                 {"name": "Help", "status": "Beta", "link": "https://x/releases?q=help"}]
        tags = {"pen": ["pen-v0.1.0-beta.8", "pen-v0.1.0"], "edit": ["edit-v0.1.0-beta.3"], "lab": [],
                "help": ["help-v0.1.0-beta.2"]}
        problems = readme_figures.status_problems(tools, tags.get)
        self.assertEqual(len(problems), 2)
        self.assertIn("Pen: status Beta trails its releases (pen-v...); set Stable", problems[0])
        self.assertIn("Edit: status Coming soon trails", problems[1])

    def test_a_retired_tag_is_no_release(self):
        # #963: retired/<name> marks the last commit of a removed feature.
        root = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, root)
        git = ["git", "-C", str(root), "-c", "user.name=Fixture", "-c", "user.email=fixture@example.com",
               "-c", "commit.gpgSign=false", "-c", "tag.gpgSign=false"]
        subprocess.run([*git, "init", "-q"], check=True)
        subprocess.run([*git, "commit", "-q", "--allow-empty", "-m", "first"], check=True)
        for tag in ("retired/pen", "retired/pen-v0.1.0", "pen-v0.1.0-beta.1"):
            subprocess.run([*git, "tag", tag], check=True)
        self.assertEqual(readme_figures.release_tags(root, "pen"), ["pen-v0.1.0-beta.1"])

    def test_a_renamed_tool_keeps_its_earlier_releases_until_its_first_new_one(self):
        # Ink Pages was released as note-editor-v... before its rename (#931).
        tool = {"name": "Pages", "kind": "browser extension", "status": "Beta", "features": [], "releasedAs": "note-editor",
                "link": "https://x/releases?q=ink-pages&expanded=true"}
        row = lambda tag: {"ink-pages": {"tag": tag, "version": "0.1.0-beta.2", "file": "a.zip", "stable": False}}
        url = lambda releases: readme_figures.tool_view(tool, releases).kind_url
        self.assertEqual(url(row("note-editor-v0.1.0-beta.2")), "https://x/releases?q=note-editor&expanded=true")
        self.assertEqual(url(row("ink-pages-v0.1.0-beta.3")), tool["link"])
        self.assertEqual(url({}), tool["link"])
        behind = [{**tool, "status": "Coming soon"}]
        old, new = {"note-editor": ["note-editor-v0.1.0-beta.2"]}, {"ink-pages": ["ink-pages-v0.1.0"]}
        self.assertIn("set Beta", readme_figures.status_problems(behind, lambda p: old.get(p, []))[0])
        self.assertIn("set Stable", readme_figures.status_problems(behind, lambda p: {**old, **new}.get(p, []))[0])

    def test_the_credits_sit_after_before_you_install_and_before_the_license(self):
        start = readme_figures.CREDITS_START
        self.assertEqual(readme_figures.credits_place_problems(f"## Before you install\n{start}\n## License\n"), [])
        self.assertEqual(len(readme_figures.credits_place_problems(f"{start}\n## Before you install\n## License\n")), 1)

    def test_notice_links_are_credited_left_out_or_our_own(self):
        root = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, root)
        (root / "a").mkdir()
        (root / "a/NOTICE.md").write_text(
            "[x](https://github.com/A/Lib/tree/v1) <https://github.com/c/data> https://github.com/martonpaulo/ink-tools "
            "https://github.com/d/new.git", encoding="utf-8")
        (root / "a/doc.md").write_text("x", encoding="utf-8")
        # An installed package's notice is no file of ours: only the tracked ones are read (#798).
        (root / "node_modules/pkg").mkdir(parents=True)
        (root / "node_modules/pkg/NOTICE.md").write_text("https://github.com/f/installed", encoding="utf-8")
        (root / ".gitignore").write_text("node_modules/\n", encoding="utf-8")
        track(root)
        credits = {"groups": [{"rows": [{"project": "Lib", "url": "https://github.com/a/lib", "where": "a/doc.md"},
                                        {"project": "Gone", "url": "https://github.com/e/gone", "where": "a/none.md"}]}],
                   "notCredited": ["https://github.com/c/data"]}
        problems = readme_figures.credit_problems(root, credits)
        self.assertEqual(len(problems), 2, problems)
        self.assertIn("Gone: no file a/none.md", problems[0])
        self.assertTrue(problems[1].startswith("a/NOTICE.md: links d/new,"))

    def test_a_missing_marker_stops_the_generation(self):
        with self.assertRaises(SystemExit):
            readme_figures.with_block("no markers", "x", readme_figures.MAP_START, readme_figures.MAP_END)



# README Status (#268), merged from test_readme_status.py (#798).
STATUS_AGENTS = "# Rules\n\n- README Status values: `🟢 Working`, `🟡 Beta`.\n  More text.\n"
STATUS_TABLE = "| Tool | Status |\n| :--- | :--- |\n| A | {} |\n\nAfter.\n"


class Vocabulary(unittest.TestCase):
    def test_reads_the_values_line(self):
        self.assertEqual(readme_figures.allowed(STATUS_AGENTS), ["🟢 Working", "🟡 Beta"])

    def test_a_missing_values_line_is_none(self):
        self.assertIsNone(readme_figures.allowed("# Rules\n"))

    def test_a_vocabulary_cell_passes(self):
        self.assertEqual(readme_figures.bad_cells(STATUS_TABLE.format("🟡 Beta"), ["🟡 Beta"]), (True, []))

    def test_no_break_spaces_pass(self):
        self.assertEqual(readme_figures.bad_cells(STATUS_TABLE.format("🔵&nbsp;In&nbsp;progress"), ["🔵 In progress"]), (True, []))

    def test_an_html_table_is_read(self):
        html = '<table>\n  <tr><th width="170">Tool</th><th width="120">Status</th></tr>\n  <tr><td><b>A</b></td><td>{}</td></tr>\n</table>\n'
        self.assertEqual(readme_figures.bad_cells(html.format("🟡&nbsp;Beta"), ["🟡 Beta"]), (True, []))
        self.assertEqual(readme_figures.bad_cells(html.format("Beta 1"), ["🟡 Beta"]), (True, [(3, "Beta 1")]))

    def test_a_status_wrapped_in_its_release_link_passes(self):
        html = '<table>\n  <tr><th>Tool</th><th>Status</th></tr>\n  <tr><td>A</td><td>{}</td></tr>\n</table>\n'
        link = '<a href="https://example.com/releases?q=a&amp;expanded=true">🟡&nbsp;Beta</a>'
        self.assertEqual(readme_figures.bad_cells(html.format(link), ["🟡 Beta"]), (True, []))
        self.assertEqual(readme_figures.bad_cells(STATUS_TABLE.format("[🟡 Beta](https://example.com)"), ["🟡 Beta"]), (True, []))
        self.assertEqual(readme_figures.bad_cells(html.format(link.replace("Beta", "Gamma")), ["🟡 Beta"])[1][0][0], 3)

    def test_the_emoji_before_a_linked_word_passes(self):
        html = '<table>\n  <tr><th>Tool</th><th>Status</th></tr>\n  <tr><td>A</td><td>{}</td></tr>\n</table>\n'
        link = '🟡&nbsp;<a href="https://example.com/releases?q=a&amp;expanded=true">Beta</a>'
        self.assertEqual(readme_figures.bad_cells(html.format(link), ["🟡 Beta"]), (True, []))
        self.assertEqual(readme_figures.bad_cells(html.format(link.replace("Beta<", "Gamma<")), ["🟡 Beta"])[1][0][0], 3)

    def test_other_text_after_the_status_fails(self):
        html = '<table>\n  <tr><th>Tool</th><th>Status</th></tr>\n  <tr><td>A</td><td>{}</td></tr>\n</table>\n'
        for cell in ('🟡 Beta<br>Not yet on the tablet', '🟡 Beta<br><a href="https://example.com">Docs</a>', '🟡 Beta <a href="https://example.com">Download</a>'):
            self.assertEqual(readme_figures.bad_cells(html.format(cell), ["🟡 Beta"]), (True, [(3, cell)]))

    def test_a_progress_note_fails(self):
        cell = "Beta 1, not yet on the tablet ([#144](https://example.com/144))"
        self.assertEqual(readme_figures.bad_cells(STATUS_TABLE.format(cell), ["🟡 Beta"]), (True, [(3, cell)]))

    def test_the_word_without_its_emoji_fails(self):
        self.assertEqual(readme_figures.bad_cells(STATUS_TABLE.format("Beta"), ["🟡 Beta"]), (True, [(3, "Beta")]))

    def test_only_the_table_with_a_status_column_is_checked(self):
        html = (
            '<table>\n  <tr><th>Name</th><th>Status</th></tr>\n  <tr><td>A</td><td>🟡&nbsp;Beta</td></tr>\n</table>\n'
            '<table>\n  <tr><th>Name</th><th>What it does</th></tr>\n  <tr><td>B</td><td>CLI</td></tr>\n</table>\n'
        )
        self.assertEqual(readme_figures.bad_cells(html, ["🟡 Beta"]), (True, []))

    def test_a_name_and_what_it_does_table_is_ignored(self):
        # The Developer tools table has no Type or Status column (owner, 2026-11-25).
        html = '<table>\n  <tr><th>Name</th><th>What it does</th></tr>\n  <tr><td><b>A</b> (app)</td><td>x</td></tr>\n</table>\n'
        self.assertEqual(readme_figures.bad_cells(html, ["🟡 Beta"]), (False, []))

    def test_a_name_cell_holds_only_icon_name_kind_and_dotted_status(self):
        # #816: the dot says the status beside its word; nothing else, except the Broken warning (#436).
        row = ('<td align="center"><br><p align="center"><img src="i.png"></p><b>A</b><br><a href="r">plugin</a>{}'
               '<br><br></td><td><br><ul><li><b>F</b>: x.</li></ul><br></td>')
        html = '<table>\n  <tr><th>Name</th><th>What it does</th></tr>\n  <tr>' + row + '</tr>\n</table>\n'
        values = ["Stable", "Beta", "Coming soon"]
        broken = '<br><sub>Broken: It fails (<a href="u">#9</a>)</sub>'
        version = '<br><a href="v">v0.1.0</a>'
        for good in ("<br><sub><sup>\U0001F7E2</sup></sub>&nbsp;Stable", version + '<br><sub><sup>\U0001F7E2</sup></sub>&nbsp;<a href="d">Stable</a>', "<br><sub><sup>\u26aa</sup></sub>&nbsp;Coming soon",
                     version + '<br><sub><sup>\U0001F7E1</sup></sub>&nbsp;<a href="d">Beta</a>' + broken):
            self.assertEqual(readme_figures.bad_cells(html.format(good), values), (True, []), good)
        for cell, message in (("", "no status after the kind"), ("<br><sub><sup>\U0001F7E1</sup></sub>&nbsp;Working", "Working"),
                              (' · <a href="v">v0.1.0</a><br><sub><sup>\U0001F7E1</sup></sub>&nbsp;Beta', "beyond icon, name, kind"),
                              ("<br>Beta", "without its dot"), ("<br>\U0001F7E1 Beta", "Beta"),  # the dot is small only inside <sub><sup> ('<br><sub><sup>\U0001F7E2</sup></sub>&nbsp;<a href="d">Beta</a>', "without its dot"),
                              ("<br><sub><sup>\U0001F7E1</sup></sub>&nbsp;Beta<br><sub>A note.</sub>", "beyond icon, name, kind"),
                              ("<br><sub><sup>\U0001F7E1</sup></sub>&nbsp;Beta<br><br>More" + broken, "beyond icon, name, kind")):
            found = readme_figures.bad_cells(html.format(cell), values)[1]
            self.assertEqual(len(found), 1, cell)
            self.assertIn(message, found[0][1], cell)
        dotted = html.format("<br><sub><sup>\U0001F7E1</sup></sub>&nbsp;Beta").replace("<b>F</b>", "\U0001F7E2 <b>F</b>")
        self.assertIn("colour mark", readme_figures.bad_cells(dotted, values)[1][0][1])

    def test_a_table_without_status_is_ignored(self):
        self.assertEqual(readme_figures.bad_cells("| A | B |\n| :--- | :--- |\n| x | y |\n", ["🟡 Beta"]), (False, []))

    def test_this_repository_passes(self):
        root = Path(__file__).resolve().parent.parent
        values = readme_figures.allowed((root / "AGENTS.md").read_text(encoding="utf-8"))
        self.assertEqual(readme_figures.bad_cells((root / "README.md").read_text(encoding="utf-8"), values), (True, []))

    def test_account_sync_readme_status_follows_the_tool_list(self):
        # #490: the plugin README opened with «scaffolded» while docs/tools.json said Beta.
        root = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, root)
        (root / "docs").mkdir()
        (root / "plugins/account-sync").mkdir(parents=True)
        (root / "docs/tools.json").write_text('{"tools": [{"name": "Account Sync", "status": "Beta"}]}', encoding="utf-8")
        (root / "plugins/account-sync/README.md").write_text("**Status: Beta.** A shell.\n", encoding="utf-8")
        self.assertEqual(readme_figures.plugin_status_problems(root), [])
        (root / "plugins/account-sync/README.md").write_text("**Status: scaffolded.**\n", encoding="utf-8")
        self.assertEqual(len(readme_figures.plugin_status_problems(root)), 1)



if __name__ == "__main__":
    unittest.main()
