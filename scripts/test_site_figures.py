"""Tests of site_figures.py (#437, #439, #443): the home page follows docs/tools.json, the releases and the install guide,
says each fact once and keeps one width."""
import json
import re
import shutil
import sys
import tempfile
import unittest
from pathlib import Path

sys.dont_write_bytecode = True  # no __pycache__ beside the root scripts, which no gate rule names
sys.path.insert(0, str(Path(__file__).resolve().parent))
import site_figures  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
INPUTS = ("AGENTS.md", "README.md", "docs/tools.json", "docs/tool-facts.json", "docs/releases.json", "docs/packs.json", "docs/install.md",
          "design/site-media/shots.json", "site/index.html", "site-source/site.json",
          *(site_figures.fragment(name) for name in ("tools", "packs", "install", "credits")))


def home(root):
    """The generated fragments, one after the other, in the page's order."""
    return "".join(site_figures.generate(root).values())


def release(tag, prerelease=True, files=("X.snplg",), draft=False):
    return {"tag_name": tag, "prerelease": prerelease, "draft": draft, "assets": [{"name": f} for f in files]}


class PackReleases(unittest.TestCase):
    def test_the_newest_packs_release_with_its_index_is_taken(self):
        rows = [release("packs-2026.12.11", False, ("de-2026.12.11.json",)),
                release("packs-2026.12.10", False, ("index.json",)), release("packs-2026.12.09", False, ("index.json",))]
        self.assertEqual(site_figures.newest_packs(rows), "packs-2026.12.10")
        self.assertIsNone(site_figures.newest_packs([release("a-v1.0.0", False)]))

    def test_a_packs_release_is_never_a_tool_download(self):
        self.assertEqual(site_figures.pick_releases([release("packs-2026.12.10", False, ("x.zip",))], ["packs"]), {})


class PickReleases(unittest.TestCase):
    def test_stable_wins_over_a_newer_beta(self):
        rows = [release("a-v0.2.0-beta.1"), release("a-v0.1.0", prerelease=False), release("a-v0.1.0-beta.9")]
        self.assertEqual(site_figures.pick_releases(rows, ["a"])["a"]["tag"], "a-v0.1.0")

    def test_newest_beta_without_a_stable_and_never_a_dev_or_draft(self):
        rows = [release("a-v0.2.0-dev.3"), release("a-v0.2.0-beta.4", draft=True), release("a-v0.2.0-beta.3"),
                release("a-v0.2.0-beta.2")]
        row = site_figures.pick_releases(rows, ["a"])["a"]
        self.assertEqual((row["tag"], row["stable"]), ("a-v0.2.0-beta.3", False))

    def test_a_zip_is_a_release_file(self):
        # Ink Pages shipped Ink-Pages-<version>.zip (#445); such a card needs the Download button too.
        row = site_figures.pick_releases([release("a-v0.1.0-beta.1", files=("A-0.1.0-beta.1.zip",))], ["a"])["a"]
        self.assertEqual(row["file"], "A-0.1.0-beta.1.zip")

    def test_a_renamed_tool_shows_its_earlier_release_until_its_first_new_one(self):
        # Ink Pages was released as note-editor-v... before its rename (#931).
        old = release("note-editor-v0.1.0-beta.2", files=("Note-Editor-0.1.0-beta.2.zip",))
        former = {"ink-pages": "note-editor"}
        self.assertEqual(site_figures.pick_releases([old], ["ink-pages"], former)["ink-pages"]["tag"], "note-editor-v0.1.0-beta.2")
        new = release("ink-pages-v0.1.0-beta.3", files=("Ink-Pages-0.1.0-beta.3.zip",))
        self.assertEqual(site_figures.pick_releases([new, old], ["ink-pages"], former)["ink-pages"]["tag"], "ink-pages-v0.1.0-beta.3")
        self.assertEqual(site_figures.pick_releases([], ["ink-pages"], former), {})

    def test_no_row_without_a_release_file(self):
        self.assertEqual(site_figures.pick_releases([release("a-v1.0.0", False, ("notes.txt",))], ["a"]), {})


