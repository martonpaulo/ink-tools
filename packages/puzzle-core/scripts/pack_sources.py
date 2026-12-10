#!/usr/bin/env python3
"""Download one language's pack sources for build_pack.py (#802), on the build host.

    pack_sources.py CODE --out DIR [--packs FILE]
    pack_sources.py --list [--packs FILE]
    pack_sources.py --index DIR [--packs FILE]
    pack_sources.py --same DIR PREVIOUS_INDEX

`packages/puzzle-core/packs.json` names each language the packs workflow builds and its wiktextract
file; Tatoeba's per-language export follows from the language registry's ISO 639-3 code (or the
entry's own `tatoeba` code, where Tatoeba files the language under another, such as `cmn` for
Chinese), and CLDR's
files from the pinned packages of `registry/languages/sources.json`, checked by their SHA-256. Each
download is streamed to disk, since a wiktextract file can be gigabytes. A URL outside the three
hosts, an HTTP error or a download shorter than its Content-Length exits non-zero, so the workflow
publishes nothing.

Prints one line, `<cldr dir>\t<tatoeba file>\t<wiktextract file>\t<grid|no-grid>`, the three paths
build_pack.py takes and whether the language has a letter grid (an entry's `"grid": false`, #828);
`--list` prints each language's code, one per line. `--index DIR` checks every manifest in DIR
against its pack (bytes and SHA-256), requires one pack per language of the packs file, all of one
version, and writes `DIR/index.json`, the list the site and the tablet read. `--same DIR PREVIOUS`
prints `same` when every pack of DIR's index has the content of the previous release's index, so a
scheduled rebuild with no new data publishes no release, and `changed` otherwise (#828).
"""
from __future__ import annotations

import argparse
import hashlib
import json
import pathlib
import shutil
import sys
import urllib.parse
import urllib.request

HERE = pathlib.Path(__file__).resolve().parent
REPOSITORY = HERE.parent.parent.parent
sys.path.insert(0, str(REPOSITORY / "scripts"))
import language_registry  # noqa: E402
import languages  # noqa: E402

PACKS = HERE.parent / "packs.json"
CLDR_SOURCES = REPOSITORY / "registry" / "languages" / "sources.json"
HOSTS = frozenset({"downloads.tatoeba.org", "kaikki.org", "registry.npmjs.org"})
TATOEBA = "https://downloads.tatoeba.org/exports/per_language/{code}/{code}_sentences.tsv.bz2"
CHUNK = 1 << 20


def load(path: pathlib.Path = PACKS) -> dict:
    return json.loads(path.read_text(encoding="utf-8"))


def entry(code: str, packs: dict) -> dict:
    for item in packs["languages"]:
        if item["code"] == code:
            return item
    raise SystemExit(f"{code}: not in {PACKS.name}")


def checked(url: str) -> str:
    """The URL, when it is HTTPS on one of the build's hosts."""
    parts = urllib.parse.urlsplit(url)
    if parts.scheme != "https" or parts.hostname not in HOSTS:
        raise ValueError(f"{url}: only HTTPS from {', '.join(sorted(HOSTS))}")
    return url


def urls(code: str, packs: dict, registry: dict | None = None) -> dict[str, str]:
    """The language's Tatoeba and wiktextract URLs."""
    return {
        "tatoeba": checked(TATOEBA.format(code=entry(code, packs).get("tatoeba") or languages.apertium(code, registry))),
        "wiktextract": checked(entry(code, packs)["wiktextract"]),
    }


class CheckedRedirects(urllib.request.HTTPRedirectHandler):
    """A redirect stays HTTPS on the build's hosts, or the download fails."""

    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return super().redirect_request(req, fp, code, msg, headers, checked(newurl))


OPENER = urllib.request.build_opener(CheckedRedirects).open


def download(url: str, path: pathlib.Path, opener=OPENER) -> pathlib.Path:
    """Streams the URL to `path`; fails on a body shorter than its Content-Length."""
    request = urllib.request.Request(url, headers={"User-Agent": "ink-tools-packs"})
    path.parent.mkdir(parents=True, exist_ok=True)
    # The timeout bounds each read, not the file, whose stream may take many minutes.
    with opener(request, timeout=language_registry.DOWNLOAD_SECONDS) as response, path.open("wb") as file:
        shutil.copyfileobj(response, file, CHUNK)
        expected = response.headers.get("Content-Length")
    size = path.stat().st_size
    if expected is not None and int(expected) != size:
        raise SystemExit(f"{url}: {size} bytes of {expected}")
    return path


