package com.inktools.languages;

import java.text.Normalizer;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

/**
 * The plugins' Java reader of the language registry (#500), over {@link LanguageData}, which
 * {@code scripts/language_registry.py} generates from Unicode CLDR. It gives the same answers as
 * the TypeScript reader ({@code packages/ink-core/src/languages.ts}) and the Python reader
 * ({@code scripts/languages.py}): {@code registry/languages/cases.json} is the case table each runs.
 *
 * <p>Inside, a language is its BCP 47 tag ({@code pt-BR}); each outside form is made only here:
 * {@code pt_BR} on the tablet, {@code pt} for Wikipedia, {@code por} for Apertium, {@code PT} in a
 * label, {@code es-ES>pt-BR} for a pair.
 */
public final class Languages {
  private Languages() {}

  /** One language's row of the registry. */
  private static final class Entry {
    final String alpha3;
    final String region;
    final Set<String> letters;
    final Map<String, String> fold;

    Entry(String[] row, Map<String, String> fold) {
      alpha3 = row[1];
      region = row[3];
      Set<String> set = new HashSet<>();
      if (!row[4].isEmpty()) {
        Collections.addAll(set, row[4].split(" "));
      }
      letters = Collections.unmodifiableSet(set);
      this.fold = fold;
    }
  }

  private static final Map<String, String> LATIN_ASCII = pairs(LanguageData.LATIN_ASCII, 0);
  private static final Map<String, String> WIKIPEDIA = pairs(LanguageData.WIKIPEDIA, 0);
  private static final Map<String, Entry> LANGUAGES = entries();

  private static Map<String, String> pairs(String[] flat, int from) {
    Map<String, String> map = new HashMap<>();
    for (int i = from; i + 1 < flat.length; i += 2) {
      map.put(flat[i], flat[i + 1]);
    }
    return Collections.unmodifiableMap(map);
  }

  private static Map<String, Entry> entries() {
    Map<String, Map<String, String>> folds = new HashMap<>();
    for (String[] row : LanguageData.FOLDS) {
      folds.put(row[0], pairs(row, 1));
    }
    Map<String, Entry> map = new HashMap<>();
    for (String[] row : LanguageData.LANGUAGES) {
      Map<String, String> fold = folds.get(row[0]);
      map.put(row[0], new Entry(row, fold == null ? Collections.<String, String>emptyMap() : fold));
    }
    return Collections.unmodifiableMap(map);
  }

  private static String base(String language) {
    int dash = language.indexOf('-');
    return dash < 0 ? language : language.substring(0, dash);
  }

  private static Entry entry(String language) {
    Entry found = LANGUAGES.get(base(language));
    if (found == null) {
      throw new IllegalArgumentException(language + ": not in the language registry");
    }
    return found;
  }

  private static String upper(String text) {
    return text.toUpperCase(Locale.ROOT);
  }

  private static String stripMarks(String ch) {
    return Normalizer.normalize(ch, Normalizer.Form.NFD).replaceAll("\\p{M}+", "");
  }

  /** Each character of the text, by code point, after NFC. */
  private static List<String> characters(String text) {
    String nfc = Normalizer.normalize(text, Normalizer.Form.NFC);
    List<String> out = new ArrayList<>();
    for (int i = 0; i < nfc.length(); ) {
      int next = nfc.offsetByCodePoints(i, 1);
      out.add(nfc.substring(i, next));
      i = next;
    }
    return out;
  }

  /** The text with each Latin letter in ASCII and its case kept: «Limão» reads «Limao», «Æ» «AE». */
  public static String withoutAccents(String text) {
    StringBuilder out = new StringBuilder();
    for (String ch : characters(text)) {
      String up = upper(ch);
      if (up.codePointCount(0, up.length()) > 1) {
        // A letter whose upper case is two letters (ß → SS) folds as those letters, its case kept.
        StringBuilder letters = new StringBuilder();
        for (String u : characters(up)) {
          String replaced = LATIN_ASCII.get(u);
          letters.append(replaced != null ? replaced : stripMarks(u));
        }
        out.append(ch.equals(up) ? letters.toString() : letters.toString().toLowerCase(Locale.ROOT));
        continue;
      }
      String replaced = LATIN_ASCII.get(up);
      if (replaced == null) {
        out.append(stripMarks(ch));
      } else {
        out.append(ch.equals(up) ? replaced : replaced.toLowerCase(Locale.ROOT));
      }
    }
    return out.toString();
  }

  /**
   * The text in the language's grid letters, upper case, or null when a letter has no place in
   * the grid: a grid letter stays, any other goes through the language's own CLDR transform, then
   * Latin-ASCII, then loses its marks.
   */
  public static String foldToGrid(String text, String language) {
    Entry found = entry(language);
    StringBuilder out = new StringBuilder();
    for (String ch : characters(upper(Normalizer.normalize(text, Normalizer.Form.NFC)))) {
      if (found.letters.contains(ch)) {
        out.append(ch);
      } else if (found.fold.containsKey(ch)) {
        out.append(found.fold.get(ch));
      } else if (LATIN_ASCII.containsKey(ch)) {
        out.append(LATIN_ASCII.get(ch));
      } else {
        out.append(stripMarks(ch));
      }
    }
    String folded = out.toString();
    if (folded.isEmpty()) {
      return null;
    }
    for (String ch : characters(folded)) {
      if (!found.letters.contains(ch)) {
        return null;
      }
    }
    return folded;
  }

  /** True when the tag's language, its base code, is in the registry: {@code pt-BR}, {@code pt}. */
  public static boolean isKnown(String language) {
    return LANGUAGES.containsKey(base(language));
  }

  /** The BCP 47 tag with CLDR's likely region: {@code pt} → {@code pt-BR}; a tag with a region stays. */
  public static String languageTag(String language) {
    if (language.contains("-")) {
      return language;
    }
    String region = entry(language).region;
    return region == null ? language : language + "-" + region;
  }

  /** The tablet's form of a tag: {@code pt_BR}. */
  public static String tabletLocale(String language) {
    return languageTag(language).replace('-', '_');
  }

  /** The Wikipedia subdomain: the base code, unless the registry names another. */
  public static String wikipediaCode(String language) {
    String code = base(language);
    String exception = WIKIPEDIA.get(code);
    return exception == null ? code : exception;
  }

  /** Apertium's ISO 639-3 code: {@code por}. */
  public static String apertiumCode(String language) {
    return entry(language).alpha3;
  }

  /** The short label a button shows: {@code PT}. */
  public static String languageLabel(String language) {
    return upper(base(language));
  }

  /** A translation pair's id: {@code es-ES>pt-BR}. */
  public static String pairId(String source, String target) {
    return languageTag(source) + ">" + languageTag(target);
  }
}
