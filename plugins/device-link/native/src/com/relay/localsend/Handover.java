package com.relay.localsend;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.io.UnsupportedEncodingException;
import java.net.HttpURLConnection;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.NetworkInterface;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.SocketException;
import java.net.SocketTimeoutException;
import java.net.URLDecoder;
import java.nio.charset.Charset;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;

/**
 * A one-time page on the local network that takes one account token from a phone (#714, owner
 * D173 B): Device Link shows its URL as a QR code, the phone opens it, pastes the token and sends
 * it. Plain HTTP, since a phone browser shows a full-page warning for the tablet's self-signed
 * certificate; the bounds are the 128-bit random path, the window, the single accept and the LAN
 * peer check, which `docs/security.md` records.
 *
 * <p>`GET <path>` serves the page JavaScript gave; `POST <path>` takes the form field `token`, at most
 * {@link #MAX_BODY_BYTES}: an empty one answers 400 with the page again, the first other one 200 with
 * the done page and goes to the {@link Sink}; every later request to the path answers 410. Any
 * other path answers 404, a larger body 413, a peer off the LAN 403. The window closes the listener.
 *
 * <p>The listener also takes one OAuth redirect (#770): `GET /callback/<service>?state=…&code=…` (or
 * `error=…`), which the static page
 * `inktools.martonpaulo.com/callback/<service>/` forwards from the service. It is taken only when the
 * state ends with this page's 32 secret hex digits and only once: any other state, or a second
 * redirect, answers 400 with the `old` page. The taken one goes to {@link Sink#callback}, and its
 * answer waits for {@link #answer}, the result page JavaScript makes once it has checked `state` and
 * exchanged the code, at most {@link #ANSWER_MS}, else 502 with the `late` page. The pages and their
 * statuses follow Workbench's URL standard (`url-standard.md`, workbench#2547). {@link #pkce} gives the verifier and its S256 challenge for that sign-in.
 * Pure Java, so the JVM test runs it on loopback. Never logs a body, the path, a code or a token.
 */
public final class Handover {
  /** The largest form body taken; a token is under 100 bytes. */
  public static final int MAX_BODY_BYTES = 4 * 1024;

  /** How long the page is open at most: five minutes, then the listener closes (#714). */
  public static final long WINDOW_MS = 5L * 60 * 1000;

  /** Random bytes in the path: 128 bits, so only the phone that read the code finds it. */
  static final int PATH_BYTES = 16;

  private static final Charset UTF_8 = Charset.forName("UTF-8");
  private static final SecureRandom RANDOM = new SecureRandom();
  private static final String FIELD = "token=";

  /** The return path of every OAuth sign-in, `/callback/<service>` (Workbench's url-standard.md, workbench#2547). */
  static final String CALLBACK_PREFIX = "/callback/";

  /** How long a taken redirect waits for JavaScript's result page: two read windows, the code exchange's time. */
  static final long ANSWER_MS = 2L * Timeouts.RECEIVER_READ_MS;

  /** Random bytes of a PKCE verifier: 32, so 43 base64url characters (RFC 7636 section 4.1). */
  static final int VERIFIER_BYTES = 32;

  /** Told of the one accepted token or redirect, and when the window closed the listener first. */
  public interface Sink {
    void token(String token);

    /** The OAuth redirect's fields; each is empty when the query lacks it. */
    void callback(String code, String state, String error);

    void expired();
  }

  private final ServerSocket server;
  private final String path;
  private final String page;
  private final String done;
  private final String old;
  private final String late;
  private final LinkedBlockingQueue<Object[]> answers = new LinkedBlockingQueue<>();
  private volatile long answerMs = ANSWER_MS;
  private final Sink sink;
  private final long closesAt;
  private final Thread thread;
  private boolean taken;

