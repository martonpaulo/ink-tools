package com.inktools.apps;

import android.content.Context;
import android.content.pm.PackageManager;
import android.provider.Settings;
import com.facebook.react.bridge.Promise;
import com.facebook.react.bridge.ReactApplicationContext;
import com.facebook.react.bridge.ReactMethod;
import com.inktools.module.NamedModule;

/**
 * Which apps are installed and which accessibility services are on (#778), for the shared
 * requirement checkers: public Android API only (level 1), {@code PackageManager} and
 * {@code Settings.Secure}. {@code src/official/apps.ts} reads it.
 *
 * <p>Each plugin registers it under its own name ({@code BridgeApps}), since the plugins share one
 * host process and never register one module name twice (#142).
 *
 * <p>shortcut: on Android 11 the host process may not see another app's package (package
 * visibility); {@code version} then answers null and the TypeScript side falls back to the
 * foreground file. The #778 device check records whether it does.
 */
public final class AppsModule extends NamedModule {
  public AppsModule(ReactApplicationContext context, String name) {
    super(context, name);
  }

  /** The installed version name of {@code app}, or null when it is not installed or not visible. */
  @ReactMethod
  public void version(String app, Promise promise) {
    promise.resolve(versionOf(getReactApplicationContext(), app));
  }

  /** Whether the accessibility service {@code component} («package/.Class») is on. */
  @ReactMethod
  public void serviceEnabled(String component, Promise promise) {
    String enabled =
        Settings.Secure.getString(
            getReactApplicationContext().getContentResolver(),
            Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES);
    promise.resolve(listed(enabled, component));
  }

  static String versionOf(Context context, String app) {
    try {
      String version = context.getPackageManager().getPackageInfo(app, 0).versionName;
      return version == null ? "" : version;
    } catch (PackageManager.NameNotFoundException missing) {
      return null;
    }
  }

  /**
   * Whether the colon-separated list Settings keeps names {@code component}, in its short
   * («pkg/.Cls») or full («pkg/pkg.Cls») form.
   */
  static boolean listed(String enabled, String component) {
    if (enabled == null || component == null) {
      return false;
    }
    String full = expanded(component);
    for (String item : enabled.split(":")) {
      String entry = expanded(item.trim());
      if (!entry.isEmpty() && entry.equalsIgnoreCase(full)) {
        return true;
      }
    }
    return false;
  }

  private static String expanded(String component) {
    int slash = component.indexOf('/');
    if (slash < 0 || slash + 1 >= component.length() || component.charAt(slash + 1) != '.') {
      return component;
    }
    return component.substring(0, slash + 1) + component.substring(0, slash) + component.substring(slash + 1);
  }
}
