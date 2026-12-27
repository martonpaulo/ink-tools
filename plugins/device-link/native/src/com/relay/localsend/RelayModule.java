package com.relay.localsend;

import android.content.Context;
import android.graphics.BitmapFactory;
import android.net.wifi.WifiManager;
import com.facebook.react.bridge.Arguments;
import com.facebook.react.bridge.Promise;
import com.facebook.react.bridge.ReactApplicationContext;
import com.facebook.react.bridge.ReactContextBaseJavaModule;
import com.facebook.react.bridge.ReactMethod;
import com.facebook.react.bridge.ReadableMap;
import com.facebook.react.bridge.ReadableMapKeySetIterator;
import com.facebook.react.bridge.WritableArray;
import com.facebook.react.bridge.WritableMap;
import com.facebook.react.modules.core.DeviceEventManagerModule;
import com.inktools.http.HttpRequests;
import java.io.File;
import java.net.InetAddress;
import java.net.MulticastSocket;
import java.net.ServerSocket;
import java.net.SocketTimeoutException;
import java.nio.charset.Charset;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;

/**
 * The network half of Relay (#98), as `NativeModules.RelayLocalSend`: discovery, one POST, a
 * file's size and hash, the removal of a temporary PNG, and the small settings file, since
 * sn-plugin-lib 0.2.3 has no file writer. The receive half (#49): our v3 identity, the receiver,
 * and a queue of what arrives, which JS reads one item at a time and answers each offer of. Every call runs off the JS thread and
 * rejects with a text code (`IDENTITY`, `NO_ANSWER`, `TIMEOUT`, `IO`) that sn-adapter keeps as
 * `moduleCode`, and with {@link PinnedClient#describe} as its message.
 * Never logs a body, a token or a session id.
 */
public final class RelayModule extends ReactContextBaseJavaModule {
  private static final Charset UTF_8 = Charset.forName("UTF-8");

  private final ExecutorService worker = Executors.newSingleThreadExecutor();
  private final LinkedBlockingQueue<WritableMap> arrivals = new LinkedBlockingQueue<>();
  private final LinkedBlockingQueue<Receiver.Decision> decisions = new LinkedBlockingQueue<>();
  private final LinkedBlockingQueue<Object[]> browserAnswers = new LinkedBlockingQueue<>();
  private final java.util.concurrent.atomic.AtomicLong browserSeq = new java.util.concurrent.atomic.AtomicLong();
  private Receiver receiver;
  private BrowserLink browser;
  private Handover handover;
  private MulticastSocket multicast;
  private WifiManager.MulticastLock multicastLock;

  public RelayModule(ReactApplicationContext context) {
    super(context);
  }

  @Override
  public String getName() {
    return "RelayLocalSend";
  }

  @Override
  public void invalidate() {
    closeReceiver();
    closeHandover();
    worker.shutdownNow();
    super.invalidate();
  }

  /**
   * Resolves with `[{ip, text}]`, every answer to one announce within `timeoutMs`. With an
   * `identityFolder`, our HTTPS server serves `/register` with `info` on `port` for that window,
   * since LocalSend answers there first (#98); while a receive runs, that receiver hands over the
   * register bodies it takes (#642); without an identity, only multicast answers count.
   */
  @ReactMethod
  public void discover(
      final String group,
      final double port,
      final String announce,
      final double timeoutMs,
      final String identityFolder,
      final String info,
      final Promise promise) {
    worker.execute(
        new Runnable() {
          @Override
          public void run() {
            WifiManager wifi =
                (WifiManager)
                    getReactApplicationContext()
                        .getApplicationContext()
                        .getSystemService(Context.WIFI_SERVICE);
            // Android drops multicast to the app unless a lock is held.
            WifiManager.MulticastLock lock = wifi == null ? null : wifi.createMulticastLock("relay");
            try {
              if (lock != null) {
                lock.setReferenceCounted(false);
                lock.acquire();
              }
              ServerSocket window = registerSocket(identityFolder, (int) port);
              // A running receive holds the port: it hands over the register answers (#642).
              Receiver running = receiver;
              List<Discovery.Answer> answers =
                  window == null && running != null
                      ? Discovery.run(group, (int) port, announce, (int) timeoutMs, running)
                      : Discovery.run(group, (int) port, announce, (int) timeoutMs, window, info);
              WritableArray out = Arguments.createArray();
              for (Discovery.Answer answer : answers) {
                WritableMap item = Arguments.createMap();
                item.putString("ip", answer.ip);
                item.putString("text", answer.text);
                out.pushMap(item);
              }
              promise.resolve(out);
            } catch (Throwable error) {
              reject(promise, error);
            } finally {
              if (lock != null && lock.isHeld()) {
                lock.release();
              }
            }
          }
        });
  }

