package com.inktools.languages;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Paths;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;

/**
 * The Java reader over the one case table every language-registry reader runs (#500),
 * {@code registry/languages/cases.json}; run by the packages gate from {@code packages/sn-adapter},
 * {@code npm run test:native} in packages/ (#254).
 */
public final class LanguagesTest {
  private static final String CASES = "../../registry/languages/cases.json";

  private static int checked;

  private static void check(Object got, Object want, String what) {
    if (!Objects.equals(got, want)) {
      throw new AssertionError(what + ": got " + got + ", want " + want);
    }
    checked++;
  }

  @SuppressWarnings("unchecked")
  private static List<Map<String, Object>> rows(Map<String, Object> cases, String name) {
    return (List<Map<String, Object>>) cases.get(name);
  }

  private static String refusal(String text) {
    try {
      MyLanguages.parse(text);
      return null;
    } catch (IllegalArgumentException refused) {
      return refused.getMessage();
    }
  }

  @SuppressWarnings("unchecked")
  public static void main(String[] args) throws IOException {
    // Another build (Handwriting Language's) runs it from its own folder and names the table.
    String path = args.length > 0 ? args[0] : CASES;
    String text = new String(Files.readAllBytes(Paths.get(path)), StandardCharsets.UTF_8);
    Map<String, Object> cases = (Map<String, Object>) Json.parse(text);
    for (Map<String, Object> row : rows(cases, "fold")) {
      String language = (String) row.get("language");
      check(Languages.foldToGrid((String) row.get("text"), language), row.get("grid"), "fold " + row.get("text"));
    }
    for (Map<String, Object> row : rows(cases, "accents")) {
      check(Languages.withoutAccents((String) row.get("text")), row.get("plain"), "accents " + row.get("text"));
    }
    for (Map<String, Object> row : rows(cases, "codes")) {
      String language = (String) row.get("language");
      check(Languages.languageTag(language), row.get("tag"), "tag " + language);
      check(Languages.tabletLocale(language), row.get("tablet"), "tablet " + language);
      check(Languages.wikipediaCode(language), row.get("wikipedia"), "wikipedia " + language);
      check(Languages.apertiumCode(language), row.get("apertium"), "apertium " + language);
      check(Languages.languageLabel(language), row.get("label"), "label " + language);
    }
    for (Map<String, Object> row : rows(cases, "pairs")) {
      check(Languages.pairId((String) row.get("from"), (String) row.get("to")), row.get("id"), "pair " + row.get("id"));
    }
    // The My languages file and resolveLanguages(), the twin of ink-core's (#727).
    for (Map<String, Object> row : rows(cases, "myLanguages")) {
      List<String> read;
      try {
        read = MyLanguages.parse((String) row.get("text"));
      } catch (IllegalArgumentException refused) {
        read = null;
      }
      check(read, row.get("languages"), "myLanguages " + row.get("text"));
    }
    for (Map<String, Object> row : rows(cases, "myLanguagesWritten")) {
      check(MyLanguages.serialize((List<String>) row.get("languages")), row.get("text"), "written " + row.get("languages"));
    }
    for (Map<String, Object> row : rows(cases, "resolve")) {
      Map<String, Object> got;
      try {
        MyLanguages.Resolved resolved = MyLanguages.resolve((String) row.get("feature"), (String) row.get("note"),
            (List<String>) row.get("myLanguages"), (String) row.get("system"), (List<String>) row.get("off"));
        got = new LinkedHashMap<>();
        got.put("language", resolved.language);
        got.put("source", resolved.source);
        got.put("languages", new ArrayList<>(resolved.languages));
        got.put("off", new ArrayList<>(resolved.off));
      } catch (IllegalArgumentException refused) {
        got = null;
      }
      check(got, row.get("result"), "resolve: " + row.get("why"));
    }
    // A refused file says what is wrong, in the TypeScript twin's words.
    check(refusal("[\"pt\"]"), "not a JSON object", "an array is no object");
    check(refusal("{\"languages\": \"pt\"}"), "no `languages` list", "a string is no list");
    check(refusal("{\"languages\": [1]}"), "1: not a language tag", "a number is no tag");
    check(refusal("{\"languages\": []} x"), "not JSON", "text after the value");
    check(Json.parse("[1.5, -2e3, true, \"\\u00e3\"]"), Arrays.asList(1.5, -2000.0, Boolean.TRUE, "\u00e3"), "JSON values");
    check(Json.quote("a\"b\\c\n"), "\"a\\\"b\\\\c\\n\"", "a quoted string");
    // A decomposed mark folds like the composed letter: «a» + U+0303 reads «a».
    check(Languages.withoutAccents("não"), "nao", "a decomposed mark");
    check(Languages.withoutAccents("æ"), "ae", "a lower-case letter keeps its case");
    check(Languages.withoutAccents("7-中"), "7-中", "a character with no entry and no mark");
    if (checked == 0) {
      throw new AssertionError("the case table has no rows");
    }
    System.out.println("LanguagesTest ok, " + checked + " checks");
  }
}
