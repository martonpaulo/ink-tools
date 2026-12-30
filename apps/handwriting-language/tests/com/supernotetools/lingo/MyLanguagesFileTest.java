package com.supernotetools.lingo;

import java.io.File;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.Arrays;
import java.util.Collections;
import java.util.List;

/**
 * The My languages file in a temporary folder (#727): a missing file, a written list read back,
 * a broken file, a refused list and a folder that cannot be written. Plain JVM, no framework.
 */
public final class MyLanguagesFileTest {
  public static void main(String[] args) throws IOException {
    File root = Files.createTempDirectory("my-languages-test").toFile();
    try {
      File folder = new File(root, "shared");
      MyLanguagesFile file = new MyLanguagesFile(folder);
      LanguageCycleTest.check(file.read() == null, "a missing file reads as null, not as an empty list");

      List<String> stored = file.write(Arrays.asList("de", "pt-BR", "pt"));
      LanguageCycleTest.check(stored.equals(Arrays.asList("de-DE", "pt-BR")), "the stored list: tags with regions, none twice");
      LanguageCycleTest.check(file.read().equals(stored), "a written list reads back in the same order");
      String text = new String(Files.readAllBytes(new File(file.path()).toPath()), StandardCharsets.UTF_8);
      LanguageCycleTest.check(text.equals("{\n  \"languages\": [\n    \"de-DE\",\n    \"pt-BR\"\n  ]\n}\n"), "the bytes the other tools write");
      LanguageCycleTest.check(!new File(file.path() + ".tmp").exists(), "no temporary file is left");
      LanguageCycleTest.check(file.write(Collections.<String>emptyList()).isEmpty() && file.read().isEmpty(), "an empty list is valid");

      refused(() -> file.write(Arrays.asList("pt", "xx")), "a language outside the registry");
      LanguageCycleTest.check(file.read().isEmpty(), "a refused list writes nothing");

      Files.write(new File(file.path()).toPath(), "not json".getBytes(StandardCharsets.UTF_8));
      String message = refused(file::read, "a broken file");
      LanguageCycleTest.check(message.equals(file.path() + ": not JSON"), "the failure names the file: " + message);

      File blocked = new File(root, "blocked");
      Files.write(blocked.toPath(), new byte[0]);
      refused(() -> new MyLanguagesFile(new File(blocked, "shared")).write(Arrays.asList("pt")), "a folder that cannot be made");
    } finally {
      for (File file : new File(root, "shared").listFiles()) {
        file.delete();
      }
      new File(root, "shared").delete();
      new File(root, "blocked").delete();
      root.delete();
    }
    System.out.println("MyLanguagesFileTest ok");
  }

  interface Step {
    Object run() throws IOException;
  }

  private static String refused(Step step, String what) {
    try {
      step.run();
    } catch (IOException expected) {
      return expected.getMessage();
    }
    throw new AssertionError(what + " must be refused");
  }
}
