#!/usr/bin/env python3
"""Store counts for the owner's product sites (#3146). Copy it unchanged to scripts/store_counts.py in each
repository whose README header lists a published store; bench-setup alignment reports a drifted copy.

    scripts/store_counts.py --site <staged-dir>

Run it in the deploy workflow after scripts/render-download-count.sh. It reads `stores` of
docs/readme/header/count.json, which readme_header.py writes from the published listings of product.json, and
writes into the staged copy of the site:

    store-counts.json                   {"<file>": {"count": N, ...}}, keyed as the pictures, a missing number left out
    readme/<file>-light.svg, -dark.svg  the README header's round pictures, one for each listed store
    index.html                          one link for each number, added to the hero-stats element

How each store gives its number, read from public pages only, with no key and no signed-in session:

    pypi                 pypistats.org's overall downloads without mirrors. It answers 180 days only, so each day
                         is kept in store-counts.json and the total is the sum of every day ever read.
    chrome-web-store     the public "N users" of the listing page.
    claude               the public "N installs" of the claude.com/plugins page, once that page exists.
    mac-app-store        none: App Store Connect gives the number only behind the owner's sign-in, and Apple's
                         program license limits what a developer may publish from its analytics reports.
    microsoft-store      none: the Partner Center analytics API needs a directory application and the owner's sign-in.
    swift-package-index  none: it shows no download count.
    google-fonts, homebrew, chatgpt, antigravity
                         none read: no public count of a listing (a package tap has no analytics).

readme_header.py lists a store only when assets/readme-header/stores.json gives it a `count` word, so a store
with none is never drawn.

A number the store does not give now keeps the one in the published store-counts.json, the address next to
count.json's `published`. Any failure leaves that number out and the script exits 0: a missing count never blocks
a deploy. A number is shown only from SHOWN_FROM, the downloads threshold of landing-pages.md; under it the
picture is an empty one, because the README links to it either way. With no count.json or no `stores` in it,
the script does nothing. Writes only into the staged copy, and refuses the tracked site/ itself.

Exit: 0 written, or nothing to count, or a store gave no number; 2 a usage error.
"""
from __future__ import annotations

import argparse
import json
import math
import re
import sys
import urllib.request
from pathlib import Path

HEADER = Path("docs/readme/header/count.json")
OUTPUT = "store-counts.json"
SHOWN_FROM = 100  # landing-pages.md: downloads from 100
SECONDS = 10
AGENT = "store-counts/1 (+https://github.com)"
NAMESPACE = "http://www.w3.org/2000/svg"
ICON_GRID = 24  # the icons' paths are drawn on a 24-unit square
DOWNLOADS_ICON = "M12 3v12M7 10l5 5 5-5M4 20h16"
USERS_ICON = "M16 20v-1.5a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4V20M10 10.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7M20 20v-1.5a4 4 0 0 0-3-3.9M15 3.6a3.5 3.5 0 0 1 0 6.8"
ICONS = {"users": USERS_ICON}
SUFFIXES = {"K": 1_000, "M": 1_000_000, "B": 1_000_000_000}  # the Chrome Web Store shortens a large number: 22M
PYPI = re.compile(r"https://pypi\.org/project/([A-Za-z0-9._-]+)/?")
PYPISTATS = "https://pypistats.org/api/packages/{}/overall?mirrors=false"


def fetch(url: str) -> str | None:
    """The page or answer at `url`, or None on any failure."""
    request = urllib.request.Request(url, headers={"User-Agent": AGENT, "Accept-Language": "en"})
    try:
        with urllib.request.urlopen(request, timeout=SECONDS) as answer:
            return answer.read().decode("utf-8", "replace")
    except (OSError, ValueError):
        return None


def pypi_days(url: str) -> dict[str, int] | None:
    """Each day's downloads without mirrors, or None."""
    name = PYPI.fullmatch(url)
    text = name and fetch(PYPISTATS.format(name.group(1).lower()))
    if not text:
        return None
    try:
        rows = json.loads(text)["data"]
        days = {row["date"]: row["downloads"] for row in rows if row.get("category") == "without_mirrors"}
    except (ValueError, KeyError, TypeError):
        return None
    if not all(type(count) is int and count >= 0 and re.fullmatch(r"\d{4}-\d\d-\d\d", day) for day, count in days.items()):
        return None
    return days


def page_count(pattern: str, url: str) -> int | None:
    """The number on the page at `url`. `pattern` is the store's `page` in readme-header/stores.json, as read live on
    2026-12-24. shortcut: when a store changes its page, the number goes missing, never wrong; change it there."""
    text = fetch(url)
    found = text and re.search(pattern, text)
    if not found:
        return None
    number, suffix = re.fullmatch(r"([0-9.,]+?)([KMB]?)", found.group(1)).groups()
    try:
        return round(float(number.replace(",", "")) * SUFFIXES.get(suffix, 1))
    except ValueError:
        return None


