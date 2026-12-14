package com.retouch.image;

import com.inktools.files.Contour;
import com.inktools.files.Decolor;
import com.inktools.files.EinkPixels;
import java.util.Arrays;

/**
 * Retouch's pixel edits (#136), plain Java on unpremultiplied ARGB pixels with no Android types,
 * so JVM tests run them. Each edit is one tap and gives a finished picture: no slider, since every
 * step on e-ink costs a refresh. Gray that keeps colour contrast and the 16 greys come from
 * Ink2Pic's {@link Decolor} and {@link EinkPixels}; the gamma step and the sharpen are built here,
 * as the reuse check of #138 found no plugin that does them.
 */
public final class Retouch {
  /** Enhance's gamma: above 1 lifts the mid greys, so a dark or faded photo opens up on e-ink. */
  public static final double ENHANCE_GAMMA = 1.2;
  /** One Lighter or Darker tap: the gamma is multiplied or divided by this. */
  public static final double GAMMA_STEP = 1.25;
  /** Enhance's sharpen: the share of the difference from the 3 x 3 mean added back. */
  public static final double SHARPEN_AMOUNT = 0.6;

  /**
   * Erase's band (#134): a pixel whose centre lies within this many picture pixels of a pen mark is
   * cleared, so one pass of the pen erases a stripe about 2.7 mm wide on the Manta.
   * shortcut: a fixed width, since the stroke's `thickness` has no measured unit in pixels; take
   * the pen's width once the device round measures it.
   */
  public static final double ERASE_RADIUS = 16;
  /**
   * A mark whose last point lies within this many pixels of its first closes on itself, so its
   * inside is erased too: circle the part to remove and it goes.
   */
  public static final double ERASE_CLOSE = 48;

  /** Trim's white: a pixel whose red, green and blue are all at least this is margin. */
  public static final int TRIM_WHITE = 240;
  /** Trim's clear: a pixel whose alpha is at most this is margin too. */
  public static final int TRIM_CLEAR = 15;

  /**
   * Document mode's quad finder (#137): the page is confident only when the surface around it is at
   * least this share of the pixels, so a photo whose page fills the frame cleans without a warp.
   */
  public static final double DOCUMENT_MIN_SURFACE = 0.06;
  /** The page region must be at least this share of the pixels, so a speck is never warped. */
  public static final double DOCUMENT_MIN_PAGE = 0.15;
  /**
   * The page must not fill the frame: when more than this share of the border ring is the page
   * class, there is no surrounding surface to straighten against, so the photo is cleaned in place.
   */
  public static final double DOCUMENT_MAX_BORDER_PAGE = 0.65;
  /** The found quad must cover at least this share of the frame, so a thin sliver is not a page. */
  public static final double DOCUMENT_MIN_QUAD = 0.20;
  /**
   * Document mode's surface flood ({@link #groundMask}, #137): the most two neighbouring surface
   * pixels may differ, and the most a surface pixel may differ from the median of the frame's
   * edge. A page edge is a far larger step, and paper is far from a table's median, so neither is
   * flooded; a table lit from one side stays within the drift.
   */
  public static final int DOCUMENT_STEP = 12;
  public static final int DOCUMENT_DRIFT = 64;
  /** Adaptive threshold (#137): the window is a square of this share of the shorter side. */
  public static final int ADAPTIVE_WINDOW_SHARE = 16;
  /** The smallest window radius in pixels, so a small picture still sees whole letters. */
  public static final int ADAPTIVE_MIN_RADIUS = 8;
  /** A pixel this many percent darker than its window's mean is ink. */
  public static final int ADAPTIVE_DARKER = 15;
  /** A gray below this is ink whatever its window, so a large dark area stays dark. */
  public static final int ADAPTIVE_BLACK = 48;
  /**
   * Background removal's surface flood (#134): the flood follows a lit or shadowed ground from the
   * edge, so the gray patches near the frame and a soft shadow are cleared with it, while the
   * object's edge, a larger step, stops it.
   */
  public static final int BACKGROUND_STEP = 10;
  public static final int BACKGROUND_DRIFT = 72;
  /**
   * Background removal's object edge (#134, beta 9): a pixel is on an edge when the blurred
   * colour changes by at least this much across {@link #BACKGROUND_EDGE_SPAN} pixels each side of
   * it. A soft outline stays well above it; a soft shadow or a lens's vignetting stays well below.
   */
  public static final int BACKGROUND_EDGE = 20;
  public static final int BACKGROUND_EDGE_SPAN = 2;
  /**
   * How far the object's hull is grown each way, in pixels: where the object's dark side meets a
   * shadow with no edge, the hull's chord cuts a sliver off the object, which this margin keeps.
   */
  public static final int BACKGROUND_HULL_MARGIN = 3;
  /**
   * Inside the hull, the flood takes only pixels this close to the frame edge's median colour, so
   * the margin's ring of plain ground goes while the object and its contact shadow stay.
   */
  public static final int BACKGROUND_HULL_DRIFT = 24;
  /**
   * When the object's hull covers at least this share of the frame, the ground is textured (dark
   * leaves, wood grain): every patch of it has an edge, so the tone flood cannot find the object,
   * and {@link GraphCut} cuts it instead (#134, beta 16 device round).
   */
  public static final double BACKGROUND_TEXTURED = 0.8;

  static final int MAX = 255;
  private static final int OPAQUE = 0xFF000000;
  /** Make Sticker's opaque white card (#134). */
  private static final int WHITE = 0xFFFFFFFF;

  private Retouch() {}

  /** The edits {@link #apply} knows, as the JavaScript side names them. */
  public enum Edit {
    ENHANCE,
    LIGHTER,
    DARKER,
    ROTATE,
    MIRROR,
    FLIP,
    INVERT,
    TRIM,
    // #134: the cutout edits, which keep the object and clear or fill the border background.
    BACKGROUND,
    STICKER,
    // #137: a photographed page straightened and cleaned to black and white on white.
    DOCUMENT,
    // #132: the box the person drew with the pen; it needs that box, so apply refuses it.
    CROP,
    // #134: the marks the person drew with the pen; it needs them, so apply refuses it.
    ERASE,
    // #133: the styles of the grid, each ending on the screen's greys.
    PHOTO,
    LINE_ART,
    BLACK_WHITE,
    DITHER,
    ATKINSON,
    // #672: four flat greys, with no dots and no outline.
    POSTER;

    /** Whether this edit is one of the grid's styles (#133). */
    public boolean isStyle() {
      return ordinal() >= PHOTO.ordinal();
    }

    /** The edit for its JavaScript name, such as `enhance`. */
    public static Edit of(String name) {
      for (Edit edit : values()) {
        if (edit.name().equalsIgnoreCase(name)) {
          return edit;
        }
      }
      throw new IllegalArgumentException("unknown edit: " + name);
    }
  }

  /** Pixels and their size; edits that change the size return a new one. */
  public static final class Picture {
    public final int[] argb;
    public final int width;
    public final int height;

    public Picture(int[] argb, int width, int height) {
      if (width < 1 || height < 1 || argb.length != width * height) {
        throw new IllegalArgumentException("bad size " + width + " x " + height);
      }
      this.argb = argb;
      this.width = width;
      this.height = height;
    }
  }

  /**
   * The centre `width` x `height` of `picture`: the lasso preview has a few pixels of margin on
   * each side of the picture (docs/supernote.md, #130). A size at or above the picture's keeps it.
   */
  public static Picture cropCentre(Picture picture, int width, int height) {
    int w = Math.max(1, Math.min(width, picture.width));
    int h = Math.max(1, Math.min(height, picture.height));
    if (w == picture.width && h == picture.height) {
      return picture;
    }
    return crop(picture, new int[] {(picture.width - w) / 2, (picture.height - h) / 2, w, h});
  }

