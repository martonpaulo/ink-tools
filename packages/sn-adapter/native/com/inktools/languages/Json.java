package com.inktools.languages;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * The JSON the language files use (#727): the My languages file and the shared case table. Plain
 * Java, since the JVM tests and Handwriting Language's build have no Android jar for `org.json`.
 * An object is a {@code Map}, an array a {@code List}, a number a {@code Double}; text that is not
 * one JSON value throws {@link IllegalArgumentException}.
 */
public final class Json {
  /** The hex digits of a {@code \\u} escape. */
  private static final int HEX_DIGITS = 4;

  private final String text;
  private int at;

  private Json(String text) {
    this.text = text;
  }

  /** The one value the text holds. */
  public static Object parse(String text) {
    Json json = new Json(text);
    Object value = json.value();
    json.space();
    if (json.at != text.length()) {
      throw json.failure("the end");
    }
    return value;
  }

  /** The text as a JSON string, with the escapes {@code JSON.stringify} writes. */
  public static String quote(String value) {
    StringBuilder out = new StringBuilder("\"");
    for (int i = 0; i < value.length(); i++) {
      char ch = value.charAt(i);
      switch (ch) {
        case '"': out.append("\\\""); break;
        case '\\': out.append("\\\\"); break;
        case '\b': out.append("\\b"); break;
        case '\f': out.append("\\f"); break;
        case '\n': out.append("\\n"); break;
        case '\r': out.append("\\r"); break;
        case '\t': out.append("\\t"); break;
        default:
          if (ch < 0x20) {
            out.append(String.format("\\u%04x", (int) ch));
          } else {
            out.append(ch);
          }
      }
    }
    return out.append('"').toString();
  }

  private IllegalArgumentException failure(String expected) {
    return new IllegalArgumentException("not JSON: " + expected + " expected at " + at);
  }

  private void space() {
    while (at < text.length() && " \t\n\r".indexOf(text.charAt(at)) >= 0) {
      at++;
    }
  }

  private char peek() {
    space();
    if (at >= text.length()) {
      throw failure("a value");
    }
    return text.charAt(at);
  }

  private void expect(char ch) {
    if (peek() != ch) {
      throw failure("«" + ch + "»");
    }
    at++;
  }

  private Object value() {
    char ch = peek();
    if (ch == '{') {
      Map<String, Object> map = new LinkedHashMap<>();
      at++;
      if (peek() == '}') {
        at++;
        return map;
      }
      while (true) {
        if (peek() != '"') {
          throw failure("a key");
        }
        String key = string();
        expect(':');
        map.put(key, value());
        if (peek() == ',') {
          at++;
          continue;
        }
        expect('}');
        return map;
      }
    }
    if (ch == '[') {
      List<Object> list = new ArrayList<>();
      at++;
      if (peek() == ']') {
        at++;
        return list;
      }
      while (true) {
        list.add(value());
        if (peek() == ',') {
          at++;
          continue;
        }
        expect(']');
        return list;
      }
    }
    if (ch == '"') {
      return string();
    }
    for (String word : new String[] {"null", "true", "false"}) {
      if (text.startsWith(word, at)) {
        at += word.length();
        return "null".equals(word) ? null : Boolean.valueOf(word);
      }
    }
    return number();
  }

  private Double number() {
    int start = at;
    while (at < text.length() && "+-0123456789.eE".indexOf(text.charAt(at)) >= 0) {
      at++;
    }
    String digits = text.substring(start, at);
    if (!digits.matches("-?(0|[1-9][0-9]*)(\\.[0-9]+)?([eE][+-]?[0-9]+)?")) {
      at = start;
      throw failure("a value");
    }
    return Double.valueOf(digits);
  }

  private String string() {
    expect('"');
    StringBuilder out = new StringBuilder();
    while (true) {
      if (at >= text.length()) {
        throw failure("«\"»");
      }
      char ch = text.charAt(at++);
      if (ch == '"') {
        return out.toString();
      }
      if (ch < 0x20) {
        at--;
        throw failure("an escaped control character");
      }
      if (ch != '\\') {
        out.append(ch);
        continue;
      }
      if (at >= text.length()) {
        throw failure("an escape");
      }
      char escaped = text.charAt(at++);
      switch (escaped) {
        case '"': case '\\': case '/': out.append(escaped); break;
        case 'b': out.append('\b'); break;
        case 'f': out.append('\f'); break;
        case 'n': out.append('\n'); break;
        case 'r': out.append('\r'); break;
        case 't': out.append('\t'); break;
        case 'u':
          if (at + HEX_DIGITS > text.length() || !text.substring(at, at + HEX_DIGITS).matches("[0-9a-fA-F]+")) {
            throw failure("four hex digits");
          }
          out.append((char) Integer.parseInt(text.substring(at, at + HEX_DIGITS), 16));
          at += HEX_DIGITS;
          break;
        default:
          at--;
          throw failure("an escape");
      }
    }
  }
}