class Page(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp())
        self.addCleanup(shutil.rmtree, self.tmp)
        for rel in INPUTS:
            (self.tmp / rel).parent.mkdir(parents=True, exist_ok=True)
            shutil.copy(ROOT / rel, self.tmp / rel)
        shutil.copytree(ROOT / "registry/items", self.tmp / "registry/items")

    def test_the_committed_fragments_are_a_fresh_generation(self):
        for name, text in site_figures.generate(self.tmp).items():
            self.assertEqual(text, (ROOT / name).read_text(encoding="utf-8"), name)

    def test_a_refresh_writes_what_the_library_built_and_only_its_blocks(self):
        # #988, workbench#3144: the deploy has no library, so its page must be the library's page, byte for
        # byte, with the same data, and must differ only between the refresh comments with newer data.
        built = (ROOT / site_figures.PAGE).read_text(encoding="utf-8")
        self.assertEqual(site_figures.refresh(self.tmp), built)
        releases = self.tmp / site_figures.RELEASES
        data = json.loads(releases.read_text(encoding="utf-8"))
        data["releases"]["smart-pen"].update(tag="smart-pen-v9.0.0", version="9.0.0")
        releases.write_text(json.dumps(data), encoding="utf-8")
        site_figures.write_packs(self.tmp, None, None)
        page = site_figures.refresh(self.tmp)
        self.assertIn("smart-pen-v9.0.0", page)
        self.assertNotIn('id="packs"', page)

        def rest(text):
            return re.sub(r"(<!-- refresh:([a-z]+):start -->).*?(<!-- refresh:\2:end -->)", r"\1\3", text, flags=re.S)
        self.assertEqual(rest(page), rest(built))
        # Every link that opens a new tab says so, as the library writes it.
        self.assertEqual(page.count('target="_blank"'), page.count("(opens in a new tab)"))

    def test_a_page_not_rebuilt_after_its_fragment_fails(self):
        shutil.copytree(ROOT / "site-source", self.tmp / "site-source", dirs_exist_ok=True)
        for page in (ROOT / "site").rglob("*.html"):
            target = self.tmp / page.relative_to(ROOT)
            target.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy(page, target)
        self.assertEqual(site_figures.stale_problems(self.tmp), [])
        help_text = self.tmp / site_figures.fragment("help")
        help_text.write_text(help_text.read_text(encoding="utf-8") + "<p>New line.</p>\n", encoding="utf-8")
        self.assertEqual(site_figures.stale_problems(self.tmp),
                         ["site/help/index.html: differs from site-source/fragments/help.html; rebuild site/ with the site library's site.mjs build"])

    def test_the_packs_index_becomes_one_section_that_passes_the_page_checks(self):
        # #802: each published pack with its size and licences; no section before the first release.
        index = {"version": "2026.12.10", "packs": [
            {"language": "zz", "name": "Zed", "version": "2026.12.10", "file": "zz-2026.12.10.json", "bytes": 980000,
             "sha256": "a" * 64, "licences": ["CC-BY-2.0-FR", "Unicode-3.0"]},
            {"language": "aa", "name": "Ay", "version": "2026.12.10", "file": "aa-2026.12.10.json", "bytes": 1330000,
             "sha256": "b" * 64, "licences": ["CC-BY-SA-4.0"]}]}
        site_figures.write_packs(self.tmp, None, None)  # the repo's own list is real since packs-2026.12.10
        self.assertNotIn('id="packs"', home(self.tmp))
        site_figures.write_packs(self.tmp, "packs-2026.12.10", index)
        page = home(self.tmp)
        section = page[page.index('<section class="section" id="packs"'):]
        section = section[:section.index("</section>")]
        self.assertLess(section.index(">Ay<"), section.index(">Zed<"))
        self.assertIn("/releases/download/packs-2026.12.10/zz-2026.12.10.json", section)
        # validate-site.sh refuses an external link without these: main went red without them (46789a58).
        self.assertIn('zz-2026.12.10.json" target="_blank" rel="noopener">', section)
        self.assertIn("0.98 MB, <code>CC-BY-2.0-FR</code> and <code>Unicode-3.0</code>.", section)
        self.assertEqual(site_figures.section_problems("p", page) + site_figures.repetition_problems("p", page), [])
        # The same packs make the tablet's remote catalog, in the shape pack-store's parseRemoteCatalog checks (#503).
        packs = json.loads((self.tmp / "docs/packs.json").read_text(encoding="utf-8"))["packs"]
        rows = json.loads(site_figures.catalog(packs))["packs"]
        self.assertEqual(rows[1], {"language": "zz", "version": "2026.12.10", "size": 980000, "sha256": "a" * 64,
                                   "licence": "CC-BY-2.0-FR, Unicode-3.0",
                                   "url": f"{site_figures.REPO_URL}/releases/download/packs-2026.12.10/zz-2026.12.10.json"})
        self.assertEqual(json.loads(site_figures.catalog([])), {"packs": []})

    def test_a_status_change_reaches_the_download_button(self):
        # #787: the action carries the status, with no pill: Stable «Download», Beta «Download Beta».
        data = json.loads((self.tmp / "docs/tools.json").read_text(encoding="utf-8"))
        data["tools"][0]["status"] = "Beta"
        (self.tmp / "docs/tools.json").write_text(json.dumps(data), encoding="utf-8")
        page = home(self.tmp)
        card = page[page.index(f"<h3>{data['tools'][0]['name']}</h3>"):]
        card = card[:card.index("    </li>")]
        self.assertIn('<a class="button download beta"', card)
        self.assertIn(">Download Beta<", card)
        self.assertEqual(site_figures.status_problems("p", page), [])
        self.assertNotIn('class="badge', page)

    def test_the_gate_refuses_a_status_pill_and_a_wrong_download_word(self):
        self.assertTrue(site_figures.status_problems("p", '<h3>T</h3><span class="badge status-beta">Beta</span>'))
        self.assertTrue(site_figures.status_problems("p", '<a class="button download beta" href="x">Download<span>'))
        self.assertEqual(site_figures.status_problems("p", '<a class="button download stable" href="x">Download<span>'), [])

    def test_an_unreleased_tool_shows_only_the_coming_soon_box_and_a_plain_grey_list(self):
        # #787: «Coming soon» is said once, in the action slot; with every feature coming, no «Coming» heading.
        page = home(self.tmp)
        card = page[page.index("<h3>Puzzles</h3>"):]
        card = card[:card.index("    </li>")]
        self.assertEqual(card.count("Coming soon"), 1)
        self.assertIn('<span class="chip">Coming soon</span>', card)
        self.assertNotIn("coming-title", card)
        self.assertIn('<ul class="features coming">', card)

    def test_a_plugin_being_merged_has_no_card_and_its_features_are_coming(self):
        # #816 (owner, 2026-12-10): Image Editing merges into Lasso Actions (#717), so it has no card, and its
        # picture features are Coming features of Lasso Actions, with no second download.
        page = home(self.tmp)
        self.assertNotIn("<h3>Image Editing</h3>", page)
        card = page[page.index("<h3>Lasso Actions</h3>"):].split("    </li>")[0]
        coming = card[card.index('<ul class="features coming">'):]
        self.assertIn("<strong>Crop</strong>", coming)
        self.assertEqual(card.count("releases/download/"), 1)
        self.assertNotIn("image-editing", card)

    def test_the_card_and_the_readme_row_show_the_same_fields_in_the_same_order(self):
        # #816: one record, one order on both pages: icon, name, kind; version; download; features; coming.
        readme_figures = site_figures.readme_figures
        data = json.loads((self.tmp / "docs/tools.json").read_text(encoding="utf-8"))
        releases = json.loads((self.tmp / site_figures.RELEASES).read_text(encoding="utf-8"))["releases"]
        values = ["Stable", "Beta", "Coming soon"]
        readme = readme_figures.readme_block(data, values, releases=releases)
        page = home(self.tmp)
        kinds = "|".join(readme_figures.KINDS.values())
        fields = re.compile(rf'<img src="/?([^"]+)"|<(?:b|h3)>([^<]+)</(?:b|h3)>|class="kind">([^<]+)<|<a [^>]*>({kinds})</a>|'
                            r'<a[^>]*href="([^"]+)"[^>]*>(?:v[^<]+|Stable|Beta|Download|Download Beta)<|'
                            r'<(?:strong|b)>([^<]+)</(?:strong|b)>|((?i:Coming))<')

        def seen(text):
            out = []
            for match in fields.finditer(text):
                value = next(v for v in match.groups() if v)
                value = "Coming" if match.group(7) else value  # the README says COMING in <sub>, the page Coming in CSS caps
                out.append(Path(value).stem if match.group(1) else value.lower() if match.group(3) or match.group(4) else value)
            return out
        for tool in data["tools"]:
            row = next(line for line in readme.splitlines() if f"<b>{site_figures.esc(tool['name'])}</b>" in line)
            card = page[:page.index(f"<h3>{site_figures.esc(tool['name'])}</h3>")]
            card = page[card.rindex("    <li class="):]
            card = card[:card.index("    </li>")]
            self.assertEqual(seen(card), seen(row), tool["name"])

    def test_the_download_buttons_carry_no_dot(self):
        # #816: the button's colour and word carry the status.
        css = (ROOT / site_figures.CSS).read_text(encoding="utf-8")
        self.assertNotIn(".button.download::before", css)
        # #816: no dot between kind and version; the Download buttons have a hover and a focus ring.
        self.assertNotIn("version::before", css)
        for rule in (".button.download.stable:hover", ".button.download.beta:hover", ".button.download:focus-visible"):
            self.assertIn(rule, css)
        self.assertNotIn(".chip:hover", css)

    def test_the_page_has_two_feature_states_ready_then_coming_and_no_issue(self):
        # #781: a not-yet feature moves under the «Coming» subheading, after the ready ones, with no dot,
        # no pill and no issue link; the README keeps its six statuses.
        data = json.loads((self.tmp / "docs/tools.json").read_text(encoding="utf-8"))
        feature = data["tools"][0]["features"][0]
        feature.update(status="Coming soon", issue=901)
        (self.tmp / "docs/tools.json").write_text(json.dumps(data), encoding="utf-8")
        page = home(self.tmp)
        card = page[page.index("<h3>" + data["tools"][0]["name"] + "</h3>"):]
        card = card[:card.index("    </li>")]
        self.assertNotIn("<details", card)
        self.assertNotIn("<summary", card)
        self.assertLess(card.index("Coming</h4>"), card.index(f"<strong>{feature['name']}</strong>"))
        self.assertLess(card.index('<ul class="features">'), card.index("Coming</h4>"))
        for gone in ("dot", "issues/901"):
            self.assertNotIn(gone, card)

    def test_each_tool_is_one_full_width_card_with_its_features_under_the_header(self):
        # #781: the Tools section reads in order, one tool per row; only the install boxes flow in columns.
        page = home(self.tmp)
        self.assertIn('<ul class="tools">', page)
        self.assertNotIn("cards flow", page)
        card = page[page.index('<li class="card tool" id='):]
        card = card[:card.index("    </li>")]
        self.assertLess(card.index('class="tool-head"'), card.index('class="features"'))
        # The header reads icon, name over one meta line, then the action at the right (#781).
        order = ["<img ", "<h3>", 'class="tool-meta"', 'class="tool-action"']
        self.assertEqual([card.index(part) for part in order], sorted(card.index(part) for part in order))
        meta = card[card.index('class="tool-meta"'):card.index("</p>", card.index('class="tool-meta"'))]
        # The meta line is the kind and the version only; no status pill (#787).
        self.assertLess(meta.index('class="kind"'), meta.index('class="version"'))
        self.assertNotIn("badge", card)

    def test_a_regression_issue_turns_a_released_tool_broken_with_its_reason(self):
        # #436, #781: a broken tool keeps its status and shows a warning line with its reason and issue.
        facts = self.tmp / "docs/tool-facts.json"
        data = json.loads(facts.read_text(encoding="utf-8"))
        data["regressions"] = [{"tool": "Smart Pen", "title": "Pen draws nothing", "number": 901}]
        facts.write_text(json.dumps(data), encoding="utf-8")
        page = home(self.tmp)
        card = page[max(0, page.index("<h3>Smart Pen</h3>") - 400):page.index("<h3>Smart Pen</h3>") + 2000]
        self.assertIn('<a class="button download stable"', card)  # the status stays; a warning line shows
        self.assertIn('class="tool-note"', card)
        self.assertIn('Pen draws nothing (<a href="https://github.com/martonpaulo/ink-tools/issues/901"', card)

    def test_media_written_by_site_media_survives_and_is_stable(self):
        page = self.tmp / site_figures.fragment("tools")
        text = page.read_text(encoding="utf-8")
        marker = "<!-- /media:gallery -->"
        indent = text[:text.index(marker)].rsplit("\n", 1)[1]
        page.write_text(text.replace(indent + marker, f"{indent}  <figure>shot</figure>\n{indent}{marker}"), encoding="utf-8")
        once = site_figures.generate(self.tmp)[site_figures.fragment("tools")]
        self.assertIn(f"{indent}  <figure>shot</figure>\n", once)
        page.write_text(once, encoding="utf-8")
        self.assertEqual(site_figures.generate(self.tmp)[site_figures.fragment("tools")], once)

    def test_the_cards_hold_no_media_and_the_gallery_follows_the_tool_list(self):
        # #757 (D185 A): the pictures and videos leave the cards for one section after the Tools section.
        page = home(self.tmp)
        tools, rest = page.split('id="gallery"', 1)
        self.assertNotIn("media:", tools)
        self.assertIn("<!-- media:gallery:", rest)
        self.assertLess(rest.index("<!-- /media:gallery -->"), rest.index('id="developer"'))

    def test_every_released_tool_offers_its_download_internal_ones_too(self):
        page = home(self.tmp)
        self.assertIn("releases/download/ink-tools-helper-v", page)
        self.assertIn("releases/download/smart-pen-v0.1.0/SmartPen-0.1.0.snplg", page)