  /**
   * One POST: `body` as UTF-8 text, or the bytes of `filePath` when `body` is null. Resolves with
   * `{status, body}`. Over HTTPS, the identity in `identityFolder`, when given, is our client
   * certificate (#98).
   */
  @ReactMethod
  public void post(
      final String url,
      final ReadableMap headers,
      final String body,
      final String filePath,
      final String pinned,
      final String identityFolder,
      final double connectMs,
      final double readMs,
      final Promise promise) {
    worker.execute(
        new Runnable() {
          @Override
          public void run() {
            try {
              Map<String, String> plain = new HashMap<>();
              ReadableMapKeySetIterator keys = headers.keySetIterator();
              while (keys.hasNextKey()) {
                String key = keys.nextKey();
                plain.put(key, headers.getString(key));
              }
              PinnedClient.Response response =
                  PinnedClient.post(
                      url,
                      plain,
                      body == null ? null : body.getBytes(UTF_8),
                      body == null ? new File(filePath) : null,
                      pinned,
                      identityFolder == null ? null : Identity.load(new File(identityFolder)),
                      (int) connectMs,
                      (int) readMs);
              WritableMap out = Arguments.createMap();
              out.putInt("status", response.status);
              out.putString("body", response.body);
              promise.resolve(out);
            } catch (Throwable error) {
              reject(promise, error);
            }
          }
        });
  }

  /** Resolves with `{size, sha256}` for the prepare-upload offer. */
  @ReactMethod
  public void fileInfo(final String path, final Promise promise) {
    worker.execute(
        new Runnable() {
          @Override
          public void run() {
            try {
              File file = RelayPaths.check(path);
              WritableMap out = Arguments.createMap();
              out.putDouble("size", file.length());
              out.putString("sha256", PinnedClient.sha256Hex(file));
              promise.resolve(out);
            } catch (Throwable error) {
              reject(promise, error);
            }
          }
        });
  }

  /**
   * Removes a temporary file, or an empty folder; resolves `true` when it is gone, also when it
   * never existed.
   */
  @ReactMethod
  public void remove(final String path, final Promise promise) {
    File file = guarded(path, promise);
    if (file != null) {
      promise.resolve(TextFiles.delete(file));
    }
  }

  /**
   * Moves a received file to `target` (#504); resolves `false` when `target` already exists or
   * the move failed, so a note is never replaced.
   */
  @ReactMethod
  public void move(final String source, final String target, final Promise promise) {
    File from = guarded(source, promise);
    File to = from == null ? null : guarded(target, promise);
    if (to != null) {
      promise.resolve(TextFiles.move(from, to));
    }
  }

  /**
   * Writes one part of a note's copy being staged beside it (#994): `base64` at `offset`, offset 0
   * starting the copy anew. Resolves `false` when the offset is not where the copy ends.
   */
  @ReactMethod
  public void writePart(final String path, final String base64, final double offset, final Promise promise) {
    worker.execute(
        new Runnable() {
          @Override
          public void run() {
            try {
              byte[] data = android.util.Base64.decode(base64, android.util.Base64.NO_WRAP);
              promise.resolve(TextFiles.writePart(RelayPaths.check(path), data, (long) offset));
            } catch (Throwable error) {
              reject(promise, error);
            }
          }
        });
  }

  /**
   * Puts the staged copy `source` in the place of the note `target` in one rename (#994); resolves
   * `false` when the copy is missing or the rename failed.
   */
  @ReactMethod
  public void replace(final String source, final String target, final Promise promise) {
    File from = guarded(source, promise);
    File to = from == null ? null : guarded(target, promise);
    if (to != null) {
      promise.resolve(TextFiles.replace(from, to));
    }
  }

