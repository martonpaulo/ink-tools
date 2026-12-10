package com.supernotetools.lingo;

import android.app.Activity;
import android.os.Bundle;
import android.widget.LinearLayout;

/**
 * One page of the app (#766, #793): `Ink.screen` with its title on create, then `render` on each
 * resume, since a permission or a preference may have changed while another page showed.
 */
abstract class InkPage extends Activity {
  /** The page under the title bar, which `render` fills. */
  LinearLayout page;
  private final String title;

  InkPage(String title) {
    this.title = title;
  }

  @Override
  protected void onCreate(Bundle state) {
    super.onCreate(state);
    page = Ink.screen(this, title);
  }

  @Override
  protected void onResume() {
    super.onResume();
    render();
  }

  /** Builds the page's views into `page`. */
  abstract void render();

  /** Logs a failed read of the language folder, as every page logs it. */
  static void readFailed(Exception readError) {
    AppLog.error("surface=screen read error=" + readError.getMessage());
  }
}
