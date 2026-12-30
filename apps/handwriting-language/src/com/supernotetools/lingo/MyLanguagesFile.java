package com.supernotetools.lingo;

import com.inktools.languages.MyLanguages;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.List;

/**
 * The My languages file (#727): the one ordered list of languages every Ink Tools tool follows, in
 * the shared folder the registry's `storage.shared-folder` names. Its text is sn-adapter's
 * `MyLanguages`, the Java twin of ink-core's reader. Pure Java over java.io, so a JVM test runs it
 * in a temporary folder.
 */
final class MyLanguagesFile {
  private final File file;

  MyLanguagesFile(File folder) {
    file = new File(folder, Registry.StorageSharedFolder.LANGUAGES_FILE);
  }

  /** The shared folder; the renders swap in a folder of their own, so they never read the host's disk. */
  static File sharedFolder = new File(Registry.StorageSharedFolder.FOLDER);

  /** The file every tool shares; reading it needs All-files access. */
  static MyLanguagesFile shared() {
    return new MyLanguagesFile(sharedFolder);
  }

  String path() {
    return file.getPath();
  }

  /** The list, or null when no tool has written it yet; throws when it cannot be read or is broken. */
  List<String> read() throws IOException {
    if (!file.exists()) {
      return null;
    }
    String text;
    try {
      text = new String(Files.readAllBytes(file.toPath()), StandardCharsets.UTF_8);
    } catch (IOException readError) {
      throw new IOException("read " + path() + ": " + readError.getMessage(), readError);
    }
    try {
      return MyLanguages.parse(text);
    } catch (IllegalArgumentException broken) {
      throw new IOException(path() + ": " + broken.getMessage(), broken);
    }
  }

  /**
   * Writes the list and answers it as stored. The text goes to a temporary file first, then
   * replaces the file in one rename, so a failed write never leaves half a list for another tool.
   */
  List<String> write(List<String> languages) throws IOException {
    String text;
    try {
      text = MyLanguages.serialize(languages);
    } catch (IllegalArgumentException refused) {
      throw new IOException(refused.getMessage(), refused);
    }
    File folder = file.getParentFile();
    if (!folder.isDirectory() && !folder.mkdirs()) {
      throw new IOException("write " + path() + ": cannot create " + folder.getPath());
    }
    File temporary = new File(folder, file.getName() + ".tmp");
    try (OutputStream out = new FileOutputStream(temporary)) {
      out.write(text.getBytes(StandardCharsets.UTF_8));
      out.flush();
    } catch (IOException writeError) {
      temporary.delete();
      throw new IOException("write " + path() + ": " + writeError.getMessage(), writeError);
    }
    if (!temporary.renameTo(file)) {
      temporary.delete();
      throw new IOException("write " + path() + ": cannot replace it");
    }
    return MyLanguages.normalize(languages);
  }
}
