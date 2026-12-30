package com.supernotetools.lingo;

import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.os.Environment;
import android.provider.Settings;
import android.view.View;
import android.widget.Button;
import android.widget.LinearLayout;
import java.io.IOException;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;

/**
 * «My Languages» (#727): the one list of languages every Ink Tools tool follows, the same section
 * as ui-kit's `MyLanguages.tsx` (owner, 2026-12-06): the languages in the person's order, each
 * with «Move Up» and «Remove», with no drag on e-ink, then «Add Language», which opens
 * `AddLanguageActivity`. The list is one file in the shared folder (`MyLanguagesFile`); a list
 * never written shows none, and the first change writes it. The cycle switches in its order.
 * Built in code; black on white.
 */
public final class MyLanguagesActivity extends InkPage {
  /** The list on screen; null until it is read. */
  private List<String> languages;
  /** The last write's failure, said in the list's note until the next change. */
  private boolean notSaved;
  /** The list's group, which a change replaces in place, so the page keeps the rest (#281). */
  private View listGroup;

  public MyLanguagesActivity() {
    super(Copy.MY_LANGUAGES);
  }

  /** Rebuilt on each resume, since another tool or the Add Language page may have changed the list. */
  @Override
  void render() {
    page.removeAllViews();
    listGroup = null;
    notSaved = false;
    if (!Environment.isExternalStorageManager()) {
      // The Needs state of the files permission, in the section itself, as ui-kit's section shows it.
      Button allow = Ink.rowButton(this, Copy.ALLOW, Copy.ALLOW);
      allow.setOnClickListener(view -> openFilesSetting());
      addGroup(Ink.group(this, null, Collections.singletonList(
          Ink.buttonsRow(this, Copy.MY_LANGUAGES_NEEDS_FILES, Collections.singletonList(allow))), Copy.MY_LANGUAGES_NEEDS_FILES_REASON));
      return;
    }
    try {
      List<String> read = MyLanguagesFile.shared().read();
      languages = read == null ? new ArrayList<String>() : new ArrayList<>(read);
    } catch (IOException readError) {
      AppLog.error("surface=screen my-languages read error=" + readError.getMessage());
      languages = null;
      Button retry = Ink.rowButton(this, Copy.RETRY, Copy.RETRY);
      retry.setOnClickListener(view -> render());
      addGroup(Ink.group(this, null, Collections.singletonList(
          Ink.buttonsRow(this, Copy.MY_LANGUAGES_NOT_READ, Collections.singletonList(retry))), Copy.MY_LANGUAGES_NOT_READ_REASON));
      return;
    }
    listGroup = list();
    addGroup(listGroup);
    LinearLayout add = Ink.chevronRow(this, Copy.ADD_LANGUAGE);
    add.setOnClickListener(view -> startActivity(new Intent(this, AddLanguageActivity.class)));
    addGroup(Ink.group(this, null, Collections.singletonList(add), null));
  }

  /** The list's group: one row per language with its actions, and the note under it. */
  private View list() {
    List<View> rows = new ArrayList<>();
    for (int index = 0; index < languages.size(); index++) {
      String language = languages.get(index);
      String name = LanguageCycle.tagName(language);
      List<Button> buttons = new ArrayList<>();
      if (index > 0) {
        Button up = Ink.rowButton(this, Copy.MOVE_UP, Copy.spoken(Copy.MOVE_UP, name));
        up.setOnClickListener(view -> save(movedUp(languages, language)));
        buttons.add(up);
      }
      Button remove = Ink.rowButton(this, Copy.REMOVE, Copy.spoken(Copy.REMOVE, name));
      remove.setOnClickListener(view -> {
        List<String> next = new ArrayList<>(languages);
        next.remove(language);
        save(next);
      });
      buttons.add(remove);
      rows.add(Ink.buttonsRow(this, name, buttons));
    }
    String note = languages.isEmpty() ? Copy.NO_LANGUAGES_NOTE : Copy.MY_LANGUAGES_NOTE + " " + Copy.MY_LANGUAGES_CYCLE;
    if (notSaved) {
      note += "\n" + Copy.MY_LANGUAGES_NOT_SAVED + " " + Copy.MY_LANGUAGES_NOT_SAVED_REASON;
    }
    return Ink.group(this, null, rows, note);
  }

  /** The list with `language` one place higher, as ui-kit's `movedUp`. */
  static List<String> movedUp(List<String> languages, String language) {
    List<String> next = new ArrayList<>(languages);
    int index = next.indexOf(language);
    if (index > 0) {
      Collections.swap(next, index, index - 1);
    }
    return next;
  }

  /** Writes the list; a failed write keeps the list as it was and says so under it. */
  private void save(List<String> next) {
    try {
      languages = new ArrayList<>(MyLanguagesFile.shared().write(next));
      notSaved = false;
    } catch (IOException writeError) {
      AppLog.error("surface=screen my-languages write error=" + writeError.getMessage());
      notSaved = true;
    }
    redrawList();
  }

  /** Shows the failed write under the list; package-private so a render can show it. */
  void failSave() {
    notSaved = true;
    redrawList();
  }

  private void redrawList() {
    int at = page.indexOfChild(listGroup);
    page.removeView(listGroup);
    listGroup = list();
    page.addView(listGroup, at, fullWidth());
    // Said when it changes, as the page keeps the focus where the tap was.
    listGroup.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
  }

  /** All-files access on its system screen; a tablet with none says so in the log and stays. */
  private void openFilesSetting() {
    try {
      startActivity(new Intent(Settings.ACTION_MANAGE_APP_ALL_FILES_ACCESS_PERMISSION, Uri.parse("package:" + getPackageName())));
    } catch (ActivityNotFoundException none) {
      AppLog.error("surface=screen my-languages error=no all-files access screen");
    }
  }

  private void addGroup(View group) {
    page.addView(group, fullWidth());
  }

  private static LinearLayout.LayoutParams fullWidth() {
    return new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT);
  }
}
