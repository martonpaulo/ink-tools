"""Tests for site_media.py and site_capture.py over fixture repositories (#414)."""
from __future__ import annotations

import contextlib
import io
import json
import pathlib
import re
import struct
import sys
import tempfile
import unittest

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import site_capture  # noqa: E402
import site_media  # noqa: E402

REPO = pathlib.Path(__file__).resolve().parent.parent
WIDTH, HEIGHT = 720, 540  # the art box (#689)
CROP = {"left": 0.1, "top": 0.2, "width": 0.5}
MARKER = f"written by scripts/site_media.py from {site_media.SHOTS}"
CARD = (
    "<ul>\n"
    "  <li class=\"card\">\n"
    "    <h3>Pen</h3>\n"
    "    <ul class=\"features\"><li><strong>Shapes</strong>: draws.</li></ul>\n"
    "  </li>\n"
    "</ul>\n"
)
PAGE = (
    CARD
    + "<div class=\"gallery\">\n"
    f"    <!-- media:gallery: {MARKER} -->\n"
    "    <!-- /media:gallery -->\n"
    "</div>\n"
)


def jpeg(width: int, height: int, padding: int = 0) -> bytes:
    """The smallest JPEG the size reader accepts: a start, one frame header and an end."""
    frame = struct.pack(">BHHB", 8, height, width, 1) + b"\x01\x11\x00"
    comment = b"\xff\xfe" + struct.pack(">H", padding + 2) + b"\x00" * padding if padding else b""
    return site_media.JPEG_SOI + comment + b"\xff\xc0" + struct.pack(">H", len(frame) + 2) + frame + b"\xff\xd9"


class Fixture(unittest.TestCase):
    def setUp(self) -> None:
        self.temp = tempfile.TemporaryDirectory()
        self.root = pathlib.Path(self.temp.name)
        self.shots = [
            {"id": "pen-still", "slot": "pen", "source": "tablet", "crop": CROP,
             "alt": "A test page with a clean triangle.", "caption": "A held stroke becomes a shape.",
             "steps": [{"inkctl": ["note", "new", site_capture.SHOT_NOTE]}, {"hand": "Draw a triangle, then press Enter."}]},
            {"id": "pen-text", "slot": "pen", "source": "tablet", "crop": CROP, "alt": "A word that became text.",
             "steps": [{"inkctl": ["note", "new", site_capture.SHOT_NOTE]}]},
        ]
        self.save()
        self.write(str(site_media.TOOLS), json.dumps({"tools": [{"name": "Pen"}]}))
        self.write(str(site_media.PAGE), PAGE)

    def tearDown(self) -> None:
        self.temp.cleanup()

    def save(self) -> None:
        data = {"art": {"width": WIDTH, "height": HEIGHT}, "budget": {"pictureBytes": 4000, "altCharacters": 150}, "slots": ["pen"], "shots": self.shots}
        self.write(str(site_media.SHOTS), json.dumps(data))

    def write(self, path: str, content: str | bytes) -> None:
        target = self.root / path
        target.parent.mkdir(parents=True, exist_ok=True)
        if isinstance(content, bytes):
            target.write_bytes(content)
        else:
            target.write_text(content, encoding="utf-8")

    def media(self, name: str, content: bytes) -> None:
        self.write(f"{site_media.MEDIA}/{name}", content)

    def page(self) -> str:
        return (self.root / site_media.PAGE).read_text(encoding="utf-8")


