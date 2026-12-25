package com.martonpaulo.inktools.bridge;

/**
 * The state of the mark that shows whether a computer has the tablet (#430), from events only: inkctl's
 * start and end signal of each command, and the system's own connection and debugging-setting changes.
 * No Android import and no clock of its own: the caller passes the time, so the JVM test drives it.
 * A value object: each signal returns a new mark, so the receiver can swap one reference.
 *
 * <ul>
 *   <li>{@code ACTIVE}: a command runs, or one ended less than {@link #ACTIVE_HOLD_MS} ago.</li>
 *   <li>{@code CONNECTED}: a computer holds a debugging connection, with no command running.</li>
 *   <li>{@code READY}: debugging (Sideloading) is on, with no computer connected.</li>
 *   <li>{@code OFF}: neither; no mark is shown.</li>
 * </ul>
 */
public final class Mark {
  public enum State { OFF, READY, CONNECTED, ACTIVE }

  /** inkctl's signal words: {@code ACTIVITY_START} and {@code ACTIVITY_END} in `cli/inkctl/src/inkctl`. */
  public static final String START = "start";
  public static final String END = "end";
  /** How long the mark stays Active after a command ends, so a run of quick commands reads as one. */
  public static final long ACTIVE_HOLD_MS = 5_000;
  /**
   * A start with no end for this long is treated as ended: an inkctl that was stopped never sends its end,
   * and the mark must not stay Active for ever. Longer than the bridge's 50 s callback wait (Outcome 5).
   */
  public static final long STALE_START_MS = 120_000;

  /** The accessible label of each state; Off shows nothing, so it has none. */
  public static String label(State state) {
    switch (state) {
      case ACTIVE:
        return "inkctl is using the tablet";
      case CONNECTED:
        return "A computer is connected";
      case READY:
        return "Ready for a computer to connect";
      default:
        return null;
    }
  }

  /** Commands started and not yet ended, never below 0. */
  public final int running;
  /** The time of the last signal, start or end; 0 before any. */
  public final long lastSignal;

  private Mark(int running, long lastSignal) {
    this.running = running;
    this.lastSignal = lastSignal;
  }

  public static final Mark NONE = new Mark(0, 0);

  /** The mark after inkctl's signal {@code state} at time {@code now}. */
  public Mark signal(String state, long now) {
    int alive = stale(now) ? 0 : running;
    if (START.equals(state)) {
      return new Mark(alive + 1, now);
    }
    if (END.equals(state)) {
      return new Mark(Math.max(0, alive - 1), now);
    }
    throw new IllegalArgumentException("not a signal: " + state);
  }

  /** The state to show at {@code now}, with the system's debugging setting and connection. */
  public State state(boolean debugging, boolean connected, long now) {
    if (active(now)) {
      return State.ACTIVE;
    }
    if (connected) {
      return State.CONNECTED;
    }
    return debugging ? State.READY : State.OFF;
  }

  /**
   * When the one timer must fire to fall from Active, or -1 when no change is due without an event.
   * The time is the first moment {@link #state} can give another answer.
   */
  public long nextChange(long now) {
    if (!active(now)) {
      return -1;
    }
    return running > 0 ? lastSignal + STALE_START_MS : lastSignal + ACTIVE_HOLD_MS;
  }

  private boolean stale(long now) {
    return running > 0 && now - lastSignal >= STALE_START_MS;
  }

  private boolean active(long now) {
    if (lastSignal == 0) {
      return false;
    }
    if (running > 0) {
      return !stale(now);
    }
    return now - lastSignal < ACTIVE_HOLD_MS;
  }
}