class PageChecks(unittest.TestCase):
    """#439: each fact once, and one width token."""

    def test_the_committed_pages_pass(self):
        self.assertEqual(site_figures.page_problems(ROOT), [])

    def test_a_repeated_sentence_or_link_target_fails_outside_navigation(self):
        page = ('<header><a href="/">Ink Tools</a></header><nav><a href="/#tools">Tools</a></nav><main>'
                '<p>Ink Tools is unofficial. It runs no server.</p><a href="/#tools">See</a>'
                '<footer><p>Ink Tools is unofficial.</p><a href="/">Home</a></footer></main>')
        problems = site_figures.repetition_problems("x.html", page)
        self.assertEqual(len(problems), 1, problems)
        self.assertIn("«Ink Tools is unofficial.»", problems[0])
        twice = page.replace('<a href="/">Home</a>', '<a href="/#tools">Again</a>')
        self.assertTrue(any("«/#tools»" in p for p in site_figures.repetition_problems("x.html", twice)))

    def test_a_short_label_may_repeat(self):
        self.assertEqual(site_figures.repetition_problems("x.html", "<p>Version 0.1.0</p><p>Version 0.1.0</p>"), [])

    def test_the_page_reserves_the_scrollbar_space(self):
        """A short page and a long page share one left edge only with the gutter reserved (workbench#2124)."""
        self.assertEqual(site_figures.gutter_problems("html { scrollbar-gutter: stable; }"), [])
        for bad in ("body { margin: 0; }", "body { scrollbar-gutter: stable; }",
                    "/* html { scrollbar-gutter: stable; } */"):
            with self.subTest(bad):
                self.assertTrue(site_figures.gutter_problems(bad))

    def test_the_external_symbol_is_never_underlined_and_never_wraps_alone(self):
        """The symbol sits in an inline box's padding (#456), tied to the last word by a joiner."""
        shape = "clip-path: polygon(0 0, 1em 0, 1em 1em);"
        good = 'a[href^="http"]:not(.button)::after { content: "\\200d"; padding-left: 1.15em; ' + shape + " }"
        self.assertEqual(site_figures.arrow_problems(good), [])
        for bad in ('a[href^="http"]::after { content: ""; padding-left: 1.15em; ' + shape + " }",
                    'a[href^="http"]::after { content: "\\200d"; ' + shape + " }",
                    'a[href^="http"]::after { content: "\\200d"; padding-left: 1em; display: inline-block; ' + shape + " }",
                    "a::after { " + shape + ' /* content: "\\200d"; padding-left: 1em; */ }',
                    "a { color: red; }"):
            with self.subTest(bad):
                self.assertTrue(site_figures.arrow_problems(bad))

    def test_only_the_edge_sets_the_width_and_no_text_is_capped(self):
        edge = ":root { --edge: max(5%, 1rem); } .page-body { padding: 0 var(--edge) 1rem; } "
        self.assertEqual(site_figures.width_problems(edge + ".dot::before { width: 0.5em; } .shot img { width: 100%; }"), [])
        for bad in (".section p { max-width: var(--measure-prose); }", ".page p { max-width: 70ch; }",  # #444
                    ".hero h1 { max-width: 20ch; }", ".notice { max-width: 46rem; }", ".grid { width: var(--page-width); }",
                    ".lead { width: 60ch; }", ".hero-summary { max-width: var(--width-subtitle); }", ".x { --edge: 2rem; }"):
            with self.subTest(bad):
                self.assertTrue(site_figures.width_problems(edge + bad))
        self.assertTrue(site_figures.width_problems(edge.replace("padding: 0 var(--edge) 1rem", "padding: 0 2rem")))

    def test_a_block_of_main_that_is_no_band_fails(self):
        good = ('<header><div class="site-header-inner"></div></header><main id="main"><section class="hero"><div class="x"><br><img src="a"></div></section>'
                '<section class="section" id="a"><svg><path d="M0 0"/></svg></section><div class="page-body"><p>x</p></div></main><footer class="f"></footer>')
        self.assertEqual(site_figures.section_problems("x.html", good), [])
        self.assertEqual(len(site_figures.section_problems("x.html", good.replace('class="page-body"', 'class="narrow"'))), 1)
        self.assertEqual(len(site_figures.section_problems("x.html", good.replace('class="section" ', ""))), 1)

    def test_a_link_to_the_home_page_stays_on_the_page(self):
        self.assertEqual(site_figures.inline("[the tools](https://inktools.martonpaulo.com/#tools)"), '<a href="#tools">the tools</a>')

    def test_a_section_intro_renders_its_inline_markdown(self):
        data = {"sections": [{"id": "developer", "title": "Developer tools", "intro": "Run `brew install x` with [Homebrew](https://brew.sh)."}],
                "tools": []}
        html = "\n".join(site_figures.tools_block(data, [], {}))
        self.assertIn('<p class="lead">Run <code>brew install x</code> with <a href="https://brew.sh"', html)

    def test_the_ink_pages_address_opens_its_card(self):
        page = (ROOT / "site/ink-pages/index.html").read_text(encoding="utf-8")
        target = re.search(r'http-equiv="refresh" content="0; url=/#([a-z-]+)"', page).group(1)
        self.assertIn(f'<li class="card tool" id="{target}">', (ROOT / "site/index.html").read_text(encoding="utf-8"))
        # The header is sticky: the library's scroll padding clears it, and the margin leaves air above the card.
        styles = (ROOT / site_figures.CSS).read_text(encoding="utf-8")
        self.assertRegex(styles, r"\n\.tool \{[^}]*scroll-margin-top: var\(--space-m\);")

    def test_every_tool_has_its_page_icon(self):
        data = json.loads((ROOT / "docs/tools.json").read_text(encoding="utf-8"))
        self.assertEqual(site_figures.icon_problems(ROOT, data), [])