  /**
   * Starts serving on `server` for `windowMs`; `page` is the form, `done` the answer to the
   * accepted token, `old` the answer to a redirect that is not this sign-in's, `late` the answer when
   * JavaScript gives no result page in time; all whole HTML documents.
   */
  public Handover(
      ServerSocket server, String page, String done, String old, String late, Sink sink, long windowMs) {
    this.server = server;
    this.path = "/" + randomHex(PATH_BYTES);
    this.page = page;
    this.done = done;
    this.old = old;
    this.late = late;
    this.sink = sink;
    this.closesAt = System.currentTimeMillis() + windowMs;
    this.thread =
        new Thread(
            new Runnable() {
              @Override
              public void run() {
                serve();
              }
            },
            "relay-handover");
    thread.setDaemon(true);
    thread.start();
  }

  /** A plain server socket on `bind`, port 0 picking a free one. */
  public static ServerSocket plainSocket(InetAddress bind, int port) throws IOException {
    ServerSocket socket = new ServerSocket();
    socket.setReuseAddress(true);
    socket.bind(new java.net.InetSocketAddress(bind, port));
    return socket;
  }

  /**
   * The tablet's site-local IPv4 address, the one a phone on the same Wi-Fi reaches; null with none.
   * The Wi-Fi interface wins over a USB network or a VPN that is up too (#493).
   */
  public static InetAddress lanAddress() throws SocketException {
    Map<String, List<InetAddress>> faces = new LinkedHashMap<>();
    for (NetworkInterface face : Collections.list(NetworkInterface.getNetworkInterfaces())) {
      if (face.isUp() && !face.isLoopback()) {
        faces.put(face.getName(), Collections.list(face.getInetAddresses()));
      }
    }
    return lanAddress(faces);
  }

  /** The first site-local IPv4 address of a `wlan` interface, else of any one, in the given order. */
  static InetAddress lanAddress(Map<String, List<InetAddress>> faces) {
    InetAddress other = null;
    for (Map.Entry<String, List<InetAddress>> face : faces.entrySet()) {
      for (InetAddress address : face.getValue()) {
        if (address instanceof Inet4Address && address.isSiteLocalAddress()) {
          if (face.getKey().startsWith("wlan")) {
            return address;
          }
          if (other == null) {
            other = address;
          }
        }
      }
    }
    return other;
  }

  /** The page's URL on `host`, for the QR code. */
  public String url(String host) {
    return "http://" + host + ":" + server.getLocalPort() + path;
  }

  public int port() {
    return server.getLocalPort();
  }

  /** The result page of the taken redirect, with its HTTP status; the waiting answer sends it. */
  public void answer(int status, String html) {
    answers.offer(new Object[] {status, html});
  }

  /** A shorter wait for the result page, so the JVM test sees the late answer quickly. */
  void answerWithin(long ms) {
    answerMs = ms;
  }

  /** Stops serving; a closed handover answers nothing. */
  public void close() {
    try {
      server.close();
    } catch (IOException ignored) {
      // Closing is best effort.
    }
    thread.interrupt();
  }

  private void serve() {
    while (!server.isClosed()) {
      long left = closesAt - System.currentTimeMillis();
      Socket socket;
      try {
        if (left <= 0) {
          throw new SocketTimeoutException("the window closed");
        }
        server.setSoTimeout((int) Math.min(left, Integer.MAX_VALUE));
        socket = server.accept();
      } catch (SocketTimeoutException late) {
        close();
        sink.expired();
        return;
      } catch (IOException closed) {
        return;
      }
      try {
        socket.setSoTimeout(Timeouts.RECEIVER_READ_MS);
        handle(socket);
      } catch (Exception dropped) {
        // A broken connection ends that request only.
      } finally {
        try {
          socket.close();
        } catch (IOException ignored) {
          // Closing is best effort.
        }
      }
    }
  }

