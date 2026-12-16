"""The footer's credit line of every site page keeps its names whole (#603).

Each page's footer paragraph holds the credit and the copyright with the licence in two
`footer-part` spans, which `site/styles/main.css` keeps unbroken and, at phone width, puts on a
line each, so «GPL-3.0-or-later» never splits across two lines.
"""
from __future__ import annotations

import pathlib
import re
import unittest

SITE = pathlib.Path(__file__).resolve().parent.parent / "site"
FOOTER = re.compile(r'<footer class="site-footer">.*?<p>(.*?)</p>', re.DOTALL)
PART = re.compile(r'<span class="footer-part">(.*?)</span>', re.DOTALL)


def css_block(css: str, selector: str, after: int = 0) -> str:
    """The declarations of the first rule for `selector` at or after `after`, or "" when none."""
    match = re.compile(re.escape(selector) + r"\s*\{([^}]*)\}").search(css, after)
    return match.group(1) if match else ""


class SiteFooterTest(unittest.TestCase):
    def test_every_page_splits_the_credit_from_the_licence(self) -> None:
        pages = sorted(path for path in SITE.rglob("*.html") if "site-footer" in path.read_text(encoding="utf-8"))
        self.assertTrue(pages)
        for page in pages:
            with self.subTest(page=str(page.relative_to(SITE))):
                footer = FOOTER.search(page.read_text(encoding="utf-8"))
                self.assertIsNotNone(footer)
                parts = PART.findall(footer.group(1))
                self.assertEqual(len(parts), 2)
                self.assertTrue(parts[0].startswith("Developed by "))
                self.assertIn("GPL-3.0-or-later", parts[1])

    def test_the_parts_stay_whole_and_take_a_line_each_at_phone_width(self) -> None:
        css = (SITE / "styles" / "main.css").read_text(encoding="utf-8")
        self.assertIn("white-space: nowrap", css_block(css, ".site-footer .footer-part"))
        phone = css.find("@media (max-width: 520px)")
        self.assertGreaterEqual(phone, 0)
        self.assertIn("display: none", css_block(css, ".site-footer .footer-sep", phone))
        self.assertIn("display: block", css_block(css, ".site-footer .footer-part", phone))


if __name__ == "__main__":
    unittest.main()
