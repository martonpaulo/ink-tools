// Written by scripts/registry.py from registry/edit-requests.json (#894); never edit it by hand.
package com.relay.localsend;

/** Each example's request file as inkctl writes it: its name, bytes and whether the native reader refuses it. */
final class EditExamples {
  static final String[] NAMES = {
    "64 operations fit one request",
    "65 operations are one too many",
    "a delete of 64 elements fits one operation",
    "a delete of 65 elements is one too many",
    "an insert of 64 strokes fits one operation",
    "an insert of 65 strokes is one too many",
    "a text box of 500 characters fits",
    "a text box of 501 characters is one too many",
    "a new text of 501 characters for a text box is one too many",
    "a text box of 250 emoji is 500 UTF-16 units and fits",
    "a text box of 251 emoji is 502 UTF-16 units, two too many",
    "a keyword of 100 characters fits",
    "a keyword of 101 characters is one too many",
    "22 text boxes of 500 ASCII characters fit the request file",
    "22 text boxes of 500 accented characters are over the request file's bytes",
  };

  static final int[] BYTES = {
    1453,
    1473,
    467,
    471,
    5920,
    6009,
    834,
    835,
    813,
    3334,
    3346,
    321,
    322,
    13644,
    68644,
  };

  static final boolean[] REFUSED = {
    false,
    false,
    false,
    false,
    false,
    false,
    false,
    false,
    false,
    false,
    false,
    false,
    false,
    false,
    true,
  };

  private EditExamples() {}
}
