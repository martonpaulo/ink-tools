package com.martonpaulo.inktools.bridge;

import android.Manifest;
import android.content.BroadcastReceiver;
import android.content.ContentResolver;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.provider.Settings;
import android.util.Log;

/**
 * Runs the firmware watch at each boot (#293): a firmware update always ends in a boot, and a
 * plugin may never see a first start after it. The watch runs its probes only when the
 * environment fingerprint changed; its results go to the InkToolsBridge log and, when an item is
 * broken, to one notice. It also turns Wi-Fi ADB on again when the owner granted
 * WRITE_SECURE_SETTINGS (#1); {@link WifiAdb} holds the choice.
 */
public final class BootReceiver extends BroadcastReceiver {
  @Override
  public void onReceive(Context context, Intent intent) {
    if (!Intent.ACTION_BOOT_COMPLETED.equals(intent.getAction())) {
      return;
    }
    final PendingResult pending = goAsync();
    final Context app = context.getApplicationContext();
    new Thread(() -> {
      wifiAdb(app);
      try {
        Outcome outcome = new Probes(app).watch(false);
        Log.i(Bridge.TAG, "boot " + outcome.data);
      } catch (RuntimeException error) {
        Log.e(Bridge.TAG, "boot watch failed", error);
      } finally {
        pending.finish();
      }
    }, "ink-tools-helper-boot").start();
  }

  /** Writes only {@link WifiAdb#SETTING}, and only with the grant; any refusal is one log line. */
  private static void wifiAdb(Context app) {
    try {
      boolean granted = app.checkSelfPermission(Manifest.permission.WRITE_SECURE_SETTINGS)
          == PackageManager.PERMISSION_GRANTED;
      ContentResolver resolver = app.getContentResolver();
      String current = granted ? Settings.Global.getString(resolver, WifiAdb.SETTING) : null;
      if (WifiAdb.shouldTurnOn(granted, current)) {
        Settings.Global.putString(resolver, WifiAdb.SETTING, WifiAdb.ON);
      }
      Log.i(Bridge.TAG, WifiAdb.logLine(granted, current));
    } catch (RuntimeException error) {
      Log.e(Bridge.TAG, "boot wifi-adb failed", error);
    }
  }
}
