#!/usr/bin/env python3
"""Write the core's copy of the tablet's text font, Roboto Regular, as Swift (#976).

    scripts/font_data.py FONT.ttf    # writes NoteFormat/Sources/NoteFormat/FontData.swift

FONT.ttf is Roboto Regular of Roboto 2, the version Android ships, from Google's repository:
https://raw.githubusercontent.com/googlefonts/roboto-2/main/src/hinted/Roboto-Regular.ttf, SHA-256 below,
licensed under the Apache License 2.0 (`NOTICE.md`, `LICENSE-roboto.txt`). The copy keeps only what the
portable text drawing reads, and the names and metrics a font must have: no hinting, no layout tables, and
no outline of a glyph that no character reaches, so the WebAssembly file stays under its limit. Glyph
numbers do not change. Python's standard library only.
Exit codes: 0 written, 1 the font is not the pinned one or not a TrueType font, 2 usage.
"""
from __future__ import annotations

import base64
import hashlib
import itertools
import pathlib
import struct
import sys

SOURCE_SHA256 = "56a45233d29f11b4dfb86d248e921939d115778f87325e7ae8cc108383d6664d"
OUTPUT = pathlib.Path(__file__).resolve().parent.parent / "NoteFormat/Sources/NoteFormat/FontData.swift"
# What the copy keeps: the tables `TrueTypeFont` reads, and the names, metrics and PostScript
# header every TrueType font carries.
KEPT = ("OS/2", "cmap", "glyf", "head", "hhea", "hmtx", "loca", "maxp", "name", "post")
# A composite glyph's flags: two-word arguments, a scale, an x and y scale, a 2 by 2 matrix, more parts,
# instructions after the last part.
ARGS_ARE_WORDS, HAS_SCALE, MORE, HAS_XY_SCALE, HAS_MATRIX, HAS_INSTRUCTIONS = 1, 8, 0x20, 0x40, 0x80, 0x100


def tables(font: bytes) -> dict[str, bytes]:
    """The font's tables by tag."""
    count = struct.unpack(">H", font[4:6])[0]
    found = {}
    for index in range(count):
        tag, _, offset, length = struct.unpack(">4sIII", font[12 + 16 * index : 28 + 16 * index])
        found[tag.decode("latin-1")] = font[offset : offset + length]
    return found


def glyph_ranges(head: bytes, loca: bytes, glyphs: int) -> list[tuple[int, int]]:
    """Each glyph's start and end in `glyf`."""
    long = struct.unpack(">h", head[50:52])[0] == 1
    if long:
        offsets = struct.unpack(f">{glyphs + 1}I", loca[: 4 * (glyphs + 1)])
    else:
        offsets = [2 * value for value in struct.unpack(f">{glyphs + 1}H", loca[: 2 * (glyphs + 1)])]
    return list(itertools.pairwise(offsets))


def reached(cmap: bytes) -> set[int]:
    """The glyphs the Windows Unicode BMP subtable (format 4) maps a character to."""
    found = set()
    for index in range(struct.unpack(">H", cmap[2:4])[0]):
        platform, encoding, offset = struct.unpack(">HHI", cmap[4 + 8 * index : 12 + 8 * index])
        if (platform, encoding) != (3, 1) or struct.unpack(">H", cmap[offset : offset + 2])[0] != 4:
            continue
        count = struct.unpack(">H", cmap[offset + 6 : offset + 8])[0] // 2
        ends = struct.unpack(f">{count}H", cmap[offset + 14 : offset + 14 + 2 * count])
        base = offset + 16 + 2 * count
        starts = struct.unpack(f">{count}H", cmap[base : base + 2 * count])
        deltas = struct.unpack(f">{count}h", cmap[base + 2 * count : base + 4 * count])
        ranges_at = base + 4 * count
        ranges = struct.unpack(f">{count}H", cmap[ranges_at : ranges_at + 2 * count])
        for segment in range(count):
            for code in range(starts[segment], ends[segment] + 1):
                if ranges[segment] == 0:
                    glyph = (code + deltas[segment]) & 0xFFFF
                else:
                    at = ranges_at + 2 * segment + ranges[segment] + 2 * (code - starts[segment])
                    glyph = struct.unpack(">H", cmap[at : at + 2])[0]
                    glyph = (glyph + deltas[segment]) & 0xFFFF if glyph else 0
                found.add(glyph)
    return found


def parts(glyph: bytes) -> list[int]:
    """The glyphs a composite glyph is made of; none for a simple one."""
    if not glyph or struct.unpack(">h", glyph[:2])[0] >= 0:
        return []
    found, at = [], 10
    while True:
        flags, part = struct.unpack(">HH", glyph[at : at + 4])
        found.append(part)
        at += 4 + (4 if flags & ARGS_ARE_WORDS else 2)
        at += 2 if flags & HAS_SCALE else 4 if flags & HAS_XY_SCALE else 8 if flags & HAS_MATRIX else 0
        if not flags & MORE:
            return found


