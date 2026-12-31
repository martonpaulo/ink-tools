package com.supernotetools.lingo;

import android.app.Activity;
import android.content.Context;
import android.content.pm.PackageInfo;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.os.Environment;
import android.view.View;
import android.view.ViewGroup;
import android.widget.TextView;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.util.Arrays;
import java.util.HashSet;
import java.util.function.Consumer;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.android.controller.ActivityController;
import org.robolectric.annotation.Config;
import org.robolectric.annotation.GraphicsMode;
import org.robolectric.annotation.Implementation;
import org.robolectric.annotation.Implements;
import org.robolectric.shadows.ShadowEnvironment;
import static org.robolectric.Shadows.shadowOf;

/**
 * Renders the app's one screen off screen (#285): the real `SettingsActivity` on Robolectric's
 * native graphics, on the JVM, with no window and no device. `scripts/renders.cjs` compiles and runs
 * it; it writes `<screen>-light-<small|default|large>.png` into the `render.out` folder. The
 * widths: the Nomad's 1404 px, the Manta's 1920 px and a 2560 px one, all at the tablet's 300 ppi
 * (the tokens are in mm, so a wider window shows a wider page). The picture is the whole page;
 * a page taller than one screen is written, then fails its test, since no Settings page may scroll
 * or page (#715). Text uses Robolectric's font, not the tablet's.
 */
@RunWith(RobolectricTestRunner.class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = ScreenRenders.SDK, shadows = ScreenRenders.AllFilesAccess.class)
public class ScreenRenders {
  /** Android 11, the tablet's release (scripts/build.cjs `MIN_API`). */
  static final int SDK = 30;
  /** The tablet's density, 300 ppi (docs/supernote.md). */
  private static final float DENSITY = 1.875f;
  /** The tablets' screen is 3:4: the page height, the least height a render has, is 4/3 of its width. */
  private static final float HEIGHT_PER_WIDTH = 4f / 3f;

  /**
   * Robolectric has no switch for the all-files access, `Environment.isExternalStorageManager()`; this
   * shadow keeps every other Environment answer and gives that one from `allFiles`.
   */
  @Implements(value = Environment.class)
  public static class AllFilesAccess extends ShadowEnvironment {
    static boolean allFiles = true;

    @Implementation
    protected static boolean isExternalStorageManager() {
      return allFiles;
    }
  }

  /** The default cycle's codes, pt_BR, en_US and es_ES, from the one reader that names them. */
  private static final String[] THREE = LanguageCycle.DEFAULT.toArray(new String[0]);
  /** The six languages measured on the Manta on 2026-12-09 (#793): the default three, then Japanese and both Chinese. */
  private static final String[] SIX = {THREE[0], THREE[1], THREE[2], "ja_JP", "zh_CN", "zh_TW"};

  /** What a screen state changes from «everything granted, three languages installed». */
  private static final class State {
    boolean files = true;
    /** Whether the registry turned the language folder's module off (#293). */
    boolean turnedOff;
    /** The codes left in the cycle. */
    String[] cycle = THREE;
    /** The installed language packs. */
    String[] installed = THREE;
    /** The page drawn: the first page, or the About or Logs page (#766). */
    Class<? extends Activity> page = SettingsActivity.class;
    /** «Show Developer Tools» on. */
    boolean developer;
    /** The language folder is missing though the access is granted: «Not read: the language folder…». */
    boolean folderMissing;
    /** Shows one error on the first page, as a failed action leaves it (#563). */
    Consumer<Activity> error;
    /** The My languages file's text; null when no tool wrote it (#727). */
    String myLanguages;
    /** The state is known to be taller than one screen (see the issue named where it is set). */
    boolean mayScroll;
  }

  /** Whether the sample lines are in the run log, which every state of this JVM shares. */
  private static boolean logged;

  private static final int[] WIDTHS = {1404, 1920, 2560};
  private static final String[] SIZES = {"small", "default", "large"};

  @Test
  public void granted() throws Exception {
    render("handwriting-language-granted", new State());
  }

  @Test
  public void filesOff() throws Exception {
    State state = new State();
    state.files = false;
    render("handwriting-language-files-off", state);
  }

