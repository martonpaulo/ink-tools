#!/usr/bin/env python3
"""Refuse a docs/architecture.md tree that misses a subproject folder or an ink-core user (#622).

    architecture_tree.py [--root DIR]

The tree under `## Shared packages` is written by hand, so nothing else compares it with the
folders. This check reads every folder under `plugins/`, `packages/`, `apps/` and `cli/` that holds
a `package.json`, an `AGENTS.md` or a `Makefile`, and fails when the tree has no `<folder>/` line
for it; it also fails when the tree's `ink-core/` line does not name, in its «shared by» list,
every plugin whose source imports `@ink-tools/ink-core`, by its display name (the folder's words in
title case). Prints one line per finding. Exit 0 with none, 1 with findings, 2 on a bad root or a
page with no tree.
"""
import argparse
import re
import sys
from pathlib import Path

sys.dont_write_bytecode = True  # no __pycache__ beside the root scripts, which no gate rule names

AREAS = ("plugins", "packages", "apps", "cli")
MARKERS = ("package.json", "AGENTS.md", "Makefile")
TREE = re.compile(r"^## Shared packages\n(?:(?!^## ).)*?^```[a-z]*\n(.*?)\n```", re.MULTILINE | re.DOTALL)
SHARED_BY = re.compile(r"^\s*ink-core/.*\(shared by ([^)]*)\)", re.MULTILINE)
IMPORT = "@ink-tools/ink-core"
SOURCES = (".ts", ".tsx")
SKIPPED = {"node_modules", "__tests__", "build", "dist"}


def folders(root):
    """(area, name) of every subproject folder under the areas."""
    found = []
    for area in AREAS:
        for child in sorted((root / area).iterdir()) if (root / area).is_dir() else []:
            if child.is_dir() and any((child / marker).is_file() for marker in MARKERS):
                found.append((area, child.name))
    return found


def display(folder):
    """A plugin folder's display name: `smart-pen` is Smart Pen."""
    return " ".join(word.capitalize() for word in folder.split("-"))


def imports_ink_core(plugin):
    for path in plugin.rglob("*"):
        if path.suffix in SOURCES and not SKIPPED & set(path.relative_to(plugin).parts):
            if IMPORT in path.read_text(encoding="utf-8", errors="replace"):
                return True
    return False


def findings(root, page):
    """The finding lines for a page's text against the folders under `root`."""
    tree = TREE.search(page)
    if not tree:
        return None
    block = tree.group(1)
    names = set(re.findall(r"^\s*([A-Za-z0-9_.-]+)/", block, re.MULTILINE))
    found = [f"{area}/{name}: missing from the tree" for area, name in folders(root) if name not in names]
    shared = SHARED_BY.search(block)
    listed = {name.strip() for name in re.split(r",|\band\b", shared.group(1))} if shared else set()
    for area, name in folders(root):
        if area == "plugins" and imports_ink_core(root / area / name) and display(name) not in listed:
            found.append(f"plugins/{name}: imports ink-core, missing from the ink-core line's «shared by»")
    return found


def main(argv=None):
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--root", default=".")
    root = Path(parser.parse_args(argv).root)
    page = root / "docs" / "architecture.md"
    if not page.is_file():
        print(f"architecture_tree: no {page}")
        return 2
    lines = findings(root, page.read_text(encoding="utf-8"))
    if lines is None:
        print("architecture_tree: no tree under ## Shared packages")
        return 2
    for line in lines:
        print(f"architecture_tree: {line}")
    return 1 if lines else 0


if __name__ == "__main__":
    sys.exit(main())
