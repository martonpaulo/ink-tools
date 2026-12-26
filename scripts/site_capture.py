#!/usr/bin/env python3
"""Take the site's tool pictures and videos again, on the Mac with the tablet (#414).

Run it after a design change or a release, on the Mac with the tablet attached:

    python3 scripts/site_capture.py [--only ID]... [--tablet-ip HOST] [--dry-run]

Each shot of design/site-media/shots.json runs its `steps` through inkctl, then:

- a tablet picture is `inkctl screen`, cropped to the shot's `crop` region of the full-resolution
  screen, then scaled to the art box (#689), so the crop stays sharp, and saved as site/media/ID.jpg;
- a tablet video is a run of `inkctl screen` captures taken one after another for the shot's
  seconds while its `record` steps run, each frame shown until the next one was taken (ffmpeg's
  concat input with each frame's measured duration; a shot with `recordSeconds` records longer and
  plays faster, to fit its seconds), scaled and cropped the same way, muted and
  saved as site/media/ID.mp4 with a poster frame site/media/ID-poster.jpg. Not `adb shell
  screenrecord`: on the Manta its MP4 output fails (the muxer crashes, exit 240 or 134) and its
  raw H.264 output has no timing (tablet shift 35). A capture takes about 1.4 s, so a video shows
  the screen's states, not smooth motion, which suits e-ink.

A `hand` step is the owner's: the script prints it and waits for Enter, so the owner does only
the pen and the taps no command reaches; a step that waits for the tablet uses `inkctl wait`, such
as `wait log` for a plugin's own line, never a hand step. Each tablet shot that needs a page makes
its own test note, `{shot_note}`, never a reused `Fixtures.note` page, whose earlier inserts would
show in the shot (#414); `{shot_start}` is the time since the shot started, as a period such as
`40s`, for `wait log --since`. Privacy: every shot runs on test notes under Note/Tests/ with synthetic content; a step
that passes `--allow-notes` or opens a note outside Note/Tests/ is refused before anything runs, and `inkctl screen` itself refuses a note outside
that folder. At the end it runs `site_media.py write` and `check`, so the page shows what was
taken. Needs ImageMagick (`magick`) for pictures and `ffmpeg` for videos. `--dry-run` prints
every command and runs none.
"""

from __future__ import annotations

import argparse
import json
import shutil
import subprocess
import sys
import tempfile
import threading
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
EXIT_PROTECTED = 12  # inkctl's exit code for a screen whose note is not proven a test note
VIDEO_CRF = "30"  # x264 quality: higher is smaller; e-ink frames are flat and stay sharp at 30
POSTER_QUALITY = "4"  # ffmpeg's JPEG scale, 2 best to 31 worst
VIDEO_FPS = "10"  # the output's constant rate; each capture is held for its measured time
FRAME_NAME = "f{:06d}.png"  # a frame's name: its milliseconds since the recording started
CONCAT_LIST = "frames.txt"
MS_PER_SECOND = 1000


class CaptureError(Exception):
    """A shot that cannot be taken, as one sentence that says what to do."""


class ScreenRefused(CaptureError):
    """inkctl refused to read the screen because it could not prove the open note is a test note."""


def load_shots(root: Path) -> list[dict]:
    site_media.load(root)  # the same validation the site gate runs
    data = json.loads((root / site_media.SHOTS).read_text(encoding="utf-8"))
    shots = [{**shot, **data["art"]} for shot in data["shots"]]  # every shot takes the art box (#689)
    for shot in shots:
        for step in shot.get("steps", []) + shot.get("record", []):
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
            refused = done.returncode == EXIT_PROTECTED
            raise (ScreenRefused if refused else CaptureError)(f"{' '.join(command)} failed with exit code {done.returncode}")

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


def fit(shot: dict) -> tuple[list[str], str]:
    """The shot's crop at the art box's exact size (#689), as ImageMagick arguments and an ffmpeg
    filter: scale the source so its crop region is the art box's width, then cut the art box out at
    the region's corner. The crop is in fractions of the source's width, so the source's own size is
    never needed and a full-resolution screen gives a sharp crop."""
    width, height, crop = shot["width"], shot["height"], shot["crop"]
    scaled = round(width / crop["width"])
    left, top = round(crop["left"] * scaled), round(crop["top"] * scaled)
    return (["-resize", f"{scaled}x", "-crop", f"{width}x{height}+{left}+{top}"],
            f"scale={scaled}:-2,crop={width}:{height}:{left}:{top}")


def picture(runner: Runner, raw: Path, out: Path, shot: dict) -> None:
    command = ["magick", str(raw), *fit(shot)[0], "+repage", "-strip", "-colorspace", "Gray"]
    runner.run([*command, "-quality", JPEG_QUALITY, "-interlace", "Plane", str(out)])