  @Test
  public void oneLanguageOff() throws Exception {
    State state = new State();
    state.cycle = new String[] {THREE[1], THREE[2]};
    state.page = CycleActivity.class;
    render("handwriting-language-one-language-off", state);
  }

  /** The six languages measured on the Manta on 2026-12-09, all in the cycle (#793). */
  @Test
  public void sixLanguages() throws Exception {
    State state = new State();
    state.installed = SIX;
    state.cycle = state.installed;
    render("handwriting-language-six-languages", state);
  }

  /** No language pack installed: the cycle row is grey and its note says how to install one (#793). */
  @Test
  public void noLanguages() throws Exception {
    State state = new State();
    state.installed = new String[0];
    render("handwriting-language-no-languages", state);
  }

    /** The cycle page with the same six languages (#793). */
  @Test
  public void sixLanguagesCycle() throws Exception {
    State state = new State();
    state.installed = SIX;
    state.cycle = state.installed;
    state.page = CycleActivity.class;
    render("handwriting-language-six-languages-cycle", state);
  }

  @Test
  public void turnedOff() throws Exception {
    State state = new State();
    state.turnedOff = true;
    render("handwriting-language-turned-off", state);
  }

  @Test
  public void folderNotRead() throws Exception {
    State state = new State();
    state.folderMissing = true;
    render("handwriting-language-folder-not-read", state);
  }

  @Test
  public void switchFailed() throws Exception {
    State state = new State();
    state.error = page -> ((SettingsActivity) page).fail(SettingsActivity.Place.SWITCH, Copy.SWITCH_FAILED);
    render("handwriting-language-switch-failed", state);
  }

  @Test
  public void cycleLast() throws Exception {
    State state = new State();
    state.page = CycleActivity.class;
    state.error = page -> ((CycleActivity) page).fail(Copy.CYCLE_LAST);
    render("handwriting-language-cycle-last", state);
  }

  @Test
  public void noLanguageScreen() throws Exception {
    State state = new State();
    state.error = page -> ((SettingsActivity) page).fail(SettingsActivity.Place.CYCLE, Copy.NO_LANGUAGE_SCREEN);
    render("handwriting-language-no-language-screen", state);
  }

  @Test
  public void noPermissionScreen() throws Exception {
    State state = new State();
    state.files = false;
    state.error = page -> ((SettingsActivity) page).fail(SettingsActivity.Place.FILES, Copy.noScreen(Copy.FILES_SETTING));
    render("handwriting-language-no-permission-screen", state);
  }

  @Test
  public void aboutOff() throws Exception {
    State state = new State();
    state.page = AboutActivity.class;
    render("handwriting-language-about", state);
  }

  @Test
  public void aboutDeveloperTools() throws Exception {
    State state = new State();
    state.page = AboutActivity.class;
    state.developer = true;
    render("handwriting-language-about-developer-tools", state);
  }

  @Test
  public void logs() throws Exception {
    State state = new State();
    state.page = LogsActivity.class;
    state.developer = true;
    render("handwriting-language-logs", state);
  }

  /** The list's text, from the tablet codes given: «{"languages": ["pt-BR", …]}», as every tool writes it. */
  private static String listed(String... codes) {
    StringBuilder text = new StringBuilder("{\"languages\": [");
    for (int i = 0; i < codes.length; i++) {
      text.append(i > 0 ? ", " : "").append('"').append(LanguageCycle.tag(codes[i])).append('"');
    }
    return text.append("]}").toString();
  }

  /** My Languages (#727): three languages, one with no handwriting pack here (Japanese), in the person's order. */
  @Test
  public void myLanguages() throws IOException {
    State state = new State();
    state.myLanguages = listed(THREE[1], SIX[3], THREE[0]);
    state.page = MyLanguagesActivity.class;
    render("handwriting-language-my-languages", state);
  }

  /** My Languages with no file yet: no rows, and the note says the tools use the tablet's language. */
  @Test
  public void myLanguagesEmpty() throws IOException {
    State state = new State();
    state.page = MyLanguagesActivity.class;
    render("handwriting-language-my-languages-empty", state);
  }

