package com.puzzles.view;

import com.facebook.react.ReactPackage;
import com.facebook.react.bridge.NativeModule;
import com.facebook.react.bridge.ReactApplicationContext;
import com.facebook.react.uimanager.ViewManager;
import com.inktools.backkey.BackKeyModule;
import com.inktools.files.Ink2PicFilesModule;
import com.inktools.files.Registry;
import com.inktools.files.SafePaths;
import com.inktools.languages.LanguagesModule;
import java.util.Arrays;
import java.util.Collections;
import java.util.List;

/**
 * Listed in PluginConfig.json `reactPackages` by scripts/native-build.cjs: PluginHost finds modules
 * only there. sn-adapter's Back key as {@code PuzzlesBack}, so Back closes only the Puzzles view,
 * never the note behind it (#300, #453), and {@link PageFileModule}, which writes a game page's PNG
 * (#386), and sn-adapter's language facts as {@code PuzzlesLanguages}, the tablet's own name of each
 * language in My Languages (#500), and plugin-files' file module as {@code PuzzlesFiles}, held to the
 * Ink Tools shared folder, where the pack store keeps the installed language packs: it sizes, hashes
 * and reads a pack for src/play/packHost.ts (#503, #506).
 */
public final class PuzzlesPackage implements ReactPackage {
  /** The Back key module's name; src/PuzzlesView.tsx `BACK_MODULE` names the same. */
  static final String BACK_MODULE = "PuzzlesBack";
  /** The platform language facts module's name; src/PuzzlesSettings.tsx `LANGUAGES_MODULE` names the same (#500). */
  static final String LANGUAGES_MODULE = "PuzzlesLanguages";
  /** The pack files module's name; src/play/packHost.ts `PACK_FILES_MODULE` names the same (#506). */
  static final String PACK_FILES_MODULE = "PuzzlesFiles";

  @Override
  public List<NativeModule> createNativeModules(ReactApplicationContext context) {
    return Arrays.<NativeModule>asList(
        new BackKeyModule(context, BACK_MODULE), new PageFileModule(context),
        new LanguagesModule(context, LANGUAGES_MODULE),
        new Ink2PicFilesModule(context, PACK_FILES_MODULE, SafePaths.Roots.of(Registry.StorageSharedFolder.FOLDER)));
  }

  @Override
  public List<ViewManager> createViewManagers(ReactApplicationContext context) {
    return Collections.emptyList();
  }
}