def concat_list(frames: list[tuple[str, int]], seconds: float, recorded: float | None = None) -> str:
    """ffmpeg's concat input for frames taken at their milliseconds since the start: each frame
    lasts until the next one, the last until the shot's end. The last file is named twice, as the
    concat input reads a duration only for a file that has a next one. A recording longer than the
    shot, `recorded` seconds, is played faster, so its waits are shortened to fit."""
    recorded = recorded or seconds
    if not frames:
        raise CaptureError("no screen was captured during the recording")
    lines = []
    for index, (name, at) in enumerate(frames):
        end = frames[index + 1][1] if index + 1 < len(frames) else max(recorded * MS_PER_SECOND, at + 1)
        lines += [f"file '{name}'", f"duration {(end - at) / MS_PER_SECOND * seconds / recorded:.3f}"]
    lines.append(f"file '{frames[-1][0]}'")
    return "\n".join(lines) + "\n"


class Frames:
    """Takes `inkctl screen` captures one after another in the background until `seconds` pass,
    each named by its milliseconds since the start; a failed capture stops it and is raised by
    `join`."""

    def __init__(self, runner: Runner, folder: Path, seconds: float, clock=time.monotonic):
        self.runner, self.folder, self.seconds, self.clock = runner, folder, seconds, clock
        self.taken: list[tuple[str, int]] = []
        self.error: CaptureError | None = None
        self.thread: threading.Thread | None = None

    def start(self) -> None:
        if self.runner.dry_run:
            print(f"start frames for {self.seconds} s:", *self.runner.inkctl, "screen", str(self.folder / FRAME_NAME.replace("{:06d}", "<ms>")))
            return
        self.folder.mkdir(parents=True, exist_ok=True)
        self.thread = threading.Thread(target=self.run, daemon=True)
        self.thread.start()

    def run(self) -> None:
        started = self.clock()
        try:
            while (now := self.clock() - started) < self.seconds:
                at = int(now * MS_PER_SECOND)
                name = FRAME_NAME.format(at)
                try:
                    self.runner.tool("screen", str(self.folder / name))
                except ScreenRefused:
                    continue  # a menu or a strip hides the note's title for a moment: that frame is left out
                self.taken.append((name, at))
        except CaptureError as error:
            self.error = error

    def join(self) -> list[tuple[str, int]]:
        if self.thread is not None:
            self.thread.join()
        if self.error is not None:
            raise CaptureError(f"a screen capture failed during the recording: {self.error}")
        return self.taken


def video(runner: Runner, scratch: Path, out: Path, poster: Path, shot: dict, clock=time.monotonic) -> None:
    seconds = shot["seconds"]
    recorded = shot.get("recordSeconds", seconds)
    folder = scratch / "frames"
    frames = Frames(runner, folder, recorded, clock)
    frames.start()
    runner.steps(shot.get("record", []))
    taken = frames.join()
    listing = folder / CONCAT_LIST
    if not runner.dry_run:
        listing.write_text(concat_list(taken, seconds, recorded), encoding="utf-8")
    runner.run([
        "ffmpeg", "-loglevel", "error", "-y", "-f", "concat", "-safe", "0", "-i", str(listing), "-t", str(seconds), "-an",
        "-vf", f"{fit(shot)[1]},fps={VIDEO_FPS}", "-c:v", "libx264", "-crf", VIDEO_CRF,
        "-preset", "slow", "-pix_fmt", "yuv420p", "-movflags", "+faststart", str(out),
    ])
    runner.run([
        "ffmpeg", "-loglevel", "error", "-y", "-ss", str(shot["posterAt"]), "-i", str(out),
        "-frames:v", "1", "-q:v", POSTER_QUALITY, str(poster),
    ])


def take(runner: Runner, shot: dict, scratch: Path) -> None:
    """Make the shot's files in scratch, then move them into site/media/ together, so a failed
    shot never leaves a video without its poster."""
    names = site_media.files_of(shot["id"], shot["kind"])
    made = scratch / "out"
    made.mkdir()
    runner.begin(shot["id"])
    runner.steps(shot.get("steps", []))
    if shot["kind"] == "picture":
        raw = scratch / "screen.png"
        runner.tool("screen", str(raw))
        picture(runner, raw, made / names[0], shot)
    else:
        video(runner, scratch, made / names[0], made / names[1], shot)
    if runner.dry_run:
        return
    media = runner.root / site_media.MEDIA
    for name in names:
        shutil.move(made / name, media / name)


def needs(shots: list[dict]) -> list[str]:
    tools = []
    if any(shot["kind"] == "picture" for shot in shots):
        tools.append("magick")
    if any(shot["kind"] == "video" for shot in shots):
        tools.append("ffmpeg")
    return tools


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
    missing = [tool for tool in needs(chosen) if shutil.which(tool) is None]
    if missing and not args.dry_run:
        print(f"site_capture: install {', '.join(missing)} first (brew install imagemagick ffmpeg)", file=sys.stderr)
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
