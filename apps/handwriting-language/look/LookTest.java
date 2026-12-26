package com.supernotetools.lingo;

import java.awt.image.BufferedImage;
import java.io.File;
import java.util.List;
import javax.imageio.ImageIO;

/**
 * Measures a recorded picture of our own screen (#299): Handwriting Language at the Manta's width, every
 * permission granted, from `renders/`. It fails when the measure stops finding what is drawn: the bar, the
 * rules, a row's pitch, the margins, the switch and the radio ring, each within `Look.TOLERANCE_PX` of
 * the native value, which `Tokens` holds. A picture with none of them is found as «not found».
 * Run as `LookTest FIXTURE.png`.
 */
public final class LookTest {
  private static final float STRETCH = 1.2f;
  /** Settings' menu pane on the Manta: its 2 px divider at 551 and 552 px (#299, device round 9). */
  private static final int MENU_PANE = 552;

  private static void check(boolean ok, String message) {
    if (!ok) {
      throw new AssertionError(message);
    }
  }

  public static void main(String[] args) throws Exception {
    BufferedImage picture = ImageIO.read(new File(args[0]));
    List<Look.Finding> findings = Look.measure(picture);
    for (Look.Finding finding : findings) {
      check(finding.ours >= 0, finding.name + " not found");
      check(finding.agrees(), finding.name + ": native " + finding.nativeValue + ", ours " + finding.ours);
    }
    int grey = Look.textGrey(picture, Look.barHeight(picture));
    check(grey == Tokens.CONTEXT_COLOUR, "text gray is " + Integer.toHexString(grey));
    // The same picture stretched taller: a bar and rows that are too tall are reported as differences.
    BufferedImage tall = new BufferedImage(picture.getWidth(), Math.round(picture.getHeight() * STRETCH), BufferedImage.TYPE_INT_RGB);
    java.awt.Graphics2D stretch = tall.createGraphics();
    stretch.setRenderingHint(java.awt.RenderingHints.KEY_INTERPOLATION, java.awt.RenderingHints.VALUE_INTERPOLATION_NEAREST_NEIGHBOR);
    stretch.drawImage(picture, 0, 0, tall.getWidth(), tall.getHeight(), null);
    stretch.dispose();
    for (Look.Finding finding : Look.measure(tall)) {
      if (finding.name.equals(Look.BAR_HEIGHT) || finding.name.equals(Look.ROW_HEIGHT)) {
        check(finding.ours >= 0 && !finding.agrees(), finding.name + " of a stretched picture is not reported");
      }
    }
    BufferedImage blank = new BufferedImage(picture.getWidth(), picture.getHeight(), BufferedImage.TYPE_INT_RGB);
    for (int y = 0; y < blank.getHeight(); y++) {
      for (int x = 0; x < blank.getWidth(); x++) {
        blank.setRGB(x, y, Tokens.PAPER_COLOUR);
      }
    }
    for (Look.Finding finding : Look.measure(blank)) {
      check(finding.ours < 0, "a blank picture shows " + finding.name);
    }
    // The same picture behind a Settings-style menu pane: measured in its own pane, the same values.
    BufferedImage twoPane = new BufferedImage(MENU_PANE + 1 + picture.getWidth(), picture.getHeight(), BufferedImage.TYPE_INT_RGB);
    java.awt.Graphics2D panes = twoPane.createGraphics();
    panes.setColor(new java.awt.Color(Tokens.PAPER_COLOUR));
    panes.fillRect(0, 0, twoPane.getWidth(), twoPane.getHeight());
    panes.drawImage(picture, MENU_PANE + 1, 0, null);
    int bar = Look.barHeight(picture);
    panes.setColor(new java.awt.Color(Tokens.INK_COLOUR));
    panes.fillRect(0, 0, MENU_PANE, bar);
    panes.fillRect(MENU_PANE - 1, 0, 2, twoPane.getHeight());
    panes.dispose();
    List<Look.Finding> paned = Look.measure(twoPane);
    for (int i = 0; i < findings.size(); i++) {
      check(paned.get(i).ours == findings.get(i).ours, findings.get(i).name + " in a two-pane picture: " + paned.get(i).ours
          + ", alone: " + findings.get(i).ours);
    }
    // A value the native screen does not have is neither the same nor a difference.
    Look.Finding none = new Look.Finding(Look.DOTTED_RULE, "px", -1, 1, "");
    check(!none.agrees() && none.verdict().equals("no native"), "a value with no native counterpart agrees");
    // A screen with a switch and no radio row (#299): the knob inside the track is no ring, a ring beside it is.
    int ringSize = Look.px(Tokens.RADIO_SIZE_MM);
    Look.Mark track = new Look.Mark(100, 100, Look.px(Tokens.SWITCH_WIDTH_MM), Look.px(Tokens.SWITCH_HEIGHT_MM));
    Look.Mark knob = new Look.Mark(track.x + 2, track.y + 2, ringSize, ringSize);
    check(Look.radioRing(java.util.Arrays.asList(track, knob), track) == null, "a switch's knob reads as a radio ring");
    Look.Mark beside = new Look.Mark(track.x + track.width + ringSize, track.y, ringSize, ringSize);
    check(Look.radioRing(java.util.Arrays.asList(track, knob, beside), track) == beside, "a ring beside a switch is not found");
    // A radio list ends at the solid line under its ring, not at the first solid line of the screen (#299).
    int line = Look.px(Tokens.SEPARATOR_MM);
    int side = Look.px(Tokens.SIDE_MARGIN_MM);
    int right = picture.getWidth() - 1;
    Look.Rule top = new Look.Rule(beside.y - ringSize, line, true, side, right - side);
    Look.Rule under = new Look.Rule(beside.y + beside.height + ringSize, line, true, side,
        right - Look.px(Tokens.RADIO_LIST_TRAILING_MARGIN_MM));
    check(Look.radioListEnd(java.util.Arrays.asList(top, under), beside) == under, "the radio list does not end at the line under its ring");
    check(Look.radioListEnd(java.util.Arrays.asList(top, under), null) == null, "a screen with no ring has a radio list");
    // A value the measured screen does not have is no difference, and no agreement either (#299).
    Look.Finding missing = new Look.Finding("Switch track width", "px", Look.px(Tokens.SWITCH_WIDTH_MM), -1, "");
    check(!missing.agrees() && missing.verdict().equals("not here"), "a switch missing from our screen reads " + missing.verdict());
    // A screen with no rows (#299), as Image Editing's editor: our bar over one picture frame. Its frame's edges
    // are long solid lines, but no gap between them is a row, so it is no list and nothing is read from them.
    BufferedImage framed = new BufferedImage(picture.getWidth(), picture.getHeight(), BufferedImage.TYPE_INT_RGB);
    java.awt.Graphics2D frame = framed.createGraphics();
    frame.setColor(new java.awt.Color(Tokens.PAPER_COLOUR));
    frame.fillRect(0, 0, framed.getWidth(), framed.getHeight());
    frame.drawImage(picture.getSubimage(0, 0, picture.getWidth(), bar), 0, 0, null);
    frame.setColor(new java.awt.Color(Tokens.INK_COLOUR));
    frame.setStroke(new java.awt.BasicStroke(line));
    int frameTop = bar + Look.px(Tokens.ROW_HEIGHT_MM);
    frame.drawRect(side, frameTop, framed.getWidth() - 2 * side, framed.getHeight() / 2);
    frame.dispose();
    check(!Look.rules(framed, bar).isEmpty(), "the frame's edges are no rules, so the case tests nothing");
    java.util.Set<String> fromRules = new java.util.HashSet<>(java.util.Arrays.asList(Look.ROW_HEIGHT,
        "Caption box and its row", "Solid rule thickness", Look.DOTTED_RULE, "Leading margin", "Trailing margin",
        "Radio list trailing margin"));
    int unread = 0;
    for (Look.Finding finding : Look.measure(framed)) {
      if (finding.name.equals(Look.BAR_HEIGHT)) {
        check(finding.agrees(), "a screen with no rows loses its bar: " + finding.ours);
      } else if (fromRules.contains(finding.name)) {
        check(finding.note.equals(Look.NOT_A_LIST) && finding.ours < 0, finding.name + " of a screen with no rows reads "
            + finding.ours + " (" + finding.note + ")");
        unread++;
      }
    }
    check(unread == fromRules.size(), "a value read from the rules is missing: " + unread);
    System.out.println("LookTest ok: " + findings.size() + " values measured");
  }
}
