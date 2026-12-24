"""Tests of scripts/registry.py over small registries in a temporary folder (#294)."""
import contextlib
import copy
import io
import json
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

# The scripts folder first: the root's registry/ folder would otherwise import as a namespace package.
sys.path.insert(0, str(Path(__file__).resolve().parent))
import edit_requests  # noqa: E402
import registry  # noqa: E402
import registry_readers  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
FINGERPRINT = "ab" * 32

ITEM = {
    "id": "calendar.provider", "title": "The Calendar provider", "level": 2, "impact": "user",
    "owner": "sn-adapter", "readers": ["sn-adapter"], "reason": "no official calendar API",
    "evidence": {"source": "a vendor class, observed device behaviour", "date": "2026-11-17"}, "upgradePath": "an official API",
    "lastVerified": "unverified", "publicApiRequest": "not asked", "probe": {"name": "probeCapability"},
    "active": "internals/calendar.ts", "values": {"action": "an.action"},
    "descriptor": {"authority": "a.provider", "tables": {}, "rules": {}},
}
META = {"version": "2026.11.25", "descriptor": {"schema": 1, "version": "2026.11.17", "device": {}},
        "ceilings": {"2": 1, "3": 0, "4": 0, "5": 0}}


def provider(area):
    item = copy.deepcopy(ITEM)
    item["id"] = area + ".provider"
    return item