  /**
   * Resolves with `[{name, bytes}]`, each file straight in the folder, or null when it does not
   * exist, so Settings shows the space Device Link keeps (#645); a refused listing rejects `IO`.
   */
  @ReactMethod
  public void listSizes(final String path, final Promise promise) {
    // One folder's listing is quick, as `exists` is; PluginHost's refusal must still settle it.
    File folder = guarded(path, promise);
    if (folder == null) {
      return;
    }
    File[] files;
    try {
      files = TextFiles.files(folder);
    } catch (SecurityException refused) {
      promise.reject("IO", "listing refused: " + refused.getMessage());
      return;
    }
    if (files == null) {
      promise.resolve(null);
      return;
    }
    WritableArray out = Arguments.createArray();
    for (File file : files) {
      WritableMap item = Arguments.createMap();
      item.putString("name", file.getName());
      item.putDouble("bytes", file.length());
      out.pushMap(item);
    }
    promise.resolve(out);
  }

  /** Resolves `true` when a file or folder is at `path`; a note's free name is chosen with it. */
  @ReactMethod
  public void exists(final String path, final Promise promise) {
    File file = guarded(path, promise);
    if (file != null) {
      promise.resolve(file.exists());
    }
  }

  /**
   * Resolves a picture file's `{width, height}` in pixels from its header, no pixel decoded
   * (#540): React Native's `Image.getSize` gave no size for a received PNG on the tablet, so the
   * picture went to the page centre over the writing. Rejects `NOT_IMAGE` when no size is read.
   */
  @ReactMethod
  public void imageSize(final String path, final Promise promise) {
    worker.execute(
        new Runnable() {
          @Override
          public void run() {
            File file = guarded(path, promise);
            if (file == null) {
              return;
            }
            BitmapFactory.Options bounds = new BitmapFactory.Options();
            bounds.inJustDecodeBounds = true;
            BitmapFactory.decodeFile(file.getPath(), bounds);
            if (bounds.outWidth <= 0 || bounds.outHeight <= 0) {
              promise.reject("NOT_IMAGE", "no picture size read");
              return;
            }
            WritableMap out = Arguments.createMap();
            out.putInt("width", bounds.outWidth);
            out.putInt("height", bounds.outHeight);
            promise.resolve(out);
          }
        });
  }

  /**
   * Renders the PDF to one PNG per page in `outDir`, each `width` x `height` (#143); resolves
   * with their paths in page order. Rejects with `BROKEN` (unreadable, no page, a password) or
   * `PAGES` (over `maxPages`), leaving no PNG behind.
   */
  @ReactMethod
  public void renderPdf(
      final String pdfPath,
      final String outDir,
      final double width,
      final double height,
      final double maxPages,
      final Promise promise) {
    runPdf(
        promise,
        new PdfWork() {
          @Override
          public Object run() throws Exception {
            List<String> pages =
                PdfPages.render(
                    RelayPaths.check(pdfPath), RelayPaths.check(outDir), (int) width, (int) height, (int) maxPages);
            WritableArray out = Arguments.createArray();
            for (String page : pages) {
              out.pushString(page);
            }
            return out;
          }
        });
  }

  /** Resolves with the PDF's page count (#710); rejects `BROKEN` when it cannot be read. */
  @ReactMethod
  public void pdfPageCount(final String pdfPath, final Promise promise) {
    runPdf(
        promise,
        new PdfWork() {
          @Override
          public Object run() throws Exception {
            return PdfPages.count(RelayPaths.check(pdfPath));
          }
        });
  }

  /**
   * Renders page `page` (from 1) of the PDF to the PNG `pngPath`, `width` x `height` (#710);
   * resolves with its path. Rejects `PAGE` past the last page or `BROKEN`, leaving no PNG.
   */
  @ReactMethod
  public void renderPdfPage(
      final String pdfPath,
      final String pngPath,
      final double page,
      final double width,
      final double height,
      final Promise promise) {
    runPdf(
        promise,
        new PdfWork() {
          @Override
          public Object run() throws Exception {
            return PdfPages.renderOne(
                RelayPaths.check(pdfPath), RelayPaths.check(pngPath), (int) page, (int) width, (int) height);
          }
        });
  }

  /** One PDF call on the worker. */
  private interface PdfWork {
    Object run() throws Exception;
  }