  /** The area `box` ({left, top, width, height}, inside the picture) of `picture`, as a new one. */
  public static Picture crop(Picture picture, int[] box) {
    int left = box[0];
    int top = box[1];
    int w = box[2];
    int h = box[3];
    if (left < 0 || top < 0 || w < 1 || h < 1
        || left + w > picture.width || top + h > picture.height) {
      throw new IllegalArgumentException("the box is outside the picture");
    }
    if (w == picture.width && h == picture.height) {
      return picture;
    }
    int[] out = new int[w * h];
    for (int y = 0; y < h; y++) {
      System.arraycopy(picture.argb, (top + y) * picture.width + left, out, y * w, w);
    }
    return new Picture(out, w, h);
  }

  /**
   * Trim's box (#132), {left, top, width, height}: the smallest area that holds every pixel that is
   * neither near white nor near clear. A picture that is all margin keeps its whole box.
   */
  public static int[] trimBox(Picture picture) {
    int left = picture.width;
    int top = picture.height;
    int right = -1;
    int bottom = -1;
    for (int y = 0; y < picture.height; y++) {
      for (int x = 0; x < picture.width; x++) {
        if (!isMargin(picture.argb[y * picture.width + x])) {
          left = Math.min(left, x);
          right = Math.max(right, x);
          top = Math.min(top, y);
          bottom = Math.max(bottom, y);
        }
      }
    }
    return right < 0
        ? new int[] {0, 0, picture.width, picture.height}
        : new int[] {left, top, right - left + 1, bottom - top + 1};
  }

  private static boolean isMargin(int argb) {
    return alphaOf(argb) <= TRIM_CLEAR
        || (((argb >> 16) & MAX) >= TRIM_WHITE
            && ((argb >> 8) & MAX) >= TRIM_WHITE
            && (argb & MAX) >= TRIM_WHITE);
  }

  /** The 256 greys after gamma `gamma`: above 1 lighter, below 1 darker; 0 and 255 stay. */
  public static int[] gammaTable(double gamma) {
    if (!(gamma > 0)) {
      throw new IllegalArgumentException("gamma must be above 0: " + gamma);
    }
    int[] table = new int[MAX + 1];
    for (int g = 0; g <= MAX; g++) {
      table[g] = (int) Math.round(MAX * Math.pow(g / (double) MAX, 1 / gamma));
    }
    return table;
  }

  /** Rewrites gray pixels in place through `table`, which {@link #gammaTable} made. */
  public static void applyTable(int[] gray, int[] table) {
    for (int i = 0; i < gray.length; i++) {
      gray[i] = grayPixel(table[gray[i] & MAX]);
    }
  }

  /**
   * Sharpens gray pixels in place: each gray gets `amount` times its difference from the mean of
   * its 3 x 3 neighbours added, clamped; the edge repeats its nearest pixel. A flat area is
   * unchanged.
   */
  public static void sharpen(int[] gray, int width, int height, double amount) {
    sharpen(gray, width, height, amount, null);
  }

  /**
   * {@link #sharpen}, each result gray then mapped through `out` (256 greys, or null for none), in
   * one pass (#145): the 3 x 3 sum is a column sum of three rows added across, so each pixel costs
   * a few array reads, not nine clamped ones.
   */
  private static void sharpen(int[] gray, int width, int height, double amount, int[] out) {
    int[] above = new int[width];
    int[] row = new int[width];
    int[] below = new int[width];
    int[] column = new int[width];
    readRow(gray, width, 0, row);
    System.arraycopy(row, 0, above, 0, width);
    for (int y = 0; y < height; y++) {
      readRow(gray, width, Math.min(height - 1, y + 1), below);
      for (int x = 0; x < width; x++) {
        column[x] = above[x] + row[x] + below[x];
      }
      int base = y * width;
      for (int x = 0; x < width; x++) {
        int sum = column[x == 0 ? 0 : x - 1] + column[x] + column[x == width - 1 ? x : x + 1];
        int centre = row[x];
        long value = Math.round(centre + amount * (centre - sum / 9.0));
        int g = value < 0 ? 0 : value > MAX ? MAX : (int) value;
        gray[base + x] = grayPixel(out == null ? g : out[g]);
      }
      int[] spare = above;
      above = row;
      row = below;
      below = spare;
    }
  }

  /** Row `y`'s grays (the low byte of each pixel) into `into`. */
  private static void readRow(int[] gray, int width, int y, int[] into) {
    int base = y * width;
    for (int x = 0; x < width; x++) {
      into[x] = gray[base + x] & MAX;
    }
  }

  /** Rewrites gray pixels in place as the nearest of the screen's 16 greys. */
  public static void toGreys(int[] gray) {
    for (int i = 0; i < gray.length; i++) {
      gray[i] = grayPixel(EinkPixels.quantize(gray[i] & MAX));
    }
  }

  /**
   * Enhance for e-ink, in place on `picture`, already at its output size: gray that keeps colour
   * contrast, the gamma step, sharpen, then Ink2Pic's e-ink curve and its 16 greys. The curve and
   * the greys are one table read in the sharpen's pass (#145), the same result as
   * {@link EinkPixels#toEink} on its gray pixels.
   */
  public static void enhance(Picture picture) {
    Decolor.apply(picture.argb, picture.width, picture.height);
    applyTable(picture.argb, gammaTable(ENHANCE_GAMMA));
    int[] eink = new int[MAX + 1];
    for (int g = 0; g <= MAX; g++) {
      eink[g] = EinkPixels.quantize(EinkPixels.contrast(g));
    }
    sharpen(picture.argb, picture.width, picture.height, SHARPEN_AMOUNT, eink);
  }

  /**
   * One Lighter or Darker step, in place: the picture is made gray first, as a picture that was
   * never enhanced may still be in colour, then one gamma step and the 16 greys. No contrast curve,
   * so a repeated tap changes only the gamma. The gamma and the greys are one table (#145).
   */
  public static void step(Picture picture, boolean lighter) {
    Decolor.apply(picture.argb, picture.width, picture.height);
    int[] table = gammaTable(lighter ? GAMMA_STEP : 1 / GAMMA_STEP);
    for (int g = 0; g <= MAX; g++) {
      table[g] = EinkPixels.quantize(table[g]);
    }
    applyTable(picture.argb, table);
  }

  /** The picture turned 90 degrees clockwise (#131): a new picture, its width and height swapped. */
  public static Picture rotate(Picture picture) {
    int w = picture.width;
    int h = picture.height;
    int[] out = new int[w * h];
    for (int y = 0; y < h; y++) {
      for (int x = 0; x < w; x++) {
        // The source pixel (x, y) lands at column h - 1 - y, row x of the h-wide result.
        out[x * h + (h - 1 - y)] = picture.argb[y * w + x];
      }
    }
    return new Picture(out, h, w);
  }

  /** Mirrors in place, left to right (#131). */
  public static void mirror(Picture picture) {
    int w = picture.width;
    for (int row = 0; row < picture.argb.length; row += w) {
      for (int left = row, right = row + w - 1; left < right; left++, right--) {
        int kept = picture.argb[left];
        picture.argb[left] = picture.argb[right];
        picture.argb[right] = kept;
      }
    }
  }

