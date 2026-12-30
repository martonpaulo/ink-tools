package com.supernotetools.lingo;

import android.content.ActivityNotFoundException;
import android.content.ComponentName;
import android.content.Intent;
import android.net.Uri;
import android.os.Environment;
import android.provider.Settings;
import android.view.View;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.TextView;
import java.io.IOException;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.List;

/**
 * The app's one screen (#246), opened from the sidebar and the system's app preferences, drawn
 * with the Supernote's native controls (`Ink`, #275): the title bar with × to close, the active
 * language with «Switch to Next Language», the rows to «My Languages» (`MyLanguagesActivity`, #727) and
 * «Languages in the Cycle» (`CycleActivity`, #793),
 * a row to the native language screen, the files permission when it is missing, and the row to
 * About (`AboutActivity`, #766).
 * Built in code; black on white, no animation.
 */
public final class SettingsActivity extends InkPage {
  /** Where an error shows: beside the control whose action failed (#275), each block its own, so a failure shows once (#489). */
  /** Package-private so a render can show each error (#563). */
  enum Place { SWITCH, FILES, CYCLE }

  private String error;
  private Place errorPlace;
  /**
   * The rows a tap changes in place (#281): a full rebuild redraws the whole e-ink page and sends
   * screen-reader focus back to the top, so it stays for a resume and a change of the notes.
   */
  private LinearLayout activeRow;
  private boolean activeReadFailed;

  public SettingsActivity() {
    super(Copy.TITLE);
  }


  /**
   * Rebuilt on each resume, since a permission may have changed in between; a tap changes only its
   * own rows unless an error or a note comes or goes (#281). Each section is one
   * group (`Ink.group`): its caption, its rows, then the note that explains it; a missing
   * permission or an error follows under it, so no text sits between a caption and its rows (#275).
   */
  @Override
  void render() {
    page.removeAllViews();
    boolean files = Environment.isExternalStorageManager();

    List<String> installed = null;
    String active = null;
    activeReadFailed = false;
    // A module the registry turned off (#293): the screen says so and how to turn it on, never «restart».
    boolean turnedOff = false;
    try {
      active = Switcher.current();
      installed = Switcher.installed();
    } catch (IOException readError) {
      // The row says what is missing; the cycle note under it gives the next step (#280).
      readFailed(readError);
      activeReadFailed = true;
      turnedOff = readError instanceof FileFailure && ((FileFailure) readError).kind == FileFailure.Kind.TURNED_OFF;
    }
    // The active language as a value row, as Settings › Language & Region shows one, and the
    // switch as an action row of the same group (owner, #275).
    String language = active == null ? Copy.UNKNOWN : LanguageCycle.name(active);
    String value = !activeReadFailed ? language : turnedOff ? Copy.TURNED_OFF : files ? Copy.FOLDER_NOT_READ : Copy.NOT_READ;
    activeRow = Ink.valueRow(this, Copy.ACTIVE, value);
    // A switch changes the value in place (#281): a screen reader says the new language.
    Ink.value(activeRow).setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
    LinearLayout next = Ink.actionRow(this, Copy.SWITCH_LANGUAGE, files && !turnedOff);
    next.setOnClickListener(view -> switchLanguage());
    addGroup(Ink.group(this, null, Arrays.asList(activeRow, next), null));
    if (!files) {
      missing(Place.FILES, Copy.NEEDS_FILES_WHAT, Copy.NEEDS_FILES_WHY, Copy.OPEN_FILES_PERMISSION, Copy.FILES_SETTING, Settings.ACTION_MANAGE_APP_ALL_FILES_ACCESS_PERMISSION);
    }
    switchError();

    // The cycle on a page of its own (#793): six languages do not fit the Nomad beside the other
    // rows, and a Settings page never scrolls (#715). The row shows how many are in the cycle; it
    // opens only once the languages are read, and the note under it says why not.
    LinearLayout cycle;
    if (installed != null && !installed.isEmpty()) {
      List<String> inCycle = new ArrayList<>(installed);
      inCycle.retainAll(new Prefs(this).cycle());
      cycle = Ink.chevronRow(this, Copy.CYCLE_SECTION, Copy.cycleCount(inCycle.size(), installed.size()));
      cycle.setOnClickListener(view -> startActivity(new Intent(this, CycleActivity.class)));
    } else {
      cycle = Ink.actionRow(this, Copy.CYCLE_SECTION, false);
    }
    // An unread folder lists no language: say so, not that none is installed (#275).
    String cycleNote = !files ? Copy.CYCLE_NO_FILES
        : turnedOff ? Copy.FAILURE_TURNED_OFF : installed == null ? Copy.CYCLE_NOT_READ
        : installed.isEmpty() ? Copy.CYCLE_NONE : null;
    // My Languages (#727) opens its own page, beside the cycle it orders. Without All-files access
    // the list cannot be read, and the Needs state above fills the room its row would take on the
    // Nomad, where a Settings page never scrolls (#715): the row shows once the access is on.
    List<View> cycleRows = new ArrayList<>();
    if (files) {
      LinearLayout myLanguages = Ink.chevronRow(this, Copy.MY_LANGUAGES);
      myLanguages.setOnClickListener(view -> startActivity(new Intent(this, MyLanguagesActivity.class)));
      cycleRows.add(myLanguages);
    }
    cycleRows.add(cycle);
    addGroup(Ink.group(this, null, cycleRows, cycleNote));
    // The native screen that installs more languages, one tap away (owner, #275).
    LinearLayout install = Ink.chevronRow(this, Copy.INSTALL_LANGUAGES);
    install.setOnClickListener(view -> openLanguageScreen());
    addGroup(Ink.group(this, null, Collections.singletonList(install), Copy.INSTALL_PATH));
    errorAt(Place.CYCLE, null);
    // The second page (#766): the version and the Developer Tools, which this page has no room
    // for, since a Settings page never scrolls (#715).
    LinearLayout about = Ink.chevronRow(this, Copy.ABOUT);
    about.setOnClickListener(view -> startActivity(new Intent(this, AboutActivity.class)));
    addGroup(Ink.group(this, null, Collections.singletonList(about), null));
  }

