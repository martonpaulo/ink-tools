"""The Python reader of the language registry (#500): `registry/languages/languages.json`, generated
from Unicode CLDR by `language_registry.py`. One folding rule and one code format for every Python
tool; `registry/languages/cases.json` is the case table it shares with the other readers.

Inside, a language is its BCP 47 tag (`pt-BR`); each outside form is made only here: `pt_BR` on the
tablet, `pt` for Wikipedia, `por` for Apertium, `PT` in a label, `es-ES>pt-BR` for a pair.
"""
from __future__ import annotations

import functools
import json
import pathlib
import unicodedata

REGISTRY = pathlib.Path(__file__).resolve().parent.parent / "registry" / "languages" / "languages.json"


@functools.lru_cache(maxsize=None)
def load(path: pathlib.Path = REGISTRY) -> dict:
    return json.loads(path.read_text(encoding="utf-8"))


NOT_IN_REGISTRY = "not in the language registry"


def _entry(language: str, registry: dict) -> dict:
    code = language.split("-")[0]
    if code not in registry["languages"]:
        raise KeyError(f"{language}: {NOT_IN_REGISTRY}")
    return registry["languages"][code]


def grid_letters(language: str, registry: dict | None = None) -> list[str]:
    """The letters a grid of the language shows: CLDR's index set."""
    return _entry(language, registry or load())["letters"]


def _strip_marks(ch: str) -> str:
    return "".join(c for c in unicodedata.normalize("NFD", ch) if not unicodedata.combining(c))


def fold(text: str, language: str, registry: dict | None = None) -> str | None:
    """The text in the language's grid letters, upper case, or None when a letter has no place in
    the grid: a grid letter stays, any other goes through the language's own CLDR transform, then
    Latin-ASCII, then loses its marks."""
    registry = registry or load()
    entry = _entry(language, registry)
    letters = set(entry["letters"])
    own = entry.get("fold", {})
    out = []
    for ch in unicodedata.normalize("NFC", text).upper():
        if ch in letters:
            out.append(ch)
        else:
            out.append(own.get(ch) or registry["latinAscii"].get(ch) or _strip_marks(ch))
    folded = "".join(out)
    return folded if folded and all(ch in letters for ch in folded) else None


def without_accents(text: str, registry: dict | None = None) -> str:
    """The text with each Latin letter in ASCII, its case kept: «Limão» reads «Limao», «Æ» «AE»."""
    table = (registry or load())["latinAscii"]
    out = []
    for ch in unicodedata.normalize("NFC", text):
        upper = ch.upper()
        if len(upper) > 1:
            # A letter whose upper case is two letters (ß → SS) folds as those letters, case kept.
            letters = "".join(table.get(u) or _strip_marks(u) for u in upper)
            out.append(letters if ch == upper else letters.lower())
            continue
        replaced = table.get(upper)
        if replaced is None:
            out.append(_strip_marks(ch))
        else:
            out.append(replaced if ch == upper else replaced.lower())
    return "".join(out)


def tag(language: str, registry: dict | None = None) -> str:
    """The BCP 47 tag with CLDR's likely region: `pt` → `pt-BR`; a tag with a region stays."""
    if "-" in language:
        return language
    region = _entry(language, registry or load())["region"]
    return f"{language}-{region}" if region else language


def tablet(language: str, registry: dict | None = None) -> str:
    return tag(language, registry).replace("-", "_")


def wikipedia(language: str, registry: dict | None = None) -> str:
    registry = registry or load()
    code = language.split("-")[0]
    exception = registry["exceptions"].get("wikipedia", {}).get(code)
    return exception["value"] if exception else code


def apertium(language: str, registry: dict | None = None) -> str:
    return _entry(language, registry or load())["alpha3"]


def label(language: str) -> str:
    return language.split("-")[0].upper()


def pair(source: str, target: str, registry: dict | None = None) -> str:
    return f"{tag(source, registry)}>{tag(target, registry)}"


# The My languages file (#502), the twin of ink-core's src/myLanguages.ts: one ordered list in the
# shared folder, its path from the registry's `storage.shared-folder`, its text
# `{"languages": ["pt-BR", "en-US"]}`. A missing file reads as None; a broken one raises ValueError.
STORAGE_ITEMS = REGISTRY.parent.parent / "items" / "storage.json"


