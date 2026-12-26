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
SECONDS = 6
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


def box(kind: bytes, body: bytes) -> bytes:
    return struct.pack(">I", len(body) + 8) + kind + body


def mp4(width: int, height: int, seconds: float) -> bytes:
    """An MP4 with a movie header of the given length and one track of the given size."""
    scale = 1000
    mvhd = b"\x00" * 12 + struct.pack(">II", scale, int(seconds * scale)) + b"\x00" * 80
    tkhd = b"\x00" * 76 + struct.pack(">II", width * site_media.FIXED_16_16, height * site_media.FIXED_16_16)
    return box(b"ftyp", b"isom") + box(b"moov", box(b"mvhd", mvhd) + box(b"trak", box(b"tkhd", tkhd)))


class Fixture(unittest.TestCase):
    def setUp(self) -> None:
        self.temp = tempfile.TemporaryDirectory()
        self.root = pathlib.Path(self.temp.name)
        self.shots = [
            {"id": "pen-still", "slot": "pen", "kind": "picture", "source": "tablet", "crop": CROP,
             "alt": "A test page with a clean triangle.", "caption": "A held stroke becomes a shape.",
             "steps": [{"inkctl": ["note", "new", site_capture.SHOT_NOTE]}, {"hand": "Draw a triangle, then press Enter."}]},
            {"id": "pen-motion", "slot": "pen", "kind": "video", "source": "tablet", "crop": CROP,
             "seconds": SECONDS, "posterAt": 2, "alt": "Video: a word becomes text.", "caption": "The word becomes typed text.",
             "steps": [{"inkctl": ["note", "new", site_capture.SHOT_NOTE]}], "record": [{"inkctl": ["lasso", "press", "Insert Image"]}]},
        ]
        self.save()
        self.write(str(site_media.TOOLS), json.dumps({"tools": [{"name": "Pen"}]}))
        self.write(str(site_media.PAGE), PAGE)

    def tearDown(self) -> None:
        self.temp.cleanup()

    def save(self) -> None:
        data = {"art": {"width": WIDTH, "height": HEIGHT}, "budget": {"pictureBytes": 4000, "videoBytes": 8000, "videoSeconds": 8, "altCharacters": 150}, "slots": ["pen"], "shots": self.shots}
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

    def test_video_loads_only_when_played_and_has_a_text_beside_it(self) -> None:
        self.media("pen-motion.mp4", mp4(WIDTH, HEIGHT, SECONDS))
        self.media("pen-motion-poster.jpg", jpeg(WIDTH, HEIGHT))
        self.assertEqual(site_media.run(self.root, write=True), [])
        page = self.page()
        for wanted in (
            '<video controls muted playsinline preload="none" poster="/media/pen-motion-poster.jpg"',
            'aria-describedby="pen-motion-text"',
            '<figcaption><strong>Pen</strong> <span id="pen-motion-text">The word becomes typed text.</span></figcaption>',
        ):
            self.assertIn(wanted, page)
        self.assertNotIn("autoplay", page)

    def test_written_block_keeps_its_indent(self) -> None:
        self.media("pen-still.jpg", jpeg(WIDTH, HEIGHT))
        site_media.run(self.root, write=True)
        self.assertIn("\n    <figure class=\"shot\">\n      <a class=\"shot-open\" href=", self.page())

    def test_video_without_its_poster_fails(self) -> None:
        self.media("pen-motion.mp4", mp4(WIDTH, HEIGHT, SECONDS))
        with self.assertRaisesRegex(site_media.MediaError, "missing pen-motion-poster.jpg"):
            site_media.run(self.root, write=False)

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

    def test_video_longer_than_the_budget_fails(self) -> None:
        self.media("pen-motion.mp4", mp4(WIDTH, HEIGHT, 12))
        self.media("pen-motion-poster.jpg", jpeg(WIDTH, HEIGHT))
        site_media.run(self.root, write=True)
        self.assertIn("lasts 12.0 s", site_media.run(self.root, write=False)[0])

    def test_file_that_is_not_a_jpeg_fails(self) -> None:
        self.media("pen-still.jpg", b"GIF89a")
        site_media.run(self.root, write=True)
        self.assertIn("is not a JPEG", site_media.run(self.root, write=False)[0])

    def test_missing_block_fails(self) -> None:
        self.write(str(site_media.PAGE), "<p>No blocks.</p>\n")
        with self.assertRaisesRegex(site_media.MediaError, "has 0"):
            site_media.run(self.root, write=False)

    def test_a_shot_inside_a_tool_card_fails(self) -> None:
        """#757: the cards hold no picture or video; the shots live in the gallery block only."""
        self.media("pen-still.jpg", jpeg(WIDTH, HEIGHT))
        site_media.run(self.root, write=True)
        self.assertEqual(site_media.run(self.root, write=False), [])
        inside = self.page().replace("  </li>\n</ul>", '    <img src="/media/pen-still.jpg" alt="">\n  </li>\n</ul>', 1)
        self.write(str(site_media.PAGE), inside)
        self.assertEqual(site_media.run(self.root, write=False),
                         [f"{site_media.PAGE}: the Pen card holds a picture or video; the shots belong in the media:gallery block"])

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
        with self.assertRaisesRegex(site_media.MediaError, "alt text, and a video a caption"):
            site_media.run(self.root, write=False)

    def test_a_picture_may_have_no_caption_but_a_video_needs_one(self) -> None:
        """#689: a caption says only what the bullets do not, so a picture may drop it."""
        del self.shots[0]["caption"]
        self.save()
        self.media("pen-still.jpg", jpeg(WIDTH, HEIGHT))
        self.assertEqual(site_media.run(self.root, write=True), [])
        self.assertIn("<figcaption><strong>Pen</strong></figcaption>", self.page())
        self.shots[1]["caption"] = ""
        self.save()
        with self.assertRaisesRegex(site_media.MediaError, "a video a caption"):
            site_media.run(self.root, write=False)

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

    def test_poster_outside_the_video_fails(self) -> None:
        self.shots[1]["recordSeconds"] = SECONDS - 1
        self.save()
        with self.assertRaisesRegex(site_media.MediaError, "records for less"):
            site_media.load(self.root)
        del self.shots[1]["recordSeconds"]
        self.shots[1]["posterAt"] = SECONDS
        self.save()
        with self.assertRaisesRegex(site_media.MediaError, "posterAt"):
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
        self.shots[1]["record"] = [{"inkctl": ["screen", "x.png", "--allow-notes"]}]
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

    def test_video_captures_frames_while_its_record_steps_run_and_is_muted(self) -> None:
        code, out = self.dry_run("--only", "pen-motion")
        self.assertEqual(code, 0)
        lines = out.splitlines()
        start = next(i for i, line in enumerate(lines) if line.startswith("start frames"))
        self.assertIn(f"for {SECONDS} s:", lines[start])
        self.assertRegex(lines[start], r"inkctl screen \S+/frames/f<ms>\.png$")
        self.assertTrue(lines[start + 1].endswith("inkctl lasso press Insert Image"))
        encode = next(line for line in lines if line.startswith("run ffmpeg") and " -an " in line)
        self.assertIn(f"-f concat -safe 0 -i ", encode)
        self.assertIn(f"/frames/{site_capture.CONCAT_LIST} -t {SECONDS} ", encode)
        self.assertIn("scale=1440:-2,crop=720:540:144:288", encode)
        # screenrecord's MP4 output fails on the Manta (tablet shift 35): no route uses it.
        self.assertNotIn("screenrecord", out)

    def test_frames_last_until_the_next_one_and_the_last_until_the_end(self) -> None:
        listing = site_capture.concat_list([("f000000.png", 0), ("f001394.png", 1394), ("f002745.png", 2745)], 4)
        self.assertEqual(listing.splitlines(), [
            "file 'f000000.png'", "duration 1.394",
            "file 'f001394.png'", "duration 1.351",
            "file 'f002745.png'", "duration 1.255",
            "file 'f002745.png'",
        ])
        faster = site_capture.concat_list([("f000000.png", 0), ("f006000.png", 6000)], 4, 16)
        self.assertEqual([line for line in faster.splitlines() if "duration" in line], ["duration 1.500", "duration 2.500"])
        with self.assertRaisesRegex(site_capture.CaptureError, "no screen was captured"):
            site_capture.concat_list([], 4)

    def test_frames_capture_until_the_seconds_pass_and_raise_a_failed_capture(self) -> None:
        class FakeRunner:
            dry_run = False
            inkctl = ["inkctl"]

            def __init__(self, fail_at: int | None = None, error: type = site_capture.CaptureError) -> None:
                self.calls: list[tuple[str, ...]] = []
                self.fail_at, self.error = fail_at, error

            def tool(self, *args: str) -> None:
                self.calls.append(args)
                if len(self.calls) == self.fail_at:
                    raise self.error("inkctl screen failed")

        ticks = iter([0.0, 0.0, 1.4, 2.8, 4.2])
        runner = FakeRunner()
        frames = site_capture.Frames(runner, self.root / "frames", 4, clock=lambda: next(ticks))
        frames.start()
        self.assertEqual(frames.join(), [("f000000.png", 0), ("f001400.png", 1400), ("f002800.png", 2800)])
        self.assertEqual(runner.calls[0], ("screen", str(self.root / "frames" / "f000000.png")))
        # A frame inkctl refuses to read is left out, never read past the guard (#754).
        ticks = iter([0.0, 0.0, 1.4, 2.8, 4.2])
        refused = site_capture.Frames(FakeRunner(2, site_capture.ScreenRefused), self.root / "frames", 4, clock=lambda: next(ticks))
        refused.start()
        self.assertEqual(refused.join(), [("f000000.png", 0), ("f002800.png", 2800)])
        failing = site_capture.Frames(FakeRunner(fail_at=1), self.root / "frames", 4, clock=iter([0.0, 0.0]).__next__)
        failing.start()
        with self.assertRaisesRegex(site_capture.CaptureError, "screen capture failed"):
            failing.join()

    def test_network_send_needs_the_tablet_address(self) -> None:
        self.shots[1]["record"] = [{"inkctl": ["localsend", "send", "a.png", "--ip", site_capture.TABLET_IP]}]
        self.save()
        code, out = self.dry_run("--only", "pen-motion")
        self.assertEqual(code, 1)
        self.assertIn("--tablet-ip", out)
        code, out = self.dry_run("--only", "pen-motion", "--tablet-ip", "192.0.2.7")
        self.assertEqual(code, 0)
        self.assertIn("--ip 192.0.2.7", out)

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
            runner.begin("pen-motion")
            runner.steps(self.shots[1]["steps"])
        lines = out.getvalue().splitlines()
        self.assertEqual(lines[0], "run inkctl note new Note/Tests/Site pen-still 2026-12-02 071004.note")
        # 40.6 s after the shot began, and two more for the clocks' drift.
        self.assertEqual(lines[2], "run inkctl wait log done --since 42s")
        self.assertEqual(lines[3], "run inkctl note new Note/Tests/Site pen-motion 2026-12-02 071109.note")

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
                   for step in shot.get("steps", []) + shot.get("record", [])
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
        self.assertEqual(steps[-1]["inkctl"][:2], ["wait", "activity"])

    def test_repository_device_link_shots_press_their_button_and_wait_for_its_screen_not_for_enter(self) -> None:
        shots = {shot["id"]: shot for shot in json.loads((REPO / site_media.SHOTS).read_text(encoding="utf-8"))["shots"]}
        for shot_id in ("device-link-send", "device-link-video"):
            steps = shots[shot_id]["steps"]
            self.assertFalse(any("hand" in step for step in steps), shot_id)
            self.assertEqual(steps[-2]["inkctl"][:2], ["sidebar", "press"], shot_id)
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