  /** Settings › … › Handwriting Recognition Language, opened as the system opens it (#272). */
  private void openLanguageScreen() {
    Intent screen = new Intent().setComponent(new ComponentName(Registry.SettingsLanguagePage.PACKAGE, Registry.SettingsLanguagePage.ACTIVITY))
        .putExtra(Registry.SettingsLanguagePage.PAGE_EXTRA, Registry.SettingsLanguagePage.LANGUAGE_PAGE);
    try {
      startActivity(screen);
    } catch (ActivityNotFoundException none) {
      fail(Place.CYCLE, Copy.NO_LANGUAGE_SCREEN);
    }
  }

  /** «Switch to Next Language»: the next language in the cycle. */
  private void switchLanguage() {
    String to;
    try {
      to = Switcher.next(this, "screen");
    } catch (IOException switchError) {
      fail(Place.SWITCH, FileFailure.sentence(switchError));
      return;
    }
    if (error != null || activeReadFailed) {
      // The error, or the unread title, leaves the page: only a rebuild removes it.
      error = null;
      render();
      return;
    }
    Ink.setValue(activeRow, LanguageCycle.name(to));
  }

  /** The Needs state of a missing permission: what is missing, why, and the one fix, a button to its system screen (#494, #258). */
  private void missing(Place place, String what, String why, String open, String setting, String action) {
    Intent screen = new Intent(action, Uri.parse("package:" + getPackageName()));
    heading(what);
    add(Ink.text(this, why, Ink.Role.HINT));
    Button button = Ink.button(this, open, true, true);
    button.setOnClickListener(view -> {
      try {
        startActivity(screen);
      } catch (ActivityNotFoundException none) {
        fail(place, Copy.noScreen(setting));
      }
    });
    addButton(button);
    errorAt(place, null);
  }

  /** The Error state of a failed switch: what failed, the reason, what to try, Retry and Close (ui-kit `ErrorView`, #258). */
  private void switchError() {
    if (error == null || errorPlace != Place.SWITCH) {
      return;
    }
    heading(Copy.SWITCH_FAILED);
    String reason = Copy.reason(error);
    String next = Copy.next(error);
    if (!reason.equals(Copy.SWITCH_FAILED)) {
      add(Ink.text(this, reason, Ink.Role.HINT));
    }
    if (next != null) {
      add(Ink.text(this, next, Ink.Role.HINT));
    }
    Button retry = Ink.button(this, Copy.RETRY, true, true);
    retry.setOnClickListener(view -> switchLanguage());
    addButton(retry);
    Button close = Ink.button(this, Copy.CLOSE, false, true);
    close.setOnClickListener(view -> {
      error = null;
      render();
    });
    addButton(close);
  }

  /** Shows `message` as the error of `place`; package-private so a render can show each one (#563). */
  void fail(Place place, String message) {
    error = message;
    errorPlace = place;
    render();
  }

  /** The last error, in ink, when it belongs here, under its own heading when it has one. */
  private void errorAt(Place place, String heading) {
    if (error == null || errorPlace != place) {
      return;
    }
    if (heading != null) {
      heading(heading);
    }
    // Said when it comes, as the page keeps the focus where the tap was.
    heading(error).setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
  }

  /** A heading line in the row-title role, regular weight as every ui-kit text role is (#563). */
  private TextView heading(String value) {
    TextView text = Ink.text(this, value, Ink.Role.ROW_TITLE);
    add(text);
    return text;
  }

  /** A full-width view, one spacing step under the one before. */
  private void add(View view) {
    LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(
        LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT);
    params.topMargin = Ink.space(this);
    page.addView(view, params);
  }

  /** A group of rows: it carries the gap under its solid line (#299), so the page adds none of its own. */
  private void addGroup(View group) {
    page.addView(group, new LinearLayout.LayoutParams(
        LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT));
  }

  /** A button at its own width at the trailing edge, as OK sits in the system dialogs (ui-kit `shared.actions`). */
  private void addButton(Button button) {
    LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(
        LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT);
    params.gravity = android.view.Gravity.END;
    params.topMargin = Ink.space(this);
    page.addView(button, params);
  }
}