def unhinted(glyph: bytes) -> bytes:
    """`glyph` without its instructions."""
    if not glyph:
        return glyph
    contours = struct.unpack(">h", glyph[:2])[0]
    if contours >= 0:
        at = 10 + 2 * contours
        length = struct.unpack(">H", glyph[at : at + 2])[0]
        return glyph[: at] + b"\0\0" + glyph[at + 2 + length :]
    out, at = bytearray(glyph[:10]), 10
    while True:
        flags = struct.unpack(">H", glyph[at : at + 2])[0]
        size = 4 + (4 if flags & ARGS_ARE_WORDS else 2)
        size += 2 if flags & HAS_SCALE else 4 if flags & HAS_XY_SCALE else 8 if flags & HAS_MATRIX else 0
        out += struct.pack(">H", flags & ~HAS_INSTRUCTIONS) + glyph[at + 2 : at + size]
        at += size
        if not flags & MORE:
            return bytes(out)


def checksum(data: bytes) -> int:
    padded = data + b"\0" * (-len(data) % 4)
    return sum(struct.unpack(f">{len(padded) // 4}I", padded)) & 0xFFFFFFFF


def font_file(kept: dict[str, bytes]) -> bytes:
    """A TrueType file of `kept`, with its table directory, checksums and `head`'s adjustment."""
    tags = sorted(kept)
    count = len(tags)
    power = 1 << (count.bit_length() - 1)
    header = struct.pack(">IHHHH", 0x00010000, count, 16 * power, power.bit_length() - 1, 16 * (count - power))
    offset = 12 + 16 * count
    directory, body = b"", b""
    for tag in tags:
        data = kept[tag]
        directory += struct.pack(">4sIII", tag.encode("latin-1"), checksum(data), offset + len(body), len(data))
        body += data + b"\0" * (-len(data) % 4)
    whole = bytearray(header + directory + body)
    head_at = offset + sum(len(kept[tag]) + (-len(kept[tag]) % 4) for tag in tags[: tags.index("head")])
    struct.pack_into(">I", whole, head_at + 8, (0xB1B0AFBA - checksum(bytes(whole))) & 0xFFFFFFFF)
    return bytes(whole)


def subset(font: bytes) -> bytes:
    found = tables(font)
    glyphs = struct.unpack(">H", found["maxp"][4:6])[0]
    ranges = glyph_ranges(found["head"], found["loca"], glyphs)
    outlines = [found["glyf"][start:end] for start, end in ranges]
    keep = reached(found["cmap"]) | {0}
    waiting = list(keep)
    while waiting:
        for part in parts(outlines[waiting.pop()]):
            if part not in keep:
                keep.add(part)
                waiting.append(part)
    glyf, loca = b"", []
    for number, outline in enumerate(outlines):
        loca.append(len(glyf))
        if number in keep:
            data = unhinted(outline)
            glyf += data + b"\0" * (-len(data) % 4)
    loca.append(len(glyf))
    head = bytearray(found["head"])
    struct.pack_into(">I", head, 8, 0)
    struct.pack_into(">h", head, 50, 1)
    post = bytearray(found["post"][:32])
    struct.pack_into(">I", post, 0, 0x00030000)
    kept = {tag: found[tag] for tag in KEPT}
    kept.update(glyf=glyf, loca=struct.pack(f">{len(loca)}I", *loca), head=bytes(head), post=bytes(post))
    return font_file(kept)


def swift(font: bytes, source_sha256: str) -> str:
    text = base64.b64encode(font).decode("ascii")
    return (
        "// swift-format-ignore-file\n"
        "// Generated by scripts/font_data.py from Roboto Regular 2.001047 of Roboto 2 (#976); never edit by hand.\n"
        "// Copyright 2015 Google Inc. All Rights Reserved. Licensed under the Apache License, Version 2.0:\n"
        "// apps/ink-pages/NOTICE.md and NoteFormat/LICENSE-roboto.txt.\n\n"
        "/// The tablet's text font as TrueType bytes, in base64: what `TrueTypeFont.roboto` reads.\n"
        "enum FontData {\n"
        f"    /// The SHA-256 of the font file this copy was made from.\n"
        f'    static let sourceSHA256 = "{source_sha256}"\n'
        f"    /// The copy's own length in bytes.\n"
        f"    static let length = {len(font)}\n"
        f'    static let roboto = "{text}"\n'
        "}\n"
    )


def main(argv: list[str]) -> int:
    if len(argv) != 1:
        print(__doc__.strip(), file=sys.stderr)
        return 2
    font = pathlib.Path(argv[0]).read_bytes()
    digest = hashlib.sha256(font).hexdigest()
    if digest != SOURCE_SHA256 or font[:4] != b"\0\1\0\0":
        print(f"error: {argv[0]} is not the pinned Roboto Regular (SHA-256 {digest})", file=sys.stderr)
        return 1
    copy = subset(font)
    OUTPUT.write_text(swift(copy, digest), encoding="utf-8")
    print(f"font_data: {len(font)} bytes in, {len(copy)} bytes kept, {OUTPUT.name} written")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