  /** Runs `work` on the worker: its value resolves, a {@link PdfPages.Refused} rejects with its code. */
  private void runPdf(final Promise promise, final PdfWork work) {
    worker.execute(
        new Runnable() {
          @Override
          public void run() {
            try {
              promise.resolve(work.run());
            } catch (PdfPages.Refused refused) {
              promise.reject(refused.code, refused.code);
            } catch (Throwable error) {
              reject(promise, error);
            }
          }
        });
  }

  /** Resolves with the file's UTF-8 text, or null when it does not exist. */
  @ReactMethod
  public void readText(final String path, final Promise promise) {
    worker.execute(
        new Runnable() {
          @Override
          public void run() {
            try {
              promise.resolve(TextFiles.read(RelayPaths.check(path)));
            } catch (Throwable error) {
              reject(promise, error);
            }
          }
        });
  }

  /** Replaces the file with `text` in one rename, making its folder when needed. */
  @ReactMethod
  public void writeText(final String path, final String text, final Promise promise) {
    worker.execute(
        new Runnable() {
          @Override
          public void run() {
            try {
              TextFiles.write(RelayPaths.check(path), text);
              promise.resolve(null);
            } catch (Throwable error) {
              reject(promise, error);
            }
          }
        });
  }

  /** Resolves with our fingerprint, making the identity in `folder` when needed. */
  @ReactMethod
  public void identity(final String folder, final Promise promise) {
    worker.execute(
        new Runnable() {
          @Override
          public void run() {
            try {
              promise.resolve(Identity.load(new File(folder)).fingerprint);
            } catch (Throwable error) {
              reject(promise, error);
            }
          }
        });
  }

  /**
   * Starts the receiver on `port` and the multicast answer; resolves with our fingerprint.
   * `info` answers `/info` and `/register`; `announce` and `answer` are the multicast texts.
   */
  @ReactMethod
  public void startReceive(
      final String identityFolder,
      final String fileFolder,
      final double port,
      final String group,
      final String info,
      final String announce,
      final String answer,
      final Promise promise) {
    worker.execute(
        new Runnable() {
          @Override
          public void run() {
            try {
              closeReceiver();
              arrivals.clear();
              decisions.clear();
              browserAnswers.clear();
              Identity identity = Identity.load(new File(identityFolder));
              receiver =
                  new Receiver(
                      Receiver.tlsSocket(identity, null, (int) port),
                      info,
                      new File(fileFolder),
                      new Receiver.Decider() {
                        @Override
                        public Receiver.Decision decide(String body, String sessionId, String token)
                            throws Exception {
                          WritableMap offer = Arguments.createMap();
                          offer.putString("kind", "offer");
                          offer.putString("body", body);
                          offer.putString("sessionId", sessionId);
                          offer.putString("token", token);
                          arrivals.add(offer);
                          Receiver.Decision decision =
                              decisions.poll(Timeouts.DECIDE_MS, TimeUnit.MILLISECONDS);
                          if (decision == null) {
                            throw new SocketTimeoutException("no decision");
                          }
                          return decision;
                        }
                      },
                      new Receiver.Sink() {
                        @Override
                        public void received(String path) {
                          WritableMap file = Arguments.createMap();
                          file.putString("kind", "file");
                          file.putString("path", path);
                          arrivals.add(file);
                        }

                        @Override
                        public void cancelled() {
                          WritableMap cancel = Arguments.createMap();
                          cancel.putString("kind", "cancel");
                          arrivals.add(cancel);
                        }
                      });
              startMulticast(group, (int) port, announce, answer, identity.fingerprint);
              startBrowser(new File(identityFolder));
              promise.resolve(identity.fingerprint);
            } catch (Throwable error) {
              closeReceiver();
              reject(promise, error);
            }
          }
        });
  }

  /**
   * The tablet's Wi-Fi address, such as 192.168.1.20, or null with none: the Receive view shows it, so a
   * person types it in Ink Pages in the browser (#493).
   */
  @ReactMethod
  public void wifiAddress(final Promise promise) {
    worker.execute(
        new Runnable() {
          @Override
          public void run() {
            try {
              InetAddress address = Handover.lanAddress();
              promise.resolve(address == null ? null : address.getHostAddress());
            } catch (Throwable error) {
              reject(promise, error);
            }
          }
        });
  }