  private void handle(Socket socket) throws IOException {
    OutputStream out = socket.getOutputStream();
    if (!Receiver.isLocalPeer(socket.getInetAddress())) {
      respond(out, HttpURLConnection.HTTP_FORBIDDEN, "");
      return;
    }
    InputStream in = socket.getInputStream();
    Receiver.Request request = Receiver.readHead(in);
    if (request == null) {
      respond(out, HttpURLConnection.HTTP_BAD_REQUEST, "");
      return;
    }
    if (isCallbackPath(request)) {
      synchronized (this) {
        if (taken || !isOwnState(request)) {
          respond(out, HttpURLConnection.HTTP_BAD_REQUEST, old);
          return;
        }
        taken = true;
      }
      sink.callback(field(request, "code"), field(request, "state"), field(request, "error"));
      Object[] result;
      try {
        result = answers.poll(answerMs, TimeUnit.MILLISECONDS);
      } catch (InterruptedException closed) {
        result = null;
      }
      if (result == null) {
        respond(out, HttpURLConnection.HTTP_BAD_GATEWAY, late);
      } else {
        respond(out, (Integer) result[0], (String) result[1]);
      }
      return;
    }
    if (!request.path.equals(path)) {
      respond(out, HttpURLConnection.HTTP_NOT_FOUND, "");
      return;
    }
    boolean post = request.method.equals("POST");
    if (!post && !request.method.equals("GET")) {
      respond(out, HttpURLConnection.HTTP_BAD_METHOD, "");
      return;
    }
    synchronized (this) {
      if (taken) {
        respond(out, HttpURLConnection.HTTP_GONE, "");
        return;
      }
    }
    if (!post) {
      respond(out, HttpURLConnection.HTTP_OK, page);
      return;
    }
    ByteArrayOutputStream body = new ByteArrayOutputStream();
    if (!Receiver.copyBody(in, request, body, MAX_BODY_BYTES)) {
      respond(out, HttpURLConnection.HTTP_ENTITY_TOO_LARGE, "");
      return;
    }
    String token = tokenOf(new String(body.toByteArray(), UTF_8));
    if (token.isEmpty()) {
      respond(out, HttpURLConnection.HTTP_BAD_REQUEST, page);
      return;
    }
    synchronized (this) {
      if (taken) {
        respond(out, HttpURLConnection.HTTP_GONE, "");
        return;
      }
      taken = true;
    }
    respond(out, HttpURLConnection.HTTP_OK, done);
    sink.token(token);
  }

  /** The form's `token` field, URL-decoded and trimmed, so a pasted line break goes; empty when absent. */
  static String tokenOf(String form) {
    for (String pair : form.split("&")) {
      if (pair.startsWith(FIELD)) {
        try {
          return URLDecoder.decode(pair.substring(FIELD.length()), "UTF-8").trim();
        } catch (IllegalArgumentException | UnsupportedEncodingException malformed) {
          return "";
        }
      }
    }
    return "";
  }

  /** True for `GET /callback/<service>`, a service name of lowercase letters. */
  private static boolean isCallbackPath(Receiver.Request request) {
    if (!request.method.equals("GET") || !request.path.startsWith(CALLBACK_PREFIX)) {
      return false;
    }
    String service = request.path.substring(CALLBACK_PREFIX.length());
    return !service.isEmpty() && service.matches("[a-z]+");
  }

  /**
   * True when the state ends with `.` and this page's secret, compared in constant time, so a guess
   * learns nothing from the answer's timing.
   */
  private boolean isOwnState(Receiver.Request request) {
    String state = field(request, "state");
    String secret = "." + path.substring(1);
    if (state.length() <= secret.length()) {
      return false;
    }
    byte[] tail = state.substring(state.length() - secret.length()).getBytes(UTF_8);
    return MessageDigest.isEqual(tail, secret.getBytes(UTF_8));
  }

  private static String field(Receiver.Request request, String name) {
    String value = request.query.get(name);
    return value == null ? "" : value;
  }