class RegistryTest(unittest.TestCase):
    def setUp(self):
        self.root = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, self.root)
        (self.root / "registry/items").mkdir(parents=True)
        shutil.copy(ROOT / registry.SCHEMA, self.root / registry.SCHEMA)
        self.meta = copy.deepcopy(META)
        self.meta["ceilings"]["2"] = 3
        self.areas = {area: [provider(area)] for area in registry.DESCRIPTOR_AREAS}
        inkctl = self.root / "cli/inkctl/src/inkctl"
        inkctl.parent.mkdir(parents=True)
        inkctl.write_text("before\n%s\nold\n%s\nafter\n" % (registry_readers.BLOCK_START, registry_readers.BLOCK_END))

    def save(self):
        (self.root / registry.META).write_text(json.dumps(self.meta))
        for area, items in self.areas.items():
            (self.root / registry.ITEMS / (area + ".json")).write_text(json.dumps({"area": area, "items": items}))

    def run_main(self, *args):
        self.save()
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            code = registry.main(["--root", str(self.root), *args])
        return code, out.getvalue()

    def problems(self):
        self.save()
        with self.assertRaises(registry.Invalid) as caught:
            registry.load(self.root)
        return " | ".join(caught.exception.problems)

    def test_the_repository_registry_is_valid_and_current(self):
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            code = registry.main(["--root", str(ROOT)])
        self.assertEqual(code, 0, out.getvalue())

    def test_the_app_builds_take_the_tablet_api_level_from_the_registry(self):
        # #295: the Android apps' min and target API come from system.android, never a literal.
        items = json.loads((ROOT / "registry/items/system.json").read_text(encoding="utf-8"))["items"]
        level = next(item for item in items if item["id"] == "system.android")["values"]["apiLevel"]
        script = ("const b = require('./apps/handwriting-language/scripts/build.cjs');"
                  "process.stdout.write(b.manifestText({versionCode: 1, versionName: 'x'}, false));")
        manifest = subprocess.run(["node", "-e", script], cwd=ROOT, capture_output=True, text=True, check=True).stdout
        self.assertIn('android:minSdkVersion="%d" android:targetSdkVersion="%d"' % (level, level), manifest)
        for app in ("handwriting-language", "ink-tools-helper"):
            source = (ROOT / "apps" / app / "scripts/build.cjs").read_text(encoding="utf-8")
            self.assertIn("'system.android'", source, app)
            self.assertNotRegex(source, r"const (MIN|TARGET)_API = '\d+'", app)

    def test_write_then_check_passes_and_a_hand_edit_fails(self):
        code, out = self.run_main("--write")
        self.assertEqual(code, 0, out)
        written = self.root / registry.DESCRIPTOR
        self.assertEqual(json.loads(written.read_text())["calendar"]["authority"], "a.provider")
        self.assertEqual(self.run_main()[0], 0)
        written.write_text(written.read_text().replace("a.provider", "b.provider"))
        code, out = self.run_main()
        self.assertEqual(code, 1)
        self.assertIn("stale or edited by hand", out)

    def test_each_java_tool_that_reports_failures_gets_one_failure_value(self):
        code, out = self.run_main("--write")
        self.assertEqual(code, 0, out)
        lingo = self.root / "apps/handwriting-language/src/com/supernotetools/lingo/InternalFailure.java"
        helper = self.root / "apps/ink-tools-helper/src/com/martonpaulo/inktools/bridge/InternalFailure.java"
        self.assertTrue(lingo.read_text().startswith("package com.supernotetools.lingo;\n"))
        self.assertTrue(helper.read_text().startswith("package com.martonpaulo.inktools.bridge;\n"))
        self.assertIn('append("\\n\\tat ")', lingo.read_text())
        self.assertEqual(lingo.read_text().split("\n", 1)[1], helper.read_text().split("\n", 1)[1])
        self.assertFalse((self.root / "packages/plugin-files/native/com/inktools/files/InternalFailure.java").exists())
        lingo.write_text(lingo.read_text().replace("unread", "unknown"))
        code, out = self.run_main()
        self.assertEqual(code, 1)
        self.assertIn("lingo/InternalFailure.java: stale or edited by hand", out)

    def test_a_kill_switch_past_its_review_date_fails(self):
        self.areas["todo"][0]["off"] = {"reason": "the To-Do columns changed", "review": "2000-01-01"}
        self.assertIn("review date 2000-01-01 has passed", self.problems())
        self.areas["todo"][0]["off"]["review"] = "2999-01-01"
        self.save()
        registry.load(self.root)

    def test_the_watch_reader_lists_every_item_with_its_kill_switch(self):
        self.areas["todo"][0]["off"] = {"reason": "the To-Do columns changed", "review": "2999-01-01"}
        code, out = self.run_main("--write")
        self.assertEqual(code, 0, out)
        helper = (self.root / "apps/ink-tools-helper/src/com/martonpaulo/inktools/bridge/Registry.java").read_text()
        for area in registry.DESCRIPTOR_AREAS:
            self.assertIn('new Item("%s.provider"' % area, helper)
        self.assertIn('"until 2999-01-01: the To-Do columns changed")', helper)
        self.assertNotIn("class TodoProvider", helper)
        lingo = (self.root / "apps/handwriting-language/src/com/supernotetools/lingo/Registry.java").read_text()
        self.assertNotIn('new Item("todo.provider"', lingo)
        inkctl = (self.root / "cli/inkctl/src/inkctl").read_text()
        for area in registry.DESCRIPTOR_AREAS:
            self.assertIn('{"id": "%s.provider"' % area, inkctl)
        self.assertIn('"off": "until 2999-01-01: the To-Do columns changed"}', inkctl)
        self.assertNotIn('"todo.provider": {', inkctl)
        ts = (self.root / "packages/sn-adapter/src/registry.generated.ts").read_text()
        self.assertIn("off: 'until 2999-01-01: the To-Do columns changed'}", ts)
        self.assertIn("readonly off: string | null;", ts)
        swift = (self.root / "apps/ink-pages/NoteFormat/Sources/NoteFormat/Registry.swift").read_text()
        self.assertIn("public let off: String?", swift)
        # swift-format leaves the generated file alone, since `make lint` names NoteFormat/ (#459).
        self.assertTrue(swift.startswith("// swift-format-ignore-file\n"))

    def test_an_item_below_level_one_needs_a_reason(self):
        del self.areas["todo"][0]["reason"]
        self.assertIn("below level 1 with no reason", self.problems())

    def test_an_unprobed_item_needs_its_reason(self):
        self.areas["todo"][0]["probe"] = {"unprobed": ""}
        self.assertIn("todo.json", self.problems())

    def test_an_unknown_field_or_level_is_refused(self):
        self.areas["todo"][0]["colour"] = "red"
        self.areas["digest"][0]["level"] = 6
        problems = self.problems()
        self.assertIn("colour is not a known field", problems)
        self.assertIn("6 is out of range", problems)

    def test_a_value_must_be_a_scalar_or_a_flat_list(self):
        self.areas["todo"][0]["values"] = {"nested": {"a": 1}}
        self.assertIn("matches 0 of the allowed shapes", self.problems())

    def test_an_id_outside_its_area_or_used_twice_is_refused(self):
        self.areas["todo"].append(provider("todo"))
        self.areas["digest"][0]["id"] = "calendar.other"
        self.meta["ceilings"]["2"] = 4
        problems = self.problems()
        self.assertIn("the id is used twice", problems)
        self.assertIn("does not start with the area digest", problems)

    def test_the_owner_reads_first(self):
        self.areas["todo"][0]["readers"] = ["inkctl", "sn-adapter"]
        self.assertIn("is not the first reader", self.problems())

    def test_only_a_provider_item_of_sn_adapter_carries_a_descriptor(self):
        other = provider("todo")
        other["id"] = "todo.rules"
        other["owner"] = other["readers"][0] = "inkctl"
        self.areas["todo"].append(other)
        self.meta["ceilings"]["2"] = 4
        self.assertIn("only an sn-adapter item", self.problems())

    def test_the_ratchet_refuses_a_level_above_its_ceiling(self):
        self.meta["ceilings"]["2"] = 2
        self.assertIn("above its ceiling 2", self.problems())

    def test_the_ratchet_lowers_a_ceiling_with_room(self):
        self.meta["ceilings"]["2"] = 5
        self.assertIn("lower its ceiling from 5 to 3", self.problems())

    def test_each_reader_holds_the_items_of_its_tools(self):
        self.areas["todo"][0]["readers"] = ["sn-adapter", "inkctl", "ink-tools-helper", "ink-pages"]
        code, out = self.run_main("--write")
        self.assertEqual(code, 0, out)
        ts = (self.root / "packages/sn-adapter/src/registry.generated.ts").read_text()
        self.assertIn("todoProvider: {", ts)
        self.assertIn("action: 'an.action',", ts)
        self.assertIn("authority: 'a.provider',", ts)
        bridge = (self.root / "apps/ink-tools-helper/src/com/martonpaulo/inktools/bridge/Registry.java").read_text()
        self.assertIn("public static final class TodoProvider {", bridge)
        self.assertIn('public static final String ACTION = "an.action";', bridge)
        self.assertNotIn("CalendarProvider", bridge)
        swift = (self.root / "apps/ink-pages/NoteFormat/Sources/NoteFormat/Registry.swift").read_text()
        self.assertIn('public static let action: String = "an.action"', swift)
        lingo = (self.root / "apps/handwriting-language/src/com/supernotetools/lingo/Registry.java").read_text()
        self.assertNotIn("TodoProvider", lingo)
        inkctl = (self.root / "cli/inkctl/src/inkctl").read_text()
        self.assertTrue(inkctl.startswith("before\n") and inkctl.endswith("after\n"), inkctl)
        self.assertNotIn("\nold\n", inkctl)
        self.assertIn('"todo.provider": {', inkctl)

    def test_a_python_block_that_runs_gives_the_values(self):
        self.areas["todo"][0]["readers"] = ["sn-adapter", "inkctl"]
        self.areas["todo"][0]["values"] = {"one": ["a"], "flag": True, "count": 3}
        self.run_main("--write")
        namespace = {}
        exec((self.root / "cli/inkctl/src/inkctl").read_text().replace("before", "").replace("after", ""), namespace)
        values = namespace["REGISTRY"]["todo.provider"]
        self.assertEqual(values["one"], ("a",))
        self.assertIs(values["flag"], True)
        self.assertEqual(values["count"], 3)

    def test_a_missing_python_block_is_refused(self):
        (self.root / "cli/inkctl/src/inkctl").write_text("no block\n")
        code, out = self.run_main()
        self.assertEqual(code, 1)
        self.assertIn("has no registry block", out)

    def test_colliding_reader_names_are_refused(self):
        other = provider("todo")
        other["id"] = "todo.a-b"
        del other["descriptor"]
        twin = copy.deepcopy(other)
        twin["id"] = "todo.ab"
        self.areas["todo"] += [other, twin]
        self.meta["ceilings"]["2"] = 5
        self.assertNotIn("reader name", self.problems_or_none())
        twin["id"] = "todo.a-b-"
        self.assertIn("reader name TodoAB is also todo.a-b's", self.problems())

    def test_a_value_named_like_a_derived_one_is_refused(self):
        self.areas["todo"][0]["values"] = {"authority": "x"}
        self.assertIn("derived from its descriptor", self.problems())

    def test_a_reader_tool_with_no_reader_is_refused(self):
        saved = registry_readers.READERS
        registry_readers.READERS = tuple(r for r in saved if "inkctl" not in r.tools)
        self.addCleanup(setattr, registry_readers, "READERS", saved)
        self.areas["todo"][0]["readers"] = ["sn-adapter", "inkctl"]
        self.assertIn("inkctl: no reader serves this tool", self.problems())

    def problems_or_none(self):
        self.save()
        try:
            registry.load(self.root)
        except registry.Invalid as error:
            return " | ".join(error.problems)
        return ""

    def test_a_missing_items_folder_is_a_bad_root(self):
        shutil.rmtree(self.root / registry.ITEMS)
        with contextlib.redirect_stderr(io.StringIO()):
            self.assertEqual(registry.main(["--root", str(self.root)]), 2)

    # docs/compatibility.md from the committed firmware check results (#293).

    def result(self, entries, fingerprint=FINGERPRINT, firmware="Manta 1.0"):
        folder = self.root / registry.WATCH
        folder.mkdir(parents=True, exist_ok=True)
        data = {"fingerprint": fingerprint, "firmware": firmware, "registry": "2026.11.25",
                "items": [{"id": item_id, "status": status, "detail": detail} for item_id, status, detail in entries]}
        (folder / (fingerprint + ".json")).write_text(json.dumps(data))

    def page(self):
        return (self.root / registry.COMPATIBILITY).read_text()

    def test_no_result_writes_no_page_and_a_left_page_fails(self):
        self.assertEqual(self.run_main("--write")[0], 0)
        self.assertFalse((self.root / registry.COMPATIBILITY).exists())
        (self.root / "docs").mkdir()
        (self.root / registry.COMPATIBILITY).write_text("old\n")
        code, out = self.run_main()
        self.assertEqual(code, 1)
        self.assertIn("docs/compatibility.md: no result in registry/watch writes it", out)
        self.assertEqual(self.run_main("--write")[0], 0)
        self.assertFalse((self.root / registry.COMPATIBILITY).exists())

    def test_a_result_writes_one_row_per_item_and_a_hand_edit_fails(self):
        self.result([("calendar.provider", "ok", ""), ("todo.provider", "broken", "no column due|date"),
                     ("gone.item", "unprobed", "a reason")])
        code, out = self.run_main("--write")
        self.assertEqual(code, 0, out)
        page = self.page()
        self.assertIn("1. `Manta 1.0`, fingerprint `abababab`, registry 2026.11.25: 1 ok, 1 broken, 1 unprobed.", page)
        rows = ("| `calendar.provider` | 2 | sn-adapter | ok |", "| `todo.provider` | 2 | sn-adapter | broken |",
                "| `digest.provider` | 2 | sn-adapter | not checked |", "| `gone.item` |  | not in the registry | unprobed |")
        for row in rows:
            self.assertIn(row, page)
        self.assertIn("- Result 1, `todo.provider`: no column due\\|date", page)
        self.assertEqual(self.run_main()[0], 0)
        (self.root / registry.COMPATIBILITY).write_text(page + "edit\n")
        code, out = self.run_main()
        self.assertEqual(code, 1)
        self.assertIn("docs/compatibility.md: stale or edited by hand", out)

    def test_two_results_are_two_columns_by_firmware(self):
        self.result([("calendar.provider", "ok", "")], fingerprint="cd" * 32, firmware="Manta 2.0")
        self.result([("calendar.provider", "broken", "gone")], firmware="Manta 1.0")
        self.assertEqual(self.run_main("--write")[0], 0)
        page = self.page()
        self.assertIn("| `calendar.provider` | 2 | sn-adapter | broken | ok |", page)
        self.assertLess(page.index("`Manta 1.0`"), page.index("`Manta 2.0`"))

    def test_a_result_named_after_another_fingerprint_fails(self):
        self.result([("calendar.provider", "ok", "")])
        (self.root / registry.WATCH / (FINGERPRINT + ".json")).rename(self.root / registry.WATCH / ("cd" * 32 + ".json"))
        code, out = self.run_main()
        self.assertEqual(code, 1)
        self.assertIn("its fingerprint is %s, not its file name" % FINGERPRINT, out)

    def test_a_bad_status_fails(self):
        self.result([("calendar.provider", "fine", "")])
        code, out = self.run_main()
        self.assertEqual(code, 1)
        self.assertIn("'fine' is not one of ok, broken, unprobed", out)

    def test_an_item_listed_twice_in_one_result_fails(self):
        self.result([("todo.provider", "ok", ""), ("todo.provider", "ok", "")])
        code, out = self.run_main()
        self.assertEqual(code, 1)
        self.assertIn("todo.provider listed twice", out)


