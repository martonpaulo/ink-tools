#!/usr/bin/env python3
"""Take the site's tool pictures again, on the Mac with the tablet (#414).

Run it after a design change or a release, on the Mac with the tablet attached:

    python3 scripts/site_capture.py [--only ID]... [--tablet-ip HOST] [--dry-run]

Each shot of design/site-media/shots.json runs its `steps` through inkctl, then takes `inkctl screen`, then
runs its `after` steps, which close the view it opened: a plugin shows a view left open again on the next press.
The picture is cropped to the shot's `crop` region of the full-resolution screen and scaled to the art box (#689), so
the crop stays sharp, and saves it as site/media/ID.jpg. The site has no video (owner, 2026-12-09).

A `hand` step is the owner's: the script prints it and waits for Enter, so the owner does only
the pen and the taps no command reaches; a step that waits for the tablet uses `inkctl wait`, such
as `wait log` for a plugin's own line, never a hand step. Each tablet shot that needs a page makes
its own test note, `{shot_note}`, never a reused `Fixtures.note` page, whose earlier inserts would
show in the shot (#414); `{shot_start}` is the time since the shot started, as a period such as
`40s`, for `wait log --since`. Privacy: every shot runs on test notes under Note/Tests/ with synthetic content; a step
that passes `--allow-notes` or opens a note outside Note/Tests/ is refused before anything runs, and `inkctl screen` itself refuses a note outside
that folder. At the end it runs `site_media.py write` and `check`, so the page shows what was
taken. Needs ImageMagick (`magick`). `--dry-run` prints every command and runs none.
"""

from __future__ import annotations

import argparse
import json
import shutil
import subprocess
import sys
import tempfile
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import site_media  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
INKCTL = ROOT / "cli/inkctl/src/inkctl"
TEST_NOTES = "Note/Tests/"
NOTE_OPENERS = (("note", "open"), ("note", "new"))
REFUSED_FLAG = "--allow-notes"
TABLET_IP = "{tablet_ip}"
SHOT_NOTE = "{shot_note}"
SHOT_START = "{shot_start}"
SHOT_NOTE_NAME = TEST_NOTES + "Site {id} {stamp}.note"
START_SLACK_SECONDS = 2  # the Mac's and the tablet's clocks tick apart; a line a little older is still this shot's
REUSED_PAGES = ("fixture",)  # a Fixtures.note page keeps every earlier shot's inserts
JPEG_QUALITY = "82"


class CaptureError(Exception):
    """A shot that cannot be taken, as one sentence that says what to do."""


def load_shots(root: Path) -> list[dict]:
    site_media.load(root)  # the same validation the site gate runs
    data = json.loads((root / site_media.SHOTS).read_text(encoding="utf-8"))
    shots = [{**shot, **data["art"]} for shot in data["shots"]]  # every shot takes the art box (#689)
    for shot in shots:
        for step in [*shot.get("steps", []), *shot.get("after", [])]:
            refuse_private(shot["id"], step)
    return shots


def refuse_private(shot_id: str, step: dict) -> None:
    args = step.get("inkctl")
    if args is None:
        if not step.get("hand"):
            raise CaptureError(f"shot {shot_id} has a step that is neither inkctl nor hand")
        return
    if REFUSED_FLAG in args:
        raise CaptureError(f"shot {shot_id} passes {REFUSED_FLAG}: the site shows only test notes")
    if args[:1] and args[0] in REUSED_PAGES:
        raise CaptureError(f"shot {shot_id} reuses a Fixtures.note page: start it on its own note, note new {SHOT_NOTE}")
    if tuple(args[:2]) in NOTE_OPENERS and not (len(args) > 2 and (args[2] == SHOT_NOTE or args[2].startswith(TEST_NOTES))):
        raise CaptureError(f"shot {shot_id} opens a note outside {TEST_NOTES}: the site shows only test notes")


