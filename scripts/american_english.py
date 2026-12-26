#!/usr/bin/env python3
"""Refuse a British spelling in the visible copy of Ink Tools (#932): color, gray, center, recognize.

    american_english.py [--root DIR]

The owner chose American English for every Ink Tools text (2026-12-15). This check reads the copy a person
sees: the string literals of the plugins, the apps, the command line and the shared interface kit
(`SCOPE`), the text of their HTML pages, and the site's source. `BRITISH` holds each British form with the
American one to write. A name fixed by the tablet or a public API stays as it is: `FIXED` lists each such
phrase with its reason, and only there may a British form stand.

shortcut: copy is told from code by its shape: a string literal with a space in it, or the text of an HTML
page; a one-word code value (`'cancelled'`, `aria-labelledby`) is no copy. Upgrade to the copy modules
alone when every tool keeps its words in one.

Reads tracked files only (`git ls-files`). Prints one `path:line: British form; write American form` per
hit. Exit 0 with none, 1 with hits, 2 on a bad root. Python's standard library only.
"""
from __future__ import annotations

import argparse
import re
import subprocess
import sys
from pathlib import Path

# The folders whose copy a person reads, and the site's source.
SCOPE = ("plugins/", "apps/", "cli/", "packages/ui-kit/src/", "site-source/", "docs/tools.json")
CODE = {".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs", ".java", ".kt", ".py", ".swift", ".json"}
PAGE = {".html"}
# The host tools are one file each, with no extension (inkctl).
HOST_TOOL = re.compile(r"^cli/[^/]+/src/[^/.]+$")
# Tests, fixtures, measuring labs and build tools are not copy.
NOT_COPY = re.compile(r"(?:^|/)(?:__tests__|__mocks__|tests?|native-tests|Tests|lab|renders|look|Fixtures|scripts)/|\.test\.")

# Each British form, matched as the start of a word without case, and the American form to write.
BRITISH = {
    "colour": "color",
    "grey": "gray",
    "centre": "center",
    "centred": "centered",
    "recognis": "recogniz",
    "organis": "organiz",
    "normalis": "normaliz",
    "optimis": "optimiz",
    "customis": "customiz",
    "minimis": "minimiz",
    "summaris": "summariz",
    "synchronis": "synchroniz",
    "behaviour": "behavior",
    "favourite": "favorite",
    "licence": "license",
    "dialogue": "dialog",
    "catalogue": "catalog",
    "analyse": "analyze",
    "cancelled": "canceled",
    "cancelling": "canceling",
    "labelled": "labeled",
    "modelled": "modeled",
    "travelled": "traveled",
    "honour": "honor",
    "neighbour": "neighbor",
    "defence": "defense",
    "whilst": "while",
    "judgement": "judgment",
    "artefact": "artifact",
    "metre": "meter",
}
# A word that follows a dot or a hyphen is part of a name, a file's extension or an attribute (`.grey`,
# `aria-labelledby`), not a word of the copy.
WORD = re.compile(r"(?<![\w.-])(%s)[a-z]*" % "|".join(sorted(BRITISH, key=len, reverse=True)), re.IGNORECASE)
# A phrase fixed by the tablet or a public API, with its reason.
FIXED = {
    "colour type": "the PNG specification's name of a header field (ISO/IEC 15948)",
}
STRING = re.compile(r"""'(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"|`(?:\\.|[^`\\])*`""")
TAG = re.compile(r"<[^>]*>")
COMMENT = ("//", "/*", "*", "#")


def is_copy_file(rel: str) -> bool:
    if not rel.startswith(SCOPE) or NOT_COPY.search(rel):
        return False
    suffix = Path(rel).suffix
    return suffix in CODE or suffix in PAGE or bool(HOST_TOOL.match(rel))


def copy_of(rel: str, line: str) -> list[str]:
    """The pieces of copy on one line: its string literals that hold a space, or the text of a page."""
    if Path(rel).suffix in PAGE:
        return [TAG.sub(" ", line)]
    if line.lstrip().startswith(COMMENT):
        return []
    return [literal for literal in (match.group(0) for match in STRING.finditer(line)) if " " in literal.strip("'\"`")]


def hits_in(rel: str, text: str) -> list[tuple[str, int, str]]:
    found = []
    for number, line in enumerate(text.splitlines(), 1):
        for piece in copy_of(rel, line):
            for phrase in FIXED:
                piece = re.sub(re.escape(phrase), " ", piece, flags=re.IGNORECASE)
            found += [(rel, number, match.group(0)) for match in WORD.finditer(piece)]
    return found


def american(form: str) -> str:
    """The American spelling of `form`, a British word as it was written."""
    for british in sorted(BRITISH, key=len, reverse=True):
        if form.lower().startswith(british):
            spelled = BRITISH[british] + form[len(british):]
            return spelled.capitalize() if form[0].isupper() else spelled
    return form


def tracked(root: Path) -> list[str]:
    result = subprocess.run(["git", "-C", str(root), "ls-files", "-z"], capture_output=True, check=False)
    if result.returncode != 0:
        raise RuntimeError(result.stderr.decode(errors="replace").strip() or f"git ls-files exited {result.returncode}")
    return [rel for rel in result.stdout.decode().split("\0") if rel]


def hits(root: Path) -> list[tuple[str, int, str]]:
    """The (path, line, British form) of every British spelling in the visible copy under root."""
    found = []
    for rel in tracked(root):
        path = root / rel
        if not is_copy_file(rel) or path.is_symlink() or not path.is_file():
            continue
        found += hits_in(rel, path.read_text(encoding="utf-8", errors="replace"))
    return found


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--root", default=".", help="the Git checkout to read (default: the current folder)")
    root = Path(parser.parse_args(argv).root)
    if not (root / ".git").exists():
        print(f"american_english: {root} is not a Git checkout", file=sys.stderr)
        return 2
    try:
        found = hits(root)
    except RuntimeError as error:
        print(f"american_english: {error}", file=sys.stderr)
        return 2
    for rel, number, form in found:
        print(f"{rel}:{number}: {form}; write {american(form)} (#932)")
    return 1 if found else 0


if __name__ == "__main__":
    sys.exit(main())
