package com.inktools.files;

import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Base64;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * A picture's own PNG, as a saved `.note` file stores it (#522): the lasso preview draws the ink
 * over a picture into its pixels, while the note keeps each picture as a whole PNG file of its own
 * (docs/supernote.md › Plugins). It reads the one page's element records the way Ink Pages'
 * NoteFormat does (`PageElements.swift`, after walnut356's public notes on the format), takes the
 * picture record whose frame (its points, not its record box, which differs for a picture the Mac
 * inserted) lies within `tolerance` page pixels of the rect on every edge, the nearest one, and
 * gives that record's PNG. Registry item `notefile.picture-png` (level 2, device data): a file of
 * another layout is refused with why, never read as no picture. Pure Java, tested on the JVM.
 */
public final class NotePictures {
  private static final int WORD = 4;
  private static final int BYTE_MASK = 0xff;
  private static final int FILE_TYPE_LENGTH = 4;
  private static final Pattern PAIR = Pattern.compile("<([^:<>]+):(.*?)>");
  private static final Pattern PAGE_KEY = Pattern.compile("PAGE(\\d+)");
  private static final String ELEMENTS_KEY = "TOTALPATH";
  // A record's fields from its start, as NoteFormat's ElementRecord names them.
  private static final int KIND_NAME = 52;
  private static final int NAME_LENGTH = 52;
  private static final int PHYSICAL_WIDTH = 136;
  private static final int DISABLED_AREAS = 212;
  private static final int DISABLED_AREA_LENGTH = 24;
  private static final int POINT_LENGTH = 8;
  /** The arrays after the points, each a count then its items, by the size of one item. */
  private static final int[] ARRAYS_AFTER_POINTS = {2, 4, 1, 8, 4};
  /** A record ends with its data, one more length-prefixed text, then this many bytes. */
  private static final int AFTER_DATA = 17;
  private static final byte[] PNG_SIGNATURE = {(byte) 0x89, 'P', 'N', 'G', '\r', '\n', 0x1a, '\n'};
  /** The header chunk's width, then its height, after the signature, a length and its type. */
  private static final int PNG_WIDTH = 16;
  private static final int PNG_HEADER_END = PNG_WIDTH + 2 * WORD;

  private NotePictures() {}

  /** A file this reader cannot read, with why. */
  public static final class Unreadable extends Exception {
    private static final long serialVersionUID = 1L;

    Unreadable(String reason) {
      super(reason);
    }
  }

  /** A page rect in page pixels: left, top, right, bottom. */
  public static final class Frame {
    public final double left;
    public final double top;
    public final double right;
    public final double bottom;

    Frame(double left, double top, double right, double bottom) {
      this.left = left;
      this.top = top;
      this.right = right;
      this.bottom = bottom;
    }

    double distance(int[] rect) {
      return Math.max(
          Math.max(Math.abs(left - rect[0]), Math.abs(top - rect[1])),
          Math.max(Math.abs(right - rect[2]), Math.abs(bottom - rect[3])));
    }
  }

  /** One picture record of a page: its frame and its PNG file. */
  public static final class Picture {
    public final Frame frame;
    public final byte[] png;

    Picture(Frame frame, byte[] png) {
      this.frame = frame;
      this.png = png;
    }
  }

  /**
   * The PNG of the picture on page `page` (from 0) whose frame lies within `tolerance` of `rect`
   * ({left, top, right, bottom}), the nearest one; null when no picture lies there. `pageWidth` is
   * the page's drawn width in pixels, as getPageSize answers it.
   */
  public static byte[] pictureAt(byte[] note, int page, int pageWidth, int[] rect, double tolerance)
      throws Unreadable {
    Picture best = null;
    double bestDistance = Double.MAX_VALUE;
    for (Picture picture : pictures(note, page, pageWidth)) {
      double distance = picture.frame.distance(rect);
      if (distance <= tolerance && distance < bestDistance) {
        best = picture;
        bestDistance = distance;
      }
    }
    return best == null ? null : best.png;
  }

  /** Every picture page `page` draws, in the order its records are stored. */
  public static List<Picture> pictures(byte[] note, int page, int pageWidth) throws Unreadable {
    String prefix = Registry.NotefileFormatVersions.SIGNATURE_PREFIX;
    String signature = ascii(note, FILE_TYPE_LENGTH, prefix.length());
    if (!signature.equals(prefix)) {
      throw new Unreadable("the file is not a note: it does not start with " + prefix);
    }
    if (note.length < FILE_TYPE_LENGTH + prefix.length() + WORD) {
      throw new Unreadable("the file ends before its footer address");
    }
    List<String[]> footer = metadata(note, word(note, note.length - WORD), "the footer");
    List<int[]> pages = new ArrayList<>();
    for (String[] pair : footer) {
      Matcher key = PAGE_KEY.matcher(pair[0]);
      if (key.matches()) {
        pages.add(new int[] {Integer.parseInt(key.group(1)), number(pair[1], pair[0])});
      }
    }
    pages.sort((a, b) -> Integer.compare(a[0], b[0]));
    if (page < 0 || page >= pages.size()) {
      throw new Unreadable("page " + page + " is not in the note, which has " + pages.size());
    }
    String elements = value(metadata(note, pages.get(page)[1], "page " + page), ELEMENTS_KEY);
    int address = elements == null ? 0 : number(elements, ELEMENTS_KEY);
    List<Picture> pictures = new ArrayList<>();
    if (address == 0) {
      return pictures;
    }
    int start = address + WORD;
    int end = start + length(note, address, "the element block");
    int count = word(note, start, end);
    int offset = start + WORD;
    for (int number = 0; number < count; number++) {
      int recordEnd = offset + WORD + word(note, offset, end);
      if (recordEnd > end || recordEnd < offset) {
        throw new Unreadable("element " + (number + 1) + " runs past its block");
      }
      Picture picture = picture(note, offset, recordEnd, pageWidth, number + 1);
      if (picture != null) {
        pictures.add(picture);
      }
      offset = recordEnd;
    }
    return pictures;
  }

  /** The record at `at` as a picture, or null when it is another kind or no longer drawn. */
  private static Picture picture(byte[] b, int at, int end, int pageWidth, int number) throws Unreadable {
    String kind = ascii(b, at + KIND_NAME, NAME_LENGTH, end).split("\0", -1)[0];
    if (!kind.equals(Registry.NotefileFormatVersions.PICTURE_KIND)) {
      return null;
    }
    int width = word(b, at + PHYSICAL_WIDTH, end);
    if (width <= 0) {
      throw new Unreadable("picture " + number + " has no page width");
    }
    double scale = (double) pageWidth / width;
    int areas = word(b, at + DISABLED_AREAS, end);
    int points = at + DISABLED_AREAS + WORD + areas * DISABLED_AREA_LENGTH;
    int count = word(b, points, end);
    if (count <= 0 || count > (end - points - WORD) / POINT_LENGTH) {
      throw new Unreadable("picture " + number + " has no frame");
    }
    double left = Double.MAX_VALUE;
    double top = Double.MAX_VALUE;
    double right = -Double.MAX_VALUE;
    double bottom = -Double.MAX_VALUE;
    for (int index = 0; index < count; index++) {
      int point = points + WORD + index * POINT_LENGTH;
      // A point is stored down from the top and in from the right edge, in screen units.
      double x = (width - word(b, point + WORD, end)) * scale;
      double y = word(b, point, end) * scale;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
    int trail = points + WORD + count * POINT_LENGTH;
    for (int itemLength : ARRAYS_AFTER_POINTS) {
      int items = word(b, trail, end);
      if (items < 0 || items > (end - trail - WORD) / itemLength) {
        throw new Unreadable("picture " + number + " has an array that runs past its record");
      }
      trail += WORD + items * itemLength;
    }
    // A negative trail status: the tablet no longer draws the record (deleted, moved or replaced).
    if (word(b, trail, end) < 0) {
      return null;
    }
    int last = textEnding(b, at, end - AFTER_DATA);
    int data = last < 0 ? -1 : textEnding(b, at, last);
    if (data < 0) {
      throw new Unreadable("picture " + number + " holds no data where its PNG is kept");
    }
    String[] fields = new String(b, data + WORD, last - data - WORD, StandardCharsets.US_ASCII).split(",", -1);
    int field = Registry.NotefilePicturePng.PAYLOAD_FIELD;
    if (fields.length <= field || fields[field].isEmpty()) {
      throw new Unreadable("picture " + number + " has no PNG in its data");
    }
    byte[] png;
    try {
      png = Base64.getDecoder().decode(fields[field]);
    } catch (IllegalArgumentException error) {
      throw new Unreadable("picture " + number + " has a PNG field that is not Base64");
    }
    return new Picture(new Frame(left, top, right, bottom), png);
  }

  /** A PNG's width and height from its header, or null when `png` is no PNG. */
  public static int[] pngSize(byte[] png) {
    if (png.length < PNG_HEADER_END || !Arrays.equals(Arrays.copyOf(png, PNG_SIGNATURE.length), PNG_SIGNATURE)) {
      return null;
    }
    return new int[] {bigEndian(png, PNG_WIDTH), bigEndian(png, PNG_WIDTH + WORD)};
  }

  /** The big-endian word at `at`, as PNG stores its numbers. */
  private static int bigEndian(byte[] b, int at) {
    int value = 0;
    for (int index = 0; index < WORD; index++) {
      value = value << Byte.SIZE | (b[at + index] & BYTE_MASK);
    }
    return value;
  }

  /** The start of the length-prefixed text that ends at `end`, after `floor`; -1 when none does. */
  private static int textEnding(byte[] b, int floor, int end) {
    for (int start = end - WORD; start >= floor; start--) {
      if (Integer.toUnsignedLong(rawWord(b, start)) == end - start - WORD) {
        return start;
      }
    }
    return -1;
  }

  private static List<String[]> metadata(byte[] b, int address, String what) throws Unreadable {
    int length = length(b, address, what);
    String text = new String(b, address + WORD, length, StandardCharsets.UTF_8);
    List<String[]> pairs = new ArrayList<>();
    Matcher pair = PAIR.matcher(text);
    while (pair.find()) {
      pairs.add(new String[] {pair.group(1), pair.group(2)});
    }
    return pairs;
  }

  private static String value(List<String[]> pairs, String key) {
    for (String[] pair : pairs) {
      if (pair[0].equals(key)) {
        return pair[1];
      }
    }
    return null;
  }

  private static int number(String text, String what) throws Unreadable {
    try {
      return Integer.parseInt(text);
    } catch (NumberFormatException error) {
      throw new Unreadable(what + " is not a number: " + text);
    }
  }

  /** The length of the block at `address`, checked to lie inside the file. */
  private static int length(byte[] b, int address, String what) throws Unreadable {
    int length = word(b, address, b.length);
    if (length < 0 || length > b.length - address - WORD) {
      throw new Unreadable(what + " at byte " + address + " runs past the file");
    }
    return length;
  }

  private static int word(byte[] b, int at) throws Unreadable {
    return word(b, at, b.length);
  }

  /** The little-endian word at `at`, which must end before `end`. */
  private static int word(byte[] b, int at, int end) throws Unreadable {
    if (at < 0 || at + WORD > end) {
      throw new Unreadable("a record ends before byte " + (at + WORD));
    }
    return rawWord(b, at);
  }

  /** The little-endian word at `at`, as the note stores its numbers. */
  private static int rawWord(byte[] b, int at) {
    int value = 0;
    for (int index = WORD - 1; index >= 0; index--) {
      value = value << Byte.SIZE | (b[at + index] & BYTE_MASK);
    }
    return value;
  }

  private static String ascii(byte[] b, int at, int length) throws Unreadable {
    return ascii(b, at, length, b.length);
  }

  private static String ascii(byte[] b, int at, int length, int end) throws Unreadable {
    if (at < 0 || at + length > end) {
      throw new Unreadable("a record ends inside its names");
    }
    return new String(b, at, length, StandardCharsets.US_ASCII);
  }
}
