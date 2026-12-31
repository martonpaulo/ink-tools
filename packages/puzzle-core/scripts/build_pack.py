#!/usr/bin/env python3
"""Build one language's Puzzles pack from public data, with no code per language (#484).

    build_pack.py --language CODE --cldr DIR --tatoeba FILE --wiktextract FILE --out DIR [--version V] [--no-grid] [--extra-letters LETTERS]

Every input is a local file: the build host downloads them first (they are large, and the cloud
session's proxy refuses two of the hosts). Each language is read the same way:

- **Alphabet**: CLDR's `index` exemplar characters of the language
  (`<cldr>/main/<code>/characters.json`, from the `cldr-misc-full` package), the letters a grid
  shows.
- **Folding**: a letter of the alphabet stays; any other letter goes through the language's own
  CLDR transform to ASCII when CLDR has one (`<cldr>/transforms/<code>-ASCII.txt`, from the
  `cldr-transforms` package), then `Latin-ASCII.txt`, then loses its combining marks. A word with
  a letter still outside the alphabet is dropped.
- **Words**: the Tatoeba per-language sentence export (`id`, language, text; `.bz2` or plain), the
  number of sentences each folded word stands in, most frequent first. Only the counts are kept.
  A run of letters of a script written without spaces (Han, kana, Thai) that Wiktionary does not
  have whole is split into the longest words Wiktionary has, from its start (#828).
- **No letter grid** (`--no-grid`, Japanese, Chinese and Korean, #828): the pack says `grid: false`, its
  alphabet is empty and its words keep their own letters, unfolded; the letter-grid games read the
  flag and show themselves unavailable (#506).
- **Dictionary**: a wiktextract JSONL (`.gz` read as it is), of the language alone or of every
  language, as kaikki.org publishes it. A word stays
  only when Wiktionary has it; a word whose every entry is a proper noun (`pos` `name`) is dropped,
  and a word with at least half of its senses tagged `vulgar` or `offensive` is dropped and kept in
  the pack's `avoid` list, which a word search's filler never spells. The first gloss of a word's first other
  sense is its clue, unless the gloss writes the word itself (`casa (approfondimento)`), as a clue must
  never hold its own answer (#802). No other filter: the sources' own tags decide (owner, 2026-11-27).
  A clue too long for a cell ends after a whole word, with «…» (#1050).
- **Translations** (#1050): the same entries' translations into each other language of `packs.json`,
  at most three a language, each with its romanization when Wiktionary gives one.

Format 2 of the pack adds `translations`: `{"es": {"CASA": [["casa"], ["hogar"]]}}`, the target's
code, the word's key and each translation, its reading second. `packages/pack-store/src/content.ts`
is the one reader; it still reads format 1, which has no such table.

The pack is `<out>/<code>-<version>.json` with `<out>/<code>-<version>.manifest.json` beside it:
the pack's SHA-256 and size, the scripts its letters are written in, each source with its file's SHA-256 and licence, so the tablet checks
the download and shows its size first (#503). The manifest's `content` is the SHA-256 of the pack
without its version, so a rebuild that changed nothing is known as one (#828). A pack with no word
fails the build: an empty pack is never published.
"""
from __future__ import annotations

import argparse
import bz2
import collections
import datetime
import gzip
import hashlib
import json
import pathlib
import re
import sys
import unicodedata
from collections.abc import Iterator

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from build_word_lists import AVOID_MIN_LETTERS, MAX_WORDS, MIN_LETTERS, MIN_SENTENCES, TATOEBA_FIELDS, score  # noqa: E402

FORMAT = 2
PACKS = pathlib.Path(__file__).resolve().parent.parent / "packs.json"
WORD = re.compile(r"[^\W\d_]+(?:['’][^\W\d_]+)*")
APOSTROPHE = re.compile(r"['’]")
LETTERS = re.compile(r"[^\W\d_]+")
PROPER_POS = "name"  # wiktextract's part of speech for a proper noun
AVOID_TAGS = frozenset({"vulgar", "offensive"})
# The longest clue a pack keeps, in characters; the crossword's own fit check decides what a grid shows.
# shortcut: a guess at two short lines; set it from the clue cell's measured fit (#400) on the Mac run.
CLUE_CHARACTERS = 84
CUT = "…"
# The most translations of one word a pack keeps in each language.
TRANSLATIONS = 3
# The scripts written without spaces between words, by the first word of a letter's Unicode name.
UNSPACED = frozenset({"CJK", "HIRAGANA", "KATAKANA", "THAI", "LAO", "KHMER", "MYANMAR"})
# The longest word, in letters, the split of an unspaced run looks up.
# shortcut: longest match on Wiktionary's words, not ICU's dictionary; use ICU when a pack's words read wrong.
LONGEST_WORD = 8

