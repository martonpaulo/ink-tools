#!/usr/bin/env python3
"""Every String(localized:) key in the app's sources has its entry in the String Catalog.

`make strings` adds a new key to Support/Localizable.xcstrings only when someone runs it, and a key
left out shows its English words in the app but compiles into no table, so nothing failed when
seven keys of #327 and #357 were left out (fixed in 01aa48c0). This check reads the calls in the
sources, with no compiler: each literal becomes the key the compiler makes, an interpolation
`\\(...)` standing for any format specifier (`%@`, `%lld`, `%1$@`), and the key must match a
catalog entry.

    catalog_keys.py [--catalog PATH] SOURCE_DIR...
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path

CALL = re.compile(r"String\(\s*localized:\s*")
SPECIFIER = r"%(?:\d+\$)?(?:@|ll[du]|l?[dufi]|lf|f|ld)"
UNICODE_OPENING = len("\\u{")
ESCAPES = {"n": "\n", "t": "\t", "r": "\r", "0": "\0", '"': '"', "'": "'", "\\": "\\"}


class LiteralError(ValueError):
    """A localized call whose first argument is not one plain string literal."""


def _skip_string(text: str, start: int) -> int:
    """The index after the string literal starting at `start` (a `"`), interpolations included."""
    index = start + 1
    while index < len(text):
        char = text[index]
        if char == "\\":
            if text.startswith("\\(", index):
                index = _skip_interpolation(text, index + 2)
                continue
            index += 2
            continue
        if char == '"':
            return index + 1
        if char == "\n":
            raise LiteralError("a string literal ends at a line break")
        index += 1
    raise LiteralError("a string literal does not end")


def _skip_interpolation(text: str, start: int) -> int:
    """The index after the `)` closing an interpolation whose body starts at `start`."""
    depth = 1
    index = start
    while index < len(text):
        char = text[index]
        if char == '"':
            index = _skip_string(text, index)
            continue
        if char == "(":
            depth += 1
        elif char == ")":
            depth -= 1
            if depth == 0:
                return index + 1
        index += 1
    raise LiteralError("an interpolation does not end")


def _body(text: str, start: int) -> str:
    """The raw source between the quotes of the literal starting at `start`, a multi-line one
    dedented by its closing delimiter's indentation, as the compiler reads it."""
    if text.startswith('"""', start):
        opening = text.index("\n", start) + 1
        closing = text.index('"""', opening)
        last = text.rindex("\n", opening - 1, closing) + 1
        indent = text[last:closing]
        if indent.strip():
            raise LiteralError("a multi-line literal whose closing delimiter is not on its own line")
        lines = text[opening : last - 1].split("\n") if last > opening else []
        return "\n".join(line.removeprefix(indent) for line in lines)
    if start >= len(text) or text[start] != '"':
        raise LiteralError("the key is not a string literal")
    end = _skip_string(text, start)
    return text[start + 1 : end - 1]


def key_pattern(text: str, start: int) -> re.Pattern[str]:
    """The catalog key, as a pattern, of the string literal starting at `start`."""
    body = _body(text, start)
    parts: list[str] = []
    index = 0
    while index < len(body):
        char = body[index]
        if char == "\\":
            follower = body[index + 1 : index + 2]
            if follower == "(":
                index = _skip_interpolation(body, index + 2)
                parts.append(SPECIFIER)
                continue
            if follower == "\n":
                index += 2
                continue
            if follower == "u":
                end = body.index("}", index)
                parts.append(re.escape(chr(int(body[index + UNICODE_OPENING : end], 16))))
                index = end + 1
                continue
            parts.append(re.escape(ESCAPES.get(follower, follower)))
            index += 2
            continue
        parts.append("%%?" if char == "%" else re.escape(char))
        index += 1
    return re.compile("".join(parts))


def _shown(pattern: re.Pattern[str]) -> str:
    """The key as a person reads it: `%@` for each interpolation, no pattern escapes."""
    words = pattern.pattern.replace(SPECIFIER, "%@").replace("%%?", "%")
    return re.sub(r"\\(.)", r"\1", words, flags=re.DOTALL)


def calls(source: str) -> list[tuple[int, re.Pattern[str] | LiteralError]]:
    """Each localized call of one source file: its line and its key pattern, or why it has none."""
    found: list[tuple[int, re.Pattern[str] | LiteralError]] = []
    for match in CALL.finditer(source):
        line_start = source.rfind("\n", 0, match.start()) + 1
        if "//" in source[line_start : match.start()]:
            continue  # a comment that names the call
        line = source.count("\n", 0, match.start()) + 1
        try:
            found.append((line, key_pattern(source, match.end())))
        except LiteralError as error:
            found.append((line, error))
    return found


def missing(sources: list[Path], keys: set[str]) -> list[str]:
    """One line per call whose key has no catalog entry, or whose key cannot be read."""
    problems: list[str] = []
    for path in sources:
        for line, pattern in calls(path.read_text(encoding="utf-8")):
            if isinstance(pattern, LiteralError):
                problems.append(f"{path}:{line}: {pattern}")
            elif not any(pattern.fullmatch(key) for key in keys):
                problems.append(f"{path}:{line}: no catalog entry for {_shown(pattern)!r}; run make strings")
    return problems


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--catalog", default="Support/Localizable.xcstrings")
    parser.add_argument("sources", nargs="+", type=Path)
    args = parser.parse_args(argv)
    keys = set(json.loads(Path(args.catalog).read_text(encoding="utf-8"))["strings"])
    files = sorted(file for folder in args.sources for file in folder.rglob("*.swift"))
    problems = missing(files, keys)
    for problem in problems:
        print(problem, file=sys.stderr)
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
