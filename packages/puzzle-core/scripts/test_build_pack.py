"""Tests of the generic pack pipeline (#484) over small synthetic extracts: CLDR letters and
folding, Tatoeba counts, wiktextract tags, and the hashed pack with its manifest. The language is
a synthetic code, so no test or file names a real language."""
import bz2
import gzip
import hashlib
import json
import pathlib
import sys
import tempfile
import unittest

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import build_pack as p  # noqa: E402

CODE = "zz"
CHARACTERS = {"main": {CODE: {"characters": {
    "exemplarCharacters": "[a b c d e f g h i j k l m n ñ o p q r s t u v w x y z]",
    "index": "[A B C D E F G H I J K L M N Ñ O P Q R S T U V W X Y Z]",
}}}}
OWN_TRANSFORM = """
# a language's own rules, in CLDR's form
$AE = [Ä {A\\u0308}];
[ä {a\\u0308}] → ae;
{$AE} [:Lowercase:] → Ae;
$AE → AE;
::Latin-ASCII;
"""
LATIN_ASCII = """
:: [[:Latin:][:Common:][:Inherited:][〇]] ;
:: NFD() ;
[[:Latin:][0-9]] { [:Mn:]+ → ; # maps to nothing
Æ → AE ; # 00C6
ß → ss ; # 00DF
œ → oe ; # 0153
ŉ → \\'n ; # 0149
"""
SENTENCES = [
    "Tavo kesa mira.", "Tavo kesa lumo.", "Tavo mira lumo.", "Kesa tavo.",
    "Rolf ama Tavo.", "Rolf vino.", "Rolf vino kesa.",
    "Bruk tavo.", "Bruk kesa.", "Bruk mira.",
    "L'ömi tavo.", "L'ömi kesa.", "L'ömi lumo.",
    "Niña mira.", "Niña kesa.", "Niña tavo.",
    "Zork9 mira.", "Æble tavo.", "Æble kesa.", "Æble mira.",
]
ENTRIES = [
    {"word": "tavo", "pos": "noun", "senses": [{"glosses": ["a house"]}]},
    {"word": "kesa", "pos": "verb", "senses": [{"glosses": ["to walk"]}]},
    {"word": "mira", "pos": "adj", "senses": [{"glosses": ["bright"]}, {"glosses": ["clear"]},
                                              {"glosses": ["a slang sense"], "tags": ["vulgar"]}]},
    {"word": "lumo", "pos": "noun", "senses": [{"glosses": []}, {"glosses": ["light"]}]},
    {"word": "rolf", "pos": "name", "senses": [{"glosses": ["a given name"]}]},
    {"word": "bruk", "pos": "noun", "senses": [{"glosses": ["a rude word"], "tags": ["vulgar"]}]},
    {"word": "ömi", "pos": "noun", "senses": [{"glosses": ["OMI (more)"]}, {"glosses": ["a river"]}]},
    {"word": "niña", "pos": "noun", "senses": [{"glosses": ["a girl"]}]},
    {"word": "æble", "pos": "noun", "senses": [{"glosses": ["an apple"]}]},
]


def tree(root: pathlib.Path, own_transform: bool = True) -> dict[str, pathlib.Path]:
    cldr = root / "cldr"
    (cldr / "main" / CODE).mkdir(parents=True)
    (cldr / "main" / CODE / "characters.json").write_text(json.dumps(CHARACTERS), encoding="utf-8")
    (cldr / "transforms").mkdir()
    if own_transform:
        (cldr / "transforms" / f"{CODE}-ASCII.txt").write_text(OWN_TRANSFORM, encoding="utf-8")
    (cldr / "transforms" / "Latin-ASCII.txt").write_text(LATIN_ASCII, encoding="utf-8")
    tatoeba = root / f"{CODE}_sentences.tsv.bz2"
    lines = "".join(f"{n}\t{CODE}\t{text}\n" for n, text in enumerate(SENTENCES, 1))
    tatoeba.write_bytes(bz2.compress(lines.encode("utf-8")))
    wiktextract = root / f"{CODE}.jsonl"
    wiktextract.write_text("".join(json.dumps(e, ensure_ascii=False) + "\n" for e in ENTRIES) + "\n",
                           encoding="utf-8")
    return {"cldr": cldr, "tatoeba": tatoeba, "wiktextract": wiktextract}


