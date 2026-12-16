"""Tests of license_check.py (#276, #913): GPL-3.0-or-later everywhere, the site's words and pictures apart."""
import json
import plistlib
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

sys.dont_write_bytecode = True  # no __pycache__ beside the root scripts, which no gate rule names
sys.path.insert(0, str(Path(__file__).resolve().parent))
import license_check  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
GPL = (ROOT / "LICENSE").read_bytes()
OLD = "CC BY-NC-SA 4.0"
APACHE = b"Apache License\nVersion 2.0, January 2004\n"
APP_NOTICE = "# Notice\n\nThe app is licensed under GPL-3.0-or-later.\n\n| Reader | Apache-2.0 |\n"


def page(licence):
    return f'<p>Words</p>\n<footer class="site-footer">\n<a href="https://example.com/blob/main/LICENSE" rel="noopener">{licence}</a></footer>\n'


def copyright_line(licence):
    return plistlib.dumps({"NSHumanReadableCopyright": f"© 2026 A. Licensed under {licence}."})


# One tree that passes: every kind of place the gate reads.
GOOD = {
    "LICENSE": GPL,
    "plugins/one/LICENSE": GPL,
    "site/LICENSE": (ROOT / "site/LICENSE").read_bytes() if (ROOT / "site/LICENSE").exists() else b"",
    "AGENTS.md": "# Rules\n\n- License: `GPL-3.0-or-later`\n",
    "README.md": "[![License](https://img.shields.io/badge/license-GPL--3.0--or--later-0a66c8)](LICENSE)\n\n"
                 f"[GPL-3.0-or-later](LICENSE). The site's words: [{OLD}](site/LICENSE).\n",
    "CONTRIBUTING.md": "Your work is released under [GPL-3.0-or-later](LICENSE).\n",
    "NOTICE.md": "# Notice\n\nInk Tools is licensed under\nGPL-3.0-or-later ([LICENSE](LICENSE)).\n\n"
                 f"```text\nMIT License\n```\n\n| Snap | {OLD} |\n",
    "apps/ink-pages/NOTICE.md": APP_NOTICE,
    "apps/ink-pages/NoteFormat/LICENSE-supernote-tool.txt": APACHE,
    "apps/ink-pages/Support/Info.plist": copyright_line("GPL-3.0-or-later"),
    "apps/ink-pages/Support/Resources/LICENSE": GPL,
    "apps/ink-pages/Support/Resources/NOTICE.txt": APP_NOTICE,
    "apps/ink-pages/Support/Resources/LICENSE-supernote-tool.txt": APACHE,
    "site/index.html": page("GPL-3.0-or-later"),
    "plugins/one/package.json": json.dumps({"name": "one"}),
    "data/sources.json": json.dumps({"words": {"licence": "CC BY-SA 4.0"}}),
}


class LicenseCheck(unittest.TestCase):
    def problems(self, **changes):
        """The gate's answer for GOOD with each path replaced, or left out when its value is None."""
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        root = Path(temp.name)
        for name, data in {**GOOD, **changes.pop("files", {})}.items():
            if data is None:
                continue
            (root / name).parent.mkdir(parents=True, exist_ok=True)
            (root / name).write_bytes(data if isinstance(data, bytes) else data.encode("utf-8"))
        if changes.get("git"):
            subprocess.run(["git", "init", "-q", str(root)], check=True)
        return license_check.check(root)

    def assert_names(self, place, files):
        problems = self.problems(files=files)
        self.assertEqual([p.split(": ")[0] for p in problems], [place])

    def test_a_tree_with_third_party_licences_passes(self):
        # The Apache and MIT texts and the CC BY-SA source of GOOD keep their own licences.
        self.assertEqual(self.problems(), [])

    def test_a_changed_byte_or_an_added_copyright_line_in_a_licence_is_named(self):
        for text in (GPL[:-1], b"Copyright (c) 2026 A\n\n" + GPL, f"{OLD}\n".encode(), None):
            if text is None:
                self.assert_names("LICENSE:1", {"LICENSE": None, "apps/ink-pages/Support/Resources/LICENSE": None,
                                                "apps/ink-pages/NOTICE.md": None})
            else:
                with self.subTest(text=text[:20]):
                    self.assert_names("plugins/one/LICENSE:1", {"plugins/one/LICENSE": text})

    def test_each_stated_licence_is_checked(self):
        for place, files in {
            "AGENTS.md:1": {"AGENTS.md": f"- License: `{OLD}`\n"},
            "cli/tool/AGENTS.md:1": {"cli/tool/AGENTS.md": "- License: `MIT`\n"},
            "README.md:1": {"README.md": GOOD["README.md"].replace("GPL--3.0--or--later", "MIT")},
            "README.md:3": {"README.md": GOOD["README.md"].replace("[GPL-3.0-or-later]", f"[{OLD}]")},
            "CONTRIBUTING.md:1": {"CONTRIBUTING.md": f"Released under [{OLD}](LICENSE).\n"},
            "NOTICE.md:3": {"NOTICE.md": f"# Notice\n\nUnder {OLD}.\n\nA part is GPL-3.0-or-later.\n"},
            "apps/ink-pages/Support/Info.plist:6": {"apps/ink-pages/Support/Info.plist": copyright_line(OLD)},
            "plugins/one/package.json:1": {"plugins/one/package.json": json.dumps({"license": "MIT"})},
            "plugins/one/PluginConfig.json:1": {"plugins/one/PluginConfig.json": json.dumps({"license": "MIT"})},
        }.items():
            with self.subTest(place=place):
                self.assert_names(place, files)

    def test_a_place_that_says_nothing_is_not_a_pass(self):
        for place, files in {
            "AGENTS.md:1": {"AGENTS.md": "# Rules\n"},
            "README.md:1": {"README.md": "# Ink Tools\n"},
            "CONTRIBUTING.md:1": {"CONTRIBUTING.md": None},
            "site/LICENSE:1": {"site/LICENSE": None},
        }.items():
            with self.subTest(place=place, files=files):
                self.assert_names(place, files)

    def test_a_new_site_page_with_the_old_footer_is_named(self):
        self.assert_names("site/new/page/index.html:3", {"site/new/page/index.html": page(OLD)})
        self.assert_names("site/bare.html:1", {"site/bare.html": "<footer>© 2026</footer>"})

    def test_the_site_licence_names_its_terms_and_its_scope(self):
        said = GOOD["site/LICENSE"].decode("utf-8")
        for term in license_check.SITE_TERMS:
            with self.subTest(term=term):
                self.assert_names("site/LICENSE:1", {"site/LICENSE": said.replace(term, "")})

    def test_a_shipped_text_that_differs_from_its_source_is_named(self):
        shipped = "apps/ink-pages/Support/Resources/NOTICE.txt"
        self.assert_names(shipped + ":1", {shipped: "old"})
        self.assert_names(shipped + ":1", {shipped: None})

    def test_ignored_scratch_clone_is_not_read(self):
        # A lane cloned third-party code into an ignored scratch folder (2026-11-25).
        files = {".gitignore": ".scratch/\n", ".scratch/clone/LICENSE": "MIT License\n"}
        self.assertEqual(self.problems(files=files, git=True), [])


if __name__ == "__main__":
    unittest.main()