class SiteMediaTest(Fixture):
    def test_repository_passes(self) -> None:
        self.assertEqual(site_media.run(REPO, write=False), [])

    def test_no_media_leaves_the_blocks_empty(self) -> None:
        self.assertEqual(site_media.run(self.root, write=False), [])

    def test_picture_is_lazy_with_its_size_and_alt_text(self) -> None:
        self.media("pen-still.jpg", jpeg(WIDTH, HEIGHT))
        self.assertIn("behind", site_media.run(self.root, write=False)[0])
        self.assertEqual(site_media.run(self.root, write=True), [])
        page = self.page()
        self.assertIn(f'<a class="shot-open" href="/media/pen-still.jpg"><img src="/media/pen-still.jpg" width="{WIDTH}" height="{HEIGHT}" alt="A test page with a clean triangle." loading="lazy" decoding="async"></a>', page)
        self.assertIn("<figcaption><strong>Pen</strong> A held stroke becomes a shape.</figcaption>", page)
        self.assertNotIn("<video", page)
        self.assertEqual(site_media.run(self.root, write=False), [])

    def test_a_video_is_refused(self) -> None:
        """#689: the landing page shows still pictures only (owner, 2026-12-09)."""
        self.media("pen-still.mp4", b"\x00")
        self.assertIn("pen-still.mp4 names no shot", site_media.run(self.root, write=False)[0])

    def test_written_block_keeps_its_indent(self) -> None:
        self.media("pen-still.jpg", jpeg(WIDTH, HEIGHT))
        site_media.run(self.root, write=True)
        self.assertIn("\n    <figure class=\"shot\">\n      <a class=\"shot-open\" href=", self.page())

    def test_file_with_no_shot_fails(self) -> None:
        self.media("holiday.jpg", jpeg(WIDTH, HEIGHT))
        self.assertIn("names no shot", site_media.run(self.root, write=False)[0])

    def test_picture_of_another_size_fails(self) -> None:
        self.media("pen-still.jpg", jpeg(WIDTH * 2, HEIGHT * 2))
        site_media.run(self.root, write=True)
        self.assertIn(f"not the {WIDTH}x{HEIGHT}", site_media.run(self.root, write=False)[0])

    def test_picture_over_the_budget_fails(self) -> None:
        self.media("pen-still.jpg", jpeg(WIDTH, HEIGHT, padding=5000))
        site_media.run(self.root, write=True)
        self.assertIn("over the budget", site_media.run(self.root, write=False)[0])

    def test_file_that_is_not_a_jpeg_fails(self) -> None:
        self.media("pen-still.jpg", b"GIF89a")
        site_media.run(self.root, write=True)
        self.assertIn("is not a JPEG", site_media.run(self.root, write=False)[0])

    def test_missing_block_fails(self) -> None:
        self.write(str(site_media.PAGE), "<p>No blocks.</p>\n")
        with self.assertRaisesRegex(site_media.MediaError, "has 0"):
            site_media.run(self.root, write=False)

    def test_a_shot_inside_a_tool_card_fails(self) -> None:
        """#757: the cards hold no picture; the shots live in the gallery block only."""
        self.media("pen-still.jpg", jpeg(WIDTH, HEIGHT))
        site_media.run(self.root, write=True)
        self.assertEqual(site_media.run(self.root, write=False), [])
        inside = self.page().replace("  </li>\n</ul>", '    <img src="/media/pen-still.jpg" alt="">\n  </li>\n</ul>', 1)
        self.write(str(site_media.PAGE), inside)
        self.assertEqual(site_media.run(self.root, write=False),
                         [f"{site_media.PAGE}: the Pen card holds a picture; the shots belong in the media:gallery block"])

    def test_a_slot_that_names_no_tool_fails(self) -> None:
        """#757: the caption names the tool, read from docs/tools.json, so a slot must name one."""
        self.write(str(site_media.TOOLS), json.dumps({"tools": [{"name": "Brush"}]}))
        with self.assertRaisesRegex(site_media.MediaError, "the slot «pen» names no tool"):
            site_media.run(self.root, write=False)

    def test_a_shot_named_for_a_tool_sits_under_that_tool(self) -> None:
        """#816: Image Editing's picture sat under Lasso Actions' caption; a shot id that opens with a tool's
        slot belongs to that tool."""
        self.write(str(site_media.TOOLS), json.dumps({"tools": [{"name": "Pen"}, {"name": "Brush"}]}))
        self.shots[0]["id"] = "brush-still"
        self.save()
        with self.assertRaisesRegex(site_media.MediaError, "brush-still is named for Brush but sits under Pen"):
            site_media.run(self.root, write=False)

    def test_shot_without_alt_text_fails(self) -> None:
        self.shots[0]["alt"] = " "
        self.save()
        with self.assertRaisesRegex(site_media.MediaError, "needs an alt text"):
            site_media.run(self.root, write=False)

    def test_a_picture_may_have_no_caption(self) -> None:
        """#689: a caption says only what the bullets do not, so a picture may drop it."""
        del self.shots[0]["caption"]
        self.save()
        self.media("pen-still.jpg", jpeg(WIDTH, HEIGHT))
        self.assertEqual(site_media.run(self.root, write=True), [])
        self.assertIn("<figcaption><strong>Pen</strong></figcaption>", self.page())

    def test_every_shot_takes_the_art_box_and_a_crop(self) -> None:
        """#689: one art box for every shot, and a crop inside the screen."""
        for change, message in (({"width": 720}, "names its own size"), ({"crop": None}, "needs a crop"),
                                ({"crop": {"left": 0.6, "top": 0, "width": 0.5}}, "past the right edge"),
                                ({"crop": {"left": 0, "top": 0, "width": 0}}, "width over 0")):
            with self.subTest(message):
                self.shots[0] = {**self.shots[0], **change}
                if change.get("crop", "") is None:
                    del self.shots[0]["crop"]
                self.save()
                with self.assertRaisesRegex(site_media.MediaError, message):
                    site_media.run(self.root, write=False)
                self.tearDown()
                self.setUp()

    def test_alt_text_over_the_budget_fails(self) -> None:
        self.shots[0]["alt"] = "a" * 151
        self.save()
        with self.assertRaisesRegex(site_media.MediaError, "longer than 150 characters"):
            site_media.run(self.root, write=False)

    def test_appearance_part_in_an_id_fails(self) -> None:
        self.shots[0]["id"] = "pen-light"
        self.save()
        with self.assertRaisesRegex(site_media.MediaError, "light or dark part"):
            site_media.run(self.root, write=False)