  /** Resolves with the next arrival (`offer`, `file`, `cancel`, `stopped`), or null at the timeout. */
  @ReactMethod
  public void nextReceived(final double timeoutMs, final Promise promise) {
    // Its own thread: the worker must stay free for `answer`.
    new Thread(
            new Runnable() {
              @Override
              public void run() {
                try {
                  promise.resolve(arrivals.poll((long) timeoutMs, TimeUnit.MILLISECONDS));
                } catch (Throwable error) {
                  reject(promise, error);
                }
              }
            },
            "relay-next")
        .start();
  }

  /** The decision on the last offer; `fileId` null when no upload follows. */
  @ReactMethod
  public void answer(
      final double status,
      final String body,
      final String fileId,
      final String extension,
      final Promise promise) {
    decisions.add(new Receiver.Decision((int) status, body, fileId, extension));
    promise.resolve(true);
  }

  /**
   * The answer to the browser request `seq` (#972): the inner JSON, with its `status`, the note to send
   * after it, or null, and whether the pairing ends. A note outside Device Link's folders is refused.
   */
  @ReactMethod
  public void answerBrowser(
      final String seq, final String body, final String filePath, final boolean forget, final Promise promise) {
    File file = null;
    String json = body;
    if (filePath != null) {
      try {
        file = RelayPaths.check(filePath);
      } catch (RelayPaths.Refused refused) {
        json = "{\"status\":403,\"refusal\":\"outside-roots\"}";
      }
    }
    browserAnswers.add(new Object[] {seq, new BrowserLink.Answer(json, file, forget)});
    promise.resolve(true);
  }

  /** Stops receiving; a waiting `nextReceived` resolves with `stopped`. */
  @ReactMethod
  public void stopReceive(final Promise promise) {
    worker.execute(
        new Runnable() {
          @Override
          public void run() {
            WritableMap stopped = Arguments.createMap();
            stopped.putString("kind", "stopped");
            try {
              closeReceiver();
            } catch (Throwable error) {
              // Settle the promise on every path: an unsettled one leaves the view open (#164).
              arrivals.add(stopped);
              reject(promise, error);
              return;
            }
            arrivals.add(stopped);
            promise.resolve(true);
          }
        });
  }

  /**
   * Opens the one-time token page of {@link Handover} on the Wi-Fi address for
   * {@link Handover#WINDOW_MS} (#714) and resolves with `{url, verifier, challenge}`, the last two a new
   * PKCE pair for an OAuth sign-in (#770); `page` and `done` are its HTML. The one accepted token comes
   * as the event `handoverToken` (`{token}`), an OAuth redirect as `handoverCallback` (`{code, state,
   * error}`), the window's end as `handoverEnded`.
   * Rejects with `NO_WIFI` when the tablet has no site-local address. Never logs the URL or a token.
   */
  @ReactMethod
  public void startHandover(
      final String page, final String done, final String old, final String late, final Promise promise) {
    worker.execute(
        new Runnable() {
          @Override
          public void run() {
            try {
              closeHandover();
              InetAddress address = Handover.lanAddress();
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
              reject(promise, error);
            }
          }
        });
  }

  /** Closes the token page; its URL answers nothing after. */
  /** Sends the taken redirect's result page with its HTTP status (#770); nothing when none waits. */
  @ReactMethod
  public void answerHandover(final int status, final String html, final Promise promise) {
    Handover current = handover;
    if (current != null) {
      current.answer(status, html);
    }
    promise.resolve(current != null);
  }

  @ReactMethod
  public void stopHandover(final Promise promise) {
    worker.execute(
        new Runnable() {
          @Override
          public void run() {
            closeHandover();
            promise.resolve(true);
          }
        });
  }

  /** NativeEventEmitter's bookkeeping: the handover's events go out with or without it. */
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

  /** Our TLS server for a discovery's `/register`, or null when it cannot start. */
  private static ServerSocket registerSocket(String identityFolder, int port) {
    if (identityFolder == null) {
      return null;
    }
    try {
      return Receiver.tlsSocket(Identity.load(new File(identityFolder)), null, port);
    } catch (Throwable unavailable) {
      // Discovery still hears multicast answers.
      return null;
    }
  }

