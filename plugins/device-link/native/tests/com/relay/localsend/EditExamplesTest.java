package com.relay.localsend;

import java.io.File;
import java.io.IOException;
import java.nio.file.Files;

/**
 * The native reader runs every example of registry/edit-requests.json (#894): the request file inkctl
 * writes for it is read whole, or refused when the file says the native side refuses it. Plain JVM
 * test, no framework: run by `npm run test:native`.
 */
public final class EditExamplesTest {
  public static void main(String[] args) throws Exception {
    check(TextFiles.MAX_BYTES == EditLimits.REQUEST_BYTES, "the reader's limit is the file's");
    check(
        EditExamples.NAMES.length == EditExamples.BYTES.length
            && EditExamples.NAMES.length == EditExamples.REFUSED.length,
        "one size and one verdict per example");
    File folder = Files.createTempDirectory("relay-edit-").toFile();
    File request = new File(folder, "action.json");
    try {
      for (int index = 0; index < EditExamples.NAMES.length; index++) {
        Files.write(request.toPath(), new byte[EditExamples.BYTES[index]]);
        boolean refused = false;
        try {
          TextFiles.read(request);
        } catch (IOException tooLarge) {
          refused = true;
        }
        check(
            refused == EditExamples.REFUSED[index],
            EditExamples.NAMES[index] + (EditExamples.REFUSED[index] ? ": refused" : ": read whole"));
      }
    } finally {
      request.delete();
      folder.delete();
    }
    System.out.println("EditExamplesTest: " + EditExamples.NAMES.length + " examples agree");
  }

  private static void check(boolean condition, String message) {
    if (!condition) {
      throw new AssertionError(message);
    }
  }
}
