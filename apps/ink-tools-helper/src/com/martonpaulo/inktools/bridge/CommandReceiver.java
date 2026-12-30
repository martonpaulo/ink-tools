package com.martonpaulo.inktools.bridge;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.util.Log;

/**
 * The entry point from {@code adb shell am broadcast} (#215). Ordered, so {@code am} waits and
 * prints the result code and data, which inkctl reads; the manifest guards it with DUMP, which
 * the shell holds and no installed app can.
 */
public final class CommandReceiver extends BroadcastReceiver {
  /**
   * inkctl's command signals so far (#430). shortcut: held in this process only, and nothing draws it yet;
   * the overlay that shows the mark's state is the issue's next step.
   */
  private static volatile Mark mark = Mark.NONE;

  @Override
  public void onReceive(Context context, Intent intent) {
    final PendingResult pending = goAsync();
    final Context app = context.getApplicationContext();
    Command parsed;
    try {
      parsed = Command.parse(
          intent.getStringExtra("op"),
          intent.getStringExtra("path"),
          intent.getStringExtra("pluginID"),
          intent.getStringExtra("perm"),
          intent.hasExtra("status") ? intent.getIntExtra("status", Command.STATUS_ALWAYS) : null,
          intent.getBooleanExtra("force", false),
          intent.getStringExtra("state"));
    } catch (IllegalArgumentException error) {
      finish(pending, Outcome.of(Outcome.USAGE, error.getMessage()));
      return;
    }
    final Command command = parsed;
    if (command.op == Command.Op.ACTIVITY) {
      mark = mark.signal(command.state, System.currentTimeMillis());
      finish(pending, Outcome.of(Outcome.OK, "activity " + command.state + " running=" + mark.running));
      return;
    }
    new Thread(() -> finish(pending, command.op == Command.Op.WATCH
        ? new Probes(app).watch(command.force) : new Bridge(app).run(command)), "ink-tools-helper").start();
  }

  private static void finish(PendingResult pending, Outcome outcome) {
    Log.i(Bridge.TAG, "result=" + outcome.code + " " + outcome.data);
    pending.setResult(outcome.code, outcome.data, null);
    pending.finish();
  }
}
