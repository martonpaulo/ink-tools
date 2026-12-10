package com.inktools.module;

import com.facebook.react.bridge.ReactApplicationContext;
import com.facebook.react.bridge.ReactContextBaseJavaModule;

/**
 * A native module registered under the name its plugin gives it: the plugins share one host
 * process and never register one module name twice (#142). The one owner of that name field (#778).
 */
public abstract class NamedModule extends ReactContextBaseJavaModule {
  private final String name;

  protected NamedModule(ReactApplicationContext context, String name) {
    super(context);
    this.name = name;
  }

  @Override
  public final String getName() {
    return name;
  }
}
