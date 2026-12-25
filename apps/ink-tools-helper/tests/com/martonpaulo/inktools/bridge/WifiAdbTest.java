package com.martonpaulo.inktools.bridge;

/** Plain JVM test, no framework: run by `node scripts/build.cjs --test` (#1). */
public final class WifiAdbTest {
  public static void main(String[] args) {
    check(WifiAdb.shouldTurnOn(true, "0"), "granted and off: turn it on");
    check(WifiAdb.shouldTurnOn(true, null), "granted and never set: turn it on");
    check(!WifiAdb.shouldTurnOn(true, "1"), "already on: write nothing");
    check(!WifiAdb.shouldTurnOn(true, " 1\n"), "already on, read with space: write nothing");
    check(!WifiAdb.shouldTurnOn(false, "0"), "no grant: write nothing");
    check(!WifiAdb.shouldTurnOn(false, null), "no grant, never set: write nothing");
    check(WifiAdb.SETTING.equals("adb_wifi_enabled"), "the only setting written is Wireless debugging");
    check(WifiAdb.logLine(false, "0").contains("no WRITE_SECURE_SETTINGS"), "no grant logs why");
    check(WifiAdb.logLine(true, "0").contains("on (was 0)"), "a write logs the old value");
    check(WifiAdb.logLine(true, "1").contains("already on"), "no write logs that it was on");
    System.out.println("WifiAdbTest: ok");
  }

  private static void check(boolean condition, String what) {
    if (!condition) {
      throw new AssertionError(what);
    }
  }
}
