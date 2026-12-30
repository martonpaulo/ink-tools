"""Tests of the pack source downloads (#802): the registry of packs, the allowed hosts and a short
download. No test reaches the network."""
import hashlib
import io
import json
import pathlib
import sys
import tempfile
import unittest

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import pack_sources as s  # noqa: E402

REGISTRY = {"languages": {"zz": {"alpha3": "zzz", "letters": ["A"]}}, "latinAscii": {}, "exceptions": {}}
PACKS = {"languages": [{"code": "zz", "name": "Zed", "wiktextract": "https://kaikki.org/dictionary/downloads/zz/zz-extract.jsonl.gz"}]}


class Response(io.BytesIO):
    def __init__(self, body: bytes, length: int | None) -> None:
        super().__init__(body)
        self.headers = {} if length is None else {"Content-Length": str(length)}


class Registry(unittest.TestCase):
    def test_the_languages_of_828_and_1040_each_on_an_allowed_host(self):
        # The Supernote languages with their own Wiktionary edition (docs/decisions.md, 2026-12-10).
        packs = s.load()
        codes = [item["code"] for item in packs["languages"]]
        self.assertEqual(codes, sorted(codes))
        self.assertEqual(set(codes), set("cs de el en eo es fr id it ja ko ms nl pl pt ru tr vi zh".split()))
        for code in codes:
            with self.subTest(code=code):
                found = s.urls(code, packs)
                self.assertTrue(found["tatoeba"].endswith(f"_sentences.tsv.bz2"))
                self.assertTrue(found["wiktextract"].endswith(".jsonl.gz"))

    def test_tatoeba_takes_the_registry_three_letter_code(self):
        self.assertEqual(s.urls("zz", PACKS, REGISTRY)["tatoeba"],
                         "https://downloads.tatoeba.org/exports/per_language/zzz/zzz_sentences.tsv.bz2")

    def test_an_entry_tatoeba_code_wins_over_the_registry(self):
        packs = {"languages": [{**PACKS["languages"][0], "tatoeba": "zzy"}]}
        self.assertEqual(s.urls("zz", packs, REGISTRY)["tatoeba"],
                         "https://downloads.tatoeba.org/exports/per_language/zzy/zzy_sentences.tsv.bz2")

    def test_only_japanese_chinese_and_korean_have_no_letter_grid(self):
        packs = s.load()
        self.assertEqual({item["code"] for item in packs["languages"] if item.get("grid", True) is False},
                         {"ja", "ko", "zh"})

    def test_esperanto_adds_its_u_breve_to_cldr_index_and_the_others_add_nothing(self):
        packs = s.load()
        self.assertEqual(s.entry("eo", packs)["letters"], "Ŭ")
        self.assertEqual([i["code"] for i in packs["languages"] if i.get("letters")], ["eo"])

    def test_a_language_outside_the_packs_file_stops(self):
        with self.assertRaises(SystemExit):
            s.entry("yy", PACKS)

    def test_a_host_outside_the_three_or_plain_http_is_refused(self):
        for url in ["https://example.com/a.gz", "http://kaikki.org/a.gz", "file:///tmp/a.gz"]:
            with self.subTest(url=url), self.assertRaises(ValueError):
                s.checked(url)


class Redirects(unittest.TestCase):
    def follow(self, target: str):
        request = s.urllib.request.Request("https://kaikki.org/a.gz")
        return s.CheckedRedirects().redirect_request(request, None, 302, "Found", {}, target)

    def test_a_redirect_to_an_allowed_host_is_followed(self):
        self.assertEqual(self.follow("https://kaikki.org/b.gz").full_url, "https://kaikki.org/b.gz")

    def test_a_redirect_out_of_the_hosts_fails(self):
        for url in ["https://example.com/a.gz", "http://kaikki.org/a.gz"]:
            with self.subTest(url=url), self.assertRaises(ValueError):
                self.follow(url)


class Download(unittest.TestCase):
    def fetch(self, body: bytes, length: int | None) -> pathlib.Path:
        with tempfile.TemporaryDirectory() as tmp:
            path = s.download("https://kaikki.org/x.gz", pathlib.Path(tmp) / "x.gz",
                              opener=lambda request, timeout: Response(body, length))
            return path, path.read_bytes()

    def test_the_body_is_written_whole(self):
        _, body = self.fetch(b"abc", 3)
        self.assertEqual(body, b"abc")

    def test_a_body_shorter_than_its_length_fails(self):
        with self.assertRaises(SystemExit):
            self.fetch(b"ab", 3)


def built(out: pathlib.Path, code: str, version: str, body: bytes = b"{}\n", sha: str | None = None,
          content: str | None = "c1") -> None:
    (out / f"{code}-{version}.json").write_bytes(body)
    manifest = {"language": code, "version": version, "file": f"{code}-{version}.json", "bytes": len(body),
                "sha256": sha or hashlib.sha256(body).hexdigest(), "content": content}
    (out / f"{code}-{version}.manifest.json").write_text(json.dumps(manifest), encoding="utf-8")


class Index(unittest.TestCase):
    def test_every_language_built_gives_the_index_with_its_name(self):
        with tempfile.TemporaryDirectory() as tmp:
            out = pathlib.Path(tmp)
            built(out, "zz", "2026.12.10")
            data = json.loads(s.index(out, PACKS).read_text(encoding="utf-8"))
        self.assertEqual(data["version"], "2026.12.10")
        self.assertEqual([(e["language"], e["name"], e["manifest"]) for e in data["packs"]],
                         [("zz", "Zed", "zz-2026.12.10.manifest.json")])

    def test_a_missing_language_publishes_nothing(self):
        with tempfile.TemporaryDirectory() as tmp, self.assertRaises(SystemExit):
            s.index(pathlib.Path(tmp), PACKS)

    def test_a_pack_that_differs_from_its_manifest_publishes_nothing(self):
        with tempfile.TemporaryDirectory() as tmp, self.assertRaises(SystemExit):
            out = pathlib.Path(tmp)
            built(out, "zz", "2026.12.10", sha="0" * 64)
            s.index(out, PACKS)


class Same(unittest.TestCase):
    def compare(self, before: dict, now: dict) -> bool:
        with tempfile.TemporaryDirectory() as tmp:
            out = pathlib.Path(tmp)
            built(out, "zz", "2026.12.10", **now)
            s.index(out, PACKS)
            previous = out / "previous.json"
            previous.write_text(json.dumps({"packs": [{"language": "zz", **before}]}), encoding="utf-8")
            return s.same(out / "index.json", previous)

    def test_a_rebuild_with_the_same_content_is_the_same(self):
        self.assertTrue(self.compare({"content": "c1"}, {}))

    def test_new_content_is_published(self):
        self.assertFalse(self.compare({"content": "c0"}, {}))

    def test_an_index_from_before_828_is_never_the_same(self):
        self.assertFalse(self.compare({}, {"content": None}))
        self.assertFalse(self.compare({}, {}))


if __name__ == "__main__":
    unittest.main()