LICENCES = {
    "cldr": "Unicode-3.0",
    "tatoeba": "CC-BY-2.0-FR",
    "wiktextract": "CC-BY-SA-4.0",
}

# ---------- CLDR ----------
# One CLDR reader and one fold for every tool: the language registry's (#500).
REPOSITORY = pathlib.Path(__file__).resolve().parent.parent.parent.parent
sys.path.insert(0, str(REPOSITORY / "scripts"))
import languages  # noqa: E402
from language_registry import transform_rules, unicode_set, upper_table  # noqa: E402


def alphabet(cldr: pathlib.Path, code: str, extra: str = "") -> list[str]:
    """The language's grid letters: CLDR's `index` set, upper case, in its order. `extra` adds letters
    the index lacks (Esperanto's «Ŭ», #1040), each after the letter it is written on, else last."""
    path = cldr / "main" / code / "characters.json"
    data = json.loads(path.read_text(encoding="utf-8"))
    index = data["main"][code]["characters"]["index"]
    letters = [unicodedata.normalize("NFC", item).upper() for item in unicode_set(index)]
    for letter in unicodedata.normalize("NFC", extra).upper():
        if letter in letters:
            continue
        base = unicodedata.normalize("NFD", letter)[0]
        letters.insert(letters.index(base) + 1 if base in letters else len(letters), letter)
    return letters


def facts(cldr: pathlib.Path, code: str, extra: str = "") -> dict:
    """The language in the registry's shape, read from the CLDR files the build was given."""
    entry: dict = {"letters": alphabet(cldr, code, extra)}
    own = cldr / "transforms" / f"{code}-ASCII.txt"
    if own.is_file():
        entry["fold"] = upper_table(transform_rules(own.read_text(encoding="utf-8")))
    latin = cldr / "transforms" / "Latin-ASCII.txt"
    table = upper_table(transform_rules(latin.read_text(encoding="utf-8"))) if latin.is_file() else {}
    return {"languages": {code: entry}, "latinAscii": table, "exceptions": {}}


def extra_letters(code: str, packs: pathlib.Path = PACKS) -> str:
    """The letters `packs.json` adds to the language's CLDR index («Ŭ» for Esperanto, #1040), or none."""
    for item in json.loads(packs.read_text(encoding="utf-8"))["languages"]:
        if item["code"] == code:
            return item.get("letters", "")
    return ""


def fold(word: str, code: str, known: dict, grid: bool = True) -> str | None:
    """The word in the grid's letters, or None when a letter has no place in it or it is too short.
    Without a grid, the word in its own letters, upper case."""
    if not grid:
        return unicodedata.normalize("NFC", word).upper()
    folded = languages.fold(word, code, known)
    return folded if folded is not None and len(folded) >= MIN_LETTERS else None


def unspaced(text: str) -> bool:
    """Whether every letter of the text is of a script written without spaces between words."""
    return bool(text) and all(unicodedata.name(ch, "").split(" ")[0] in UNSPACED for ch in text)


def split(run: str, known: set[str]) -> list[str]:
    """An unspaced run as the longest words Wiktionary has, from its start; a letter that starts no
    word stands alone, so the words after it are still found."""
    out, start = [], 0
    while start < len(run):
        end = next((end for end in range(min(len(run), start + LONGEST_WORD), start + 1, -1)
                    if run[start:end] in known), start + 1)
        out.append(run[start:end])
        start = end
    return out


# ---------- Tatoeba and wiktextract ----------


OPENERS = {".bz2": bz2.open, ".gz": gzip.open}


def lines(path: pathlib.Path) -> Iterator[str]:
    """The lines of a plain, `.bz2` or `.gz` file, one at a time: a source can be larger than memory."""
    with OPENERS.get(path.suffix, open)(path, "rt", encoding="utf-8") as file:
        yield from file


