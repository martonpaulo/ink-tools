package com.supernotetools.lingo;

import java.util.Arrays;
import java.util.Collections;
import java.util.List;

/** Plain JVM test, no framework: run by `node scripts/build.cjs --test`. */
public final class LanguageCycleTest {
  public static void main(String[] args) {
    List<String> cycle = LanguageCycle.DEFAULT;
    check(LanguageCycle.next(cycle, "pt_BR").equals("en_US"), "pt_BR goes to en_US");
    check(LanguageCycle.next(cycle, "en_US").equals("es_ES"), "en_US goes to es_ES");
    check(LanguageCycle.next(cycle, "es_ES").equals("pt_BR"), "the last goes back to the first");
    check(LanguageCycle.next(cycle, "ja_JP").equals("pt_BR"), "a language outside the cycle goes to the first");
    check(LanguageCycle.next(cycle, null).equals("pt_BR"), "an unknown language goes to the first");
    check(LanguageCycle.next(Collections.singletonList("es_ES"), "es_ES").equals("es_ES"), "a cycle of one stays");
    try {
      LanguageCycle.next(Collections.<String>emptyList(), "pt_BR");
      throw new AssertionError("an empty cycle must be refused");
    } catch (IllegalArgumentException expected) {
      // refused
    }

    check(
        LanguageCycle.order(Arrays.asList("zh_TW", "es_ES", "ja_JP", "pt_BR"))
            .equals(Arrays.asList("pt_BR", "es_ES", "ja_JP", "zh_TW")),
        "the default codes first, in their order, then the others alphabetically");
    check(
        LanguageCycle.order(Arrays.asList("zh_TW", "es_ES", "ja_JP", "pt_BR"), Arrays.asList("ja-JP", "de-DE", "es-ES"))
            .equals(Arrays.asList("ja_JP", "es_ES", "pt_BR", "zh_TW")),
        "My languages first, in their order, skipping one with no pack; then the default order (#727)");
    check(LanguageCycle.tag("pt_BR").equals("pt-BR") && LanguageCycle.code("pt-BR").equals("pt_BR"), "a code and its tag");
    check(LanguageCycle.tagName("pt-BR").equals("Portuguese (Brazil)"), "a listed language by its English name");
    check(LanguageCycle.tagName("yue").equals("yue"), "a tag with no region shows as it is");


    check(LanguageCycle.isCode("pt_BR"), "pt_BR is a code");
    for (String name : new String[] {"math", "mul", "pt-BR", "PT_BR", "../x", "", null}) {
      check(!LanguageCycle.isCode(name), name + " is not a code");
    }
    check(LanguageCycle.name("pt_BR").equals("Portuguese (Brazil)"), "the English name");
    System.out.println("LanguageCycleTest ok");
  }

  static void check(boolean condition, String what) {
    if (!condition) {
      throw new AssertionError(what);
    }
  }
}
