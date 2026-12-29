package com.bridge.handover;

import com.facebook.react.bridge.Arguments;
import com.facebook.react.bridge.Promise;
import com.facebook.react.bridge.ReactApplicationContext;
import com.facebook.react.bridge.ReactContextBaseJavaModule;
import com.facebook.react.bridge.ReactMethod;
import com.facebook.react.bridge.WritableMap;
import com.facebook.react.modules.core.DeviceEventManagerModule;
import com.inktools.http.HttpRequests;
import java.net.InetAddress;
import java.net.SocketTimeoutException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Account Sync's sign-in page on the Wi-Fi (#714, #770, #791), as `NativeModules.BridgeHandover`:
 * opens {@link Handover}, answers its taken redirect and closes it. One page at most: a start closes
 * the page before it, so its address and `state` answer nothing after. Every call runs off the JS
 * thread; a start without a Wi-Fi address rejects with `NO_WIFI`, any other failure with `TIMEOUT` or
 * `IO` and the exception's class name. Never logs the URL, a code or a token.
 */
public final class HandoverModule extends ReactContextBaseJavaModule {
  /** The module's name; native-modules.json `handover` names the same. */
  static final String NAME = "BridgeHandover";

  private final ExecutorService worker = Executors.newSingleThreadExecutor();
  private volatile Handover handover;

  public HandoverModule(ReactApplicationContext context) {
    super(context);
  }

  @Override
  public String getName() {
    return NAME;
  }

  @Override
  public void invalidate() {
    worker.execute(this::closeHandover);
    worker.shutdown();
    super.invalidate();
  }

  /**
   * Opens the one-time page of {@link Handover} on the Wi-Fi address for {@link Handover#WINDOW_MS}
   * and resolves with `{url, verifier, challenge}`, the last two a new PKCE pair for an OAuth sign-in
   * (#770); `page`, `done`, `old` and `late` are its HTML. The one accepted token comes as the event
   * `handoverToken` (`{token}`), an OAuth redirect as `handoverCallback` (`{code, state, error}`), the
   * window's end as `handoverEnded`.
   */
  @ReactMethod
  public void startHandover(
      final String page, final String done, final String old, final String late, final Promise promise) {
    worker.execute(
        () -> {
          try {
            closeHandover();
            InetAddress address = HttpRequests.lanAddress();
            if (address == null) {
              promise.reject("NO_WIFI", "the tablet has no Wi-Fi address");
              return;
            }
            handover =
                new Handover(
                    HttpRequests.plainSocket(address, 0),
                    page,
                    done,
                    old,
                    late,
                    new Handover.Sink() {
                      @Override
                      public void token(String token) {
                        WritableMap event = Arguments.createMap();
                        event.putString("token", token);
                        emit("handoverToken", event);
                      }

                      @Override
                      public void callback(String code, String state, String error) {
                        WritableMap event = Arguments.createMap();
                        event.putString("code", code);
                        event.putString("state", state);
                        event.putString("error", error);
                        emit("handoverCallback", event);
                      }

                      @Override
                      public void expired() {
                        emit("handoverEnded", Arguments.createMap());
                      }
                    },
                    Handover.WINDOW_MS);
            WritableMap result = Arguments.createMap();
            result.putString("url", handover.url(address.getHostAddress()));
            String[] pkce = Handover.pkce();
            result.putString("verifier", pkce[0]);
            result.putString("challenge", pkce[1]);
            promise.resolve(result);
          } catch (Throwable error) {
            closeHandover();
            promise.reject(
                error instanceof SocketTimeoutException ? "TIMEOUT" : "IO", error.getClass().getSimpleName());
          }
        });
  }

  /** Sends the taken redirect's result page with its HTTP status (#770); false when no page is open. */
  @ReactMethod
  public void answerHandover(final int status, final String html, final Promise promise) {
    Handover current = handover;
    if (current != null) {
      current.answer(status, html);
    }
    promise.resolve(current != null);
  }

  /** Closes the page; its address answers nothing after. */
  @ReactMethod
  public void stopHandover(final Promise promise) {
    worker.execute(
        () -> {
          closeHandover();
          promise.resolve(true);
        });
  }

  /** NativeEventEmitter's bookkeeping: the page's events go out with or without it. */
  @ReactMethod
  public void removeListeners(double count) {}

  /** As {@link #removeListeners}: nothing to count. */
  @ReactMethod
  public void addListener(String eventName) {}

  private void emit(String name, WritableMap body) {
    getReactApplicationContext()
        .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter.class)
        .emit(name, body);
  }

  private void closeHandover() {
    if (handover != null) {
      handover.close();
      handover = null;
    }
  }
}