def sentences(path: pathlib.Path) -> Iterator[str]:
    """The texts of a Tatoeba per-language export: one `id`, language, text line each."""
    for line in lines(path):
        parts = line.rstrip("\r\n").split("\t")
        if len(parts) >= TATOEBA_FIELDS:
            yield parts[2]


class Dictionary:
    """What the wiktextract JSONL says about each lower-case word."""

    def __init__(self) -> None:
        self.known: set[str] = set()
        self.common: set[str] = set()  # has an entry that is not a proper noun
        self.senses: dict[str, list[int]] = {}  # per word, [senses tagged offensive, senses]
        self.clues: dict[str, str] = {}
        self.translations: dict[str, list[dict]] = {}  # per word, the entries of the languages asked for

    @classmethod
    def read(cls, path: pathlib.Path, code: str, targets: frozenset[str] = frozenset()) -> "Dictionary":
        """The entries of the language. A file of every language (kaikki's raw data) is filtered by
        each entry's `lang_code`; an entry without one belongs to a file of one language. `targets`
        are the codes Wiktionary may file a wanted translation under."""
        words = cls()
        for line in lines(path):
            if not line.strip():
                continue
            entry = json.loads(line)
            word = entry.get("word")
            if not isinstance(word, str) or not word or entry.get("lang_code", code) != code:
                continue
            words.add(word.lower(), entry)
            words.translate(word.lower(), entry, targets)
        return words

    @property
    def avoid(self) -> set[str]:
        """The offensive words: those with at least half of their senses tagged. One slang sense of an
        everyday word (such as «cat» or «can») does not make it offensive."""
        return {word for word, (tagged, total) in self.senses.items() if tagged and tagged * 2 >= total}

    def translate(self, word: str, entry: dict, targets: frozenset[str]) -> None:
        """Keeps the entry's translations into the wanted languages; a proper noun's are left out."""
        if entry.get("pos") == PROPER_POS:
            return
        found = [t for t in entry.get("translations") or []
                 if isinstance(t, dict) and translation_code(t) in targets and isinstance(t.get("word"), str) and t["word"].strip()]
        if found:
            self.translations.setdefault(word, []).extend(found)

    def add(self, word: str, entry: dict) -> None:
        self.known.add(word)
        senses = [s for s in entry.get("senses") or [] if isinstance(s, dict)]
        if entry.get("pos") == PROPER_POS:
            return
        whole = bool(AVOID_TAGS & set(entry.get("tags") or []))
        count = self.senses.setdefault(word, [0, 0])
        for sense in senses or [{}]:
            count[0] += whole or bool(AVOID_TAGS & set(sense.get("tags") or []))
            count[1] += 1
        self.common.add(word)
        if word not in self.clues:
            for sense in senses:
                glosses = [g for g in sense.get("glosses") or [] if isinstance(g, str) and g.strip()]
                if glosses and not names(glosses[0], word):
                    self.clues[word] = shorten(glosses[0].strip())
                    break


def translation_code(entry: dict) -> str | None:
    """The language a translation is filed under: `lang_code`, or `code` in an older extraction."""
    return entry.get("lang_code") or entry.get("code")


def shorten(gloss: str) -> str:
    """The gloss, or its first whole words and «…» when it is longer than a clue may be (#1050). A
    gloss with no space to cut at, of a script written without them, is cut between letters."""
    if len(gloss) <= CLUE_CHARACTERS:
        return gloss
    room = CLUE_CHARACTERS - len(CUT)
    end = max((at for at, letter in enumerate(gloss[:room + 1]) if letter.isspace()), default=room)
    whole = gloss[:end]
    return whole.rstrip(" ,;:.([-–—") + CUT


def bare(text: str) -> str:
    """Lower case with no combining marks: «Café» and «cafe» are one word to a reader of a clue."""
    return "".join(c for c in unicodedata.normalize("NFD", text) if not unicodedata.combining(c)).lower()