  /** Six listed languages must still fit one screen of the Nomad. */
  @Test
  public void myLanguagesSix() throws IOException {
    State state = new State();
    state.installed = SIX;
    state.myLanguages = listed(SIX);
    state.page = MyLanguagesActivity.class;
    render("handwriting-language-my-languages-six", state);
  }

  /** A file that is not the list's shape: the Error state with Retry, and nothing written over it. */
  @Test
  public void myLanguagesNotRead() throws IOException {
    State state = new State();
    state.myLanguages = "not json";
    state.page = MyLanguagesActivity.class;
    render("handwriting-language-my-languages-not-read", state);
  }

  /** A write that failed: the list as it was, and the note says the change was not saved. */
  @Test
  public void myLanguagesNotSaved() throws IOException {
    State state = new State();
    state.myLanguages = listed(THREE);
    state.page = MyLanguagesActivity.class;
    state.error = page -> ((MyLanguagesActivity) page).failSave();
    render("handwriting-language-my-languages-not-saved", state);
  }

  /** No All-files access: the Needs state, with Allow. */
  @Test
  public void myLanguagesFilesOff() throws IOException {
    State state = new State();
    state.files = false;
    state.page = MyLanguagesActivity.class;
    render("handwriting-language-my-languages-files-off", state);
  }

  /** Add Language: the installed handwriting languages not in the list. */
  @Test
  public void addLanguage() throws IOException {
    State state = new State();
    state.installed = SIX;
    state.myLanguages = listed(THREE[0]);
    state.page = AddLanguageActivity.class;
    render("handwriting-language-add-language", state);
  }

  /** Add Language with every installed language listed. */
  @Test
  public void addLanguageAllAdded() throws IOException {
    State state = new State();
    state.myLanguages = listed(THREE);
    state.page = AddLanguageActivity.class;
    render("handwriting-language-add-language-all-added", state);
  }

  /** One state at the three widths; each state is its own test, so its storage starts empty. */
  private void render(String screen, State state) throws IOException {
    File out = new File(System.getProperty("render.out"));
    folder(out);
    for (int size = 0; size < WIDTHS.length; size++) {
      draw(state, WIDTHS[size], new File(out, screen + "-light-" + SIZES[size] + ".png"));
    }
  }

  private static int minHeight(int width) {
    return Math.round(width * HEIGHT_PER_WIDTH);
  }

  /** Makes `folder` and its parents; fails with a message naming it. */
  private static void folder(File folder) throws IOException {
    if (!folder.isDirectory() && !folder.mkdirs()) {
      throw new IOException("cannot create " + folder);
    }
  }

