package com.relay.localsend;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.Charset;

/** Relay's small settings file (#98): read whole, replaced in one rename. Pure Java. */
public final class TextFiles {
  /**
   * A settings file is small, and an edit request inkctl writes is at most `EditLimits.REQUEST_BYTES`
   * (registry/edit-requests.json, #894); a larger file is not ours and is refused.
   */
  public static final int MAX_BYTES = EditLimits.REQUEST_BYTES;

  private static final Charset UTF_8 = Charset.forName("UTF-8");

  private TextFiles() {}

  /** The file's text, or null when it does not exist. */
  public static String read(File file) throws IOException {
    if (!file.exists()) {
      return null;
    }
    if (file.length() > MAX_BYTES) {
      throw new IOException("file too large");
    }
    InputStream in = new FileInputStream(file);
    try {
      ByteArrayOutputStream out = new ByteArrayOutputStream();
      byte[] buffer = new byte[4096];
      int read;
      while ((read = in.read(buffer)) > 0) {
        out.write(buffer, 0, read);
      }
      return new String(out.toByteArray(), UTF_8);
    } finally {
      in.close();
    }
  }

  /**
   * The files straight in `folder`, never its subfolders, for the Storage group's sizes (#645); null
   * when the folder does not exist or cannot be listed.
   */
  public static File[] files(File folder) {
    File[] entries = folder.isDirectory() ? folder.listFiles() : null;
    if (entries == null) {
      return null;
    }
    java.util.List<File> found = new java.util.ArrayList<>();
    for (File entry : entries) {
      if (entry.isFile()) {
        found.add(entry);
      }
    }
    return found.toArray(new File[0]);
  }

  /**
   * Deletes the file; false when it stays. PluginHost throws a `SecurityException` for a path
   * outside its whitelist, and a throw in a native thread leaves the JS promise unsettled, so the
   * view hangs (#164); this never throws.
   */
  public static boolean delete(File file) {
    try {
      return !file.exists() || file.delete();
    } catch (SecurityException refused) {
      return false;
    }
  }

  /** Writes beside the file, then renames over it, so a crash never leaves half a file. */
  public static void write(File file, String text) throws IOException {
    File folder = file.getAbsoluteFile().getParentFile();
    if (folder != null && !folder.isDirectory() && !folder.mkdirs()) {
      throw new IOException("cannot make the folder");
    }
    File part = new File(folder, file.getName() + ".part");
    FileOutputStream out = new FileOutputStream(part);
    try {
      out.write(text.getBytes(UTF_8));
      out.getFD().sync();
    } finally {
      out.close();
    }
    if (!part.renameTo(file)) {
      delete(part);
      throw new IOException("cannot replace the file");
    }
  }

  /**
   * Moves a received file to `target`, which must not exist (#504): renamed when both share a
   * volume, else copied beside the target, synced, renamed into place, and the source deleted.
   * False when the target exists or the move fails; a failed move leaves no part file and never
   * throws, for the reason `delete` gives.
   */
  public static boolean move(File source, File target) {
    try {
      if (target.exists() || !source.isFile()) {
        return false;
      }
      File folder = target.getAbsoluteFile().getParentFile();
      if (folder != null && !folder.isDirectory() && !folder.mkdirs()) {
        return false;
      }
      if (source.renameTo(target)) {
        return true;
      }
      File part = new File(folder, target.getName() + ".part");
      try {
        copy(source, part);
      } catch (IOException failed) {
        delete(part);
        return false;
      }
      if (target.exists() || !part.renameTo(target)) {
        delete(part);
        return false;
      }
      delete(source);
      return true;
    } catch (SecurityException refused) {
      return false;
    }
  }

  /**
   * Writes `data` into the copy being staged beside a note (#994): at offset 0 the file starts anew, at
   * any other offset it must be exactly that long, so a part is never written twice or after a gap.
   * False when the offset is not where the file ends; the copy is then left as it is.
   */
  public static boolean writePart(File file, byte[] data, long offset) throws IOException {
    File folder = file.getAbsoluteFile().getParentFile();
    if (folder != null && !folder.isDirectory() && !folder.mkdirs()) {
      throw new IOException("cannot make the folder");
    }
    if (offset != 0 && (!file.isFile() || file.length() != offset)) {
      return false;
    }
    FileOutputStream out = new FileOutputStream(file, offset != 0);
    try {
      out.write(data);
      out.getFD().sync();
    } finally {
      out.close();
    }
    return true;
  }

  /**
   * Puts the staged `source` in the place of the note `target` in one rename (#994), so a stop leaves the
   * old note or the new one. False when the source is missing or the rename failed; never throws.
   */
  public static boolean replace(File source, File target) {
    try {
      return source.isFile() && source.renameTo(target);
    } catch (SecurityException refused) {
      return false;
    }
  }

  private static void copy(File source, File target) throws IOException {
    InputStream in = new FileInputStream(source);
    try {
      FileOutputStream out = new FileOutputStream(target);
      try {
        byte[] buffer = new byte[MAX_BYTES];
        int read;
        while ((read = in.read(buffer)) > 0) {
          out.write(buffer, 0, read);
        }
        out.getFD().sync();
      } finally {
        out.close();
      }
    } finally {
      in.close();
    }
  }
}