class EditRequestsTest(unittest.TestCase):
    """The limits of one edit request, one file with a copy per side (#894): a limit changed in the file
    changes every copy at the next write, and a stale or hand-edited copy fails the check. It borrows
    RegistryTest's small registry, without running RegistryTest's own tests a second time."""

    run_main = RegistryTest.run_main

    def setUp(self):
        RegistryTest.setUp(self)
        self.contract = json.loads((ROOT / edit_requests.CONTRACT).read_text(encoding="utf-8"))
        inkctl = self.root / edit_requests.PYTHON
        inkctl.write_text(inkctl.read_text() + "%s\n%s\n" % (edit_requests.BLOCK_START, edit_requests.BLOCK_END))

    def save(self):
        RegistryTest.save(self)
        (self.root / edit_requests.CONTRACT).write_text(json.dumps(self.contract), encoding="utf-8")

    def copies(self):
        return {path: (self.root / path).read_text(encoding="utf-8") for path in (
            edit_requests.TYPESCRIPT, edit_requests.JAVA, edit_requests.SWIFT, edit_requests.PYTHON, edit_requests.JAVASCRIPT)}

    def test_a_changed_limit_changes_every_copy_and_a_stale_copy_fails(self):
        self.assertEqual(self.run_main("--write")[0], 0)
        self.assertEqual(self.run_main()[0], 0)
        self.contract["limits"]["elements"]["most"] = 48
        self.contract["limits"]["requestBytes"]["most"] = 50000
        code, out = self.run_main()
        self.assertEqual(code, 1)
        for path in (edit_requests.TYPESCRIPT, edit_requests.SWIFT, edit_requests.PYTHON, edit_requests.JAVASCRIPT):
            self.assertIn("%s: stale or edited by hand" % path, out)
        self.assertEqual(self.run_main("--write")[0], 0)
        copies = self.copies()
        for path in (edit_requests.TYPESCRIPT, edit_requests.SWIFT, edit_requests.PYTHON, edit_requests.JAVASCRIPT):
            self.assertRegex(copies[path], r"\b48\b", path)
        self.assertIn("REQUEST_BYTES = 50000;", copies[edit_requests.JAVA])
        self.assertIn(registry_readers.BLOCK_START, copies[edit_requests.PYTHON])

    def test_a_hand_edited_copy_fails(self):
        self.assertEqual(self.run_main("--write")[0], 0)
        swift = self.root / edit_requests.SWIFT
        swift.write_text(swift.read_text().replace("case .text: 500", "case .text: 600"))
        code, out = self.run_main()
        self.assertEqual(code, 1)
        self.assertIn("%s: stale or edited by hand" % edit_requests.SWIFT, out)

    def test_the_python_copy_runs_and_gives_the_values(self):
        self.assertEqual(self.run_main("--write")[0], 0)
        text = self.copies()[edit_requests.PYTHON]
        block = text[text.index(edit_requests.BLOCK_START):text.index(edit_requests.BLOCK_END)]
        values = {}
        exec(block, values)  # noqa: S102 - the block is the generator's own output
        self.assertEqual(values["EDIT_LIMITS"]["text"]["most"], 500)

    def test_a_contract_without_an_example_for_a_limit_or_with_an_unknown_side_fails(self):
        self.contract["examples"] = [e for e in self.contract["examples"] if e["refusedFor"] != "keyword"]
        self.contract["sides"]["cloud"] = {"checks": ["text"]}
        code, out = self.run_main()
        self.assertEqual(code, 1)
        self.assertIn("sides must be exactly", out)
        del self.contract["sides"]["cloud"]
        code, out = self.run_main()
        self.assertEqual(code, 1)
        self.assertIn("no example is refused for keyword", out)

    def test_a_sentence_without_its_limit_fails(self):
        self.contract["limits"]["text"]["sentence"] = "Too long."
        code, out = self.run_main()
        self.assertEqual(code, 1)
        self.assertIn("limit text needs a sentence that names {most}", out)


if __name__ == "__main__":
    unittest.main()