  /** Mirrors in place, top to bottom (#131). */
  public static void flip(Picture picture) {
    int w = picture.width;
    int[] kept = new int[w];
    for (int top = 0, bottom = picture.height - 1; top < bottom; top++, bottom--) {
      System.arraycopy(picture.argb, top * w, kept, 0, w);
      System.arraycopy(picture.argb, bottom * w, picture.argb, top * w, w);
      System.arraycopy(kept, 0, picture.argb, bottom * w, w);
    }
  }

  /**
   * Inverts what the page shows, in place (#131, #735): each pixel composited over white paper,
   * then its negative, opaque. A dark-mode screenshot becomes dark text on paper; colour stays
   * colour. The lasso preview draws a grey as black with its darkness as alpha (measured on the
   * Manta, `docs/supernote.md` › Plugins), so inverting the colour alone kept black and the
   * picture came out almost white. A clear pixel shows paper, so it becomes black.
   */
  public static void invert(Picture picture) {
    int[] argb = picture.argb;
    for (int i = 0; i < argb.length; i++) {
      int c = argb[i];
      int a = alphaOf(c);
      // MAX minus (colour over white): a - colour * a / MAX for each channel.
      int r = a - ((c >> 16) & MAX) * a / MAX;
      int g = a - ((c >> 8) & MAX) * a / MAX;
      int b = a - (c & MAX) * a / MAX;
      argb[i] = OPAQUE | (r << 16) | (g << 8) | b;
    }
  }

  /**
   * The output size of an edit: Enhance and the styles scale a large picture down to `pageWidth`, never up, so
   * the page stays fast; the others keep the size, which Rotate then swaps itself.
   */
  public static int[] outputSize(Edit edit, int width, int height, int pageWidth) {
    return edit == Edit.ENHANCE || edit == Edit.DOCUMENT || edit.isStyle()
        ? EinkPixels.targetSize(width, height, pageWidth)
        : new int[] {width, height};
  }

  /**
   * Runs `edit` on `picture`, already at {@link #outputSize}, and returns the result: `picture`
   * itself, edited in place, or a new picture for Rotate and Trim.
   */
  public static Picture apply(Edit edit, Picture picture) {
    switch (edit) {
      case ENHANCE:
        enhance(picture);
        return picture;
      case LIGHTER:
      case DARKER:
        step(picture, edit == Edit.LIGHTER);
        return picture;
      case ROTATE:
        return rotate(picture);
      case MIRROR:
        mirror(picture);
        return picture;
      case FLIP:
        flip(picture);
        return picture;
      case INVERT:
        invert(picture);
        return picture;
      case TRIM:
        return crop(picture, trimBox(picture));
      case BACKGROUND:
        removeBackground(picture);
        return picture;
      case STICKER:
        sticker(picture, false);
        return picture;
      case DOCUMENT:
        return document(picture);
      case CROP:
        throw new IllegalArgumentException("crop needs its box: call crop(picture, box)");
      case ERASE:
        throw new IllegalArgumentException("erase needs its marks: call erase(picture, xy, ends)");
      case PHOTO:
      case LINE_ART:
      case BLACK_WHITE:
      case DITHER:
      case ATKINSON:
      case POSTER:
        style(edit, picture, false, false);
        return picture;
      default:
        throw new IllegalArgumentException("unknown edit: " + edit);
    }
  }

  /**
   * Runs the style `edit` in place on `picture` (#133): Photo, Line Art, Black and White, Dither,
   * Atkinson or Poster (#672), each on the screen's greys. `thick` widens Line Art's lines by one more pixel on each
   * side, so thin strokes stay on e-ink; `transparent` then clears near-white pixels, so the page
   * template shows through.
   */
  public static void style(Edit edit, Picture picture, boolean transparent, boolean thick) {
    int[] argb = picture.argb;
    int w = picture.width;
    int h = picture.height;
    switch (edit) {
      case PHOTO:
        Decolor.apply(argb, w, h);
        EinkPixels.toEink(argb, true);
        break;
      case LINE_ART:
        Contour.apply(argb, w, h);
        if (thick) {
          Contour.thicken(argb, w, h);
        }
        toGreys(argb);
        break;
      case BLACK_WHITE:
        Decolor.apply(argb, w, h);
        threshold(argb);
        break;
      case DITHER:
        Decolor.apply(argb, w, h);
        diffuse(argb, w, h, false);
        break;
      case ATKINSON:
        Decolor.apply(argb, w, h);
        diffuse(argb, w, h, true);
        break;
      case POSTER:
        Decolor.apply(argb, w, h);
        poster(argb);
        break;
      default:
        throw new IllegalArgumentException("not a style: " + edit);
    }
    if (transparent) {
      whiteToClear(argb);
    }
  }

  /**
   * Otsu's threshold over gray pixels: the gray at or below which a pixel is black, the split
   * with the largest variance between the two sides. A picture of one gray has no split: the
   * middle gray decides, so a light one stays white and a dark one black.
   */
  public static int otsu(int[] gray) {
    long[] count = new long[MAX + 1];
    for (int pixel : gray) {
      count[pixel & MAX]++;
    }
    long total = gray.length;
    double sumAll = 0;
    for (int g = 0; g <= MAX; g++) {
      sumAll += g * (double) count[g];
    }
    double best = 0;
    int threshold = EinkPixels.MID_GRAY - 1;
    long below = 0;
    double sumBelow = 0;
    for (int t = 0; t < MAX; t++) {
      below += count[t];
      sumBelow += t * (double) count[t];
      long above = total - below;
      if (below == 0 || above == 0) {
        continue;
      }
      double meanBelow = sumBelow / below;
      double meanAbove = (sumAll - sumBelow) / above;
      double between = (double) below * above * (meanBelow - meanAbove) * (meanBelow - meanAbove);
      if (between > best) {
        best = between;
        threshold = t;
      }
    }
    return threshold;
  }

  /** The flat greys of Poster (#672): white, light grey, mid grey and black. */
  public static final int POSTER_LEVELS = 4;

  /**
   * Rewrites gray pixels in place to {@link #POSTER_LEVELS} flat greys (#672): the gray range in
   * equal bands, each drawn at its own level, 0, 85, 170 or 255, which the screen's 16 greys show
   * exactly. No error is spread, so flat areas stay flat, with no dots.
   */
  public static void poster(int[] gray) {
    for (int i = 0; i < gray.length; i++) {
      int band = (gray[i] & MAX) * POSTER_LEVELS / (MAX + 1);
      gray[i] = grayPixel(band * MAX / (POSTER_LEVELS - 1));
    }
  }

  /** Rewrites gray pixels in place to pure black or white at {@link #otsu}'s split. */
  public static void threshold(int[] gray) {
    int split = otsu(gray);
    for (int i = 0; i < gray.length; i++) {
      gray[i] = grayPixel((gray[i] & MAX) > split ? MAX : 0);
    }
  }

  /**
   * Document mode (#137): straighten a photographed page and clean it to black and white on white.
   * The picture is made gray and its page quad is found ({@link #findPageQuad}); the surface
   * around the page is painted the page's paper gray, so it can never turn black, and the quad is
   * warped to an upright rectangle. The result is cleaned by {@link #adaptiveThreshold}, which
   * follows uneven light, so a lit gray surface or a shaded corner stays white. When no confident
   * quad is found (a photo with no clear page, or a page that fills the frame), it is cleaned in
   * place without a warp, so a mis-detected page is never distorted (Undo and Restore Original
   * cover a wrong result). The input is already at {@link #outputSize}, capped at the page width,
   * so the warp output never exceeds it.
   *
   * <p>shortcut: the no-quad fallback cleans without deskewing a rotated page; add a
   * projection-profile deskew if the device round (#137 [device]) finds skewed no-quad photos
   * common.
   */
  public static Picture document(Picture picture) {
    return document(picture, new int[1][][]);
  }

