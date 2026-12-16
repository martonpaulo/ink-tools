#!/usr/bin/env python3
"""No visible sentence of the app uses a word the app retired.

The app writes American English, as the Mac does, says «image» as the tablet and Preview do, and
names the tablet's plugin and its own Settings as their screens show them (#896). Every visible
word is in Support/Localizable.xcstrings, which `make strings` fills from the sources, so this
check reads the catalog: each key and each English value. Names in code stay as they are.

    retired_words.py [--catalog PATH]
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path

# A retired word, as a pattern of whole words in any case, and what the app says instead.
RETIRED: tuple[tuple[str, str], ...] = (
    (r"pictures?", "image"),
    (r"colour\w*", "color"),
    (r"grey\w*", "gray"),
    (r"centre[sd]?|centring", "center"),
    (r"cancell(?:ed|ing)", "canceled, canceling"),
    (r"favourite\w*", "favorite"),
    (r"behaviour\w*", "behavior"),
    (r"licence\w*", "license"),
    (r"labell(?:ed|ing)", "labeled, labeling"),
    (r"(?:recogn|organ|synchron|custom|minim|maxim)is(?:e[sd]?|ing|ation)", "the -ize form"),
    (r"send & insert", "Import & Export, the plugin's name on the tablet"),
    (r"tablet settings", "Ink Pages Settings"),
)
PATTERNS = tuple((re.compile(rf"\b(?:{pattern})\b", re.IGNORECASE), instead) for pattern, instead in RETIRED)


def values(entry: object) -> list[str]:
    """Every value below one catalog entry's localization, its plural forms included."""
    if isinstance(entry, dict):
        found = [entry["value"]] if isinstance(entry.get("value"), str) else []
        return found + [value for child in entry.values() for value in values(child)]
    return []


def retired(catalog: dict[str, object]) -> list[str]:
    """One line per sentence of `catalog` that uses a retired word, with the word to use."""
    problems: list[str] = []
    for key, entry in catalog["strings"].items():
        english = entry.get("localizations", {}).get("en", {})
        for sentence in dict.fromkeys([key, *values(english)]):
            for pattern, instead in PATTERNS:
                match = pattern.search(sentence)
                if match:
                    problems.append(f"{match.group(0)!r} in {sentence!r}: use {instead}")
    return problems


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--catalog", default="Support/Localizable.xcstrings")
    args = parser.parse_args(argv)
    problems = retired(json.loads(Path(args.catalog).read_text(encoding="utf-8")))
    for problem in problems:
        print(f"{args.catalog}: {problem}", file=sys.stderr)
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
