#!/usr/bin/env python3
"""Writes `src/data/stroke-font.json`, the single-line font «Break Apart» draws a text box with
(#711), from EMS Readability's SVG font as the npm package hersheytext 2.0.0 ships it
(`svg_fonts/EMSReadability.svg`, SIL Open Font License 1.1, NOTICE.md). The file is checked against
its pinned SHA-256, so a changed upstream never slips in.

    python3 scripts/build_stroke_font.py <EMSReadability.svg>

Each glyph keeps its advance and its path in font units (y up, 1000 to the em), as the SVG has them.
"""
from __future__ import annotations

import hashlib
import html
import json
import re
import sys
from pathlib import Path

SHA256 = "eebece4f2a47b9d3a8f40cab2b0f689ca60902997abd5c81064ef0d2a3a05522"
OUT = Path(__file__).resolve().parent.parent / "src" / "data" / "stroke-font.json"
FACE = re.compile(
    r'<font-face[^>]*units-per-em="(?P<em>\d+)"[^>]*ascent="(?P<ascent>-?\d+)"[^>]*descent="(?P<descent>-?\d+)"', re.S
)
DEFAULT_ADVANCE = re.compile(r'<font id="[^"]*" horiz-adv-x="(\d+)"')
GLYPH = re.compile(r'<glyph unicode="([^"]*)"[^>]*?horiz-adv-x="([\d.]+)"(?:[^>]*? d="([^"]*)")?')


def build(svg: bytes) -> dict:
    digest = hashlib.sha256(svg).hexdigest()
    if digest != SHA256:
        raise SystemExit("stroke font: SHA-256 %s, expected %s" % (digest, SHA256))
    text = svg.decode("utf-8")
    face = FACE.search(text)
    if not face:
        raise SystemExit("stroke font: no font-face with units-per-em, ascent and descent")
    glyphs = {}
    for unicode, advance, path in GLYPH.findall(text):
        char = html.unescape(unicode)
        if len(char) == 1:
            glyphs[char] = [float(advance), path]
    return {
        "source": "EMS Readability, hersheytext 2.0.0 svg_fonts/EMSReadability.svg, SIL OFL 1.1",
        "unitsPerEm": int(face.group("em")),
        "ascent": int(face.group("ascent")),
        "descent": int(face.group("descent")),
        "advance": float(DEFAULT_ADVANCE.search(text).group(1)),
        "glyphs": glyphs,
    }


def main(argv: list[str]) -> int:
    if len(argv) != 2:
        print(__doc__, file=sys.stderr)
        return 2
    font = build(Path(argv[1]).read_bytes())
    OUT.write_text(json.dumps(font, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")
    print("stroke font: %d glyphs -> %s" % (len(font["glyphs"]), OUT))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
