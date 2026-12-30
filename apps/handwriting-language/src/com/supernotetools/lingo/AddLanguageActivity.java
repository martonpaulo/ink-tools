package com.supernotetools.lingo;

import android.view.View;
import android.widget.LinearLayout;
import com.inktools.languages.Languages;
import java.io.IOException;
import java.util.ArrayList;
import java.util.List;

/**
 * «Add Language» (#727), opened from My Languages: the installed handwriting languages not yet in
 * the list. A pick adds the language at the end of the list and returns to it, as ui-kit's page
 * does. Shortcut: this app offers only the installed handwriting languages, as it has no list of
 * the others; upgrade when the language registry names the languages a tool offers.
 */
public final class AddLanguageActivity extends InkPage {
  /** The last failure, said in the note; null when there is none. */
  private String problem;

  public AddLanguageActivity() {
    super(Copy.ADD_LANGUAGE);
  }

  @Override
  void render() {
    page.removeAllViews();
    List<View> rows = new ArrayList<>();
    String note;
    try {
      List<String> listed = listed();
      for (String code : Switcher.installed()) {
        String tag = LanguageCycle.tag(code);
        if (!Languages.isKnown(tag) || listed.contains(Languages.languageTag(tag))) {
          continue;
        }
        LinearLayout row = Ink.actionRow(this, LanguageCycle.name(code), true);
        row.setOnClickListener(view -> add(tag));
        rows.add(row);
      }
      note = rows.isEmpty() ? Copy.ALL_INSTALLED_ADDED : Copy.ADD_INSTALLED_ONLY;
    } catch (IOException readError) {
      readFailed(readError);
      note = readError instanceof FileFailure && ((FileFailure) readError).kind == FileFailure.Kind.TURNED_OFF
          ? Copy.FAILURE_TURNED_OFF : Copy.MY_LANGUAGES_NOT_READ + " " + Copy.MY_LANGUAGES_NOT_READ_REASON;
    }
    if (problem != null) {
      note += "\n" + problem;
    }
    page.addView(Ink.group(this, null, rows, note), new LinearLayout.LayoutParams(
        LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT));
  }

  /** The list as it is now; none when no tool wrote it yet. */
  private static List<String> listed() throws IOException {
    List<String> listed = MyLanguagesFile.shared().read();
    return listed == null ? new ArrayList<String>() : listed;
  }

  /** Adds `tag` at the end of the list, read again first so a change another tool made stays. */
  private void add(String tag) {
    try {
      List<String> next = new ArrayList<>(listed());
      next.add(tag);
      MyLanguagesFile.shared().write(next);
    } catch (IOException writeError) {
      AppLog.error("surface=screen my-languages write error=" + writeError.getMessage());
      problem = Copy.MY_LANGUAGES_NOT_SAVED + " " + Copy.MY_LANGUAGES_NOT_SAVED_REASON;
      render();
      return;
    }
    finish();
  }
}
