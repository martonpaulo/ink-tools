package com.martonpaulo.inktools.bridge;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Paths;

/** Plain JVM test, no framework: run by `node scripts/build.cjs --test` (#430). */
public final class MarkTest {
  /** The owner of the signal words, the golden file of their twins row in dry-check.json. */
  private static final String INKCTL = "../../cli/inkctl/src/inkctl";

  public static void main(String[] args) throws IOException {
    String inkctl = new String(Files.readAllBytes(Paths.get(INKCTL)), StandardCharsets.UTF_8);
    check(inkctl.contains("ACTIVITY_START = \"" + Mark.START + "\""), "inkctl's start word is the mark's");
    check(inkctl.contains("ACTIVITY_END = \"" + Mark.END + "\""), "inkctl's end word is the mark's");
    check(inkctl.contains("ACTIVITY_OP = \"activity\""), "inkctl's op is the one Command parses");

    long t = 1_000_000;
    Mark none = Mark.NONE;
    check(none.state(false, false, t) == Mark.State.OFF, "nothing on: Off");
    check(none.state(true, false, t) == Mark.State.READY, "debugging on, no computer: Ready");
    check(none.state(true, true, t) == Mark.State.CONNECTED, "a computer connected, no command: Connected");
    check(none.nextChange(t) == -1, "no timer without a command");

    Mark started = none.signal(Mark.START, t);
    check(started.state(true, true, t + 60_000) == Mark.State.ACTIVE, "a running command is Active");
    check(started.nextChange(t) == t + Mark.STALE_START_MS, "a running command's timer is its stale time");
    check(started.state(true, true, t + Mark.STALE_START_MS) == Mark.State.CONNECTED,
        "a start with no end falls back once stale");

    Mark ended = started.signal(Mark.END, t + 2_000);
    check(ended.running == 0, "an end closes its start");
    check(ended.state(true, true, t + 2_000 + Mark.ACTIVE_HOLD_MS - 1) == Mark.State.ACTIVE, "Active holds after the end");
    check(ended.state(true, true, t + 2_000 + Mark.ACTIVE_HOLD_MS) == Mark.State.CONNECTED, "then falls to Connected");
    check(ended.nextChange(t + 2_000) == t + 2_000 + Mark.ACTIVE_HOLD_MS, "the one timer fires at the hold's end");
    check(ended.nextChange(t + 2_000 + Mark.ACTIVE_HOLD_MS) == -1, "no timer once fallen");

    Mark two = none.signal(Mark.START, t).signal(Mark.START, t + 1).signal(Mark.END, t + 2);
    check(two.running == 1 && two.state(false, true, t + 60_000) == Mark.State.ACTIVE, "one of two commands still runs");

    check(none.signal(Mark.END, t).running == 0, "an end with no start never goes below 0");
    Mark restarted = started.signal(Mark.START, t + Mark.STALE_START_MS);
    check(restarted.running == 1, "a stale start is dropped when the next one comes");

    try {
      none.signal("pause", t);
      check(false, "an unknown signal is refused");
    } catch (IllegalArgumentException expected) {
      // refused, as it should be
    }

    for (Mark.State state : Mark.State.values()) {
      String label = Mark.label(state);
      check(state == Mark.State.OFF ? label == null : label != null && !label.isEmpty(),
          "every shown state has an accessible label: " + state);
    }

    Command activity = Command.parse("activity", null, null, null, null, false, Mark.START);
    check(activity.op == Command.Op.ACTIVITY && Mark.START.equals(activity.state), "activity keeps its signal");
    check(Command.parse("activity", null, null, null, null, false, Mark.END).state.equals(Mark.END), "activity end parses");
    for (String state : new String[] {null, "", "begin"}) {
      try {
        Command.parse("activity", null, null, null, null, false, state);
        check(false, "activity refuses the state " + state);
      } catch (IllegalArgumentException expected) {
        check(expected.getMessage().contains("--es state"), "the refusal names the extra: " + expected.getMessage());
      }
    }
    System.out.println("MarkTest: ok");
  }

  private static void check(boolean condition, String what) {
    if (!condition) {
      throw new AssertionError(what);
    }
  }
}
