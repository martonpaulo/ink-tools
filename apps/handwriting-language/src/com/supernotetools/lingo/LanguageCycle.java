package com.supernotetools.lingo;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collection;
import java.util.Collections;
import java.util.List;
import java.util.Locale;
import java.util.TreeSet;
import java.util.regex.Pattern;

/** The language cycle: which code comes next, and each code's name. Pure Java. */
final class LanguageCycle {
  /** The cycle a new install starts with, and the order every cycle keeps (#157). */
  static final List<String> DEFAULT = Collections.unmodifiableList(Arrays.asList("pt_BR", "en_US", "es_ES"));

  private static final Pattern CODE = Pattern.compile("[a-z]{2}_[A-Z]{2}");

  private LanguageCycle() {}

  /** True for a language code in the device's form, `pt_BR`. */
  static boolean isCode(String name) {
    return name != null && CODE.matcher(name).matches();
  }

  /** The codes in cycle order with no My languages file: {@link #order(Collection, List)} with no list. */
  static List<String> order(Collection<String> codes) {
    return order(codes, Collections.<String>emptyList());
  }

  /**
   * The codes in cycle order: those of My languages first, in the person's order (#727), then those
   * of DEFAULT in its order, then the others alphabetically. `listed` holds My languages' tags
   * (`pt-BR`); a listed language with no pack on the tablet is not in the cycle. Which codes are in
   * it stays the cycle page's choice.
   */
  static List<String> order(Collection<String> codes, List<String> listed) {
    List<String> ordered = new ArrayList<>();
    for (String tag : listed) {
      String code = code(tag);
      if (codes.contains(code) && !ordered.contains(code)) {
        ordered.add(code);
      }
    }
    for (String code : DEFAULT) {
      if (codes.contains(code) && !ordered.contains(code)) {
        ordered.add(code);
      }
    }
    for (String code : new TreeSet<>(codes)) {
      if (!ordered.contains(code)) {
        ordered.add(code);
      }
    }
    return ordered;
  }

  /** A tag of My languages in the device's form: `pt-BR` is `pt_BR`. */
  static String code(String tag) {
    return tag.replace('-', '_');
  }

  /** A device code as a tag of My languages: `pt_BR` is `pt-BR`. */
  static String tag(String code) {
    return code.replace('_', '-');
  }

  /** A language of My languages by its English name, as the app names every language; another tag shows as it is. */
  static String tagName(String tag) {
    String code = code(tag);
    return isCode(code) ? name(code) : tag;
  }

  /**
   * The code after `current`; the cycle's first when `current` is null (unknown) or outside the
   * cycle. Throws for an empty cycle: there is nothing to switch to.
   */
  static String next(List<String> cycle, String current) {
    if (cycle.isEmpty()) {
      throw new IllegalArgumentException("the cycle is empty");
    }
    int index = current == null ? -1 : cycle.indexOf(current);
    return cycle.get((index + 1) % cycle.size());
  }

  /** The language's English name, `Portuguese (Brazil)`. */
  static String name(String code) {
    return new Locale(code.substring(0, 2), code.substring(3)).getDisplayName(Locale.ENGLISH);
  }
}