class Runner:
    """Runs, or with dry_run prints, each command; a failed command raises CaptureError."""

    def __init__(self, root: Path, inkctl: list[str], dry_run: bool, tablet_ip: str | None,
                 clock=time.localtime, monotonic=time.monotonic):
        self.root, self.inkctl, self.dry_run, self.tablet_ip = root, inkctl, dry_run, tablet_ip
        self.clock, self.monotonic = clock, monotonic
        self.log: list[list[str]] = []
        self.shot_note: str | None = None
        self.started: float | None = None

    def begin(self, shot_id: str) -> None:
        """Name the shot's own test note and start its clock."""
        self.shot_note = SHOT_NOTE_NAME.format(id=shot_id, stamp=time.strftime("%Y-%m-%d %H%M%S", self.clock()))
        self.started = self.monotonic()

    def value(self, arg: str) -> str:
        if arg == TABLET_IP:
            if not self.tablet_ip:
                raise CaptureError("this shot sends to the tablet over the network: pass --tablet-ip with the tablet's address")
            return self.tablet_ip
        if arg not in (SHOT_NOTE, SHOT_START):
            return arg
        if self.shot_note is None or self.started is None:
            raise CaptureError(f"{arg} is set only inside a shot")
        if arg == SHOT_NOTE:
            return self.shot_note
        return f"{int(self.monotonic() - self.started) + START_SLACK_SECONDS}s"

    def fill(self, args: list[str]) -> list[str]:
        return [self.value(arg) for arg in args]

    def run(self, command: list[str]) -> None:
        self.log.append(command)
        if self.dry_run:
            print("run", " ".join(command))
            return
        done = subprocess.run(command, cwd=self.root)
        if done.returncode != 0:
            raise CaptureError(f"{' '.join(command)} failed with exit code {done.returncode}")

    def tool(self, *args: str) -> None:
        self.run([*self.inkctl, *self.fill(list(args))])

    def hand(self, text: str) -> None:
        print(f"owner: {text}")
        if not self.dry_run:
            input()

    def steps(self, steps: list[dict]) -> None:
        for step in steps:
            if "hand" in step:
                self.hand(step["hand"])
            else:
                self.tool(*step["inkctl"])


def fit(shot: dict) -> list[str]:
    """The shot's crop at the art box's exact size (#689), as ImageMagick arguments: scale the source so its crop region is the art box's width, then cut the art box out at
    the region's corner. The crop is in fractions of the source's width, so the source's own size is
    never needed and a full-resolution screen gives a sharp crop."""
    width, height, crop = shot["width"], shot["height"], shot["crop"]
    scaled = round(width / crop["width"])
    left, top = round(crop["left"] * scaled), round(crop["top"] * scaled)
    return ["-resize", f"{scaled}x", "-crop", f"{width}x{height}+{left}+{top}"]


def picture(runner: Runner, raw: Path, out: Path, shot: dict) -> None:
    command = ["magick", str(raw), *fit(shot), "+repage", "-strip", "-colorspace", "Gray"]
    runner.run([*command, "-quality", JPEG_QUALITY, "-interlace", "Plane", str(out)])


def take(runner: Runner, shot: dict, scratch: Path) -> None:
    """Make the shot's picture in scratch, then move it into site/media/, so a failed shot leaves the
    earlier one in place."""
    runner.begin(shot["id"])
    runner.steps(shot.get("steps", []))
    raw, made = scratch / "screen.png", scratch / f"{shot['id']}.jpg"
    runner.tool("screen", str(raw))
    runner.steps(shot.get("after", []))
    picture(runner, raw, made, shot)
    if not runner.dry_run:
        shutil.move(made, runner.root / site_media.MEDIA / made.name)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--only", action="append", default=[], metavar="ID", help="take only this shot; repeatable")
    parser.add_argument("--tablet-ip", help="the tablet's network address, for a shot the Mac sends to over LocalSend")
    parser.add_argument("--dry-run", action="store_true", help="print every command and run none")
    parser.add_argument("--root", type=Path, default=ROOT)
    parser.add_argument("--inkctl", default=str(INKCTL), help="the inkctl to run (default: this checkout's)")
    args = parser.parse_args(argv)
    try:
        shots = load_shots(args.root)
    except (CaptureError, site_media.MediaError) as error:
        print(f"site_capture: {error}", file=sys.stderr)
        return 1
    unknown = set(args.only) - {shot["id"] for shot in shots}
    if unknown:
        print(f"site_capture: no shot named {', '.join(sorted(unknown))}", file=sys.stderr)
        return 2
    chosen = [shot for shot in shots if not args.only or shot["id"] in args.only]
    if shutil.which("magick") is None and not args.dry_run:
        print("site_capture: install ImageMagick first (brew install imagemagick)", file=sys.stderr)
        return 1
    runner = Runner(args.root, [sys.executable, args.inkctl], args.dry_run, args.tablet_ip)
    if any(shot["source"] == "tablet" for shot in chosen):
        try:
            runner.tool("status")
        except CaptureError:
            print("site_capture: the tablet does not answer; attach it by USB or run inkctl wifi on", file=sys.stderr)
            return 1
    (args.root / site_media.MEDIA).mkdir(parents=True, exist_ok=True)
    failed = 0
    for shot in chosen:
        with tempfile.TemporaryDirectory(prefix="site-capture-") as scratch:
            try:
                take(runner, shot, Path(scratch))
                print(f"taken\t{shot['id']}")
            except CaptureError as error:
                failed += 1
                print(f"failed\t{shot['id']}\t{error}")
    if not args.dry_run:
        site_media.main(["write", "--root", str(args.root)])
        if site_media.main(["check", "--root", str(args.root)]) != 0:
            return 1
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
