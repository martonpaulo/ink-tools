package com.inktools.languages;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.List;
import java.util.Map;

/**
 * The Java twin of ink-core's {@code src/myLanguages.ts} and {@code src/resolveLanguages.ts}
 * (#727): the My languages file's text, read and written, and resolveLanguages(). The three twins
 * (with {@code scripts/languages.py}) run the {@code myLanguages}, {@code myLanguagesWritten} and
 * {@code resolve} rows of {@code registry/languages/cases.json}. Pure: the tool reads and writes the
 * file at the registry's {@code storage.shared-folder} path itself.
 *
 * <p>A text or value that is refused throws {@link IllegalArgumentException} with what is wrong,
 * the same words as the TypeScript twin's message.
 */
public final class MyLanguages {
  private MyLanguages() {}

  /** The sources in the order they win. */
  public static final List<String> SOURCES =
      Collections.unmodifiableList(Arrays.asList("feature", "note", "myLanguages", "system"));

  /** The list in its stored form: each tag with its likely region, the first of two equal tags kept. */
  public static List<String> normalize(List<?> languages) {
    List<String> out = new ArrayList<>();
    for (Object language : languages) {
      if (!(language instanceof String)) {
        throw new IllegalArgumentException(jsonText(language) + ": not a language tag");
      }
      String tag = Languages.languageTag((String) language);
      if (!out.contains(tag)) {
        out.add(tag);
      }
    }
    return out;
  }

  /** The list a file's text holds. */
  public static List<String> parse(String text) {
    Object data;
    try {
      data = Json.parse(text);
    } catch (IllegalArgumentException notJson) {
      throw new IllegalArgumentException("not JSON");
    }
    if (!(data instanceof Map)) {
      throw new IllegalArgumentException("not a JSON object");
    }
    Object languages = ((Map<?, ?>) data).get("languages");
    if (!(languages instanceof List)) {
      throw new IllegalArgumentException("no `languages` list");
    }
    return normalize((List<?>) languages);
  }

  /** The file's text for a list, the same bytes the TypeScript twin writes. */
  public static String serialize(List<String> languages) {
    List<String> list = normalize(languages);
    if (list.isEmpty()) {
      return "{\n  \"languages\": []\n}\n";
    }
    StringBuilder out = new StringBuilder("{\n  \"languages\": [\n");
    for (int i = 0; i < list.size(); i++) {
      out.append("    ").append(Json.quote(list.get(i))).append(i + 1 < list.size() ? ",\n" : "\n");
    }
    return out.append("  ]\n}\n").toString();
  }

  /** A value as JSON.stringify shows it in a message: a number without a needless {@code .0}. */
  private static String jsonText(Object value) {
    if (value instanceof Double && ((Double) value) == Math.rint((Double) value) && !((Double) value).isInfinite()) {
      return String.valueOf(((Double) value).longValue());
    }
    return value instanceof Map || value instanceof List ? "a JSON " + (value instanceof Map ? "object" : "list")
        : String.valueOf(value);
  }

  /** What resolveLanguages() answers. */
  public static final class Resolved {
    /** The language the feature uses, a BCP 47 tag with its likely region, or null. */
    public final String language;
    /** The source it came from, one of {@link #SOURCES}, or null. */
    public final String source;
    /** {@code language} first, then the rest of My languages in the person's order. */
    public final List<String> languages;
    /** The sources the firmware probe turned off, in the order they win. */
    public final List<String> off;

    Resolved(String language, String source, List<String> languages, List<String> off) {
      this.language = language;
      this.source = source;
      this.languages = Collections.unmodifiableList(languages);
      this.off = Collections.unmodifiableList(off);
    }
  }

  /** A tag in its stored form; a language outside the registry is refused. */
  private static String known(String source, String value) {
    String tag = value.replaceFirst("_", "-");
    if (!Languages.isKnown(tag)) {
      throw new IllegalArgumentException(source + " " + value + ": not in the language registry");
    }
    return Languages.languageTag(tag);
  }

  /**
   * Which language a feature uses (#726): the feature's own choice, else the note's language, else
   * the first of My languages, else the tablet's system language ({@code pt-BR} or {@code pt_BR}).
   * Each value may be null; {@code myLanguages} is null when the file does not exist; {@code off}
   * names the sources the firmware probe turned off, whose values are not used.
   */
  public static Resolved resolve(String feature, String note, List<String> myLanguages, String system, List<String> off) {
    List<String> turnedOff = new ArrayList<>();
    for (String source : SOURCES) {
      if (off != null && off.contains(source)) {
        turnedOff.add(source);
      }
    }
    String language = null;
    String from = null;
    List<String> listed = new ArrayList<>();
    for (String source : SOURCES) {
      if (turnedOff.contains(source)) {
        continue;
      }
      List<String> values = new ArrayList<>();
      if ("myLanguages".equals(source)) {
        if (myLanguages != null) {
          values.addAll(myLanguages);
        }
      } else {
        String value = "feature".equals(source) ? feature : "note".equals(source) ? note : system;
        if (value != null && !value.isEmpty()) {
          values.add(value);
        }
      }
      List<String> tags = new ArrayList<>();
      for (String value : values) {
        tags.add(known(source, value));
      }
      if ("myLanguages".equals(source)) {
        listed = tags;
      }
      if (from == null && !tags.isEmpty()) {
        from = source;
        language = tags.get(0);
      }
    }
    List<String> languages = new ArrayList<>();
    if (language != null) {
      languages.add(language);
    }
    for (String tag : listed) {
      if (!languages.contains(tag)) {
        languages.add(tag);
      }
    }
    return new Resolved(language, from, languages, turnedOff);
  }
}