def names(gloss: str, word: str) -> bool:
    """Whether a gloss writes the word it explains, which would give the answer away (#802). An
    unspaced word is looked for anywhere in the gloss, which has no spaces to split at (#828)."""
    if unspaced(word):
        return bare(word) in bare(gloss)
    return bare(word) in {bare(part) for part in LETTERS.findall(gloss)}


def tokens(sentence: str, words: Dictionary) -> list[str]:
    """The lower-case words of a sentence. A word with an apostrophe counts whole when Wiktionary
    has it, else each of its parts does (an elision such as l'acqua), so no language needs a rule.
    A part before an apostrophe that Wiktionary writes with it (qu') is the clipped word, not a word."""
    out = []
    for match in WORD.finditer(unicodedata.normalize("NFC", sentence)):
        token = match.group().lower()
        if token not in words.known and unspaced(token):
            out.extend(split(token, words.known))
        elif APOSTROPHE.search(token) and token not in words.known:
            *clipped, last = APOSTROPHE.split(token)
            out.extend(part for part in clipped if part and not {f"{part}'", f"{part}’"} & words.known)
            if last:
                out.append(last)
        else:
            out.append(token)
    return out


def target_codes(code: str, packs: pathlib.Path = PACKS) -> dict[str, list[str]]:
    """Each other language of `packs.json`, with the codes Wiktionary may file its words under: the
    exact one first (`cmn`, the entry's `tatoeba` code), then the language's own (`zh`, which also
    holds the other Chinese languages)."""
    items = json.loads(packs.read_text(encoding="utf-8"))["languages"]
    return {item["code"]: list(dict.fromkeys([item.get("tatoeba", item["code"]), item["code"]]))
            for item in items if item["code"] != code}


def translated(entries: list[dict], codes: list[str]) -> list[list[str]]:
    """A word's translations into one language, best first, each once: `[text]`, or `[text, reading]`
    when Wiktionary romanizes it. The first code that has any answers alone."""
    for code in codes:
        out: dict[str, list[str]] = {}
        for entry in entries:
            if translation_code(entry) != code:
                continue
            text = unicodedata.normalize("NFC", entry["word"].strip())
            # Some editions join two readings as «píngguǒ), (línqín»: the first is the word's.
            reading = str(entry.get("roman") or "").split(")")[0].strip()
            out.setdefault(text, [text, reading] if reading and reading != text else [text])
        if out:
            return list(out.values())[:TRANSLATIONS]
    return []


# ---------- the pack ----------


def build(code: str, cldr: pathlib.Path, tatoeba: pathlib.Path, wiktextract: pathlib.Path,
          grid: bool = True, extra: str = "", targets: dict[str, list[str]] | None = None) -> dict:
    known = facts(cldr, code, extra)
    targets = target_codes(code) if targets is None else targets
    words = Dictionary.read(wiktextract, code, frozenset(c for codes in targets.values() for c in codes))
    offensive = words.avoid
    counts: collections.Counter = collections.Counter()
    for sentence in sentences(tatoeba):
        counts.update(set(tokens(sentence, words)))
    avoid = {f for w in offensive if (f := fold(w, code, known, grid)) and len(f) >= AVOID_MIN_LETTERS}
    merged: collections.Counter = collections.Counter()
    clues: dict[str, str] = {}
    spellings: dict[str, list[str]] = {}  # the written words each folded word stands for
    for word, n in counts.items():
        if word not in words.common or word in offensive:
            continue
        folded = fold(word, code, known, grid)
        if folded is None or folded in avoid:
            continue
        merged[folded] += n
        spellings.setdefault(folded, []).append(word)
        clue = words.clues.get(word)
        # Folded words merge (café, cafe), so the clue is checked against the folded answer too (#802).
        if clue and not names(clue, folded) and folded not in {fold(part, code, known, grid) for part in LETTERS.findall(clue)}:
            clues.setdefault(folded, clue)
    ranked = [w for w, n in sorted(merged.items(), key=lambda item: (-item[1], item[0])) if n >= MIN_SENTENCES]
    ranked = ranked[:MAX_WORDS]
    if not ranked:
        raise SystemExit(f"{code}: no word is in both Tatoeba and Wiktionary; no pack")
    # The most frequent spelling of a folded word gives its translations first (café before cafe).
    entries = {folded: [entry for word in sorted(spellings[folded], key=lambda word: (-counts[word], word))
                        for entry in words.translations.get(word, [])] for folded in ranked}
    tables = {target: {folded: found for folded in ranked if (found := translated(entries[folded], codes))}
              for target, codes in sorted(targets.items())}
    return {
        "format": FORMAT,
        "language": code,
        "grid": grid,
        "alphabet": "".join(known["languages"][code]["letters"]) if grid else "",
        "words": ranked,
        "scores": [score(rank, len(ranked)) for rank in range(1, len(ranked) + 1)],
        "clues": {w: clues[w] for w in ranked if w in clues},
        "avoid": sorted(avoid),
        "translations": {target: table for target, table in tables.items() if table},
    }


