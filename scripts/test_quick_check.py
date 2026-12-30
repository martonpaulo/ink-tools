"""Path selection of scripts/quick_check.py (#180)."""
import pathlib
import subprocess
import unittest
from unittest import mock

import gates
import quick_check

ROOT = pathlib.Path(__file__).resolve().parent.parent


class QuickCheckSelection(unittest.TestCase):
    def test_one_plugin_path_checks_that_plugin_and_the_renders_that_draw_it(self):
        # Account Sync's typecheck holds packages/ui-kit/renders/screens.tsx, which imports each
        # drawn plugin: a Lasso Actions host change once broke it unchecked (#249).
        self.assertEqual(
            quick_check.typecheck_dirs(ROOT, ["plugins/lasso-actions/src/a.ts"]),
            ["plugins/account-sync", "plugins/lasso-actions"])
        self.assertEqual(quick_check.typecheck_dirs(ROOT, ["plugins/account-sync/src/a.ts"]), ["plugins/account-sync"])

    def test_packages_path_checks_packages_and_the_plugins_gates_map_it_to(self):
        folders = quick_check.typecheck_dirs(ROOT, ["packages/ink-core/src/a.ts"])
        self.assertIn("packages", folders)
        self.assertIn("plugins/device-link", folders)
        # Lookup and Bridge import ink-core, so they are checked (#161, #301); Probe does not.
        self.assertIn("plugins/lasso-actions", folders)
        self.assertIn("plugins/account-sync", folders)
        self.assertNotIn("plugins/ink-tools-probe", folders)

    def test_docs_only_change_checks_nothing(self):
        self.assertEqual(quick_check.typecheck_dirs(ROOT, ["docs/product.md"]), [])
        self.assertEqual(quick_check.lint_dirs(ROOT, ["docs/product.md"]), [])

    def test_ink_pages_path_runs_its_lint(self):
        # A line too long for SwiftLint passed the quick check and failed only the full gate (#460).
        self.assertEqual(
            quick_check.lint_dirs(ROOT, ["apps/ink-pages/Sources/InkPagesKit/WritePath.swift"]),
            ["apps/ink-pages"])
        self.assertEqual(quick_check.lint_dirs(ROOT, ["plugins/lasso-actions/src/a.ts"]), [])

    def test_the_swift_lint_runs_off_macos_where_its_tools_are(self):
        # Skipped off macOS, a struct too long for SwiftLint reached main from Linux and turned CI red (#327).
        ran = []

        def run(command, **_):
            ran.append(command)
            return subprocess.CompletedProcess(command, 0, "", "")

        swift = "apps/ink-pages/Sources/page-reader/OpenNote.swift"
        with mock.patch.object(quick_check.sys, "platform", "linux"), \
                mock.patch.object(quick_check.shutil, "which", lambda tool: f"/usr/bin/{tool}"), \
                mock.patch.object(quick_check.subprocess, "run", run), \
                mock.patch.object(quick_check.public_wording, "hits", lambda root: []):
            self.assertEqual(quick_check.main([swift]), 0)
        self.assertIn(["make", "lint"], ran)
        with mock.patch.object(quick_check.shutil, "which", lambda tool: None), \
                mock.patch.object(quick_check.subprocess, "run", run), \
                mock.patch.object(quick_check.public_wording, "hits", lambda root: []):
            ran.clear()
            self.assertEqual(quick_check.main([swift]), 0)
        self.assertNotIn(["make", "lint"], ran)

    def test_the_paths_land_py_commits_are_read(self):
        # land.py finish passes BENCH_CHANGED_PATHS; the old SKD_ name left a landing's lint unrun (#520).
        swift = "apps/ink-pages/Sources/InkPagesKit/ShapeDrawing.swift"
        self.assertEqual(quick_check.changed_paths(ROOT, {"BENCH_CHANGED_PATHS": f"{swift}\n"}), [swift])


if __name__ == "__main__":
    unittest.main()


class FolderRuleWithWildcard(unittest.TestCase):
    def test_a_folder_rule_with_a_wildcard_matches_the_paths_under_each_folder(self):  # (martonpaulo/workbench#2557)
        self.assertTrue(gates.matches("plugins/*/src/", "plugins/a/src/b.ts"))
        self.assertTrue(gates.matches("plugins/*/src/", "plugins/a/src/b/c.ts"))
        self.assertFalse(gates.matches("plugins/*/src/", "plugins/a/b/src/c.ts"))
        self.assertFalse(gates.matches("plugins/*/src/", "plugins/a/lib/c.ts"))
        self.assertFalse(gates.matches("plugins/*/src/", "plugins/a/src"))
