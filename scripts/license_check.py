#!/usr/bin/env python3
"""Refuse a place that states another project licence than the recorded ones (#276, #913).

    license_check.py [--root DIR]

All of Ink Tools is GPL-3.0-or-later; the words and pictures of the site are CC BY-NC-SA 4.0. Reads
every file Git does not ignore, outside node_modules, and refuses:

- a `LICENSE` that is not the official GPL text byte for byte, so GitHub and a reader both know it;
- a `site/LICENSE` that does not name CC BY-NC-SA 4.0 and what it covers and leaves out;
- an `AGENTS.md` `- License:` line, a README or CONTRIBUTING.md `(LICENSE)` link or licence badge, the
  first paragraph of a `NOTICE.md`, an `Info.plist` copyright, a site page's footer or a manifest's
  `license` field that names another licence;
- a file an app ships that differs from its source (COPIES).

Third-party rows and licence texts further down a NOTICE.md are not read: they keep their own.
Prints one `path:line: text` per bad place. Exit 0 pass, 1 a bad place.
"""
import argparse
import hashlib
import json
import plistlib
import re
import subprocess
import sys
from fnmatch import fnmatch
from pathlib import Path

NAME = "GPL-3.0-or-later"
BADGE = "badge/license-GPL--3.0--or--later-"
# https://www.gnu.org/licenses/gpl-3.0.txt, the one text every LICENSE holds.
GPL_SHA256 = "3972dc9744f6499f0f9b2dbf76696f2ae7ad8af9b23dde66d6af86c9dfb36986"
SITE_LICENSE = "site/LICENSE"
# What site/LICENSE must say: its licence, the words and pictures it covers, and the rest's licence.
SITE_TERMS = ("CC BY-NC-SA 4.0", "https://creativecommons.org/licenses/by-nc-sa/4.0/", "words",
              "`media/`", "`social-card.jpg`", NAME)
FOOTER_LINK = re.compile(r'/blob/main/LICENSE"[^>]*>([^<]*)</a>')
# A text an app ships in its package -> the file it copies.
COPIES = {
    "apps/ink-pages/Support/Resources/LICENSE": "LICENSE",
    "apps/ink-pages/Support/Resources/NOTICE.txt": "apps/ink-pages/NOTICE.md",
    "apps/ink-pages/Support/Resources/LICENSE-supernote-tool.txt":
        "apps/ink-pages/NoteFormat/LICENSE-supernote-tool.txt",
}
# The places that must exist, so a deleted file or line is not a pass.
REQUIRED = ("LICENSE", SITE_LICENSE, "AGENTS.md", "README.md", "CONTRIBUTING.md", "NOTICE.md")
SHOWN_CHARS = 80  # how much of a bad line is printed


def files(root):
    """The paths, relative to ROOT, that Git does not ignore, so a scratch clone of third-party code is
    never read; outside a Git checkout, every file. node_modules is never read."""
    listed = subprocess.run(
        ["git", "-C", str(root), "ls-files", "-co", "--exclude-standard"],
        capture_output=True, text=True,
    )
    if listed.returncode == 0:
        found = listed.stdout.splitlines()
    else:
        found = [p.relative_to(root).as_posix() for p in root.rglob("*")]
    return sorted({p for p in found if "node_modules" not in Path(p).parts and (root / p).is_file()})


def lines_naming_another(text, is_statement):
    """The (line number, line) of each statement line that does not name the licence."""
    return [(n, line) for n, line in enumerate(text.splitlines(), 1) if is_statement(line) and NAME not in line]


def licence_text(path, data):
    if path == SITE_LICENSE:
        text = data.decode("utf-8")
        return [(1, f"does not say {term}") for term in SITE_TERMS if term not in text]
    if hashlib.sha256(data).hexdigest() != GPL_SHA256:
        return [(1, f"not the official text of {NAME}")]
    return []


def agents(path, data):
    text = data.decode("utf-8")
    if path == "AGENTS.md" and "\n- License:" not in "\n" + text:
        return [(1, "no «- License:» line")]
    return lines_naming_another(text, lambda line: line.startswith("- License:"))


def linked(path, data):
    """A README or CONTRIBUTING.md: each `(LICENSE)` link names the licence, its badge too."""
    bad, named = [], False
    for n, line in enumerate(data.decode("utf-8").splitlines(), 1):
        if "badge/license-" in line:
            if BADGE not in line:
                bad.append((n, line))
        elif re.search(r"\]\(LICENSE\)", line):
            named = named or NAME in line
            if NAME not in line:
                bad.append((n, line))
    if path in REQUIRED and not named and not bad:
        bad.append((1, f"no link to LICENSE that names {NAME}"))
    return bad


def notice(_path, data):
    """The first paragraph after the title says the licence; what follows is third-party."""
    paragraph = []
    for n, line in enumerate(data.decode("utf-8").splitlines(), 1):
        if line.startswith("#") or (not line.strip() and not paragraph):
            continue
        if not line.strip():
            break
        paragraph.append((n, line))
    if any(NAME in line for _, line in paragraph):
        return []
    return [paragraph[0] if paragraph else (1, "no opening paragraph")]


def info_plist(_path, data):
    said = plistlib.loads(data).get("NSHumanReadableCopyright")
    if said is None or NAME in said:
        return []
    line = next((n for n, text in enumerate(data.decode("utf-8").splitlines(), 1) if said in text), 1)
    return [(line, said)]


def footer(_path, data):
    """A site page with a footer links LICENSE there by the licence's name, whatever the page."""
    text = data.decode("utf-8")
    start = text.find("<footer")
    if start < 0:
        return []
    names = FOOTER_LINK.findall(text, start)
    if names and all(name == NAME for name in names):
        return []
    at = FOOTER_LINK.search(text, start)
    line = text.count("\n", 0, at.start() if at else start) + 1
    return [(line, f"the footer says «{', '.join(names)}», not {NAME}")]


def manifest(_path, data):
    said = json.loads(data).get("license", NAME)
    return [] if said == NAME else [(1, f"license is {said!r}, not {NAME}")]


# Path pattern -> its check, which answers the (line, text) of each bad place.
CHECKS = (
    ("*LICENSE", licence_text),
    ("*AGENTS.md", agents),
    ("*README.md", linked),
    ("CONTRIBUTING.md", linked),
    ("*NOTICE.md", notice),
    ("*Info.plist", info_plist),
    ("site/*.html", footer),
    ("*package.json", manifest),
    ("*PluginConfig.json", manifest),
)


def check(root):
    paths = files(root)
    bad = [f"{path}:1: missing" for path in REQUIRED if path not in paths]
    for path in paths:
        for pattern, rule in CHECKS:
            if fnmatch(path, pattern):
                bad += [f"{path}:{n}: {text.strip()[:SHOWN_CHARS]}" for n, text in rule(path, (root / path).read_bytes())]
    for copy, source in COPIES.items():
        if source in paths and (copy not in paths or (root / copy).read_bytes() != (root / source).read_bytes()):
            bad.append(f"{copy}:1: not a copy of {source}")
    return bad


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--root", default=".")
    bad = check(Path(parser.parse_args().root))
    print("\n".join(bad))
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