def sha256(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def file_sha256(path: pathlib.Path) -> str:
    with path.open("rb") as file:
        return hashlib.file_digest(file, "sha256").hexdigest()


def source(kind: str, path: pathlib.Path) -> dict:
    return {"source": kind, "file": path.name, "sha256": file_sha256(path), "licence": LICENCES[kind]}


def cldr_files(cldr: pathlib.Path, code: str) -> list[pathlib.Path]:
    names = [cldr / "main" / code / "characters.json", cldr / "transforms" / f"{code}-ASCII.txt",
             cldr / "transforms" / "Latin-ASCII.txt"]
    return [path for path in names if path.is_file()]


def scripts(alphabet: str) -> list[str]:
    """The Unicode scripts the pack's letters are written in, so the tablet knows which fonts it needs
    (decision row of 2026-11-27): the first word of each letter's Unicode name, «LATIN» as «Latin»."""
    return sorted({unicodedata.name(letter[0]).split(" ")[0].title() for letter in alphabet if letter.isalpha()})


def letters(pack: dict) -> str:
    """The letters a pack is written in: its alphabet, or its words' letters when it has no grid."""
    return pack["alphabet"] if pack["grid"] else "".join(sorted(set("".join(pack["words"]))))


def write(out: pathlib.Path, pack: dict, version: str, sources: list[dict]) -> pathlib.Path:
    """Writes the pack and its manifest; answers the manifest's path."""
    out.mkdir(parents=True, exist_ok=True)
    stem = f"{pack['language']}-{version}"
    body = (json.dumps({**pack, "version": version}, ensure_ascii=False, separators=(",", ":")) + "\n").encode("utf-8")
    content = json.dumps(pack, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    (out / f"{stem}.json").write_bytes(body)
    manifest = {
        "format": FORMAT,
        "language": pack["language"],
        "version": version,
        "file": f"{stem}.json",
        "bytes": len(body),
        "sha256": sha256(body),
        "content": sha256(content),
        "grid": pack["grid"],
        "words": len(pack["words"]),
        "scripts": scripts(letters(pack)),
        "sources": sources,
        "licences": sorted({s["licence"] for s in sources}),
    }
    path = out / f"{stem}.manifest.json"
    path.write_text(json.dumps(manifest, indent=1) + "\n", encoding="utf-8")
    return path


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("--language", required=True, help="the BCP 47 language code, as CLDR names its folder")
    parser.add_argument("--cldr", type=pathlib.Path, required=True)
    parser.add_argument("--tatoeba", type=pathlib.Path, required=True)
    parser.add_argument("--wiktextract", type=pathlib.Path, required=True)
    parser.add_argument("--out", type=pathlib.Path, required=True)
    parser.add_argument("--version", default=datetime.date.today().isoformat())
    parser.add_argument("--no-grid", action="store_true", help="the language has no letter grid (#828)")
    parser.add_argument("--extra-letters", help="letters CLDR's index lacks; default: the language's `letters` in packs.json (#1040)")
    args = parser.parse_args(argv)
    if args.extra_letters is None:
        args.extra_letters = extra_letters(args.language)
    pack = build(args.language, args.cldr, args.tatoeba, args.wiktextract, grid=not args.no_grid,
                 extra=args.extra_letters)
    sources = [source("cldr", p) for p in cldr_files(args.cldr, args.language)]
    sources += [source("tatoeba", args.tatoeba), source("wiktextract", args.wiktextract)]
    manifest = write(args.out, pack, args.version, sources)
    print(f"pack\t{args.language}\t{len(pack['words'])} words\t{manifest}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
