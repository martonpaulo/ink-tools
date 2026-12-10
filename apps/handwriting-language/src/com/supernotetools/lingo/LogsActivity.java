package com.supernotetools.lingo;

import android.graphics.Typeface;
import android.view.View;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import java.util.Collections;
import java.util.List;

/**
 * The Developer Tools' Logs page (#766): the run log newest first, in one ink-bordered box about
 * half the screen high that scrolls up and down only, in the monospaced face, as ui-kit's
 * `CodeBlock` shows the plugins' logs; with no line yet, its empty note. Read when it shows.
 */
public final class LogsActivity extends InkPage {
  public LogsActivity() {
    super(Copy.LOGS);
  }

  /** Read each time it shows. */
  @Override
  void render() {
    page.removeAllViews();
    List<String> lines = RunLog.APP.newestFirst();
    if (lines.isEmpty()) {
      page.addView(Ink.group(this, null, Collections.<View>emptyList(), Copy.LOGS_EMPTY), fullWidth(LinearLayout.LayoutParams.WRAP_CONTENT));
      return;
    }
    TextView text = Ink.text(this, String.join("\n", lines), Ink.Role.HINT);
    text.setTypeface(Typeface.MONOSPACE);
    text.setTextColor(Ink.INK);
    text.setTextIsSelectable(true);
    int inset = Ink.space(this);
    text.setPadding(inset, inset, inset, inset);
    ScrollView box = new ScrollView(this);
    box.setBackground(Ink.outline(this, Ink.PAPER, Ink.INK, false));
    box.setOverScrollMode(View.OVER_SCROLL_NEVER);
    // A bar that stays drawn: a fading one flashes on e-ink.
    box.setScrollbarFadingEnabled(false);
    box.setContentDescription(Copy.LOGS_LABEL);
    box.addView(text);
    LinearLayout.LayoutParams half = fullWidth(getResources().getDisplayMetrics().heightPixels / 2);
    half.topMargin = inset;
    page.addView(box, half);
  }

  private static LinearLayout.LayoutParams fullWidth(int height) {
    return new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, height);
  }
}
