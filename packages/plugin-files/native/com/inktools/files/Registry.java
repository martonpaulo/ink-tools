package com.inktools.files;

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
      new Item("notefile.format-versions", 2, "user", "ink-pages", "ink-pages FirmwareFixtureTests", null, "ink-pages NoteFile.swift", null),
      new Item("notefile.picture-png", 2, "user", "lasso-actions", null, "NotePictures' JVM tests read the fixture notes the tablet made; an Image Editing edit on a picture with ink over it reads it on the device, and a changed layout refuses the edit with why", "plugin-files NotePictures.java", null),
      new Item("pluginhost.file-sandbox", 5, "user", "picture-search", "inkctl firmware check", null, "picture-search native SafePaths.java", null),
      new Item("storage.sign-in-drop-folder", 2, "user", "account-sync", "inkctl firmware check", null, "account-sync src/secretStore.ts", null),
      new Item("storage.shared-folder", 2, "user", "sn-adapter", "sn-adapter probeSharedFolder", null, "sn-adapter src/official/storage.ts", null)));

  /** The .note format and the versions the reader accepts (notefile.format-versions). */
  public static final class NotefileFormatVersions {
    public static final String SIGNATURE_PREFIX = "SN_FILE_VER_";
    public static final List<Integer> KNOWN_VERSIONS = Collections.unmodifiableList(Arrays.asList(20200001, 20200005, 20200006, 20200007, 20200008, 20210009, 20210010, 20220011, 20220013, 20230014, 20230015, 20260016));
    public static final int FIRST_GREYSCALE_VERSION = 20230015;
    public static final int RECOGNITION_BOX_DOTS_PER_INCH = 300;
    public static final String PICTURE_KIND = "bitmap";
    public static final String STROKE_DOCUMENT = "superNoteNote";
    public static final int ERASER_COLOUR = 255;
    public static final int LASSO_ROLE = -5;
    public static final int LASSO_PEN = 4;
    public static final String TEXT_BOX_KIND = "0000";
    public static final String HEADING_KIND = "0001";
    public static final List<String> SHAPE_KINDS = Collections.unmodifiableList(Arrays.asList("straightLine", "GEO_circle", "GEO_ellipse", "GEO_polygon", "fiveStarsSignal"));
    public static final String STAR_KIND = "fiveStarsSignal";
    public static final List<String> HEADING_STYLES = Collections.unmodifiableList(Arrays.asList("1000254", "1000000", "1157254", "1201000"));
    public static final List<String> MODELS = Collections.unmodifiableList(Arrays.asList("N5", "N6", "A5X", "A6X"));
    public static final List<String> LARGE_PAGE_MODELS = Collections.unmodifiableList(Arrays.asList("N5"));

    private NotefileFormatVersions() {}
  }

  /** A picture's own PNG in a saved .note file, read by Image Editing when ink lies over the picture (notefile.picture-png). */
  public static final class NotefilePicturePng {
    public static final int PAYLOAD_FIELD = 12;

    private NotefilePicturePng() {}
  }

  /** PluginHost's file rules: a plugin writes only in its private folder and the shared MyStyle folder; picture-search's module allows only the plugin's own folders; the built-in Sticker plugin keeps its library in its own private folder, and its Import lists sticker collections, ZIP files with the stickerCollectionExtension that hold .sticker files, from stickerCollectionFolder; a sticker path in one of the stickerImportFolders is moved to the plugin's own folder (pluginhost.file-sandbox). */
  public static final class PluginhostFileSandbox {
    public static final String SHARED_ROOT = "/storage/emulated/0";
    public static final String SHARED_FOLDER = "MyStyle";
    public static final String EXPORT_FOLDER = "EXPORT";
    public static final String HIDDEN_FOLDER = ".data/plugin";
    public static final List<String> PRIVATE_HOMES = Collections.unmodifiableList(Arrays.asList("/data/data/com.ratta.supernote.pluginhost/files/plugins", "/data/user/0/com.ratta.supernote.pluginhost/files/plugins"));
    public static final String STICKER_COLLECTION_EXTENSION = "snstk";
    public static final String STICKER_COLLECTION_FOLDER = "EXPORT";
    public static final List<String> STICKER_IMPORT_FOLDERS = Collections.unmodifiableList(Arrays.asList("Document", "EXPORT", "MyStyle", "Note", "SCREENSHOT", "INBOX"));

    private PluginhostFileSandbox() {}
  }

  /** Account Sync's sign-in drop folder in .data/plugin/ (storage.sign-in-drop-folder). */
  public static final class StorageSignInDropFolder {
    public static final String FOLDER = "/storage/emulated/0/.data/plugin/inktools-account-sync";

    private StorageSignInDropFolder() {}
  }

  /** The Ink Tools shared folder in .data/plugin/, where every Ink Tools plugin reads and writes the values the tools share (storage.shared-folder). */
  public static final class StorageSharedFolder {
    public static final String FOLDER = "/storage/emulated/0/.data/plugin/inktools-shared";
    public static final String LANGUAGES_FILE = "my-languages.json";
    public static final String FOREGROUND_FILE = "foreground.json";
    public static final List<String> PERMISSIONS = Collections.unmodifiableList(Arrays.asList("plugin.permission.FILE:READ", "plugin.permission.FILE:WRITE"));

    private StorageSharedFolder() {}
  }

  private Registry() {}
}
