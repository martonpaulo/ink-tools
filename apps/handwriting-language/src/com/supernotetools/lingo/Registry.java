package com.supernotetools.lingo;

import java.util.Arrays;
import java.util.Collections;
import java.util.List;

/** The registry of Supernote internals this app reads. Written by scripts/registry.py from registry/ (#294); never edit it by hand. */
public final class Registry {
  public static final String VERSION = "2026.11.25";

  /** One registry item: docs/architecture.md › Layer rules gives the levels. */
  public static final class Item {
    public final String id;
    public final int level;
    public final String impact;
    public final String owner;
    /** The probe's name; null when the item is unprobed. */
    public final String probe;
    /** Why no safe probe exists yet; null when the item has a probe. */
    public final String unprobed;
    public final String active;
    /** The kill switch: why the module is off and until when it is reviewed; null when it is on (#293). */
    public final String off;

    Item(String id, int level, String impact, String owner, String probe, String unprobed, String active, String off) {
      this.id = id;
      this.level = level;
      this.impact = impact;
      this.owner = owner;
      this.probe = probe;
      this.unprobed = unprobed;
      this.active = active;
      this.off = off;
    }
  }

  /** The items this app reads. */
  public static final List<Item> ITEMS = Collections.unmodifiableList(Arrays.asList(
      new Item("handwriting.language-file", 2, "user", "handwriting-language", "inkctl firmware check", null, "handwriting-language AndroidFiles.java", null),
      new Item("handwriting.changed-broadcast", 3, "user", "handwriting-language", null, "sending it is the change itself", "handwriting-language Switcher.java", null),
      new Item("settings.language-page", 3, "user", "handwriting-language", "inkctl firmware check", null, "handwriting-language SettingsActivity.java", null),
      new Item("storage.shared-folder", 2, "user", "sn-adapter", "sn-adapter probeSharedFolder", null, "sn-adapter src/official/storage.ts", null),
      new Item("system.android", 1, "user", "handwriting-language", null, "no inkctl command prints ro.build.version.sdk yet; a firmware on a newer Android would still run apps built for 30", "apps/handwriting-language/scripts/build.cjs and apps/ink-tools-helper/scripts/build.cjs", null)));

  /** The handwriting recognition language: one empty file named for the code in .data/dictionary/default/ (handwriting.language-file). */
  public static final class HandwritingLanguageFile {
    public static final String FOLDER = ".data/dictionary";
    public static final String CURRENT = "default";
    public static final String PACKS = "resources";
    public static final String EMPTY_FOLDER_LANGUAGE = "en_US";

    private HandwritingLanguageFile() {}
  }

  /** The broadcast Settings sends after a language change (handwriting.changed-broadcast). */
  public static final class HandwritingChangedBroadcast {
    public static final String ACTION = "hw_type_change";

    private HandwritingChangedBroadcast() {}
  }

  /** The Settings app's activity and the extra that opens its handwriting language page (settings.language-page). */
  public static final class SettingsLanguagePage {
    public static final String PACKAGE = "com.ratta.settings";
    public static final String ACTIVITY = "com.ratta.settings.SettingsActivity";
    public static final String PAGE_EXTRA = "activity_type";
    public static final String LANGUAGE_PAGE = "com.ratta.settings.input.HWLanguageSetting";

    private SettingsLanguagePage() {}
  }

  /** The Ink Tools shared folder in .data/plugin/, where every Ink Tools plugin reads and writes the values the tools share (storage.shared-folder). */
  public static final class StorageSharedFolder {
    public static final String FOLDER = "/storage/emulated/0/.data/plugin/inktools-shared";
    public static final String LANGUAGES_FILE = "my-languages.json";
    public static final String FOREGROUND_FILE = "foreground.json";
    public static final List<String> PERMISSIONS = Collections.unmodifiableList(Arrays.asList("plugin.permission.FILE:READ", "plugin.permission.FILE:WRITE"));

    private StorageSharedFolder() {}
  }

  /** The tablet's Android release and its API level (system.android). */
  public static final class SystemAndroid {
    public static final int ANDROID_RELEASE = 11;
    public static final int API_LEVEL = 30;

    private SystemAndroid() {}
  }

  private Registry() {}
}