  /** {@link #document}, which also puts the page quad it used, or null, in `found[0]`. */
  public static Picture document(Picture picture, int[][][] found) {
    Decolor.apply(picture.argb, picture.width, picture.height);
    Page page = findPage(picture);
    found[0] = page == null ? null : page.quad;
    Picture out = picture;
    if (page != null) {
      for (int i = 0; i < page.ground.length; i++) {
        if (page.ground[i]) {
          picture.argb[i] = grayPixel(page.paper);
        }
      }
      out = warpToQuad(picture, page.quad);
    }
    adaptiveThreshold(out.argb, out.width, out.height);
    return out;
  }

  /** A page found in a gray picture: its corners, the surface around it and its paper gray. */
  static final class Page {
    final int[][] quad;
    final boolean[] ground;
    final int paper;

    Page(int[][] quad, boolean[] ground, int paper) {
      this.quad = quad;
      this.ground = ground;
      this.paper = paper;
    }
  }

  /**
   * The four page corners {top-left, top-right, bottom-right, bottom-left} of the gray `picture`,
   * each {x, y}, or null when no confident page is found.
   */
  public static int[][] findPageQuad(Picture picture) {
    Page page = findPage(picture);
    return page == null ? null : page.quad;
  }

  /**
   * The page of the gray `picture`, or null. The surface is what {@link #groundMask} floods from
   * the frame's edge: it follows a lighting gradient across the surface, which one global split
   * cannot (#137, beta 8: a white page on a lit gray ground was missed). The page is the largest
   * region the flood leaves, holes and text included; its corners are its pixels farthest along
   * the two diagonals, so a turned or perspective page is found whichever side is brighter. Null
   * when the surface, the page or the quad is too small to trust, or the page reaches most of the
   * frame's edge.
   */
  static Page findPage(Picture picture) {
    int w = picture.width;
    int h = picture.height;
    int total = w * h;
    if (w < 4 || h < 4) {
      return null;
    }
    boolean[] ground =
        groundMask(picture, DOCUMENT_STEP, DOCUMENT_DRIFT, false);
    int[] label = new int[total];
    int[] stack = new int[total];
    int best = 0;
    int bestCount = 0;
    int next = 0;
    for (int start = 0; start < total; start++) {
      if (ground[start] || label[start] != 0) {
        continue;
      }
      next++;
      int count = 0;
      int top = 0;
      label[start] = next;
      stack[top++] = start;
      while (top > 0) {
        int i = stack[--top];
        count++;
        int x = i % w;
        int y = i / w;
        int[] around = {x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1,
            y < h - 1 ? i + w : -1};
        for (int j : around) {
          if (j >= 0 && !ground[j] && label[j] == 0) {
            label[j] = next;
            stack[top++] = j;
          }
        }
      }
      if (count > bestCount) {
        bestCount = count;
        best = next;
      }
    }
    long surface = 0;
    for (boolean g : ground) {
      if (g) {
        surface++;
      }
    }
    if (best == 0 || surface < DOCUMENT_MIN_SURFACE * total || bestCount < DOCUMENT_MIN_PAGE * total) {
      return null;
    }
    // The surface must ring the page: a page that reaches most of the edge fills the frame.
    long ring = 0;
    long ringPage = 0;
    for (int y = 0; y < h; y++) {
      for (int x = 0; x < w; x++) {
        if (x >= 2 && x < w - 2 && y >= 2 && y < h - 2) {
          continue;
        }
        ring++;
        if (label[y * w + x] == best) {
          ringPage++;
        }
      }
    }
    if (ringPage > DOCUMENT_MAX_BORDER_PAGE * ring) {
      return null;
    }
    int tl = -1;
    int tr = -1;
    int br = -1;
    int bl = -1;
    long minSum = Long.MAX_VALUE;
    long maxSum = Long.MIN_VALUE;
    long minDiff = Long.MAX_VALUE;
    long maxDiff = Long.MIN_VALUE;
    int[] histogram = new int[MAX + 1];
    for (int i = 0; i < total; i++) {
      if (label[i] != best) {
        continue;
      }
      histogram[picture.argb[i] & MAX]++;
      long x = i % w;
      long y = i / w;
      if (x + y < minSum) {
        minSum = x + y;
        tl = i;
      }
      if (x + y > maxSum) {
        maxSum = x + y;
        br = i;
      }
      if (x - y > maxDiff) {
        maxDiff = x - y;
        tr = i;
      }
      if (x - y < minDiff) {
        minDiff = x - y;
        bl = i;
      }
    }
    int[][] quad = {point(tl, w), point(tr, w), point(br, w), point(bl, w)};
    if (quadArea(quad) < DOCUMENT_MIN_QUAD * total) {
      return null;
    }
    // The paper is the page's median gray: the text is far less than half of a page.
    int paper = 0;
    for (int seen = 0; paper < MAX && seen + histogram[paper] <= bestCount / 2; paper++) {
      seen += histogram[paper];
    }
    for (int i = 0; i < total; i++) {
      ground[i] = label[i] != best;
    }
    return new Page(quad, ground, paper);
  }

  /**
   * Bradley's adaptive threshold in place over gray pixels: a pixel is black when it is
   * {@link #ADAPTIVE_DARKER} darker than the mean of the square around it, or darker than
   * {@link #ADAPTIVE_BLACK} outright, else white. A flat area, lit or shaded, is white whatever its
   * gray, so uneven light leaves no dark wedge (#137).
   */
  public static void adaptiveThreshold(int[] gray, int w, int h) {
    int radius = Math.max(ADAPTIVE_MIN_RADIUS, Math.min(w, h) / ADAPTIVE_WINDOW_SHARE);
    long[] sums = new long[(w + 1) * (h + 1)];
    for (int y = 0; y < h; y++) {
      long row = 0;
      for (int x = 0; x < w; x++) {
        row += gray[y * w + x] & MAX;
        sums[(y + 1) * (w + 1) + x + 1] = sums[y * (w + 1) + x + 1] + row;
      }
    }
    int[] out = new int[gray.length];
    for (int y = 0; y < h; y++) {
      int ya = Math.max(0, y - radius);
      int yb = Math.min(h, y + radius + 1);
      for (int x = 0; x < w; x++) {
        int xa = Math.max(0, x - radius);
        int xb = Math.min(w, x + radius + 1);
        long sum = sums[yb * (w + 1) + xb] - sums[ya * (w + 1) + xb] - sums[yb * (w + 1) + xa]
            + sums[ya * (w + 1) + xa];
        long area = (long) (xb - xa) * (yb - ya);
        int g = gray[y * w + x] & MAX;
        boolean black = g < ADAPTIVE_BLACK || g * area * 100 < sum * (100 - ADAPTIVE_DARKER);
        out[y * w + x] = grayPixel(black ? 0 : MAX);
      }
    }
    System.arraycopy(out, 0, gray, 0, gray.length);
  }

  private static int[] point(int index, int width) {
    return new int[] {index % width, index / width};
  }

  /**
   * The quad as the log shows it (#137), `x,y` per corner from the top left clockwise, or `none`:
   * a device round reads which page Document found.
   */
  public static String describeQuad(int[][] quad) {
    if (quad == null) {
      return "none";
    }
    StringBuilder text = new StringBuilder();
    for (int[] corner : quad) {
      text.append(text.length() == 0 ? "" : " ").append(corner[0]).append(',').append(corner[1]);
    }
    return text.toString();
  }