  /**
   * A new PKCE pair: `{verifier, challenge}`, the challenge being base64url(SHA-256(verifier)) with
   * no padding (RFC 7636 section 4.2, S256).
   */
  public static String[] pkce() {
    byte[] bytes = new byte[VERIFIER_BYTES];
    RANDOM.nextBytes(bytes);
    String verifier = base64Url(bytes);
    return new String[] {verifier, challenge(verifier)};
  }

  /** The S256 challenge of `verifier`. */
  static String challenge(String verifier) {
    try {
      return base64Url(MessageDigest.getInstance("SHA-256").digest(verifier.getBytes(UTF_8)));
    } catch (NoSuchAlgorithmException missing) {
      throw new IllegalStateException("SHA-256 is missing", missing);
    }
  }

  private static final String BASE64URL =
      "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
  /** Base64 reads 3 bytes, 24 bits, as 4 characters of 6 bits each. */
  private static final int GROUP_BYTES = 3;
  private static final int CHAR_BITS = 6;
  private static final int GROUP_BITS = GROUP_BYTES * Byte.SIZE;

  /** Base64url with no padding (RFC 4648 section 5), written out as no Base64 class is on every API level. */
  static String base64Url(byte[] bytes) {
    StringBuilder text = new StringBuilder();
    for (int i = 0; i < bytes.length; i += GROUP_BYTES) {
      int left = Math.min(GROUP_BYTES, bytes.length - i);
      int chunk = 0;
      for (int k = 0; k < left; k++) {
        chunk |= (bytes[i + k] & 0xff) << (GROUP_BITS - Byte.SIZE * (k + 1));
      }
      for (int j = 0; j <= left; j++) {
        text.append(BASE64URL.charAt((chunk >> (GROUP_BITS - CHAR_BITS * (j + 1))) & 0x3f));
      }
    }
    return text.toString();
  }

  private static void respond(OutputStream out, int status, String body) throws IOException {
    byte[] bytes = body.getBytes(UTF_8);
    String head =
        "HTTP/1.1 "
            + status
            + " "
            + reason(status)
            + "\r\nContent-Type: text/html; charset=utf-8"
            + "\r\nContent-Length: "
            + bytes.length
            // The page posts only to itself, loads nothing, and is never cached or referred.
            + "\r\nContent-Security-Policy: default-src 'none'; style-src 'unsafe-inline'; form-action 'self'"
            + "\r\nCache-Control: no-store\r\nReferrer-Policy: no-referrer\r\nX-Content-Type-Options: nosniff"
            + "\r\nConnection: close\r\n\r\n";
    try {
      out.write(head.getBytes(UTF_8));
      out.write(bytes);
      out.flush();
    } catch (SocketException gone) {
      // The phone left; nothing to tell it.
    }
  }

  private static String reason(int status) {
    switch (status) {
      case HttpURLConnection.HTTP_OK:
        return "OK";
      case HttpURLConnection.HTTP_BAD_REQUEST:
        return "Bad Request";
      case HttpURLConnection.HTTP_FORBIDDEN:
        return "Forbidden";
      case HttpURLConnection.HTTP_NOT_FOUND:
        return "Not Found";
      case HttpURLConnection.HTTP_BAD_METHOD:
        return "Method Not Allowed";
      case HttpURLConnection.HTTP_GONE:
        return "Gone";
      case HttpURLConnection.HTTP_ENTITY_TOO_LARGE:
        return "Payload Too Large";
      case HttpURLConnection.HTTP_BAD_GATEWAY:
        return "Bad Gateway";
      default:
        return "Error";
    }
  }

  private static String randomHex(int count) {
    byte[] bytes = new byte[count];
    RANDOM.nextBytes(bytes);
    StringBuilder text = new StringBuilder();
    for (byte b : bytes) {
      text.append(String.format(Locale.ROOT, "%02x", b & 0xff));
    }
    return text.toString();
  }
}
