#!/usr/bin/env python3
"""Check that the site has both pages and that the privacy policy covers every networked plugin (#371).

    site_privacy.py [--root DIR]

The home page `site/index.html` and the privacy policy `site/privacy/index.html` must exist. Each
plugin whose `plugins/<folder>/PluginConfig.json` declares the network permission (named in
`packages/sn-adapter/src/official/plugin.ts`) must have a
heading `<h2 id="<folder>">` in the privacy policy that names the plugin by its `name`, so a plugin
that gains network access cannot ship without saying what it sends and where.

Three more `<h2>` sections must exist, one for each network use or stored secret that is not a plugin
(`SECTIONS`: language pack downloads, the Ink Pages extension, an Import & Export sign-in token, #505), so a page that drops one fails.

The site runs three kinds of client script and no other (#371, #770, #986, #988): a `<script>` that is not JSON-LD loads
a file by `src`, never inline, and that file is `/scripts/main.js` (`LIBRARY_SCRIPT`), the site library's
own, on every page, or under `/callback/` (`SCRIPT_FOLDER`), loaded by a
page under `site/callback/`, the static page that forwards an OAuth redirect to the tablet, or under
`/scripts/` (`DEMO_FOLDER`), loaded by the home page only, its demonstration. Every `.js` file of the site
sits in one of the two folders.

Prints one `missing<TAB>what` line per problem. Exit 0 with none, 1 with problems, 2 on a bad root.
Python's standard library only.
"""
from __future__ import annotations

import argparse
import html
import json
import pathlib
import re
import sys

PAGES = ("site/index.html", "site/privacy/index.html")
PRIVACY = "site/privacy/index.html"
# sn-adapter owns the permission names; this reads the network one from there instead of a copy.
PERMISSIONS = "packages/sn-adapter/src/official/plugin.ts"
# Sections the page must keep whatever the plugins declare: id and heading text (#505).
SECTIONS = {
    "language-packs": "Language pack downloads",
    "ink-pages": "Ink Pages",
    "device-link-token": "Sign-in token sent through Import & Export",
}


def internet_permission(root: pathlib.Path) -> str:
    """The network permission's name, as sn-adapter declares it."""
    match = re.search(r"PERMISSION_INTERNET = '([^']+)'", (root / PERMISSIONS).read_text(encoding="utf-8"))
    if not match:
        raise ValueError(f"{PERMISSIONS} declares no PERMISSION_INTERNET")
    return match.group(1)


def networked_plugins(root: pathlib.Path) -> list[tuple[str, str]]:
    """(folder, display name) of every plugin that declares the network permission."""
    internet = internet_permission(root)
    found = []
    for config in sorted(root.glob("plugins/*/PluginConfig.json")):
        data = json.loads(config.read_text(encoding="utf-8"))
        if internet in data.get("uses-permissions", []):
            found.append((config.parent.name, data["name"]))
    return found


# The site library's script (#988): every page loads it, and it sends nothing.
LIBRARY_SCRIPT = "/scripts/main.js"
# The two places a client script may live, each with the pages that may load it: the sign-in forwarding
# page (#770), and the home page's demonstration (#986).
SCRIPT_FOLDER = "callback/"
DEMO_FOLDER = "scripts/"
DEMO_PAGE = "index.html"
SCRIPT_TAG = re.compile(r"<script\b([^>]*)>", re.IGNORECASE)
SCRIPT_SRC = re.compile(r"""\bsrc\s*=\s*["']([^"']*)["']""", re.IGNORECASE)
JSON_LD = re.compile(r"""\btype\s*=\s*["']application/ld\+json["']""", re.IGNORECASE)


def allowed_script(page: str, source: str) -> bool:
    """True when the page at `page` (relative to site/) may load the script at `source`."""
    if source == LIBRARY_SCRIPT:
        return True
    if source.startswith(f"/{SCRIPT_FOLDER}"):
        return page.startswith(SCRIPT_FOLDER)
    if source.startswith(f"/{DEMO_FOLDER}"):
        return page == DEMO_PAGE
    return False


def script_problems(root: pathlib.Path) -> list[str]:
    """Each client script outside the two folders, each inline one, and each a page may not load (#770, #986)."""
    site = root / "site"
    problems = []
    for path in sorted(site.rglob("*")):
        relative = path.relative_to(site).as_posix()
        if path.suffix == ".js" and not relative.startswith((SCRIPT_FOLDER, DEMO_FOLDER)):
            problems.append(f"site/{relative}: a script file outside site/{SCRIPT_FOLDER} and site/{DEMO_FOLDER}")
        if path.suffix != ".html":
            continue
        for match in SCRIPT_TAG.finditer(path.read_text(encoding="utf-8")):
            attributes = match.group(1)
            if JSON_LD.search(attributes):
                continue
            source = SCRIPT_SRC.search(attributes)
            if not source:
                problems.append(f"site/{relative}: an inline script; only a file under /{SCRIPT_FOLDER} or /{DEMO_FOLDER} may run")
            elif not allowed_script(relative, source.group(1)):
                problems.append(f"site/{relative}: the script {source.group(1)}; a page under site/{SCRIPT_FOLDER} "
                                f"may load one from /{SCRIPT_FOLDER}, and site/{DEMO_PAGE} one from /{DEMO_FOLDER}")
    return problems


def headings(page: str) -> dict[str, str]:
    """Each `<h2 id=...>`'s id and its text, tags removed."""
    pattern = re.compile(r'<h2\s+id="([^"]+)"[^>]*>(.*?)</h2>', re.DOTALL)
    return {match.group(1): html.unescape(re.sub(r"<[^>]+>", "", match.group(2))).strip() for match in pattern.finditer(page)}


def check(root: pathlib.Path) -> list[str]:
    problems = [page for page in PAGES if not (root / page).is_file()]
    if PRIVACY in problems:
        return problems
    found = headings((root / PRIVACY).read_text(encoding="utf-8"))
    for folder, name in networked_plugins(root):
        if found.get(folder) != name:
            problems.append(f'{PRIVACY}: <h2 id="{folder}">{name}</h2>')
    for section, title in SECTIONS.items():
        if found.get(section) != title:
            problems.append(f'{PRIVACY}: <h2 id="{section}">{title}</h2>')
    return problems + script_problems(root)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--root", default=".", help="the repository (default: the current folder)")
    args = parser.parse_args(argv)
    root = pathlib.Path(args.root)
    if not (root / "plugins").is_dir():
        print(f"site_privacy.py: no plugins/ in {root}", file=sys.stderr)
        return 2
    problems = check(root)
    for problem in problems:
        print(f"missing\t{problem}")
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