class Cldr(unittest.TestCase):
    def test_folding_keeps_the_alphabet_and_takes_the_own_transform_first(self):
        with tempfile.TemporaryDirectory() as tmp:
            known = p.facts(tree(pathlib.Path(tmp))["cldr"], CODE)
        self.assertIn("Ñ", known["languages"][CODE]["letters"])
        cases = [("niña", "NIÑA"), ("ömi", "OMI"), ("ärl", "AERL"), ("æble", "AEBLE"), ("straße", "STRASSE"),
                 ("cœur", "COEUR"), ("café", "CAFE")]
        for word, folded in cases:
            with self.subTest(word=word):
                self.assertEqual(p.fold(word, CODE, known), folded)
        for word in ["a", "x1", "日本", "co-op"]:
            with self.subTest(word=word):
                self.assertIsNone(p.fold(word, CODE, known))

    def test_extra_letters_join_the_alphabet_after_their_base_letter_and_stay_in_words(self):
        with tempfile.TemporaryDirectory() as tmp:
            known = p.facts(tree(pathlib.Path(tmp))["cldr"], CODE, "ŭ")
        letters = known["languages"][CODE]["letters"]
        self.assertEqual(letters[letters.index("U") + 1], "Ŭ")
        self.assertEqual(len(letters), 28)  # 27 of the index and the extra one
        self.assertEqual(p.fold("kaŭ", CODE, known), "KAŬ")

    def test_packs_json_names_the_extra_letters_of_esperanto_only(self):
        self.assertEqual(p.extra_letters("eo"), "Ŭ")
        self.assertEqual(p.extra_letters("fr"), "")
        self.assertEqual(p.extra_letters(CODE), "")

    def test_without_an_own_transform_latin_ascii_and_the_marks_decide(self):
        with tempfile.TemporaryDirectory() as tmp:
            known = p.facts(tree(pathlib.Path(tmp), own_transform=False)["cldr"], CODE)
        self.assertEqual(p.fold("ärl", CODE, known), "ARL")


