package com.retouch.image;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.ArrayList;
import java.util.List;

/**
 * The twin fixtures of Note Editor's Swift port (#356): each style, option and picture edit over
 * two synthetic pictures, as one SHA-256 of the result's ARGB pixels per line of
 * `native-tests/fixtures/twin-styles.txt`. This test and `ImageStylesTests` in
 * `apps/note-editor/` both check that file, so the tablet and the Mac give the same pixels.
 * `RETOUCH_WRITE_TWINS=1 npm run test:native` writes it after a deliberate change to a style.
 */
final class TwinStyles {
  static final String FILE = "native-tests/fixtures/twin-styles.txt";
  private static final String[] STYLES = {"photo", "line_art", "black_white", "dither", "atkinson", "poster"};
  private static final String[] EDITS = {"enhance", "lighter", "darker", "invert"};

  private TwinStyles() {}

  /** The two pictures, by name: the same formulas as `ImageStylesTests.fixture`. */
  static Retouch.Picture fixture(String name) {
    if (name.equals("square24")) {
      int size = 24;
      int[] argb = new int[size * size];
      for (int y = 0; y < size; y++) {
        for (int x = 0; x < size; x++) {
          boolean square = x > size / 4 && x < 3 * size / 4 && y > size / 4 && y < 3 * size / 4;
          int alpha = x == 0 && y == 0 ? 0 : 0xFF;
          argb[y * size + x] = square
              ? (alpha << 24) | 0x203040
              : (alpha << 24) | ((x * 9 % 256) << 16) | ((y * 7 % 256) << 8) | 200;
        }
      }
      return new Retouch.Picture(argb, size, size);
    }
    // gradient80: colour ramps, a band of partial alpha at the top and a dark diagonal line.
    int w = 80;
    int h = 60;
    int[] argb = new int[w * h];
    for (int y = 0; y < h; y++) {
      for (int x = 0; x < w; x++) {
        int alpha = y < 8 ? (x * 3) % 256 : 0xFF;
        int rgb = Math.abs(x - y * 4 / 3) < 2
            ? 0x101010
            : (((x * 3 + y) % 256) << 16) | (((y * 4) % 256) << 8) | (((x + y) * 2) % 256);
        argb[y * w + x] = (alpha << 24) | rgb;
      }
    }
    return new Retouch.Picture(argb, w, h);
  }

  /** Every case's line, `<fixture> <case> <sha256>`, in the file's order. */
  static List<String> lines() {
    List<String> lines = new ArrayList<>();
    for (String name : new String[] {"square24", "gradient80"}) {
      for (String style : STYLES) {
        for (int option = 0; option < 4; option++) {
          boolean transparent = (option & 1) != 0;
          boolean thick = (option & 2) != 0;
          if (thick && !style.equals("line_art")) {
            continue;
          }
          Retouch.Picture picture = fixture(name);
          Retouch.style(Retouch.Edit.of(style), picture, transparent, thick);
          String label = "style:" + style + (transparent ? "+transparent" : "") + (thick ? "+thick" : "");
          lines.add(name + " " + label + " " + sha256(picture.argb));
        }
      }
      for (String edit : EDITS) {
        Retouch.Picture picture = Retouch.apply(Retouch.Edit.of(edit), fixture(name));
        lines.add(name + " edit:" + edit + " " + sha256(picture.argb));
      }
    }
    return lines;
  }

  /** Checks the file, or writes it when `RETOUCH_WRITE_TWINS` is 1. */
  static void check() {
    Path path = Paths.get(FILE);
    List<String> lines = lines();
    try {
      if ("1".equals(System.getenv("RETOUCH_WRITE_TWINS"))) {
        Files.write(path, lines, StandardCharsets.UTF_8);
        return;
      }
      List<String> expected = Files.readAllLines(path, StandardCharsets.UTF_8);
      if (!expected.equals(lines)) {
        throw new AssertionError("the twin styles differ from " + FILE + ": " + lines);
      }
    } catch (IOException error) {
      throw new AssertionError("cannot read " + FILE + ": " + error.getMessage());
    }
  }

  /** The SHA-256 of the pixels, each as four bytes, alpha first. */
  static String sha256(int[] argb) {
    try {
      MessageDigest digest = MessageDigest.getInstance("SHA-256");
      byte[] bytes = new byte[argb.length * 4];
      for (int i = 0; i < argb.length; i++) {
        bytes[4 * i] = (byte) (argb[i] >>> 24);
        bytes[4 * i + 1] = (byte) (argb[i] >>> 16);
        bytes[4 * i + 2] = (byte) (argb[i] >>> 8);
        bytes[4 * i + 3] = (byte) argb[i];
      }
      StringBuilder hex = new StringBuilder();
      for (byte b : digest.digest(bytes)) {
        hex.append(String.format("%02x", b & 0xFF));
      }
      return hex.toString();
    } catch (NoSuchAlgorithmException error) {
      throw new AssertionError(error);
    }
  }
}