def my_languages_path(items: pathlib.Path = STORAGE_ITEMS) -> str:
    """The file's full path on the tablet."""
    data = json.loads(items.read_text(encoding="utf-8"))
    values = next(item["values"] for item in data["items"] if item["id"] == "storage.shared-folder")
    return f"{values['folder']}/{values['languagesFile']}"


def normalize_my_languages(languages: list, registry: dict | None = None) -> list[str]:
    """The list in its stored form: each tag with its likely region, the first of two equal tags kept."""
    out: list[str] = []
    for language in languages:
        if not isinstance(language, str):
            raise ValueError(f"{json.dumps(language)}: not a language tag")
        try:
            code = tag(language, registry)
        except KeyError:
            raise ValueError(f"{language}: {NOT_IN_REGISTRY}") from None
        if code not in out:
            out.append(code)
    return out


def parse_my_languages(text: str, registry: dict | None = None) -> list[str]:
    """The list a file's text holds; ValueError says what is wrong with it."""
    try:
        data = json.loads(text)
    except json.JSONDecodeError:
        raise ValueError("not JSON") from None
    if not isinstance(data, dict):
        raise ValueError("not a JSON object")
    if not isinstance(data.get("languages"), list):
        raise ValueError("no `languages` list")
    return normalize_my_languages(data["languages"], registry)


def serialize_my_languages(languages: list, registry: dict | None = None) -> str:
    """The file's text for a list, the same bytes the TypeScript twin writes."""
    return json.dumps({"languages": normalize_my_languages(languages, registry)}, indent=2,
                      ensure_ascii=False) + "\n"


def read_my_languages(read_text) -> list[str] | None:
    """The list, or None when the file does not exist; `read_text(path)` gives None for a missing file."""
    path = my_languages_path()
    text = read_text(path)
    if text is None:
        return None
    try:
        return parse_my_languages(text)
    except ValueError as error:
        raise ValueError(f"{path}: {error}") from None


def write_my_languages(write_text, languages: list) -> list[str]:
    """Writes the list, replacing the file; the stored list. A bad list raises before any write."""
    text = serialize_my_languages(languages)
    write_text(my_languages_path(), text)
    return normalize_my_languages(languages)


def ensure_my_languages(read_text, write_text, initial: list) -> list[str]:
    """The list; when the file does not exist, it is created with `initial`, the tool's own default."""
    found = read_my_languages(read_text)
    return write_my_languages(write_text, initial) if found is None else found


# resolveLanguages() (#726), the twin of ink-core's src/resolveLanguages.ts: the feature's own
# choice, else the note's language, else the first of My languages, else the system language; the
# answer names its source and the sources the firmware probe turned off. Both run the `resolve` rows.
LANGUAGE_SOURCES = ("feature", "note", "myLanguages", "system")


def _known(source: str, value: str, registry: dict) -> str:
    code = value.replace("_", "-", 1)
    if code.split("-")[0] not in registry["languages"]:
        raise ValueError(f"{source} {value}: {NOT_IN_REGISTRY}")
    return tag(code, registry)


def resolve_languages(feature: str | None = None, note: str | None = None,
                      my_languages: list | None = None, system: str | None = None,
                      off: tuple | list = (), registry: dict | None = None) -> dict:
    """{language, source, languages, off}; ValueError names a value outside the registry."""
    registry = registry or load()
    turned_off = [source for source in LANGUAGE_SOURCES if source in off]
    candidates = {
        "feature": [feature] if feature else [],
        "note": [note] if note else [],
        "myLanguages": list(my_languages or []),
        "system": [system] if system else [],
    }
    tags = {source: [_known(source, value, registry) for value in candidates[source]]
            for source in LANGUAGE_SOURCES if source not in turned_off}
    source = next((name for name in LANGUAGE_SOURCES if tags.get(name)), None)
    language = tags[source][0] if source else None
    languages = [language] if language else []
    for code in tags.get("myLanguages", []):
        if code not in languages:
            languages.append(code)
    return {"language": language, "source": source, "languages": languages, "off": turned_off}
