#!/usr/bin/env python3
"""Keep the undo map of `docs/undo.md` whole (#849): every action has its row, and no cell is unknown.

    undo_map.py [--root DIR]

The rule that every action can be undone is in `docs/plugin-scope.md` › Rules for every feature; the map
says how each action meets it. This check reads the map's tables and prints one `kind<TAB>detail` line per
problem:

- `missing-feature`: a feature of `docs/tools.json`, of any status, has no row named `<tool> › <feature>`;
- `missing-command`: an edit command of Ink Pages (a `name` of `COMMANDS` or `INSERTS` in
  `apps/ink-pages/extension/page.js`, the four moves from its `ARROWS`) has no row whose Key is that name;
- `unknown`: a cell says «unknown» or is empty;
- `missing-file`: the map, the tool list or the page is not there.

Exit 0 with no problem, 1 with problems, 2 on a bad root. Python's standard library only.
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path

MAP = "docs/undo.md"
TOOLS = "docs/tools.json"
PAGE = "apps/ink-pages/extension/page.js"
HEADER = ("Action", "Key", "What it changes", "Tablet's Undo", "Own undo", "Evidence")
KEY = re.compile(r"`([^`]+)`")
LIST = re.compile(r"^const (?:COMMANDS|INSERTS) = \[", re.M)
NAME = re.compile(r"\bname: '(\w+)'")
ARROWS = re.compile(r"^const ARROWS = \{([^}]*)\}", re.M)
ARROW = re.compile(r"\bArrow(\w+):")
UNKNOWN = re.compile(r"\bunknown\b", re.I)


def rows(text: str) -> list[list[str]]:
    """The body rows of every table of the map whose header is HEADER, each as its cells."""
    found, inside = [], False
    for line in text.splitlines():
        if not line.startswith("|"):
            inside = False
            continue
        cells = [cell.strip() for cell in line.strip().strip("|").split("|")]
        if tuple(cells) == HEADER:
            inside = True
        elif inside and not set("".join(cells)) <= set(":- "):
            found.append(cells)
    return found


def commands(page: str) -> list[str]:
    """The names of Ink Pages' edit commands, as `page.js` lists them."""
    names = []
    for start in LIST.finditer(page):
        depth, end = 0, start.end() - 1
        for end in range(start.end() - 1, len(page)):  # to the bracket that closes the list
            depth += {"[": 1, "]": -1}.get(page[end], 0)
            if depth == 0:
                break
        names += NAME.findall(page[start.end():end])
    arrows = ARROWS.search(page)
    if arrows and "`move${arrow.slice(5)}`" in page:
        names += [f"move{arrow}" for arrow in ARROW.findall(arrows.group(1))]
    return names


def problems(root: Path) -> list[tuple[str, str]]:
    missing = [(kind, rel) for kind, rel in (("missing-file", MAP), ("missing-file", TOOLS), ("missing-file", PAGE))
               if not (root / rel).is_file()]
    if missing:
        return missing
    table = rows((root / MAP).read_text(encoding="utf-8"))
    found = []
    for cells in table:
        if len(cells) != len(HEADER) or any(not cell or UNKNOWN.search(cell) for cell in cells):
            found.append(("unknown", cells[0] if cells else "(empty row)"))
    actions = {cells[0] for cells in table}
    keys = {key for cells in table if len(cells) > 1 for key in KEY.findall(cells[1])}
    tools = json.loads((root / TOOLS).read_text(encoding="utf-8"))
    for tool in tools if isinstance(tools, list) else tools.get("tools", []):
        for feature in tool.get("features", []):
            name = f"{tool['name']} › {feature['name']}"
            if name not in actions:
                found.append(("missing-feature", name))
    for command in commands((root / PAGE).read_text(encoding="utf-8")):
        if command not in keys:
            found.append(("missing-command", command))
    return found


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--root", default=".", help="the repository's folder (default: the current one)")
    root = Path(parser.parse_args(argv).root)
    if not root.is_dir():
        print(f"undo_map: {root} is not a folder", file=sys.stderr)
        return 2
    found = problems(root)
    for kind, detail in found:
        print(f"{kind}\t{detail}")
    return 1 if found else 0


if __name__ == "__main__":
    sys.exit(main())
