package com.supernotetools.lingo;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;

/**
 * My Languages says what the plugins' section says (#727): each word in `Copy` equals ui-kit's in
 * packages/ui-kit/src/MyLanguages.tsx, and Remove its `REMOVE_LABEL`. Argument: the app folder.
 */
public final class MyLanguagesCopyTest {
  public static void main(String[] args) throws IOException {
    Path kit = Paths.get(args[0]).resolve("../../packages/ui-kit/src").normalize();
    String section = new String(Files.readAllBytes(kit.resolve("MyLanguages.tsx")), StandardCharsets.UTF_8);
    String controls = new String(Files.readAllBytes(kit.resolve("controlsCopy.ts")), StandardCharsets.UTF_8);
    String[][] words = {
        {"MY_LANGUAGES_TEXT", Copy.MY_LANGUAGES},
        {"ADD_LANGUAGE_TEXT", Copy.ADD_LANGUAGE},
        {"MOVE_UP_TEXT", Copy.MOVE_UP},
        {"MY_LANGUAGES_NOTE", Copy.MY_LANGUAGES_NOTE},
        {"NO_LANGUAGES_NOTE", Copy.NO_LANGUAGES_NOTE},
        {"NOT_READ_TEXT", Copy.MY_LANGUAGES_NOT_READ},
        {"NOT_SAVED_TEXT", Copy.MY_LANGUAGES_NOT_SAVED},
        {"NOT_READ_REASON", Copy.MY_LANGUAGES_NOT_READ_REASON},
        {"NOT_SAVED_REASON", Copy.MY_LANGUAGES_NOT_SAVED_REASON},
        {"NEEDS_FILES_TEXT", Copy.MY_LANGUAGES_NEEDS_FILES},
        {"NEEDS_FILES_REASON", Copy.MY_LANGUAGES_NEEDS_FILES_REASON},
        {"ALLOW_TEXT", Copy.ALLOW},
    };
    for (String[] word : words) {
      String line = "export const " + word[0] + " = '" + word[1] + "';";
      LanguageCycleTest.check(section.contains(line), "ui-kit says " + line);
    }
    LanguageCycleTest.check(controls.contains("export const REMOVE_LABEL = '" + Copy.REMOVE + "';"), "ui-kit's Remove");
    LanguageCycleTest.check(Copy.spoken(Copy.MOVE_UP, "English").equals("Move Up English"), "a spoken row action");
    System.out.println("MyLanguagesCopyTest ok");
  }
}