class Layout(unittest.TestCase):
    """#443 and #687: boxes flow in balanced columns, keep one padding and no title margin."""

    def test_a_flow_shows_no_more_columns_than_boxes(self):
        expected = {1: "cards flow flow-1", 2: "cards flow flow-2", 3: "cards flow", 8: "cards flow"}
        for count, classes in expected.items():
            with self.subTest(count=count):
                self.assertEqual(site_figures.flow_class(count, "cards"), classes)

    def test_the_tool_columns_end_at_about_the_same_height(self):
        # #989: in the order of docs/tools.json, the left column ended 592 px or more above the right one.
        data = json.loads((ROOT / "docs/tools.json").read_text(encoding="utf-8"))
        releases = json.loads((ROOT / site_figures.RELEASES).read_text(encoding="utf-8"))["releases"]
        page = (ROOT / site_figures.PAGE).read_text(encoding="utf-8")

        def heights(tool):
            view = site_figures.readme_figures.tool_view(tool, releases)
            return [site_figures.card_height(view, measure) for measure in site_figures.CARD_MEASURES]

        def gap(tools):  # the best place to break the list into two columns
            cards = [heights(tool) for tool in tools]
            return min(site_figures.column_gap(cards[:i], cards[i:]) for i in range(1, len(cards)))

        for section in data["sections"]:
            tools = [t for t in data["tools"] if t["section"] == section["id"]]
            with self.subTest(section=section["id"]):
                shown = sorted(tools, key=lambda t: page.index(f'id="{site_figures.slug(t["name"])}"'))
                self.assertEqual(shown[0], tools[0])
                self.assertLess(gap(shown), max(max(heights(t)) for t in tools) / 2)

    def test_the_order_of_the_cards_is_computed_and_repeatable(self):
        def tool(name, features):
            return {**base, "name": name, "features": [{"name": "One", "text": "word " * 12}] * features}

        base = next(t for t in json.loads((ROOT / "docs/tools.json").read_text(encoding="utf-8"))["tools"] if t["name"] == "Puzzles")
        tools = [tool("A", 2), tool("B", 6), tool("C", 2), tool("D", 2)]
        names = [t["name"] for t in site_figures.balanced(tools, {})]
        self.assertEqual(names, ["A", "C", "D", "B"])
        self.assertEqual(names, [t["name"] for t in site_figures.balanced(tools, {})])
        self.assertEqual(site_figures.balanced(tools[:2], {}), tools[:2])

    def test_box_rules(self):
        good = (".card { padding: var(--box-padding); } .install { padding: var(--box-padding); }"
                ".card h3 { margin: 0 0 1rem; } .flow { columns: 3; } .flow > * { break-inside: avoid; }"
                ".flow-1 { columns: 1; } .flow-2 { columns: 2; }")
        self.assertEqual(site_figures.box_problems(good), [])
        for bad in (good + ".section h3 { margin: 2rem 0 0.5rem; }",
                    good.replace(".install { padding: var(--box-padding); }", ".install { padding: 2rem; }"),
                    good.replace(".card { padding: var(--box-padding); }", ".card { padding: 2rem 1rem 1rem; }"),
                    good.replace(".flow { columns: 3; }", ".flow { display: grid; grid-template-columns: repeat(3, 1fr); }"),
                    good.replace(".flow { columns: 3; }", ".flow { columns: 3; display: grid; }"),
                    good.replace(".flow > * { break-inside: avoid; }", ""),
                    good.replace(".flow-2 { columns: 2; }", "")):
            with self.subTest(bad):
                self.assertTrue(site_figures.box_problems(bad))

    def test_one_action_shape(self):
        """#688, #781: a stable and a beta release share one label; a tool of the tablet with no release shows
        «Coming soon»; a developer tool with none shows its source, or nothing; an Internal one with a release downloads."""
        releases = {"a": {"tag": "a-v1.0.0", "version": "1.0.0", "file": "A.snplg", "stable": True},
                    "b": {"tag": "b-v1.0.0-beta.2", "version": "1.0.0-beta.2", "file": "B.snplg", "stable": False}}
        def view(prefix, status="Beta", link=None):
            tool = {"name": "T", "status": status, "kind": "plugin", "features": [],
                    "link": link or f"https://x/releases?q={prefix}&e=1"}
            return site_figures.readme_figures.tool_view(tool, releases)
        def download(prefix, section="tools", status="Beta", link=None):
            return "".join(site_figures.download(view(prefix, status, link), section))
        self.assertIn("releases/download/a-v1.0.0/A.snplg", download("a"))
        self.assertIn(">v1.0.0</a>", site_figures.version_link(view("a")))
        # #787: a beta's version drops its pre-release suffix, which the Download Beta button says;
        # the full version stays in the button's name.
        self.assertIn(">v1.0.0</a>", site_figures.version_link(view("b")))
        self.assertIn("T 1.0.0-beta.2", download("b"))
        self.assertIn(">Download Beta<", download("b"))
        self.assertIn(">Download<", download("a", status="Stable"))
        self.assertIn(site_figures.COMING_SOON, download("c"))
        self.assertEqual(site_figures.version_link(view("c")), "")
        self.assertEqual(download("c", "developer"), "")
        self.assertIn("/tree/main/cli/inkctl/", download("c", "developer", link="cli/inkctl/"))
        self.assertIn("releases/download/a-v1.0.0", download("a", "developer", "Stable"))

    def test_the_version_is_quiet_until_hover(self):
        """#758: the version under the button has no underline or arrow at rest, both on hover or focus."""
        self.assertEqual(site_figures.version_problems((ROOT / site_figures.CSS).read_text(encoding="utf-8")), [])
        rules = dict(site_figures.VERSION_RULES)
        def sheet(rules):
            return "\n".join(f"/* x */ {selector.replace(', ', ',\n')} {{\n  {body};\n}}" for selector, body in rules.items())
        self.assertEqual(site_figures.version_problems(sheet(rules)), [])
        for selector in rules:  # the #688 rule before #758: an underlined link with its arrow always shown
            with self.subTest(selector):
                self.assertEqual(len(site_figures.version_problems(sheet({**rules, selector: "color: inherit"}))), 1)
        releases = {"a": {"tag": "a-v1.0.0", "version": "1.0.0", "file": "A.snplg"},
                    "b": {"tag": "b-v1.0.0-beta.2", "version": "1.0.0-beta.2", "file": "B.snplg"}}
        def card(prefix):
            tool = {"name": "T", "status": "Beta", "kind": "plugin", "features": [], "link": f"https://x/releases?q={prefix}&e=1"}
            return site_figures.version_link(site_figures.readme_figures.tool_view(tool, releases))
        for prefix in ("a", "b"):  # the same link on a stable and a beta; the arrow comes from the stylesheet alone
            self.assertIn(f'<a class="version" href="{site_figures.REPO_URL}/releases/tag/{releases[prefix]["tag"]}"', card(prefix))
            self.assertNotIn("\u2197", card(prefix))

    def test_the_plugin_guide_is_short_and_plain(self):
        text = (ROOT / "docs/install.md").read_text(encoding="utf-8")
        body = text.split("## Install a plugin", 1)[1].split("\n## ", 1)[0]
        steps = [line for line in body.splitlines() if line[:1].isdigit()]
        self.assertLessEqual(len(steps), 4)
        full = re.split(r"\n(?=\d+\. )", body.strip())  # each step with its continuation lines
        for step in full:  # #690: a short step each, never a paragraph
            self.assertLessEqual(len(step.split()), 22, step)
        self.assertIn("**Settings** › **Apps** › **Plugins**", body)
        self.assertIn("`MyStyle`", body)
        self.assertNotIn("10 plugins", text)

    def test_interface_names_are_bold_and_render_as_strong(self):
        self.assertEqual(site_figures.install_problems((ROOT / "docs/install.md").read_text(encoding="utf-8")), [])
        good = "## Install a plugin\n\n1. Open **Settings** › **Apps** › **Plugins**, choose `MyStyle` and tap **Install**.\n"
        self.assertEqual(site_figures.install_problems(good), [])
        for bad in (good.replace("**Settings**", "Settings"), good.replace("**Apps**", "Apps"),
                    good.replace("**Plugins**", "Plugins"), good.replace("tap **Install**", "tap Install"),
                    good.replace("Install a plugin", "Remove a plugin").replace("**Apps**", "Apps")):
            with self.subTest(bad):
                self.assertTrue(site_figures.install_problems(bad))
        self.assertEqual(site_figures.install_problems("## How each step is checked\n\nSettings › Apps\n"), [])
        self.assertEqual(site_figures.inline("tap **Install** in `MyStyle`"), "tap <strong>Install</strong> in <code>MyStyle</code>")
        self.assertEqual(site_figures.inline("**Settings** › **Apps**"), "<strong>Settings</strong>&nbsp;› <strong>Apps</strong>")