  private void draw(State state, int width, File png) throws IOException {
    int dp = Math.round(width / DENSITY);
    RuntimeEnvironment.setQualifiers("w" + dp + "dp-h" + Math.round(minHeight(width) / DENSITY) + "dp-300dpi");
    Context context = RuntimeEnvironment.getApplication();
    prepare(context, state);
    ActivityController<? extends Activity> controller = Robolectric.buildActivity(state.page);
    // The manifest's theme, which the tablet applies (scripts/build.cjs).
    controller.get().setTheme(android.R.style.Theme_Material_Light_NoActionBar);
    Activity activity = controller.setup().get();
    if (state.error != null) {
      state.error.accept(activity);
    }
    View root = activity.findViewById(android.R.id.content);
    root.measure(View.MeasureSpec.makeMeasureSpec(width, View.MeasureSpec.EXACTLY),
        View.MeasureSpec.makeMeasureSpec(0, View.MeasureSpec.UNSPECIFIED));
    int height = Math.max(minHeight(width), root.getMeasuredHeight());
    root.measure(View.MeasureSpec.makeMeasureSpec(width, View.MeasureSpec.EXACTLY),
        View.MeasureSpec.makeMeasureSpec(height, View.MeasureSpec.EXACTLY));
    root.layout(0, 0, width, height);
    noteOffTheBar(png.getName(), ((InkPage) activity).page);
    Bitmap bitmap = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888);
    // The page's own paper colour behind a page shorter than the window.
    bitmap.eraseColor(Ink.PAPER);
    root.draw(new Canvas(bitmap));
    try (FileOutputStream stream = new FileOutputStream(png)) {
      if (!bitmap.compress(Bitmap.CompressFormat.PNG, 100, stream)) {
        throw new IOException("cannot write " + png);
      }
    }
    controller.pause().stop().destroy();
    if (!state.mayScroll) {
      fitsOneScreen(png.getName(), root.getMeasuredHeight(), minHeight(width));
    }
  }

  /** Fails a page that starts with a note, its group having no rows, when the note touches the title bar (#727). */
  private static void noteOffTheBar(String name, ViewGroup page) {
    View first = page.getChildCount() > 0 && page.getChildAt(0) instanceof ViewGroup ? ((ViewGroup) page.getChildAt(0)).getChildAt(0) : null;
    if (first instanceof TextView && first.getPaddingTop() == 0) {
      throw new AssertionError(name + ": the note touches the title bar (#727)");
    }
  }

  /** Fails a page taller than one screen of the tablet: a Settings page never scrolls or pages (#715). */
  static void fitsOneScreen(String name, int contentHeight, int screenHeight) {
    if (contentHeight > screenHeight) {
      throw new AssertionError(name + ": the Settings page is " + contentHeight + " px tall, more than one "
          + screenHeight + " px screen, so it scrolls (#715)");
    }
  }

  /** The permissions, the language folders and the preferences one state asks for. */
  private void prepare(Context context, State state) throws IOException {
    AllFilesAccess.allFiles = state.files;
    Registry.Item item = InternalFailure.item(FileFailure.LANGUAGE_FILE_ITEM);
    Switcher.languageItem = state.turnedOff
        ? new Registry.Item(item.id, item.level, item.impact, item.owner, item.probe, item.unprobed, item.active, "until 2026-12-31")
        : item;
    // The version line reads the installed package; app.json's version, as the build writes it.
    PackageInfo info = new PackageInfo();
    info.packageName = context.getPackageName();
    info.versionName = System.getProperty("render.version");
    shadowOf(context.getPackageManager()).installPackage(info);
    // The shared folder inside Robolectric's storage, so a render never reads the host's disk (#727).
    MyLanguagesFile.sharedFolder = new File(Environment.getExternalStorageDirectory(), "render-shared-folder");
    if (state.myLanguages != null) {
      folder(MyLanguagesFile.sharedFolder);
      java.nio.file.Files.write(new File(MyLanguagesFile.shared().path()).toPath(),
          state.myLanguages.getBytes(java.nio.charset.StandardCharsets.UTF_8));
    }
    if (!state.files || state.folderMissing) {
      // The tablet cannot read the folder without the access, so the screen shows what it shows then.
      return;
    }
    File root = new File(Environment.getExternalStorageDirectory(), Registry.HandwritingLanguageFile.FOLDER);
    File packs = new File(root, Registry.HandwritingLanguageFile.PACKS);
    // The packs folder exists with no pack in it when none is installed.
    folder(packs);
    for (String code : state.installed) {
      folder(new File(packs, code));
    }
    File active = new File(new File(root, Registry.HandwritingLanguageFile.CURRENT), THREE[1]);
    folder(active.getParentFile());
    if (!active.isFile() && !active.createNewFile()) {
      throw new IOException("cannot write " + active);
    }
    new Prefs(context).setCycle(new HashSet<>(Arrays.asList(state.cycle)));
    new Prefs(context).setDeveloperTools(state.developer);
    if (state.developer && !logged) {
      logged = true;
      // Lines as a switch and a failed read write them, for the Logs row and page; the real
      // clock, so they keep their order after the lines the other states logged in this JVM.
      for (String code : LanguageCycle.DEFAULT) {
        String to = LanguageCycle.next(LanguageCycle.DEFAULT, code);
        RunLog.APP.keep("surface=screen from=" + code + " to=" + to + " ms=" + to.length(), System.currentTimeMillis());
        RunLog.APP.keep("surface=screen read error=the language folder could not be read", System.currentTimeMillis());
      }
    }
  }
}