class Pack(unittest.TestCase):
    def build(self) -> dict:
        with tempfile.TemporaryDirectory() as tmp:
            paths = tree(pathlib.Path(tmp))
            return p.build(CODE, paths["cldr"], paths["tatoeba"], paths["wiktextract"])

    def test_words_come_most_frequent_first_and_only_when_wiktionary_has_them(self):
        pack = self.build()
        self.assertEqual(pack["words"][:3], ["TAVO", "KESA", "MIRA"])
        self.assertNotIn("VINO", pack["words"])  # Tatoeba has it, Wiktionary does not
        self.assertNotIn("ZORK", pack["words"])
        self.assertEqual(len(pack["scores"]), len(pack["words"]))
        self.assertEqual(pack["scores"][0], 100)

    def test_a_proper_noun_and_a_vulgar_word_are_dropped_by_their_tags(self):
        pack = self.build()
        self.assertNotIn("ROLF", pack["words"])
        self.assertNotIn("BRUK", pack["words"])
        self.assertEqual(pack["avoid"], ["BRUK"])

    def test_one_tagged_sense_in_three_leaves_the_word_in(self):
        pack = self.build()
        self.assertIn("MIRA", pack["words"])
        self.assertNotIn("MIRA", pack["avoid"])

    def test_an_elision_counts_the_word_after_the_apostrophe(self):
        self.assertIn("OMI", self.build()["words"])

    def test_a_clipped_word_wiktionary_writes_with_its_apostrophe_is_no_word(self):
        words = p.Dictionary()
        words.known = {"qu'", "ar"}
        self.assertEqual(p.tokens("Qu'ar", words), ["ar"])

    def test_a_word_below_the_sentence_floor_is_left_out(self):
        self.assertNotIn("AMA", self.build()["words"])

    def test_letters_of_the_alphabet_stay_and_others_fold(self):
        words = self.build()["words"]
        self.assertIn("NIÑA", words)
        self.assertIn("AEBLE", words)

    def test_the_clue_is_the_first_gloss_of_the_first_sense_with_one(self):
        clues = self.build()["clues"]
        self.assertEqual(clues["TAVO"], "a house")
        self.assertEqual(clues["LUMO"], "light")
        self.assertNotIn("ROLF", clues)

    def test_no_clue_holds_its_own_answer(self):
        """A gloss that writes its word, in any case or with its marks, is passed over (#802)."""
        pack = self.build()
        self.assertEqual(pack["clues"]["OMI"], "a river")
        for answer, clue in pack["clues"].items():
            self.assertNotIn(answer, {p.bare(part).upper() for part in p.LETTERS.findall(clue)})

    def test_a_gloss_naming_the_folded_answer_is_no_clue(self):
        self.assertTrue(p.names("Nina (more)", "niña"))
        self.assertFalse(p.names("a ninja", "niña"))

    def test_the_pack_and_its_manifest_name_each_source_hash_and_licence(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = pathlib.Path(tmp)
            paths = tree(root)
            out = root / "out"
            p.main(["--language", CODE, "--cldr", str(paths["cldr"]), "--tatoeba", str(paths["tatoeba"]),
                    "--wiktextract", str(paths["wiktextract"]), "--out", str(out), "--version", "2026.11.28"])
            manifest = json.loads((out / f"{CODE}-2026.11.28.manifest.json").read_text(encoding="utf-8"))
            body = (out / manifest["file"]).read_bytes()
        self.assertEqual(manifest["sha256"], hashlib.sha256(body).hexdigest())
        self.assertEqual(manifest["bytes"], len(body))
        self.assertEqual(json.loads(body)["version"], "2026.11.28")
        self.assertEqual(manifest["licences"], ["CC-BY-2.0-FR", "CC-BY-SA-4.0", "Unicode-3.0"])
        self.assertEqual(manifest["scripts"], ["Latin"])
        self.assertEqual({s["source"] for s in manifest["sources"]}, {"cldr", "tatoeba", "wiktextract"})
        self.assertEqual(len([s for s in manifest["sources"] if s["source"] == "cldr"]), 3)

    def test_a_pack_with_no_word_fails(self):
        with tempfile.TemporaryDirectory() as tmp, self.assertRaises(SystemExit):
            paths = tree(pathlib.Path(tmp))
            paths["wiktextract"].write_text("", encoding="utf-8")
            p.build(CODE, paths["cldr"], paths["tatoeba"], paths["wiktextract"])

    def test_the_content_hash_ignores_the_version(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = pathlib.Path(tmp)
            paths = tree(root)
            pack = p.build(CODE, paths["cldr"], paths["tatoeba"], paths["wiktextract"])
            one = json.loads(p.write(root / "a", pack, "2026.12.01", []).read_text(encoding="utf-8"))
            two = json.loads(p.write(root / "b", pack, "2027.01.02", []).read_text(encoding="utf-8"))
        self.assertNotEqual(one["sha256"], two["sha256"])
        self.assertEqual(one["content"], two["content"])
        self.assertTrue(one["grid"])

    def test_scripts_name_every_script_of_the_alphabet(self):
        self.assertEqual(p.scripts("ABΓΔ"), ["Greek", "Latin"])
        self.assertEqual(p.scripts("АБ"), ["Cyrillic"])

    def test_notice_names_every_pack_source_licence(self):
        notice = (p.REPOSITORY / "NOTICE.md").read_text(encoding="utf-8")
        for licence in p.LICENCES.values():
            with self.subTest(licence=licence):
                self.assertIn(f"`{licence}`", notice)

    def test_a_gz_file_of_every_language_gives_only_the_language(self):
        with tempfile.TemporaryDirectory() as tmp:
            paths = tree(pathlib.Path(tmp))
            plain = p.build(CODE, paths["cldr"], paths["tatoeba"], paths["wiktextract"])
            other = {"word": "vino", "lang_code": "yy", "pos": "noun", "senses": [{"glosses": ["wine"]}]}
            every = pathlib.Path(tmp) / "every.jsonl.gz"
            entries = [{**e, "lang_code": CODE} for e in ENTRIES] + [other]
            every.write_bytes(gzip.compress("".join(json.dumps(e) + "\n" for e in entries).encode("utf-8")))
            self.assertEqual(p.build(CODE, paths["cldr"], paths["tatoeba"], every), plain)

    def test_a_long_gloss_is_cut_at_a_word_boundary(self):
        """No clue or definition ends in the middle of a word (#1050)."""
        long = "a very old building of the northern coast, where people used to keep their boats in winter"
        self.assertGreater(len(long), p.CLUE_CHARACTERS)
        cut = p.shorten(long)
        self.assertLessEqual(len(cut), p.CLUE_CHARACTERS)
        self.assertTrue(cut.endswith("…"))
        self.assertTrue(long.startswith(cut[:-1] + " "))
        exact = "ab " * 27 + "abc"  # 84 characters: a clue as long as the limit stays whole
        self.assertEqual((len(exact), p.shorten(exact)), (p.CLUE_CHARACTERS, exact))
        fits = "x" * 40 + " " + "y" * 42 + " z"  # the word that ends at the cut is kept whole
        self.assertEqual(p.shorten(fits), "x" * 40 + " " + "y" * 42 + "…")
        self.assertEqual(p.shorten("甲" * 100), "甲" * (p.CLUE_CHARACTERS - 1) + "…")

    def test_the_translation_table_holds_each_target_by_the_folded_word(self):
        with tempfile.TemporaryDirectory() as tmp:
            paths = tree(pathlib.Path(tmp))
            entries = [dict(e) for e in ENTRIES]
            by_word = {e["word"]: e for e in entries}
            by_word["tavo"]["translations"] = [
                {"lang_code": "yy", "word": "domo"}, {"code": "yy", "word": "domo"}, {"code": "yy", "word": "hejmo"},
                {"lang_code": "yy", "word": "loĝejo"}, {"lang_code": "yy", "word": "fourth"}, {"lang_code": "qq", "word": "not asked for"}]
            by_word["niña"]["translations"] = [{"lang_code": "xx", "word": "other"}, {"lang_code": "xxx", "word": "甲", "roman": "jia), (yi"}]
            by_word["bruk"]["translations"] = [{"lang_code": "yy", "word": "rude"}]
            by_word["kesa"]["translations"] = [{"lang_code": "yy", "word": " "}, {"lang_code": "yy"}]
            paths["wiktextract"].write_text("".join(json.dumps(e, ensure_ascii=False) + "\n" for e in entries), encoding="utf-8")
            pack = p.build(CODE, paths["cldr"], paths["tatoeba"], paths["wiktextract"],
                           targets={"yy": ["yy"], "xx": ["xxx", "xx"], "ww": ["ww"]})
        self.assertEqual(pack["format"], 2)
        self.assertEqual(pack["translations"], {
            "xx": {"NIÑA": [["甲", "jia"]]},  # the exact code answers alone
            "yy": {"TAVO": [["domo"], ["hejmo"], ["loĝejo"]]},
        })

    def test_the_targets_are_the_other_packs_the_exact_code_first(self):
        targets = p.target_codes("pt")
        self.assertNotIn("pt", targets)
        self.assertEqual(targets["zh"], ["cmn", "zh"])
        self.assertEqual(targets["es"], ["es"])

    def test_the_same_inputs_build_the_same_pack(self):
        self.assertEqual(self.build(), self.build())


class Unspaced(unittest.TestCase):
    """A language written without spaces and with no letter grid (#828), on synthetic Han words."""
    KNOWN = {"甲乙", "丙", "甲乙丙丁"}

    def test_a_run_splits_into_the_longest_known_words(self):
        self.assertEqual(p.split("甲乙丙丁丙甲乙戊", self.KNOWN), ["甲乙丙丁", "丙", "甲乙", "戊"])

    def test_only_unspaced_scripts_split(self):
        self.assertTrue(p.unspaced("甲乙かナ"))
        self.assertFalse(p.unspaced("tavo"))
        self.assertFalse(p.unspaced("한국"))

    def test_a_gloss_holding_the_unspaced_word_is_no_clue(self):
        self.assertTrue(p.names("甲乙的丙", "甲乙"))
        self.assertFalse(p.names("丙丁", "甲乙"))

    def test_a_pack_with_no_grid_keeps_its_own_letters(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = pathlib.Path(tmp)
            paths = tree(root)
            lines = "".join(f"{n}\t{CODE}\t{text}\n" for n, text in enumerate(["甲乙丙。", "甲乙戊。", "丙甲乙。", "丙丁。"], 1))
            paths["tatoeba"].write_bytes(bz2.compress(lines.encode("utf-8")))
            entries = [{"word": "甲乙", "pos": "noun", "senses": [{"glosses": ["a thing"]}]},
                       {"word": "丙", "pos": "noun", "senses": [{"glosses": ["丙 again"]}]}]
            paths["wiktextract"].write_text("".join(json.dumps(e, ensure_ascii=False) + "\n" for e in entries), encoding="utf-8")
            pack = p.build(CODE, paths["cldr"], paths["tatoeba"], paths["wiktextract"], grid=False)
            manifest = json.loads(p.write(root / "out", pack, "2026.12.10", []).read_text(encoding="utf-8"))
        self.assertFalse(pack["grid"])
        self.assertEqual(pack["alphabet"], "")
        self.assertEqual(pack["words"], ["丙", "甲乙"])
        self.assertEqual(pack["clues"], {"甲乙": "a thing"})
        self.assertFalse(manifest["grid"])
        self.assertEqual(manifest["scripts"], ["Cjk"])


if __name__ == "__main__":
    unittest.main()