  /** The quad's area by the shoelace formula, its corners in order. */
  private static double quadArea(int[][] q) {
    double area = 0;
    for (int i = 0; i < 4; i++) {
      int[] a = q[i];
      int[] b = q[(i + 1) % 4];
      area += (double) a[0] * b[1] - (double) b[0] * a[1];
    }
    return Math.abs(area) / 2;
  }

  /**
   * The gray `picture` warped so its `quad` {top-left, top-right, bottom-right, bottom-left}
   * becomes an upright rectangle, by bilinear sampling of the source for each output pixel. The
   * output keeps the page's aspect from the longer of each pair of opposite quad edges; a pixel
   * whose source falls outside the picture is white, so the background is clean.
   */
  public static Picture warpToQuad(Picture picture, int[][] quad) {
    int[] tl = quad[0];
    int[] tr = quad[1];
    int[] br = quad[2];
    int[] bl = quad[3];
    int outW = Math.max(1, (int) Math.round(Math.max(dist(tl, tr), dist(bl, br))));
    int outH = Math.max(1, (int) Math.round(Math.max(dist(tl, bl), dist(tr, br))));
    // The homography mapping output (u, v) back to the source, so each output pixel samples once.
    double[] hgy =
        homography(outW - 1, outH - 1, tl, tr, br, bl);
    int[] out = new int[outW * outH];
    for (int v = 0; v < outH; v++) {
      for (int u = 0; u < outW; u++) {
        double denom = hgy[6] * u + hgy[7] * v + 1;
        double sx = (hgy[0] * u + hgy[1] * v + hgy[2]) / denom;
        double sy = (hgy[3] * u + hgy[4] * v + hgy[5]) / denom;
        out[v * outW + u] = sample(picture, sx, sy);
      }
    }
    return new Picture(out, outW, outH);
  }

  private static double dist(int[] a, int[] b) {
    double dx = a[0] - b[0];
    double dy = a[1] - b[1];
    return Math.sqrt(dx * dx + dy * dy);
  }

  /**
   * The 8 coefficients {a..h} of the homography that maps output (u, v) in the (maxU x maxV)
   * rectangle to the source quad corners, so x = (au + bv + c) / (gu + hv + 1) and likewise for y.
   * Solved from the four corner pairs by Gaussian elimination.
   */
  static double[] homography(int maxU, int maxV, int[] tl, int[] tr, int[] br, int[] bl) {
    int[][] dst = {{0, 0}, {maxU, 0}, {maxU, maxV}, {0, maxV}};
    int[][] src = {tl, tr, br, bl};
    double[][] a = new double[8][9];
    for (int i = 0; i < 4; i++) {
      double u = dst[i][0];
      double v = dst[i][1];
      double x = src[i][0];
      double y = src[i][1];
      a[i * 2] = new double[] {u, v, 1, 0, 0, 0, -u * x, -v * x, x};
      a[i * 2 + 1] = new double[] {0, 0, 0, u, v, 1, -u * y, -v * y, y};
    }
    return solve(a);
  }

  /** Solves the 8 x 9 augmented system by Gaussian elimination with partial pivoting. */
  private static double[] solve(double[][] a) {
    int n = 8;
    for (int col = 0; col < n; col++) {
      int pivot = col;
      for (int row = col + 1; row < n; row++) {
        if (Math.abs(a[row][col]) > Math.abs(a[pivot][col])) {
          pivot = row;
        }
      }
      double[] swap = a[col];
      a[col] = a[pivot];
      a[pivot] = swap;
      double head = a[col][col];
      if (Math.abs(head) < 1e-9) {
        continue;
      }
      for (int row = 0; row < n; row++) {
        if (row == col) {
          continue;
        }
        double factor = a[row][col] / head;
        for (int k = col; k <= n; k++) {
          a[row][k] -= factor * a[col][k];
        }
      }
    }
    double[] result = new double[n];
    for (int i = 0; i < n; i++) {
      result[i] = Math.abs(a[i][i]) < 1e-9 ? 0 : a[i][n] / a[i][i];
    }
    return result;
  }

  /** The gray value at source (sx, sy) by bilinear sampling, or white outside the picture. */
  private static int sample(Picture picture, double sx, double sy) {
    int w = picture.width;
    int h = picture.height;
    if (sx < 0 || sy < 0 || sx > w - 1 || sy > h - 1) {
      return WHITE;
    }
    int x0 = (int) Math.floor(sx);
    int y0 = (int) Math.floor(sy);
    int x1 = Math.min(x0 + 1, w - 1);
    int y1 = Math.min(y0 + 1, h - 1);
    double fx = sx - x0;
    double fy = sy - y0;
    int g00 = picture.argb[y0 * w + x0] & MAX;
    int g10 = picture.argb[y0 * w + x1] & MAX;
    int g01 = picture.argb[y1 * w + x0] & MAX;
    int g11 = picture.argb[y1 * w + x1] & MAX;
    double top = g00 + (g10 - g00) * fx;
    double bottom = g01 + (g11 - g01) * fx;
    int gray = (int) Math.round(top + (bottom - top) * fy);
    return grayPixel(Math.max(0, Math.min(MAX, gray)));
  }

  /**
   * Error diffusion in place over gray pixels: Floyd-Steinberg to the 16 greys, or, with
   * `atkinson`, Atkinson to black and white, which spreads only 6/8 of the error and so keeps
   * light areas clean.
   */
  public static void diffuse(int[] gray, int w, int h, boolean atkinson) {
    int[] value = new int[gray.length];
    for (int i = 0; i < gray.length; i++) {
      value[i] = gray[i] & MAX;
    }
    for (int y = 0; y < h; y++) {
      for (int x = 0; x < w; x++) {
        int i = y * w + x;
        int old = Math.max(0, Math.min(MAX, value[i]));
        int level = atkinson ? (old < EinkPixels.MID_GRAY ? 0 : MAX) : EinkPixels.quantize(old);
        gray[i] = grayPixel(level);
        int error = old - level;
        if (atkinson) {
          int share = error / 8;
          spread(value, w, h, x + 1, y, share);
          spread(value, w, h, x + 2, y, share);
          spread(value, w, h, x - 1, y + 1, share);
          spread(value, w, h, x, y + 1, share);
          spread(value, w, h, x + 1, y + 1, share);
          spread(value, w, h, x, y + 2, share);
        } else {
          spread(value, w, h, x + 1, y, error * 7 / 16);
          spread(value, w, h, x - 1, y + 1, error * 3 / 16);
          spread(value, w, h, x, y + 1, error * 5 / 16);
          spread(value, w, h, x + 1, y + 1, error / 16);
        }
      }
    }
  }

  private static void spread(int[] value, int w, int h, int x, int y, int error) {
    if (x >= 0 && x < w && y < h) {
      value[y * w + x] += error;
    }
  }

