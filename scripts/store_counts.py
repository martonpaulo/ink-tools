#!/usr/bin/env python3
"""The downloads the stores and package registries count, for a product's one total (#3146, #3351). Copy it unchanged to
scripts/store_counts.py in each repository whose README header lists a published store with a public count;
bench-setup alignment reports a drifted copy.

    store_counts.py total [--days FILE]   print the sum of every store's number; render-download-count.sh adds it
    store_counts.py keep --days FILE      add the days a windowed store shows now to the record, for a daily job

Both read `stores` of docs/readme/header/count.json, which readme_header.py writes from the published listings of
product.json. How each store gives its number, read from public pages only, with no key and no signed-in session:

    pypi                 pypistats.org's overall downloads without mirrors. It answers 180 days only, so the record
                         FILE keeps each day (#3363): {"pypi:<package>": {"<YYYY-MM-DD>": N}}.
    chrome-web-store     the public "N users" of the listing page: weekly users, so a floor of the installs.
    claude               the public "N installs" of the claude.com/plugins page, once that page exists.
    any with `counted`   the store's official number, read by hand behind the owner's sign-in and dated in
                         product.json, while its public page gives none.
    mac-app-store        none: App Store Connect gives the number only behind the owner's sign-in, and Apple's
                         program license limits what a developer may publish from its analytics reports.
    microsoft-store      none: the Partner Center analytics API needs a directory application and the owner's sign-in.
    swift-package-index  none: it shows no download count.
    google-fonts, homebrew, chatgpt, antigravity
                         none read: no public count of a listing (a package tap has no analytics).

readme_header.py lists a store only when assets/readme-header/stores.json gives it a `count` word.

`total` prints nothing and exits 1 when one store gives no number, never a partial sum. A PyPI failure still has
the days in the record. With --days, a record that cannot be read is a failure, because a sum of the last 180 days
alone would lose the older ones.

`keep` stores each day once: a day read again takes the source's newest number, and a day the source no longer
shows keeps its stored one. When a read fails, the record stays as it was and the exit is 1. A FILE that does not
exist yet starts empty; one that is not a record is refused.

Exit: 0 printed or kept, 1 a store or the record gave no number (the reason on stderr), 2 a usage error.
"""
from __future__ import annotations

import argparse
import json
import os
import re
import sys
import tempfile
import urllib.request
from pathlib import Path

HEADER = Path("docs/readme/header/count.json")
SECONDS = 10
AGENT = "store-counts/2 (+https://github.com)"
SUFFIXES = {"K": 1_000, "M": 1_000_000, "B": 1_000_000_000}  # the Chrome Web Store shortens a large number: 22M
PYPI = re.compile(r"https://pypi\.org/project/([A-Za-z0-9._-]+)/?")
PREFIX = "pypi:"  # a package's name in the record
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


def is_days(days: object) -> bool:
    return isinstance(days, dict) and all(re.fullmatch(r"\d{4}-\d\d-\d\d", day) and type(count) is int and count >= 0
                                          for day, count in days.items())


def load(path: Path) -> dict[str, dict[str, int]]:
    """The record at `path`; ValueError when it is not one, OSError when it cannot be read."""
    record = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(record, dict) or not all(is_days(days) for days in record.values()):
        raise ValueError("not a record of days")
    return record


def key(url: str) -> str:
    return PREFIX + PYPI.fullmatch(url).group(1).lower()


def number(item: dict, record: dict) -> int | None:
    """One store's number: a windowed store's days, the kept ones under those read now; else its page's number."""
    if item["store"] == "pypi":
        kept, now = record.get(key(item["url"])), pypi_days(item["url"])
        return None if kept is None and now is None else sum({**(kept or {}), **(now or {})}.values())
    count = page_count(item["page"], item["url"]) if item.get("page") else None
    return item["counted"]["number"] if count is None and "counted" in item else count


def total(stores: list[dict], days: Path | None) -> int:
    try:
        record = load(days) if days else {}
    except (OSError, ValueError) as error:
        print(f"store counts omitted: {days}: {error}", file=sys.stderr)
        return 1
    found = [(item["store"], number(item, record)) for item in stores]
    for store, count in found:
        print(f"{store}: {'no number' if count is None else count}", file=sys.stderr)
    if any(count is None for _, count in found):
        return 1
    print(sum(count for _, count in found))
    return 0


def keep(stores: list[dict], days: Path) -> int:
    try:
        record = load(days) if days.exists() else {}
    except (OSError, ValueError) as error:
        print(f"record unchanged: {days}: {error}", file=sys.stderr)
        return 1
    failed = 0
    for item in stores:
        if item["store"] != "pypi":
            continue
        now = pypi_days(item["url"])
        if now is None:
            print(f"record unchanged for {key(item['url'])}: pypistats.org gave no days", file=sys.stderr)
            failed = 1
            continue
        record[key(item["url"])] = dict(sorted({**record.get(key(item["url"]), {}), **now}.items()))
    text = json.dumps(record, indent=1, sort_keys=True) + "\n"
    if record and (not days.exists() or days.read_text(encoding="utf-8") != text):
        with tempfile.NamedTemporaryFile("w", encoding="utf-8", dir=days.parent, delete=False) as fresh:
            fresh.write(text)
        os.replace(fresh.name, days)
    return failed


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    verbs = parser.add_subparsers(dest="verb", required=True)
    verbs.add_parser("total", help="print the sum of every store's number").add_argument("--days", type=Path, help="the record of days")
    verbs.add_parser("keep", help="add today's days to the record").add_argument("--days", type=Path, required=True, help="the record of days")
    args = parser.parse_args(argv)
    if not HEADER.is_file():
        parser.error(f"no {HEADER}")
    stores = json.loads(HEADER.read_text(encoding="utf-8")).get("stores") or []
    return total(stores, args.days) if args.verb == "total" else keep(stores, args.days)


if __name__ == "__main__":
    sys.exit(main())
