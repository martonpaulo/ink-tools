package com.inktools.files;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Paths;
import java.util.Arrays;

/** JVM tests for NotePictures (#522), run by the packages gate over Ink Pages' fixture notes. */
public final class NotePicturesTest {
  private static int failures = 0;
  private static final String FIXTURES = "../../apps/ink-pages/NoteFormat/Tests/NoteFormatTests/Fixtures/";
  /** The Manta's page width, as getPageSize answers it for a portrait page. */
  private static final int PAGE_WIDTH = 1920;
  private static final double TOLERANCE = 12;

  private static void check(boolean condition, String name) {
    if (!condition) {
      failures++;
      System.err.println("FAIL " + name);
    }
  }

  private static byte[] fixture(String name) throws IOException {
    return Files.readAllBytes(Paths.get(FIXTURES + name));
  }

  private static boolean refused(byte[] note, int page, String reason) {
    try {
      NotePictures.pictures(note, page, PAGE_WIDTH);
      return false;
    } catch (NotePictures.Unreadable error) {
      return error.getMessage().contains(reason);
    }
  }

  public static void main(String[] args) throws Exception {
    // The tablet's own picture: a 600 x 400 PNG placed with its frame at 660, 1080.
    byte[] tablet = fixture("picture-tablet.note");
    byte[] png = NotePictures.pictureAt(tablet, 0, PAGE_WIDTH, new int[] {660, 1080, 1261, 1481}, TOLERANCE);
    check(png != null, "the picture's PNG is found by its frame");
    check(png != null && Arrays.equals(NotePictures.pngSize(png), new int[] {600, 400}), "the PNG is the picture's own, 600 x 400");
    check(NotePictures.pngSize("not a png".getBytes(StandardCharsets.US_ASCII)) == null, "bytes that are no PNG have no size");
    check(
        NotePictures.pictureAt(tablet, 0, PAGE_WIDTH, new int[] {670, 1088, 1270, 1490}, TOLERANCE) != null,
        "a rect a few pixels off the frame still finds the picture, as a Mac-inserted picture's box does");
    check(
        NotePictures.pictureAt(tablet, 0, PAGE_WIDTH, new int[] {700, 1080, 1300, 1481}, TOLERANCE) == null,
        "a rect farther than the tolerance finds no picture");

    // A page with strokes and text boxes beside its picture: only the picture is a picture.
    byte[] elements = fixture("elements-tablet.note");
    check(NotePictures.pictures(elements, 0, PAGE_WIDTH).size() == 1, "strokes and text boxes are not pictures");
    byte[] other = NotePictures.pictureAt(elements, 0, PAGE_WIDTH, new int[] {760, 1130, 1161, 1431}, TOLERANCE);
    check(other != null && Arrays.equals(NotePictures.pngSize(other), new int[] {400, 300}), "the picture among other elements is found");

    check(NotePictures.pictures(fixture("blank.note"), 0, PAGE_WIDTH).isEmpty(), "a blank page has no picture");

    check(refused("not a note at all".getBytes(StandardCharsets.US_ASCII), 0, "not a note"), "a file that is not a note is refused");
    check(refused(tablet, 5, "page 5 is not in the note"), "a page outside the note is refused");
    byte[] cut = Arrays.copyOf(tablet, tablet.length / 2);
    check(refused(cut, 0, ""), "a cut file is refused, never read as no picture");

    if (failures > 0) {
      System.err.println(failures + " failed");
      System.exit(1);
    }
    System.out.println("NotePicturesTest: ok");
  }
}