  /**
   * The border-connected background (#134): {@link #groundMask} with near white always flooded, so
   * a light ground, its gradient and a soft shadow go, while an object that reaches a border blocks
   * the flood and is kept, and a hole inside the object is never reached, so it is kept too. The
   * object is the convex hull of the picture's edges ({@link #objectMask}): inside it the flood
   * takes only the ground's own colour ({@link #BACKGROUND_HULL_DRIFT}), so a shadow that fades
   * into the object's dark side with no edge stops at the hull, not inside the object (beta 9
   * cleared a whole apple that way). Near white still goes inside it.
   *
   * A textured ground (dark leaves, wood grain) makes the hull nearly the whole frame
   * ({@link #BACKGROUND_TEXTURED}); the flood then kept every leaf as dark as the object, so that
   * picture goes to {@link GraphCut}, which tells the object from the ground by texture and place.
   *
   * <p>shortcut: one convex object per picture on a plain ground; two objects keep the ground
   * between them unless it is near white. Upgrade to a segmenter (the MediaPipe trial of #134) when
   * that shows on the device.
   */
  public static boolean[] backgroundMask(Picture picture) {
    Picture seen = overWhite(picture);
    boolean[] hull = objectMask(seen);
    int inside = 0;
    for (boolean in : hull) {
      if (in) {
        inside++;
      }
    }
    boolean textured = inside >= BACKGROUND_TEXTURED * hull.length;
    if (textured && Math.min(seen.width, seen.height) >= GraphCut.MIN_SIDE) {
      boolean[] bg = GraphCut.subject(seen);
      for (int i = 0; i < bg.length; i++) {
        bg[i] = !bg[i];
      }
      return bg;
    }
    return groundMask(seen, BACKGROUND_STEP, BACKGROUND_DRIFT, true, hull, BACKGROUND_HULL_DRIFT);
  }

  /**
   * The picture as the page shows it, composited over white paper, opaque (#134). The device's
   * lasso preview is half transparent almost everywhere (alpha partial on 144154 of 144800
   * pixels, `docs/supernote.md` › Plugins): its alpha is the whole picture's opacity, not a
   * cut-out shape. So each alpha counts against the picture's own opacity, the median alpha of its
   * pixels whose alpha is not 0, and a pixel at or above it counts as opaque; an alpha of 0 becomes
   * white. Even a faint opacity (below {@link #TRIM_CLEAR}) keeps its colours, so the flood never
   * takes the whole picture as clear. An opaque picture is returned as its own colours.
   */
  static Picture overWhite(Picture picture) {
    int[] histogram = new int[MAX + 1];
    int shown = 0;
    for (int argb : picture.argb) {
      if (alphaOf(argb) != 0) {
        histogram[alphaOf(argb)]++;
        shown++;
      }
    }
    int opacity = shown == 0 ? MAX : Math.max(1, rank(histogram, (shown - 1) / 2));
    int[] out = new int[picture.argb.length];
    for (int i = 0; i < out.length; i++) {
      int argb = picture.argb[i];
      int a = Math.min(MAX, alphaOf(argb) * MAX / opacity);
      int r = ((argb >> 16) & MAX) * a / MAX + MAX - a;
      int g = ((argb >> 8) & MAX) * a / MAX + MAX - a;
      int b = (argb & MAX) * a / MAX + MAX - a;
      out[i] = OPAQUE | (r << 16) | (g << 8) | b;
    }
    return new Picture(out, picture.width, picture.height);
  }

  /**
   * The pixels the background flood keeps out of (#134): the convex hull of every edge pixel, a
   * pixel whose 3 x 3 blurred colour differs by {@link #BACKGROUND_EDGE} or more between
   * {@link #BACKGROUND_EDGE_SPAN} pixels before and after it, across or down. A picture with no
   * edge has an empty mask.
   */
  static boolean[] objectMask(Picture picture) {
    int w = picture.width;
    int h = picture.height;
    int[] blur = blur3(picture.argb, w, h);
    int s = BACKGROUND_EDGE_SPAN;
    // Each row's leftmost and rightmost edge pixel: their hull is the hull of all edge pixels.
    int[] left = new int[h];
    int[] right = new int[h];
    java.util.Arrays.fill(left, -1);
    for (int y = s; y < h - s; y++) {
      for (int x = s; x < w - s; x++) {
        int i = y * w + x;
        boolean edge = distance(blur[i - s], blur[i + s]) >= BACKGROUND_EDGE
            || distance(blur[i - s * w], blur[i + s * w]) >= BACKGROUND_EDGE;
        if (edge) {
          if (left[y] < 0) {
            left[y] = x;
          }
          right[y] = x;
        }
      }
    }
    int[][] points = new int[2 * h][];
    int count = 0;
    for (int y = 0; y < h; y++) {
      if (left[y] >= 0) {
        points[count++] = new int[] {left[y], y};
        points[count++] = new int[] {right[y], y};
      }
    }
    boolean[] mask = new boolean[w * h];
    if (count == 0) {
      return mask;
    }
    int[][] hull = convexHull(java.util.Arrays.copyOf(points, count));
    // Each row's span inside the hull, then grown by the margin across and down.
    double[] rowLo = new double[h];
    double[] rowHi = new double[h];
    for (int y = 0; y < h; y++) {
      double lo = Double.MAX_VALUE;
      double hi = -Double.MAX_VALUE;
      for (int k = 0; k < hull.length; k++) {
        int[] a = hull[k];
        int[] b = hull[(k + 1) % hull.length];
        if (y < Math.min(a[1], b[1]) || y > Math.max(a[1], b[1])) {
          continue;
        }
        if (a[1] == b[1]) {
          lo = Math.min(lo, Math.min(a[0], b[0]));
          hi = Math.max(hi, Math.max(a[0], b[0]));
        } else {
          double x = a[0] + (double) (y - a[1]) * (b[0] - a[0]) / (b[1] - a[1]);
          lo = Math.min(lo, x);
          hi = Math.max(hi, x);
        }
      }
      rowLo[y] = lo;
      rowHi[y] = hi;
    }
    int m = BACKGROUND_HULL_MARGIN;
    for (int y = 0; y < h; y++) {
      double lo = Double.MAX_VALUE;
      double hi = -Double.MAX_VALUE;
      for (int yy = Math.max(0, y - m); yy <= Math.min(h - 1, y + m); yy++) {
        lo = Math.min(lo, rowLo[yy] - m);
        hi = Math.max(hi, rowHi[yy] + m);
      }
      for (int x = Math.max(0, (int) Math.ceil(lo)); x <= Math.min(w - 1, hi); x++) {
        mask[y * w + x] = true;
      }
    }
    return mask;
  }

  /** The convex hull of `points` ({x, y}), counter-clockwise, by Andrew's monotone chain. */
  private static int[][] convexHull(int[][] points) {
    if (points.length < 3) {
      return points;
    }
    int[][] sorted = points.clone();
    java.util.Arrays.sort(sorted, (p, q) -> p[0] != q[0] ? p[0] - q[0] : p[1] - q[1]);
    int[][] hull = new int[2 * sorted.length][];
    int k = 0;
    for (int[] p : sorted) {
      while (k >= 2 && cross(hull[k - 2], hull[k - 1], p) <= 0) {
        k--;
      }
      hull[k++] = p;
    }
    for (int i = sorted.length - 2, lower = k + 1; i >= 0; i--) {
      int[] p = sorted[i];
      while (k >= lower && cross(hull[k - 2], hull[k - 1], p) <= 0) {
        k--;
      }
      hull[k++] = p;
    }
    return java.util.Arrays.copyOf(hull, Math.max(1, k - 1));
  }

  private static long cross(int[] o, int[] a, int[] b) {
    return (long) (a[0] - o[0]) * (b[1] - o[1]) - (long) (a[1] - o[1]) * (b[0] - o[0]);
  }

