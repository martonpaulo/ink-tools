package com.lookup.files;

import com.facebook.react.bridge.NativeModule;
import com.facebook.react.bridge.ReactApplicationContext;
import com.inktools.backkey.BackKeyModule;
import com.inktools.files.Ink2PicFilesPackage;
import com.inktools.files.Registry;
import com.inktools.files.SafePaths;
import com.inktools.languages.LanguagesModule;
import com.inktools.timer.TickModule;
import com.retouch.image.RetouchModule;
import java.util.ArrayList;
import java.util.List;

/**
 * Listed in Lookup's PluginConfig.json `reactPackages` by scripts/native-build.cjs: picture-search's
 * file and image modules under Lookup's own names, so Lookup and the retired picture plugin installed side by side
 * never register one module name twice (#142). PluginHost calls the no-argument constructor.
 */
public class LookupFilesPackage extends Ink2PicFilesPackage {
  /** PluginConfig.json `pluginID`, the name of the plugin's private folder; a test pins the two. */
  static final String PLUGIN_ID = "t2obvupqt3edmnrr";
  /** src/actions.ts `ACTION_HOME`: Lasso Actions' own folder in the hidden .data/plugin/ (#252). */
  static final String ACTION_HOME = Registry.PluginhostFileSandbox.SHARED_ROOT + "/"
      + Registry.PluginhostFileSandbox.HIDDEN_FOLDER + "/inktools-lasso-actions";
  /** The native timer's module name; src/actions.ts `TICKS_MODULE` names the same. */
  static final String TICKS_MODULE = "LassoActionsTicks";
  /** The Back key module's name; App.tsx `BACK_MODULE` names the same (#300). */
  static final String BACK_MODULE = "LassoActionsBack";
  /** The platform language facts module's name; native-modules.json `languages` names the same (#500). */
  static final String LANGUAGES_MODULE = "LassoActionsLanguages";
  /** Image Editing's edits module (#717); native-modules.json `retouch` names the same. */
  static final String RETOUCH_MODULE = "LassoActionsRetouch";
  /**
   * `MyStyle/Retouch`, where Image Editing builds before #198 left their preview and state PNGs:
   * the module's session sweep removes them (src/image-editing/orphans.ts, #182).
   */
  static final String RETOUCH_FOLDER =
      Registry.PluginhostFileSandbox.SHARED_ROOT + "/" + Registry.PluginhostFileSandbox.SHARED_FOLDER + "/Retouch";

  /**
   * The retired picture plugin's folders Lookup replaces (#91), which Settings counts so the person can delete them
   * (`OLD_FOLDERS` in src/library.ts): folders of its own, so the allowlist names them (#302).
   */
  static final String RETIRED =
      Registry.PluginhostFileSandbox.SHARED_ROOT + "/" + Registry.PluginhostFileSandbox.SHARED_FOLDER + "/Ink2Pic/";

  public LookupFilesPackage() {
    // Its private folder, EXPORT and MyStyle/Lookup, the profile's folder (src/profile.ts, #302),
    // the retired picture plugin's folders it replaces, and its folder in the hidden .data/plugin/,
    // where inkctl writes the action request (#252) and Image Editing its debug PNGs (#367), the
    // shared folder its Settings lists (#645), and Image Editing's old MyStyle/Retouch (#717).
    super("LookupFiles", "LookupImage", SafePaths.Roots.plugin(PLUGIN_ID, "Lookup", RETIRED + "library", RETIRED + "symbols", ACTION_HOME, Registry.StorageSharedFolder.FOLDER, RETOUCH_FOLDER));
  }

  @Override
  public List<NativeModule> createNativeModules(ReactApplicationContext context) {
    List<NativeModule> modules = new ArrayList<>(super.createNativeModules(context));
    // The action channel ticks with no view open, where a JS timer stops (#283, #252).
    modules.add(new TickModule(context, TICKS_MODULE));
    // sn-adapter's Back key: Back closes the view, never the note behind it (#300).
    modules.add(new BackKeyModule(context, BACK_MODULE));
    // sn-adapter's language facts: My Languages shows each language by the tablet's own name (#500).
    modules.add(new LanguagesModule(context, LANGUAGES_MODULE));
    // Image Editing's edits (#136, #717), inside the same folders as the file module.
    modules.add(new RetouchModule(context, RETOUCH_MODULE, roots()));
    return modules;
  }
}
