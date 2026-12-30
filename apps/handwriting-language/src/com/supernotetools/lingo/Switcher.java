package com.supernotetools.lingo;

import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.SystemClock;
import java.io.IOException;
import java.util.Collections;
import java.util.List;
import java.util.Map;

/** One switch from the screen: switch the file, tell the system, log one line (`AppLog`). */
final class Switcher {
  private Switcher() {}

  /** The new code; throws with a message the settings screen shows. */
  static String next(Context context, String surface) throws IOException {
    long start = SystemClock.elapsedRealtime();
    try {
      LanguageFiles.Switch step = files().cycle(new Prefs(context).cycle());
      // The keyboard and the Settings label refresh from it; recognition reads the file on each call.
      context.sendBroadcast(new Intent(Registry.HandwritingChangedBroadcast.ACTION));
      AppLog.info("surface=" + surface + " from=" + step.from + " to=" + step.to
          + " ms=" + (SystemClock.elapsedRealtime() - start));
      return step.to;
    } catch (IOException | RuntimeException error) {
      InternalFailure internal = error instanceof FileFailure
          ? ((FileFailure) error).internal("switch", Build.FINGERPRINT, settingsVersion(context)) : null;
      AppLog.error("surface=" + surface + (internal != null ? " " + internal.agentLog() : " error=" + error.getMessage()));
      throw error instanceof IOException ? (IOException) error : new IOException(error.getMessage(), error);
    }
  }

  /** The Settings app's version name, which reads the language file, for a failure's log (#294). */
  private static Map<String, String> settingsVersion(Context context) {
    String app = Registry.SettingsLanguagePage.PACKAGE;
    String version;
    try {
      version = context.getPackageManager().getPackageInfo(app, 0).versionName;
    } catch (PackageManager.NameNotFoundException missing) {
      version = InternalFailure.UNREAD;
    }
    return Collections.singletonMap(app, version == null ? InternalFailure.UNREAD : version);
  }

  /** The active code, or null when unknown; throws when the folder cannot be read. */
  static String current() throws IOException {
    return files().current();
  }

  static List<String> installed() throws IOException {
    return files().installed();
  }

  /** The language folder's registry item; the render of the turned-off screen swaps in one that is off (#293). */
  static Registry.Item languageItem = InternalFailure.item(FileFailure.LANGUAGE_FILE_ITEM);

  private static LanguageFiles files() {
    LanguageFiles.Disk disk = LanguageFiles.port(languageItem,
        Collections.<String, LanguageFiles.Disk>singletonMap(LanguageFiles.ANDROID_FILES, new AndroidFiles()));
    return new LanguageFiles(disk, AndroidFiles.root(), listed());
  }

  /**
   * My languages' tags, which order the cycle (#727); none when no tool wrote the list. A list that
   * cannot be read leaves the fixed order and logs why; the My Languages page shows the failure.
   */
  private static List<String> listed() {
    try {
      List<String> listed = MyLanguagesFile.shared().read();
      return listed == null ? Collections.<String>emptyList() : listed;
    } catch (IOException readError) {
      AppLog.error("surface=screen my-languages read error=" + readError.getMessage());
      return Collections.<String>emptyList();
    }
  }
}