  /**
   * The surface around the subject, flooded from the frame's edge (#134, #137). The surface is
   * every pixel within `drift` of the edge's median colour (in each channel) that the flood
   * reaches: an edge pixel starts it, and it goes on to a neighbour that differs by at most `step`,
   * raw or in a 3 x 3 blur that hides photo noise. Clear pixels, and with `nearWhite` near-white
   * ones, always belong. So the flood follows a gradient of light or a soft shadow and stops at the
   * subject's sharper edge; the drift is judged raw and against one colour, so neither a blur nor
   * the order of the flood carries it over an edge. Each pixel is pushed at most once.
   */
  public static boolean[] groundMask(Picture picture, int step, int drift, boolean nearWhite) {
    return groundMask(picture, step, drift, nearWhite, null, drift);
  }

  /**
   * {@link #groundMask} whose flood takes a pixel `kept` marks only within `keptDrift` of the
   * median (#134); clear and, with `nearWhite`, near-white pixels still always belong. A null
   * `kept` marks nothing.
   */
  public static boolean[] groundMask(Picture picture, int step, int drift, boolean nearWhite,
      boolean[] kept, int keptDrift) {
    int w = picture.width;
    int h = picture.height;
    int[] raw = picture.argb;
    int[] argb = blur3(raw, w, h);
    int n = argb.length;
    boolean[] bg = new boolean[n];
    int[] stack = new int[n];
    int top = 0;
    int median = edgeMedian(raw, w, h);
    int[] edge = new int[2 * (w + h)];
    int count = 0;
    for (int x = 0; x < w; x++) {
      edge[count++] = x;
      edge[count++] = (h - 1) * w + x;
    }
    for (int y = 0; y < h; y++) {
      edge[count++] = y * w;
      edge[count++] = y * w + (w - 1);
    }
    for (int k = 0; k < count; k++) {
      int i = edge[k];
      if (!bg[i]
          && (isClear(raw[i]) || (nearWhite && isMargin(raw[i]))
              || distance(raw[i], median) <= (kept != null && kept[i] ? keptDrift : drift))) {
        bg[i] = true;
        stack[top++] = i;
      }
    }
    while (top > 0) {
      int i = stack[--top];
      int x = i % w;
      int y = i / w;
      int[] around = {x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1,
          y < h - 1 ? i + w : -1};
      for (int j : around) {
        if (j < 0 || bg[j]) {
          continue;
        }
        boolean follows = isClear(raw[j])
            || (nearWhite && isMargin(raw[j]))
            || (Math.min(distance(argb[j], argb[i]), distance(raw[j], raw[i])) <= step
                && distance(raw[j], median) <= (kept != null && kept[j] ? keptDrift : drift));
        if (follows) {
          bg[j] = true;
          stack[top++] = j;
        }
      }
    }
    return bg;
  }

  /** A colour's alpha, 0 (clear) to 255 (opaque). */
  private static int alphaOf(int argb) {
    return argb >>> 24;
  }

  private static boolean isClear(int argb) {
    return alphaOf(argb) <= TRIM_CLEAR;
  }

  /** The largest difference of two colours over their red, green and blue. */
  private static int distance(int a, int b) {
    int dr = Math.abs(((a >> 16) & MAX) - ((b >> 16) & MAX));
    int dg = Math.abs(((a >> 8) & MAX) - ((b >> 8) & MAX));
    int db = Math.abs((a & MAX) - (b & MAX));
    return Math.max(dr, Math.max(dg, db));
  }

  /** Each channel's median over the frame's edge pixels, as one opaque colour. */
  private static int edgeMedian(int[] argb, int w, int h) {
    int[][] histogram = new int[3][MAX + 1];
    int count = 0;
    for (int y = 0; y < h; y++) {
      for (int x = 0; x < w; x++) {
        if (x > 0 && x < w - 1 && y > 0 && y < h - 1) {
          continue;
        }
        int c = argb[y * w + x];
        histogram[0][(c >> 16) & MAX]++;
        histogram[1][(c >> 8) & MAX]++;
        histogram[2][c & MAX]++;
        count++;
      }
    }
    int colour = OPAQUE;
    for (int channel = 0; channel < 3; channel++) {
      int value = 0;
      for (int seen = 0; value < MAX && seen + histogram[channel][value] <= count / 2; value++) {
        seen += histogram[channel][value];
      }
      colour |= value << (16 - 8 * channel);
    }
    return colour;
  }

  /** A 3 x 3 box blur of each colour channel, so photo noise does not break a flood. */
  private static int[] blur3(int[] argb, int w, int h) {
    int[] out = new int[argb.length];
    for (int y = 0; y < h; y++) {
      for (int x = 0; x < w; x++) {
        int r = 0;
        int g = 0;
        int b = 0;
        int k = 0;
        for (int yy = Math.max(0, y - 1); yy <= Math.min(h - 1, y + 1); yy++) {
          for (int xx = Math.max(0, x - 1); xx <= Math.min(w - 1, x + 1); xx++) {
            int c = argb[yy * w + xx];
            r += (c >> 16) & MAX;
            g += (c >> 8) & MAX;
            b += c & MAX;
            k++;
          }
        }
        out[y * w + x] = (argb[y * w + x] & 0xFF000000) | ((r / k) << 16) | ((g / k) << 8) | (b / k);
      }
    }
    return out;
  }

  /**
   * Whether `bg` leaves any pixel for the object: a picture that is all background (a mis-lassoed
   * near-white area) has none, and the cutout edits then keep it rather than blank it.
   */
  private static boolean hasObject(boolean[] bg) {
    for (boolean background : bg) {
      if (!background) {
        return true;
      }
    }
    return false;
  }

  /**
   * Background removal (#134): clears the border-connected background to transparent, in place, so
   * the page shows through. A picture with no object is kept unchanged.
   */
  public static void removeBackground(Picture picture) {
    boolean[] bg = backgroundMask(picture);
    if (!hasObject(bg)) {
      return;
    }
    for (int i = 0; i < bg.length; i++) {
      if (bg[i]) {
        picture.argb[i] &= 0x00FFFFFF;
      }
    }
  }

  /**
   * Make Sticker (#134): the cutout on an opaque white card, or on a transparent background with
   * `transparent`, in place. A picture with no object is kept unchanged.
   */
  public static void sticker(Picture picture, boolean transparent) {
    boolean[] bg = backgroundMask(picture);
    if (!hasObject(bg)) {
      return;
    }
    for (int i = 0; i < bg.length; i++) {
      if (bg[i]) {
        picture.argb[i] = transparent ? (picture.argb[i] & 0x00FFFFFF) : WHITE;
      }
    }
  }

  /**
   * Erase with the pen (#134), in place: every pixel {@link #eraseMask} marks becomes clear white,
   * so the page shows through and a reader that ignores alpha still sees paper.
   */
  public static void erase(Picture picture, double[] xy, int[] ends) {
    boolean[] mask = eraseMask(picture.width, picture.height, xy, ends, ERASE_RADIUS);
    for (int i = 0; i < mask.length; i++) {
      if (mask[i]) {
        picture.argb[i] = 0x00FFFFFF;
      }
    }
  }