class SiteCaptureTest(Fixture):
    def dry_run(self, *args: str) -> tuple[int, str]:
        out = io.StringIO()
        with contextlib.redirect_stdout(out), contextlib.redirect_stderr(out):
            code = site_capture.main(["--dry-run", "--root", str(self.root), *args])
        return code, out.getvalue()

    def test_refuses_a_note_outside_the_test_notes(self) -> None:
        self.shots[0]["steps"] = [{"inkctl": ["note", "open", "Note/Diary.note"]}]
        self.save()
        code, out = self.dry_run()
        self.assertEqual(code, 1)
        self.assertIn("outside Note/Tests/", out)

    def test_refuses_allow_notes(self) -> None:
        self.shots[1]["steps"] = [{"inkctl": ["screen", "x.png", "--allow-notes"]}]
        self.save()
        code, out = self.dry_run()
        self.assertEqual(code, 1)
        self.assertIn("--allow-notes", out)

    def test_picture_runs_its_steps_then_captures_the_screen(self) -> None:
        code, out = self.dry_run("--only", "pen-still")
        self.assertEqual(code, 0)
        lines = out.splitlines()
        self.assertTrue(lines[0].endswith("inkctl status"))
        self.assertRegex(lines[1], r"inkctl note new Note/Tests/Site pen-still \d{4}-\d\d-\d\d \d{6}\.note$")
        self.assertEqual(lines[2], "owner: Draw a triangle, then press Enter.")
        self.assertRegex(lines[3], r"inkctl screen \S+screen\.png$")
        # #689: the crop region is scaled to the art box's width, then cut out at its corner.
        self.assertRegex(lines[4], r"^run magick .* -resize 1440x -crop 720x540\+144\+288 \+repage -strip -colorspace Gray ")
        self.assertEqual(lines[5], "taken\tpen-still")

    def test_network_send_needs_the_tablet_address(self) -> None:
        self.shots[1]["steps"] = [{"inkctl": ["localsend", "send", "a.png", "--ip", site_capture.TABLET_IP]}]
        self.save()
        code, out = self.dry_run("--only", "pen-text")
        self.assertEqual(code, 1)
        self.assertIn("--tablet-ip", out)
        code, out = self.dry_run("--only", "pen-text", "--tablet-ip", "192.0.2.7")
        self.assertEqual(code, 0)
        self.assertIn("--ip 192.0.2.7", out)

    def test_after_steps_run_once_the_screen_is_captured(self) -> None:
        # A view left open comes back on the plugin's next press, so the next shot would show it (#689).
        self.shots[1]["after"] = [{"inkctl": ["click", "desc:Close"]}]
        self.save()
        code, out = self.dry_run("--only", "pen-text")
        self.assertEqual(code, 0, out)
        self.assertLess(out.index(" screen "), out.index(" click desc:Close"))

    def test_refuses_a_private_after_step(self) -> None:
        self.shots[1]["after"] = [{"inkctl": ["note", "open", "Note/Private.note"]}]
        self.save()
        code, _ = self.dry_run("--only", "pen-text")
        self.assertEqual(code, 1)

    def test_refuses_a_reused_fixtures_page(self) -> None:
        # #414: a Fixtures.note page keeps an earlier shot's inserted picture under the new one.
        self.shots[0]["steps"] = [{"inkctl": ["fixture", "apple", "--lasso", "word"]}]
        self.save()
        code, out = self.dry_run()
        self.assertEqual(code, 1)
        self.assertIn("reuses a Fixtures.note page", out)

    def test_each_shot_gets_its_own_note_and_its_start_time(self) -> None:
        self.shots[0]["steps"].append({"inkctl": ["wait", "log", "done", "--since", site_capture.SHOT_START]})
        self.save()
        times = iter([(2026, 12, 2, 7, 10, 4, 0, 0, 0), (2026, 12, 2, 7, 11, 9, 0, 0, 0)])
        ticks = iter([100.0, 140.6, 200.0])
        runner = site_capture.Runner(self.root, ["inkctl"], True, None, clock=lambda: next(times), monotonic=lambda: next(ticks))
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            runner.begin("pen-still")
            runner.steps(self.shots[0]["steps"])
            runner.begin("pen-text")
            runner.steps(self.shots[1]["steps"])
        lines = out.getvalue().splitlines()
        self.assertEqual(lines[0], "run inkctl note new Note/Tests/Site pen-still 2026-12-02 071004.note")
        # 40.6 s after the shot began, and two more for the clocks' drift.
        self.assertEqual(lines[2], "run inkctl wait log done --since 42s")
        self.assertEqual(lines[3], "run inkctl note new Note/Tests/Site pen-text 2026-12-02 071109.note")

    def test_a_shot_value_outside_a_shot_is_refused(self) -> None:
        runner = site_capture.Runner(self.root, ["inkctl"], True, None)
        with self.assertRaisesRegex(site_capture.CaptureError, "only inside a shot"):
            runner.tool("note", "new", site_capture.SHOT_NOTE)

    def test_repository_insert_shot_waits_for_its_log_line_not_for_enter(self) -> None:
        shots = {shot["id"]: shot for shot in json.loads((REPO / site_media.SHOTS).read_text(encoding="utf-8"))["shots"]}
        steps = shots["lasso-actions-insert"]["steps"]
        self.assertFalse(any("hand" in step for step in steps))
        self.assertEqual(steps[0], {"inkctl": ["note", "new", site_capture.SHOT_NOTE]})
        self.assertEqual(steps[-1]["inkctl"][:2], ["wait", "log"])

    def test_repository_lasso_shots_press_only_buttons_lasso_actions_has(self) -> None:
        # The «Insert Image» button left the plugin and the shots kept pressing it (#754).
        copy = (REPO / "plugins/lasso-actions/src/copy.ts").read_text(encoding="utf-8")
        buttons = set(re.findall(r"^\s*'button\.\w+': '([^']+)'", copy, re.MULTILINE))
        self.assertIn("Insert Sticker", buttons)
        shots = json.loads((REPO / site_media.SHOTS).read_text(encoding="utf-8"))["shots"]
        pressed = [(shot["id"], step["inkctl"][2]) for shot in shots
                   for step in shot.get("steps", [])
                   if step.get("inkctl", [])[:2] == ["lasso", "press"]]
        self.assertTrue(pressed)
        for shot_id, label in pressed:
            self.assertIn(label, buttons, shot_id)
            shot = next(shot for shot in shots if shot["id"] == shot_id)
            self.assertIn(label, shot["alt"], shot_id)

    def test_repository_language_shot_opens_the_app_and_waits_for_its_screen_not_for_enter(self) -> None:
        shots = {shot["id"]: shot for shot in json.loads((REPO / site_media.SHOTS).read_text(encoding="utf-8"))["shots"]}
        steps = shots["handwriting-language-switch"]["steps"]
        self.assertFalse(any("hand" in step for step in steps))
        self.assertEqual(steps[0]["inkctl"][:3], ["shell", "am", "start"])
        self.assertEqual(steps[1]["inkctl"][:2], ["wait", "activity"])
        self.assertEqual(steps[-1]["inkctl"][:2], ["wait", "element"])

    def test_repository_device_link_shots_press_their_button_and_wait_for_its_screen_not_for_enter(self) -> None:
        shots = {shot["id"]: shot for shot in json.loads((REPO / site_media.SHOTS).read_text(encoding="utf-8"))["shots"]}
        for shot_id in ("device-link-send", "device-link-receive"):
            steps = shots[shot_id]["steps"]
            self.assertFalse(any("hand" in step for step in steps), shot_id)
            pressed = [step["inkctl"][:2] for step in steps].index(["sidebar", "press"])
            # Send Page lists the saved devices by name first: the public picture shows only what Other Devices finds (#689).
            between = [["click", "text:Other Devices…"]] if shot_id == "device-link-send" else []
            self.assertEqual([step["inkctl"] for step in steps[pressed + 1:-1]], between, shot_id)
            self.assertEqual(steps[-1]["inkctl"][:2], ["wait", "element"], shot_id)

    def test_unknown_shot_is_bad_usage(self) -> None:
        self.assertEqual(self.dry_run("--only", "nothing")[0], 2)

    def test_repository_shot_list_plans_every_shot(self) -> None:
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            code = site_capture.main(["--dry-run", "--root", str(REPO), "--tablet-ip", "192.0.2.7"])
        self.assertEqual(code, 0, out.getvalue())
        taken = [line.split("\t")[1] for line in out.getvalue().splitlines() if line.startswith("taken\t")]
        listed = [shot["id"] for shot in json.loads((REPO / site_media.SHOTS).read_text(encoding="utf-8"))["shots"]]
        self.assertEqual(taken, listed)
        self.assertNotIn("--allow-notes", out.getvalue())