def cldr(code: str, out: pathlib.Path, cache: pathlib.Path | None = None) -> pathlib.Path:
    """The CLDR files build_pack.py reads, from the pinned packages."""
    pins = json.loads(CLDR_SOURCES.read_text(encoding="utf-8"))["packages"]
    root = out / "cldr"
    wanted = {"cldr-misc-full": [f"main/{code}/characters.json"],
              "cldr-transforms": [f"transforms/{code}-ASCII.txt", "transforms/Latin-ASCII.txt"]}
    for name, paths in wanted.items():
        checked(pins[name]["url"])
        files = language_registry.fetch(name, pins[name], cache)
        for inner in paths:
            if inner in files:
                (root / inner).parent.mkdir(parents=True, exist_ok=True)
                (root / inner).write_bytes(files[inner])
    if not (root / "main" / code / "characters.json").is_file():
        raise SystemExit(f"{code}: CLDR has no characters.json")
    return root


def index(out: pathlib.Path, packs: dict) -> pathlib.Path:
    """Checks the built packs and writes `index.json`: one entry per pack, its manifest and name."""
    names = {item["code"]: item["name"] for item in packs["languages"]}
    entries = []
    for path in sorted(out.glob("*.manifest.json")):
        manifest = json.loads(path.read_text(encoding="utf-8"))
        body = (out / manifest["file"]).read_bytes()
        if len(body) != manifest["bytes"] or hashlib.sha256(body).hexdigest() != manifest["sha256"]:
            raise SystemExit(f"{manifest['file']}: differs from {path.name}")
        entries.append({**manifest, "name": names.get(manifest["language"], manifest["language"]),
                        "manifest": path.name})
    built = sorted(e["language"] for e in entries)
    if built != sorted(names):
        raise SystemExit(f"packs built {built}, the packs file names {sorted(names)}")
    versions = {e["version"] for e in entries}
    if len(versions) != 1:
        raise SystemExit(f"more than one version: {sorted(versions)}")
    target = out / "index.json"
    target.write_text(json.dumps({"version": versions.pop(), "packs": entries}, indent=1) + "\n", encoding="utf-8")
    return target


def same(index_path: pathlib.Path, previous_path: pathlib.Path) -> bool:
    """Whether every pack of the index has the content of the previous index, language by language.
    A previous index without `content` (before #828) is never the same."""
    def contents(path: pathlib.Path) -> dict[str, str | None]:
        packs = json.loads(path.read_text(encoding="utf-8"))["packs"]
        return {item["language"]: item.get("content") for item in packs}
    now, before = contents(index_path), contents(previous_path)
    return None not in now.values() and now == before


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("code", nargs="?")
    parser.add_argument("--out", type=pathlib.Path)
    parser.add_argument("--packs", type=pathlib.Path, default=PACKS)
    parser.add_argument("--list", action="store_true")
    parser.add_argument("--index", type=pathlib.Path)
    parser.add_argument("--same", type=pathlib.Path, nargs=2, metavar=("DIR", "PREVIOUS_INDEX"))
    args = parser.parse_args(argv)
    if args.same:
        print("same" if same(args.same[0] / "index.json", args.same[1]) else "changed")
        return 0
    packs = load(args.packs)
    if args.index:
        print(index(args.index, packs))
        return 0
    if args.list:
        print("\n".join(item["code"] for item in packs["languages"]))
        return 0
    if not args.code or not args.out:
        parser.error("CODE and --out are required")
    found = urls(args.code, packs)
    tatoeba = download(found["tatoeba"], args.out / pathlib.PurePosixPath(urllib.parse.urlsplit(found["tatoeba"]).path).name)
    wiktextract = download(found["wiktextract"], args.out / f"{args.code}-wiktextract.jsonl.gz")
    grid = "grid" if entry(args.code, packs).get("grid", True) else "no-grid"
    print(f"{cldr(args.code, args.out)}\t{tatoeba}\t{wiktextract}\t{grid}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