  private void startMulticast(
      String group, final int port, final String announce, final String answer,
      final String fingerprint) throws java.io.IOException {
    WifiManager wifi =
        (WifiManager)
            getReactApplicationContext().getApplicationContext().getSystemService(Context.WIFI_SERVICE);
    if (wifi != null) {
      multicastLock = wifi.createMulticastLock("relay-receive");
      multicastLock.setReferenceCounted(false);
      multicastLock.acquire();
    }
    final InetAddress address = InetAddress.getByName(group);
    final MulticastSocket socket = new MulticastSocket(port);
    socket.joinGroup(address);
    multicast = socket;
    new Thread(
            new Runnable() {
              @Override
              public void run() {
                try {
                  Discovery.answer(socket, address, port, announce, answer, fingerprint);
                } catch (Throwable ignored) {
                  // Without multicast a sender still reaches us by `/register` or by address.
                }
              }
            },
            "relay-multicast")
        .start();
  }

  /**
   * Ink Pages' extension over Wi-Fi (#972), with the receiver's lifetime: each code, pairing end and
   * decrypted request goes to the arrivals, and a request waits {@link Timeouts#DECIDE_MS} for its
   * answer. A port already taken leaves the receiver running and says `browser-off`.
   */
  private void startBrowser(File folder) {
    try {
      browser =
          new BrowserLink(
              HttpRequests.plainSocket(null, BrowserLink.PORT),
              folder,
              new BrowserLink.Handler() {
                @Override
                public void code(String code) {
                  WritableMap event = Arguments.createMap();
                  event.putString("kind", "browser-code");
                  event.putString("code", code);
                  arrivals.add(event);
                }

                @Override
                public void ended(boolean paired, boolean locked) {
                  WritableMap event = Arguments.createMap();
                  event.putString("kind", "browser-ended");
                  event.putBoolean("paired", paired);
                  event.putBoolean("locked", locked);
                  arrivals.add(event);
                }

                @Override
                public BrowserLink.Answer call(String json) throws InterruptedException {
                  String seq = Long.toString(browserSeq.incrementAndGet());
                  WritableMap request = Arguments.createMap();
                  request.putString("kind", "browser");
                  request.putString("seq", seq);
                  request.putString("body", json);
                  arrivals.add(request);
                  long until = System.currentTimeMillis() + Timeouts.DECIDE_MS;
                  for (long left = Timeouts.DECIDE_MS; left > 0; left = until - System.currentTimeMillis()) {
                    Object[] answer = browserAnswers.poll(left, TimeUnit.MILLISECONDS);
                    // An answer to a request that already timed out is dropped, never given to the next.
                    if (answer != null && seq.equals(answer[0])) {
                      return (BrowserLink.Answer) answer[1];
                    }
                  }
                  return null;
                }
              });
    } catch (java.io.IOException taken) {
      WritableMap off = Arguments.createMap();
      off.putString("kind", "browser-off");
      arrivals.add(off);
    }
  }

  private void closeReceiver() {
    if (browser != null) {
      browser.close();
      browser = null;
    }
    if (receiver != null) {
      receiver.close();
      receiver = null;
    }
    if (multicast != null) {
      multicast.close();
      multicast = null;
    }
    if (multicastLock != null && multicastLock.isHeld()) {
      multicastLock.release();
    }
    multicastLock = null;
  }

  /**
   * The file at `path` when {@link RelayPaths} lets the module touch it (#302); else null, with
   * `promise` rejected by the refusal's code.
   */
  private static File guarded(String path, Promise promise) {
    try {
      return RelayPaths.check(path);
    } catch (RelayPaths.Refused refused) {
      promise.reject(refused.code, refused.getMessage());
      return null;
    }
  }

  private static void reject(Promise promise, Throwable error) {
    String code =
        error instanceof RelayPaths.Refused
            ? ((RelayPaths.Refused) error).code
            : PinnedClient.identityChanged(error)
                ? "IDENTITY"
                : PinnedClient.noAnswer(error)
                    ? "NO_ANSWER"
                    : error instanceof SocketTimeoutException ? "TIMEOUT" : "IO";
    promise.reject(code, PinnedClient.describe(error));
  }
}