def read(item: dict, last: dict) -> dict | None:
    """One store's entry of store-counts.json: read now, else the last published one, else None."""
    store, before = item["store"], last.get(item["file"]) if isinstance(last.get(item["file"]), dict) else {}
    if store == "pypi":
        days = {day: count for day, count in (before.get("days") or {}).items() if type(count) is int}
        now = pypi_days(item["url"])
        if now is None and not days:
            return None
        days.update(now or {})
        return {"count": sum(days.values()), "days": dict(sorted(days.items()))}
    count = page_count(item["page"], item["url"]) if item.get("page") else None
    if count is None and type(before.get("count")) is int:
        count = before["count"]
    return {"count": count} if count is not None else None


def published(header: dict) -> dict:
    """The last deploy's store-counts.json, or {}."""
    address = header.get("published", "").rsplit("/", 1)[0] + "/" + OUTPUT
    text = fetch(address) if address.startswith("https://") else None
    try:
        last = json.loads(text) if text else {}
    except ValueError:
        return {}
    return last if isinstance(last, dict) else {}


def picture(header: dict, words: str | None, icon: str) -> dict[str, str]:
    """The round picture for each theme, as render-download-count.sh draws GitHub's; no words, an empty one."""
    size, scale = header["size"], header["size"]["size"] / header["units"]
    height, box, drawn = size["height"], size["icon"], {}
    for theme, tone in header["colors"].items():
        if not words:
            drawn[theme] = '<svg xmlns="%s" width="1" height="%d"/>\n' % (NAMESPACE, height)
            continue
        at, paths = 0, []
        for char in words:
            advance, path = header["letters"][char]
            paths.append('<path transform="translate(%d 0)" d="%s"/>' % (at, path) if path else "")
            at += advance
        left = size["left"] + box + size["gap"]
        width = math.ceil(left + at * scale + size["right"])
        baseline = height / 2 + header["capital"] * scale / 2
        drawn[theme] = (
            '<svg xmlns="{ns}" width="{w}" height="{h}" viewBox="0 0 {w} {h}" role="img" aria-label="{words}"><title>{words}</title>\n'
            '<rect width="{w}" height="{h}" rx="{r:g}" fill="{fill}"/>\n'
            '<path transform="translate({x} {y:g}) scale({s:.4f})" d="{icon}" fill="none" stroke="{text}" stroke-width="{stroke}" '
            'stroke-linecap="round" stroke-linejoin="round"/>\n'
            '<g transform="translate({left} {base:.2f}) scale({k:.4f} -{k:.4f})" fill="{text}">{paths}</g></svg>\n'
        ).format(ns=NAMESPACE, w=width, h=height, words=words, r=height / 2, fill=tone["fill"], text=tone["text"], x=size["left"],
                 y=(height - box) / 2, s=box / ICON_GRID, icon=icon, stroke=size["stroke"], left=left, base=baseline, k=scale, paths="".join(paths))
    return drawn


def add_links(page: Path, links: list[str]) -> None:
    """Adds the links to the hero-stats element, filled by render-download-count.sh or still empty and hidden."""
    if not links or not page.is_file():
        return
    text = page.read_text(encoding="utf-8")
    found = re.search(r'<p class="hero-stats" id="hero-stats"( hidden)?>(.*?)</p>', text, re.DOTALL)
    if not found:
        print("store counts not on the page: it has no hero-stats element", file=sys.stderr)
        return
    filled = '<p class="hero-stats" id="hero-stats">%s%s</p>' % (found.group(2), "".join(links))
    page.write_text(text[:found.start()] + filled + text[found.end():], encoding="utf-8")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--site", required=True, type=Path, help="a staged copy of site/ to write the counts into")
    site = parser.parse_args(argv).site.resolve()
    if not site.is_dir():
        parser.error(f"no staged copy at {site}")
    if Path("site").exists() and site == Path("site").resolve():
        parser.error("write into a staged copy of site/, never site/ itself")
    if not HEADER.is_file():
        return 0
    header = json.loads(HEADER.read_text(encoding="utf-8"))
    stores = header.get("stores") or []
    if not stores:
        return 0
    last = published(header)
    counts, links = {}, []
    (site / "readme").mkdir(exist_ok=True)
    for item in stores:
        entry = read(item, last)
        words = None
        if entry is None:
            print(f"{item['store']} count omitted: the store gave no number", file=sys.stderr)
        else:
            counts[item["file"]] = entry
            if entry["count"] < SHOWN_FROM:
                print(f"{item['store']} count {entry['count']} not shown: under {SHOWN_FROM}", file=sys.stderr)
            else:
                words = "{:,} {}".format(entry["count"], item["words"])
                links.append(f'<a target="_blank" href="{item["url"]}" rel="noopener">{words}</a>')
                print(f"{item['store']} count: {words}", file=sys.stderr)
        for theme, drawn in picture(header, words, ICONS.get(item["words"].rsplit(" ", 1)[-1], DOWNLOADS_ICON)).items():
            (site / "readme" / f"{item['file']}-{theme}.svg").write_text(drawn, encoding="utf-8")
    (site / OUTPUT).write_text(json.dumps(counts, indent=1) + "\n", encoding="utf-8")
    add_links(site / "index.html", links)
    return 0


if __name__ == "__main__":
    sys.exit(main())
