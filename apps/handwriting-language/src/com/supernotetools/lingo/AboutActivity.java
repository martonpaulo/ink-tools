package com.supernotetools.lingo;

import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Environment;
import android.widget.LinearLayout;
import java.io.File;
import java.io.IOException;
import java.util.Arrays;
import java.util.Collections;
import java.util.Date;

/**
 * The app's second page (#766), opened by the About row: the version and the «Show Developer
 * Tools» switch, and while it is on the Developer Tools the plugins show (ui-kit
 * `useDeveloperTools`): Logs, Export Logs and Turn Off Developer Tools. A page of its own, since
 * the first page has no room left and a Settings page never scrolls (#715). Detailed Logs is left
 * out, as ui-kit leaves it out of a plugin whose calls do not go through plugin-files' `logged`:
 * here it would change nothing.
 */
public final class AboutActivity extends InkPage {
  /** Export Logs' note: the written path or the failure, until the section is turned off. */
  private String exportNote;

  public AboutActivity() {
    super(Copy.ABOUT);
  }


  /** Rebuilt on each resume and each change: the switch adds or removes a whole section. */
  @Override
  void render() {
    page.removeAllViews();
    Prefs prefs = new Prefs(this);
    boolean show = prefs.developerTools();
    LinearLayout version = Ink.valueRow(this, Copy.VERSION, versionName());
    LinearLayout toggle = Ink.switchRow(this, Copy.SHOW_DEVELOPER, show);
    toggle.setOnClickListener(view -> setShown(!show));
    addGroup(Ink.group(this, null, Arrays.asList(version, toggle), Copy.SHOW_DEVELOPER_NOTE));
    if (!show) {
      return;
    }
    LinearLayout logs = Ink.chevronRow(this, Copy.LOGS, Copy.lineCount(RunLog.APP.lines().size()));
    logs.setOnClickListener(view -> startActivity(new Intent(this, LogsActivity.class)));
    LinearLayout export = Ink.actionRow(this, Copy.EXPORT_LOGS, true);
    export.setOnClickListener(view -> exportLogs());
    addGroup(Ink.group(this, Copy.DEVELOPER_SECTION, Arrays.asList(logs, export), exportNote != null ? exportNote : Copy.EXPORT_NOTE));
    LinearLayout off = Ink.actionRow(this, Copy.TURN_OFF, true);
    off.setOnClickListener(view -> setShown(false));
    addGroup(Ink.group(this, null, Collections.singletonList(off), Copy.TURN_OFF_NOTE));
  }

  private void setShown(boolean show) {
    new Prefs(this).setDeveloperTools(show);
    AppLog.info("developer tools " + (show ? "shown" : "hidden"));
    exportNote = null;
    render();
  }

  /** One text file in the EXPORT folder, as the plugins write it; its path, or why it failed, under the row. */
  private void exportLogs() {
    File folder = new File(Environment.getExternalStorageDirectory(), RunLog.EXPORT_FOLDER);
    try {
      File written = RunLog.APP.export(folder, Copy.TITLE, versionName(), new Date());
      AppLog.info("developer tools: logs exported to " + written);
      exportNote = Copy.exported(written.getPath());
    } catch (IOException | SecurityException failed) {
      // All-files access off is the usual reason: the log says so, the note says where to read it.
      AppLog.error("developer tools: export failed: " + failed);
      exportNote = Copy.EXPORT_FAILED;
    }
    render();
  }

  private String versionName() {
    try {
      return getPackageManager().getPackageInfo(getPackageName(), 0).versionName;
    } catch (PackageManager.NameNotFoundException impossible) {
      throw new IllegalStateException(impossible);
    }
  }

  /** A group of rows: it carries the gap under its solid line (#299), so the page adds none of its own. */
  private void addGroup(LinearLayout group) {
    page.addView(group, new LinearLayout.LayoutParams(
        LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT));
  }
}
