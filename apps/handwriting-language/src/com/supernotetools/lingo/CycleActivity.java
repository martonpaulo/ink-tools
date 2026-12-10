package com.supernotetools.lingo;

import android.view.View;
import android.widget.LinearLayout;
import android.widget.TextView;
import java.io.IOException;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * «Languages in the Cycle» (#793): a switch row for each installed language, on a page of its own,
 * opened from the first page's row that shows how many are in the cycle. With six languages the
 * list no longer fits the Nomad beside the other rows, and a Settings page never scrolls (#715), so
 * the list moves to its own page, as ui-kit's Layout rule says. Built in code; black on white.
 */
public final class CycleActivity extends InkPage {
  /** The last error, «Keep at least one language in the cycle» or a failed read, in ink under the list. */
  private String error;
  /** The rows a tap changes in place (#281). */
  private final Map<String, LinearLayout> rows = new HashMap<>();

  public CycleActivity() {
    super(Copy.CYCLE_SECTION);
  }


  /** Rebuilt on each resume and when an error comes or goes; a tap changes only its own row (#281). */
  @Override
  void render() {
    page.removeAllViews();
    rows.clear();
    List<String> installed = null;
    String note = Copy.CYCLE_HELP;
    try {
      installed = Switcher.installed();
    } catch (IOException readError) {
      readFailed(readError);
      boolean turnedOff = readError instanceof FileFailure && ((FileFailure) readError).kind == FileFailure.Kind.TURNED_OFF;
      note = turnedOff ? Copy.FAILURE_TURNED_OFF : Copy.CYCLE_NOT_READ;
    }
    List<View> languages = new ArrayList<>();
    if (installed != null) {
      Set<String> chosen = new Prefs(this).cycle();
      for (String code : installed) {
        // The name only: a code such as pt_BR stays in the log and the preferences (owner, #275).
        LinearLayout row = Ink.switchRow(this, LanguageCycle.name(code), chosen.contains(code));
        row.setOnClickListener(view -> toggle(code));
        rows.put(code, row);
        languages.add(row);
      }
    }
    // No caption: the title bar already names the list.
    page.addView(Ink.group(this, null, languages, note), new LinearLayout.LayoutParams(
        LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT));
    // A failed read already says so in the note, so its error line would say it twice.
    if (error != null && installed != null) {
      LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(
          LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT);
      params.topMargin = Ink.space(this);
      TextView line = Ink.text(this, error, Ink.Role.ROW_TITLE);
      // Said when it comes, as the page keeps the focus on the switch that was tapped.
      line.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
      page.addView(line, params);
    }
  }

  private void toggle(String code) {
    Prefs prefs = new Prefs(this);
    Set<String> chosen = prefs.cycle();
    if (chosen.contains(code)) {
      chosen.remove(code);
    } else {
      chosen.add(code);
    }
    try {
      List<String> left = Switcher.installed();
      left.retainAll(chosen);
      if (left.isEmpty()) {
        fail(Copy.CYCLE_LAST);
        return;
      }
    } catch (IOException readError) {
      readFailed(readError);
      fail(FileFailure.sentence(readError));
      return;
    }
    prefs.setCycle(chosen);
    if (error != null) {
      error = null;
      render();
    } else {
      Ink.setSwitch(rows.get(code), chosen.contains(code));
    }
  }

  /** Shows `message` under the list; package-private so a render can show it (#563). */
  void fail(String message) {
    error = message;
    render();
  }
}