  /**
   * The pixels the pen marks erase on a `width` x `height` picture (#134). `xy` holds x, y of every
   * point in turn, in the picture's pixels; `ends` the point count after each mark, ascending, the
   * last one every point. A pixel is erased when its centre lies within `radius` of a mark, and
   * inside a mark that closes on itself ({@link #ERASE_CLOSE}), by the non-zero rule, so a loop
   * drawn twice round stays filled. A point outside the picture still erases the band it reaches.
   */
  public static boolean[] eraseMask(int width, int height, double[] xy, int[] ends, double radius) {
    if (width < 1 || height < 1 || xy.length % 2 != 0 || !(radius >= 0)) {
      throw new IllegalArgumentException("bad erase input");
    }
    boolean[] mask = new boolean[width * height];
    int start = 0;
    for (int end : ends) {
      if (end < start || end > xy.length / 2) {
        throw new IllegalArgumentException("the mark ends are not ascending inside the points");
      }
      if (end > start) {
        band(mask, width, height, xy, start, end, radius);
        if (end - start >= 3
            && Math.hypot(xy[2 * start] - xy[2 * (end - 1)], xy[2 * start + 1] - xy[2 * (end - 1) + 1])
                <= ERASE_CLOSE) {
          fillInside(mask, width, height, xy, start, end);
        }
      }
      start = end;
    }
    if (start != xy.length / 2) {
      throw new IllegalArgumentException("the last mark end is not the point count");
    }
    return mask;
  }

  /** Marks every pixel whose centre lies within `radius` of the mark's points `start` to `end`. */
  private static void band(
      boolean[] mask, int w, int h, double[] xy, int start, int end, double radius) {
    for (int k = start; k < end; k++) {
      int next = Math.min(k + 1, end - 1);
      double ax = xy[2 * k];
      double ay = xy[2 * k + 1];
      double bx = xy[2 * next];
      double by = xy[2 * next + 1];
      int x0 = Math.max(0, (int) Math.floor(Math.min(ax, bx) - radius));
      int x1 = Math.min(w - 1, (int) Math.ceil(Math.max(ax, bx) + radius));
      int y0 = Math.max(0, (int) Math.floor(Math.min(ay, by) - radius));
      int y1 = Math.min(h - 1, (int) Math.ceil(Math.max(ay, by) + radius));
      double dx = bx - ax;
      double dy = by - ay;
      double length2 = dx * dx + dy * dy;
      for (int y = y0; y <= y1; y++) {
        for (int x = x0; x <= x1; x++) {
          double px = x + 0.5 - ax;
          double py = y + 0.5 - ay;
          double t = length2 == 0 ? 0 : Math.max(0, Math.min(1, (px * dx + py * dy) / length2));
          double ex = px - t * dx;
          double ey = py - t * dy;
          if (ex * ex + ey * ey <= radius * radius) {
            mask[y * w + x] = true;
          }
        }
      }
    }
  }

  /**
   * Marks every pixel whose centre lies inside the closed mark `start` to `end` (its last point
   * joined back to its first) by the non-zero winding rule, one scanline per pixel row.
   */
  private static void fillInside(boolean[] mask, int w, int h, double[] xy, int start, int end) {
    int count = end - start;
    // Crossings of the row by edges going down and going up, each sorted on its own: the walk
    // merges them, so a scribble with many crossings sorts as fast as a plain loop.
    double[] downs = new double[count];
    double[] ups = new double[count];
    for (int y = 0; y < h; y++) {
      double cy = y + 0.5;
      int down = 0;
      int up = 0;
      for (int k = 0; k < count; k++) {
        int a = start + k;
        int b = start + (k + 1) % count;
        double ay = xy[2 * a + 1];
        double by = xy[2 * b + 1];
        boolean goesDown = ay <= cy && by > cy;
        if (!goesDown && !(by <= cy && ay > cy)) {
          continue;
        }
        double x = xy[2 * a] + (cy - ay) / (by - ay) * (xy[2 * b] - xy[2 * a]);
        if (goesDown) {
          downs[down++] = x;
        } else {
          ups[up++] = x;
        }
      }
      Arrays.sort(downs, 0, down);
      Arrays.sort(ups, 0, up);
      int winding = 0;
      double from = 0;
      for (int i = 0, j = 0; i < down || j < up; ) {
        boolean takeDown = j >= up || (i < down && downs[i] <= ups[j]);
        double x = takeDown ? downs[i++] : ups[j++];
        int before = winding;
        winding += takeDown ? 1 : -1;
        if (before == 0) {
          from = x;
        } else if (winding == 0) {
          fillRow(mask, w, y, from, x);
        }
      }
    }
  }

  /** Marks row `y`'s pixels whose centre x + 0.5 lies in [from, to). */
  private static void fillRow(boolean[] mask, int w, int y, double from, double to) {
    int first = Math.max(0, (int) Math.ceil(from - 0.5));
    int last = Math.min(w, (int) Math.ceil(to - 0.5));
    for (int x = first; x < last; x++) {
      mask[y * w + x] = true;
    }
  }

  /** White to Transparent (#133): a pixel at or above {@link #TRIM_WHITE} becomes clear. */
  public static void whiteToClear(int[] argb) {
    for (int i = 0; i < argb.length; i++) {
      if ((argb[i] & MAX) >= TRIM_WHITE) {
        argb[i] &= 0x00FFFFFF;
      }
    }
  }

  /**
   * One log line about an edit's input picture (#134, the device-only background failure): its
   * size, how many pixels are clear, partly clear and opaque, the alpha of the partly clear ones
   * as min, median and max, the gray (the mean of the three
   * channels) of the opaque pixels as min, median and max, and the mean colour of the clear ones,
   * so a transparent ground read as black or white shows. Never a pixel's position or content.
   */
  public static String inputStats(Picture picture) {
    int clear = 0;
    int partial = 0;
    long[] clearSum = new long[3];
    int[] grays = new int[MAX + 1];
    int[] alphas = new int[MAX + 1];
    int opaque = 0;
    for (int argb : picture.argb) {
      int alpha = alphaOf(argb);
      int r = (argb >> 16) & MAX;
      int g = (argb >> 8) & MAX;
      int b = argb & MAX;
      if (alpha == 0) {
        clear++;
        clearSum[0] += r;
        clearSum[1] += g;
        clearSum[2] += b;
      } else if (alpha < MAX) {
        partial++;
        alphas[alpha]++;
      } else {
        opaque++;
        grays[(r + g + b) / 3]++;
      }
    }
    StringBuilder line = new StringBuilder()
        .append(picture.width).append('x').append(picture.height)
        .append(" alpha clear ").append(clear)
        .append(" partial ").append(partial)
        .append(" opaque ").append(opaque);
    if (partial > 0) {
      line.append(" partial alpha ").append(rank(alphas, 0)).append('/')
          .append(rank(alphas, (partial - 1) / 2)).append('/').append(rank(alphas, partial - 1));
    }
    if (opaque > 0) {
      line.append(" gray ").append(rank(grays, 0)).append('/')
          .append(rank(grays, (opaque - 1) / 2)).append('/').append(rank(grays, opaque - 1));
    }
    if (clear > 0) {
      line.append(" clear rgb ").append(clearSum[0] / clear).append(',')
          .append(clearSum[1] / clear).append(',').append(clearSum[2] / clear);
    }
    return line.toString();
  }

  /** The gray at 0-based rank `k` of a histogram. */
  private static int rank(int[] histogram, int k) {
    int seen = 0;
    for (int g = 0; g < histogram.length; g++) {
      seen += histogram[g];
      if (seen > k) {
        return g;
      }
    }
    return MAX;
  }

  /**
   * A background mask as a picture to look at (#134 debug): black where the object is kept, white
   * where the background is cleared.
   */
  public static Picture maskPicture(boolean[] background, int width, int height) {
    int[] out = new int[width * height];
    for (int i = 0; i < out.length; i++) {
      out[i] = background[i] ? WHITE : OPAQUE;
    }
    return new Picture(out, width, height);
  }

  private static int grayPixel(int gray) {
    return OPAQUE | (gray << 16) | (gray << 8) | gray;
  }
}
