package com.supernotetools.lingo;

import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Every visible text of the app, in English (root AGENTS.md › Product copy). The launcher
 * label lives in the manifest, which scripts/build.cjs writes, since a manifest cannot read Java.
 * The app shows its feature name, Handwriting Language; Lingo stays its internal name (#176).
 */
final class Copy {
  private Copy() {}

  static final String PACKAGE = "com.supernotetools.lingo";
  static final String TITLE = "Handwriting Language";
  static final String ACTIVE = "Active Language";
  static final String SWITCH_LANGUAGE = "Switch to Next Language";
  /** The shared words of `packages/ui-kit`: Close from tokens.json (#526); Retry as problem.ts `RETRY_TEXT` writes it (#258). */
  static final String CLOSE = Tokens.CLOSE_TEXT;
  static final String RETRY = "Retry";
  static final String NOT_READ = "Not read: All-files access is off.";
  static final String TURNED_OFF = "Turned off in this version";
  static final String FOLDER_NOT_READ = "Not read: the language folder could not be read.";
  static final String UNKNOWN = "Unknown: the language folder holds more than one language.";
  /** The Needs state of each missing permission: what is missing (row-title role) and why, in the hint style (ui-kit `Needs`, #258). */
  static final String NEEDS_FILES_WHAT = "All-files access is off.";
  static final String NEEDS_FILES_WHY = "Without it the language cannot be read or switched.";
  static final String CYCLE_SECTION = "Languages in the Cycle";
  /** The cycle row's value (#793): how many installed languages are in the cycle, «3 of 6». */
  static String cycleCount(int inCycle, int installed) {
    return inCycle + " of " + installed;
  }
  static final String CYCLE_NONE = "No handwriting language is installed. Install one with Handwriting Recognition Language below.";
  static final String CYCLE_HELP = "Only installed languages are listed.";
  static final String INSTALL_LANGUAGES = "Handwriting Recognition Language";
  static final String INSTALL_PATH = "Install more in Settings › Display & Input › Language & Region › Handwriting Recognition Language.";
  static final String NO_LANGUAGE_SCREEN = "This tablet has no Handwriting Recognition Language screen to open.";
  static final String CYCLE_NOT_READ = "The language folder could not be read, so the languages cannot be listed. Close this screen and open it again; if it still fails, restart the tablet.";
  static final String CYCLE_NO_FILES = "Turn on All-files access above to list the languages.";
  static final String CYCLE_LAST = "Keep at least one language in the cycle.";
  static final String FILES_OFF = "All-files access is off, so the language cannot be switched.";
  static final String OPEN_FILES_PERMISSION = "Open All-Files Access Settings";
  static final String FILES_SETTING = "All files access";

  /**
   * My Languages (#727): ui-kit's words in packages/ui-kit/src/MyLanguages.tsx and `REMOVE_LABEL`,
   * which `MyLanguagesCopyTest` checks them against, so the list reads the same in every tool.
   */
  static final String MY_LANGUAGES = "My Languages";
  static final String ADD_LANGUAGE = "Add Language";
  static final String MOVE_UP = "Move Up";
  static final String REMOVE = "Remove";
  static final String MY_LANGUAGES_NOTE = "Ink Tools follows this list, in this order, wherever a tool asks for a language.";
  static final String NO_LANGUAGES_NOTE = "No languages yet. Tools use the language of the tablet.";
  static final String MY_LANGUAGES_NOT_READ = "My Languages could not be read.";
  static final String MY_LANGUAGES_NOT_SAVED = "The change was not saved.";
  static final String MY_LANGUAGES_NOT_READ_REASON = "The tablet could not read the list. The details are in the log.";
  static final String MY_LANGUAGES_NOT_SAVED_REASON = "The tablet could not write the list. The details are in the log.";
  static final String MY_LANGUAGES_NEEDS_FILES = "My Languages needs access to files.";
  static final String MY_LANGUAGES_NEEDS_FILES_REASON = "The list is one file in the folder every Ink Tools tool shares.";
  static final String ALLOW = "Allow";
  /** This app's own words: what the list changes here, and which languages it can add. */
  static final String MY_LANGUAGES_CYCLE = "The cycle switches in this order.";
  static final String ADD_INSTALLED_ONLY = "Only the installed handwriting languages are offered here; the other tools offer more.";
  static final String ALL_INSTALLED_ADDED = "Every installed handwriting language is in the list.";

  /** A row action as a screen reader says it: the action, then the language, «Move Up English (United States)». */
  static String spoken(String action, String language) {
    return action + " " + language;
  }

  /** The tablet opened no screen for `setting`: where to turn it on by hand, naming it (#494). */
  static String noScreen(String setting) {
    return "This tablet did not open the " + setting + " screen, so " + setting + " cannot be turned on from here. Restart the tablet and try again.";
  }
  /**
   * The About page and its Developer Tools (#766): ui-kit's words, `ABOUT_TEXT` and `DEVELOPER_TEXT`
   * of packages/ui-kit/src/controlsCopy.ts, which `DeveloperCopyTest` checks them against.
   */
  static final String ABOUT = "About";
  static final String DEVELOPER_SECTION = "Developer Tools";
  static final String SHOW_DEVELOPER = "Show Developer Tools";
  static final String SHOW_DEVELOPER_NOTE = "Adds the Developer Tools section with the logs and their options.";
  static final String LOGS = "Logs";
  static final String LOGS_LABEL = "Logs, newest first";
  static final String LOGS_EMPTY = "No lines yet.";
  static final String EXPORT_LOGS = "Export Logs";
  static final String EXPORT_NOTE = "Saves the logs as a text file in the EXPORT folder, which Supernote Cloud uploads.";
  static final String EXPORT_FAILED = "The logs were not saved. The reason is in the logs.";
  static final String TURN_OFF = "Turn Off Developer Tools";
  static final String TURN_OFF_NOTE = "Hides this section and turns its options off.";

  /** The Logs row's value: how many lines the log holds. */
  static String lineCount(int count) {
    return count == 1 ? "1 line" : count + " lines";
  }

  /** Export Logs' note once the file is written: its path. */
  static String exported(String path) {
    return "Saved as " + path;
  }

  /** The Error state's first line: what failed (ui-kit `ErrorView`, #258); the reason and what to try follow. */
  static final String SWITCH_FAILED = "The language could not be switched.";
  static final String VERSION = "Version";

  private static final String TRY_SWITCH_AGAIN = "Tap Retry; if it keeps failing, restart the tablet.";
  private static final String TRY_INSTALL = "Install it in Settings › Display & Input › Language & Region › Handwriting Recognition Language, then try again.";
  static final String FAILURE_CANNOT_READ = "The language folder could not be read. Try again; if it still fails, restart the tablet.";
  static final String FAILURE_CANNOT_CREATE = "The new language could not be set. " + TRY_SWITCH_AGAIN;
  static final String FAILURE_CANNOT_DELETE = "The switch did not finish, so two languages are set. " + TRY_SWITCH_AGAIN;
  static final String FAILURE_NOT_INSTALLED = "That language is not installed. " + TRY_INSTALL;
  static final String FAILURE_NOTHING_TO_CYCLE = "None of the languages in the cycle is installed. Install one in Settings › Display & Input › Language & Region › Handwriting Recognition Language, or turn on an installed language below.";
  static final String FAILURE_TURNED_OFF = "Language switching is turned off in this version because a tablet update changed how the language is stored, so update Ink Tools to turn it on again.";
  static final String FAILURE_OTHER = "The language could not be switched. Try again, or restart the tablet if it keeps failing.";

  /** The sentence cut at its first full stop: the reason in the Error state (#258). */
  static String reason(String sentence) {
    return sentence.substring(0, sentence.indexOf('.') + 1);
  }

  /** The rest of the sentence: what to try, or null when the sentence is only the reason. */
  static String next(String sentence) {
    String rest = sentence.substring(sentence.indexOf('.') + 1).trim();
    return rest.isEmpty() ? null : rest;
  }

  static String failure(FileFailure.Kind kind) {
    switch (kind) {
      case CANNOT_READ:
        return FAILURE_CANNOT_READ;
      case CANNOT_CREATE:
        return FAILURE_CANNOT_CREATE;
      case CANNOT_DELETE:
        return FAILURE_CANNOT_DELETE;
      case NOT_INSTALLED:
        return FAILURE_NOT_INSTALLED;
      case NOTHING_TO_CYCLE:
        return FAILURE_NOTHING_TO_CYCLE;
      case FILES_OFF:
        return FILES_OFF;
      case TURNED_OFF:
        return FAILURE_TURNED_OFF;
      default:
        return FAILURE_OTHER;
    }
  }

  /** Each failure sentence by its kind's name: the copy keys of the adapter's InternalFailure (#294). */
  static final Map<String, String> FAILURES = failures();

  private static Map<String, String> failures() {
    Map<String, String> sentences = new LinkedHashMap<>();
    for (FileFailure.Kind kind : FileFailure.Kind.values()) {
      sentences.put(kind.name(), failure(kind));
    }
    return Collections.unmodifiableMap(sentences);
  }
}