class SocialCardTest(Fixture):
    URL = "https://tools.example.com/social-card.jpg"

    def card_site(self, card: bytes, page_metas: str) -> None:
        self.write(str(site_media.CARD), card)
        self.write(str(site_media.SITE_CARD), card)
        self.write("site/CNAME", "tools.example.com\n")
        self.write("site/index.html", page_metas)
        self.write("site/404.html", '<meta name="robots" content="noindex">\n')

    def metas(self, url: str) -> str:
        return (f'<meta property="og:image" content="{url}">\n'
                f'<meta name="twitter:image" content="{url}">\n')

    def test_a_good_card_passes(self) -> None:
        self.card_site(jpeg(1200, 630), self.metas(self.URL))
        self.assertEqual(site_media.check_social_card(self.root), [])

    def test_a_wrong_size_or_heavy_card_fails(self) -> None:
        self.card_site(jpeg(1200, 600, padding=60_000) + b"\x00" * 250_000, self.metas(self.URL))
        problems = site_media.check_social_card(self.root)
        self.assertTrue(any("not 1200 x 630" in p for p in problems), problems)
        self.assertTrue(any("over 300000" in p for p in problems), problems)

    def test_a_stale_site_copy_fails(self) -> None:
        self.card_site(jpeg(1200, 630), self.metas(self.URL))
        self.write(str(site_media.SITE_CARD), jpeg(1200, 630, padding=4))
        self.assertTrue(any("differs" in p for p in site_media.check_social_card(self.root)))

    def test_an_indexed_page_without_the_card_fails(self) -> None:
        self.card_site(jpeg(1200, 630), '<meta property="og:image" content="https://tools.example.com/old.jpg">\n')
        problems = site_media.check_social_card(self.root)
        self.assertEqual(problems, [f"site/index.html: {key} must be {self.URL}" for key in site_media.CARD_METAS])

    def test_the_repository_card_passes(self) -> None:
        self.assertEqual(site_media.check_social_card(REPO), [])


if __name__ == "__main__":
    unittest.main()
