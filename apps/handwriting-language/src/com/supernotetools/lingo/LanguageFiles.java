package com.supernotetools.lingo;

import java.io.IOException;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Collections;
import java.util.List;
import java.util.Map;

/**
 * The device's handwriting language on disk: one empty file named with the code in
 * `<root>/default/`, the installed packs as folders in `<root>/resources/`
 * (docs/research/2026-11-handwriting-language.md § 1 and § 7). Pure Java behind {@link Disk}.
 */
final class LanguageFiles {
  /** The few file operations the switch needs, so tests run over a fake disk. */
  interface Disk {
    /**
     * Whether the app may read the language folder. Without it Android lists the folder as empty
     * instead of refusing, which would read as English (#258).
     */
    boolean granted() throws IOException;

    /** The names in a folder; throws when it cannot be read. */
    List<String> list(String folder) throws IOException;

    boolean isFolder(String path) throws IOException;

    /** Creates an empty file, or keeps one that exists; throws when it cannot. */
    void createEmpty(String path) throws IOException;

    /** Deletes a file; throws when it cannot. */
    void delete(String path) throws IOException;
  }

  /** One switch: the language before (null when unknown) and after. */
  static final class Switch {
    final String from;
    final String to;

    Switch(String from, String to) {
      this.from = from;
      this.to = to;
    }
  }

  /** The level-2 implementation's name, as the registry item's {@code active} gives it (#294). */
  static final String ANDROID_FILES = "handwriting-language AndroidFiles.java";

  /**
   * The language folder's port (#294, docs/architecture.md › Layer rules): the implementation the
   * registry item names as active, with every operation checking the item's kill switch first
   * (#293). A missing implementation throws: no other one is taken in its place.
   */
  static Disk port(Registry.Item item, Map<String, Disk> implementations) {
    Disk chosen = implementations.get(item.active);
    if (chosen == null) {
      throw new IllegalStateException("no implementation of " + item.id + " for its active " + item.active);
    }
    return new Switched(item, chosen);
  }

  /** A {@link Disk} that refuses every operation, before it runs, while the item's kill switch is off. */
  private static final class Switched implements Disk {
    private final Registry.Item item;
    private final Disk disk;

    Switched(Registry.Item item, Disk disk) {
      this.item = item;
      this.disk = disk;
    }

    private void requireOn(String method) throws FileFailure {
      if (item.off != null) {
        throw new FileFailure(FileFailure.Kind.TURNED_OFF, item.id + " is turned off " + item.off + "; " + method + " did not run");
      }
    }

    /** A module turned off says so before the access does: granting access would not help (#293). */
    @Override
    public boolean granted() throws IOException {
      requireOn("granted");
      return disk.granted();
    }

    @Override
    public List<String> list(String folder) throws IOException {
      requireOn("list");
      return disk.list(folder);
    }

    @Override
    public boolean isFolder(String path) throws IOException {
      requireOn("isFolder");
      return disk.isFolder(path);
    }

    @Override
    public void createEmpty(String path) throws IOException {
      requireOn("createEmpty");
      disk.createEmpty(path);
    }

    @Override
    public void delete(String path) throws IOException {
      requireOn("delete");
      disk.delete(path);
    }
  }

  private final Disk disk;
  private final String defaults;
  private final String resources;
  /** My languages' tags, which come first in the cycle (#727); empty with no list. */
  private final List<String> listed;

  LanguageFiles(Disk disk, String root) {
    this(disk, root, Collections.<String>emptyList());
  }

  LanguageFiles(Disk disk, String root, List<String> listed) {
    this.disk = disk;
    this.listed = listed;
    this.defaults = root + "/" + Registry.HandwritingLanguageFile.CURRENT;
    this.resources = root + "/" + Registry.HandwritingLanguageFile.PACKS;
  }

  /** The installed language packs, in cycle order. */
  List<String> installed() throws IOException {
    requireGranted();
    List<String> codes = new ArrayList<>();
    for (String name : disk.list(resources)) {
      if (LanguageCycle.isCode(name) && disk.isFolder(resources + "/" + name)) {
        codes.add(name);
      }
    }
    return LanguageCycle.order(codes, listed);
  }

  /** The active language; the registry's empty-folder language for an empty folder; null with several files. */
  String current() throws IOException {
    List<String> codes = codeFiles();
    if (codes.isEmpty()) {
      return Registry.HandwritingLanguageFile.EMPTY_FOLDER_LANGUAGE;
    }
    return codes.size() == 1 ? codes.get(0) : null;
  }

  /**
   * Sets `code`: creates its file first, then deletes every other code file, so the folder is
   * never empty (an empty folder reads as English). Refuses a code whose pack is not installed.
   * Leaves a file whose name is not a code: it is not ours.
   */
  void set(String code) throws IOException {
    if (!LanguageCycle.isCode(code)) {
      throw new FileFailure(FileFailure.Kind.OTHER, "not a language code: " + code);
    }
    if (!installed().contains(code)) {
      throw new FileFailure(FileFailure.Kind.NOT_INSTALLED, "not installed: " + code);
    }
    disk.createEmpty(defaults + "/" + code);
    for (String other : codeFiles()) {
      if (!other.equals(code)) {
        disk.delete(defaults + "/" + other);
      }
    }
  }

  /** Moves to the next language of the chosen cycle, among the installed ones. */
  Switch cycle(Collection<String> chosen) throws IOException {
    List<String> cycle = new ArrayList<>(installed());
    cycle.retainAll(chosen);
    if (cycle.isEmpty()) {
      throw new FileFailure(FileFailure.Kind.NOTHING_TO_CYCLE, "no language of the cycle is installed");
    }
    String from = current();
    String to = LanguageCycle.next(cycle, from);
    set(to);
    return new Switch(from, to);
  }

  /** A read without access lists nothing; raise it, never a default language or an empty list (#258). */
  private void requireGranted() throws IOException {
    if (!disk.granted()) {
      throw new FileFailure(FileFailure.Kind.FILES_OFF, "all-files access is off");
    }
  }

  private List<String> codeFiles() throws IOException {
    requireGranted();
    List<String> codes = new ArrayList<>();
    for (String name : disk.list(defaults)) {
      if (LanguageCycle.isCode(name)) {
        codes.add(name);
      }
    }
    return codes;
  }
}