class Copy(unittest.TestCase):
    """#691: the home page never says «ship», and names developer terms only in Developer tools."""

    def test_ship_and_developer_terms(self):
        dev = '<section class="section" id="developer"><p>inkctl and the Firmware watch.</p></section>'
        good = '<section class="section" id="tools"><p>Ink Pages is in beta.</p></section>' + dev
        self.assertEqual(site_figures.copy_problems("x.html", good), [])
        for bad in (good.replace("is in beta", "ships as a beta"), good.replace("is in beta", "was shipped"),
                    good.replace("is in beta", "copies through <code>inkctl</code>"),
                    good.replace("is in beta", "has a firmware watch")):
            with self.subTest(bad):
                self.assertTrue(site_figures.copy_problems("x.html", bad))

    def test_the_home_page_passes(self):
        self.assertEqual(site_figures.copy_problems("index.html", (ROOT / "site/index.html").read_text(encoding="utf-8")), [])


class Subtitle(unittest.TestCase):
    """The line under a page's title, one per page."""

    def test_the_class_marks_only_the_paragraph_under_the_title(self):
        good = '<h1 id="t">Title</h1>\n  <p class="hero-summary">Short line.</p><p>Body text.</p>'
        self.assertEqual(site_figures.subtitle_problems("x.html", good), [])
        self.assertEqual(site_figures.subtitle_problems("x.html", "<h1>T</h1><p>x</p>"), [])
        for bad in (good.replace("<p>Body", '<p class="hero-summary">Body'),
                    '<h1>T</h1><p>x</p><p class="hero-summary">late</p>',
                    '<h1>T</h1><ul class="hero-summary"><li>x</li></ul>'):
            with self.subTest(bad):
                self.assertTrue(site_figures.subtitle_problems("x.html", bad))


if __name__ == "__main__":
    unittest.main()
