package com.martonpaulo.inktools.bridge;

/**
 * Wi-Fi ADB after a restart (#1, owner D74 A): Android turns Wireless debugging off at every boot,
 * so the boot receiver turns it on again, and inkctl finds its new port over mDNS. No Android
 * import: the receiver passes the grant and the setting's value, so the JVM test covers the choice.
 * Only this one setting is ever written (docs/security.md › Wi-Fi ADB after a restart).
 */
public final class WifiAdb {
  /** {@code Settings.Global.ADB_WIFI_ENABLED}, hidden in Android 11's SDK, so named here. */
  public static final String SETTING = "adb_wifi_enabled";
  public static final String ON = "1";

  /** True when the receiver should write {@link #ON}: the grant is held and the setting is not on yet. */
  public static boolean shouldTurnOn(boolean granted, String current) {
    return granted && !ON.equals(current == null ? null : current.trim());
  }

  /** The one log line for each case, under the InkToolsBridge tag. */
  public static String logLine(boolean granted, String current) {
    if (!granted) {
      return "boot wifi-adb skipped: no WRITE_SECURE_SETTINGS grant";
    }
    return shouldTurnOn(granted, current) ? "boot wifi-adb on (was " + current + ")" : "boot wifi-adb already on";
  }

  private WifiAdb() {}
}
