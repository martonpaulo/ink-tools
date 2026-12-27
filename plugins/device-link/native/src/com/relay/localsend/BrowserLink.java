package com.relay.localsend;

import com.inktools.http.HttpRequests;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FilterInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.SocketException;
import java.net.SocketTimeoutException;
import java.nio.ByteBuffer;
import java.nio.charset.Charset;
import java.nio.file.Files;
import java.security.GeneralSecurityException;
import java.security.KeyFactory;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.MessageDigest;
import java.security.PublicKey;
import java.security.SecureRandom;
import java.security.interfaces.ECPublicKey;
import java.security.spec.ECGenParameterSpec;
import java.security.spec.X509EncodedKeySpec;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;
import java.util.regex.Pattern;
import javax.crypto.Cipher;
import javax.crypto.KeyAgreement;
import javax.crypto.Mac;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;

/**
 * Ink Pages' browser extension reaches the tablet over Wi-Fi through this listener (#972): plain HTTP,
 * since Brave refuses the tablet's self-signed certificate, with every request and answer after the
 * pairing encrypted and authenticated by a key the pairing made. The answer is the body of the same
 * request, as an extension can listen on no port. The protocol, and what an attacker on the same Wi-Fi
 * can and cannot do, is in `docs/security.md` › Ink Pages over Wi-Fi.
 *
 * <p>Pairing, `POST /inktools/v1/pair`: ECDH on P-256, then the six-digit code the tablet shows is
 * proven one bit at a time with commitments, the passkey method of Bluetooth's Secure Simple Pairing,
 * so a recording of the pairing gives neither the key nor a way to guess the code offline. Calls,
 * `POST /inktools/v1/call`: AES-256-GCM both ways, a counter against replay, and the request's counter
 * in the answer's additional data. What a call does is the {@link Handler}'s choice, in TypeScript.
 *
 * <p>Pure Java, so the JVM test runs it on loopback. Never logs; never puts a key, a code, a counter, a
 * path or a body in an answer it did not encrypt.
 */
public final class BrowserLink {
  /** The listener's port: the LocalSend port's neighbour, which the extension also knows. */
  public static final int PORT = 53318;
  static final String PAIR_PATH = "/inktools/v1/pair";
  static final String CALL_PATH = "/inktools/v1/call";

  /** How long a pairing may take from its start: the life of the code on the screen. */
  public static final long PAIR_MS = Timeouts.BROWSER_PAIR_MS;
  /** Failed pairings before pairing is locked until the listener starts again. */
  public static final int MAX_FAILURES = 3;
  /** Browsers kept paired at once; a new one past this replaces the one used longest ago. */
  public static final int MAX_PAIRINGS = 4;
  /** The bits of a six-digit code: 10^6 < 2^20. */
  static final int ROUNDS = 20;
  static final int CODE_DIGITS = 6;
  static final int CODES = (int) Math.pow(10, CODE_DIGITS);
  /** A request's whole time on the connection, past which it is dropped. */
  static final long REQUEST_MS = Timeouts.BROWSER_REQUEST_MS;
  /** How long a refused request's unread body is dropped. */
  private static final long DROP_MS = 1000;
  /** The largest call body: the queue's largest change (`queue.js`, 1 MiB) and the framing. */
  public static final int MAX_CALL_BYTES = 1024 * 1024 + 1024;
  /** The largest JSON in an answer, as the receiver's. */
  public static final int MAX_ANSWER_JSON = Protocol.MAX_MESSAGE_BYTES;
  /** The largest note a pull sends, as the receiver takes. */
  public static final long MAX_NOTE_BYTES = Receiver.MAX_FILE_BYTES;

  static final String LABEL = "inktools-browser/1 ";
  static final int KEY_BYTES = 91;
  static final int ID_BYTES = 16;
  static final int NONCE_BYTES = 16;
  static final int MAC_BYTES = 32;
  static final int IV_BYTES = 12;
  static final int COUNTER_BYTES = 8;
  static final int TAG_BYTES = 16;
  static final int TAG_BITS = TAG_BYTES * Byte.SIZE;
  /** The 4-byte length in front of a plain text's JSON. */
  static final int FRAME_BYTES = Integer.SIZE / Byte.SIZE;
  /** The fields of a line of the pairings file. */
  static final int PAIRING_FIELDS = 5;
  static final byte START = 0;
  static final byte ROUND = 1;
  static final int START_BYTES = 1 + KEY_BYTES;
  static final int ROUND_BYTES = 1 + ID_BYTES + 1 + NONCE_BYTES + MAC_BYTES;
  static final String PAIRINGS_FILE = "browser-pairings.txt";
  static final String NO_ORIGIN = "-";
  /** WebDAV's Locked, which HttpURLConnection does not name: pairing is off after too many failures. */
  static final int LOCKED = 423;
  private static final String CRLF = "\r\n";
  private static final String CLOSE = "Connection: close";
  /** The one origin taken besides none: a browser extension's, never a web page's. */
  static final Pattern EXTENSION_ORIGIN = Pattern.compile("chrome-extension://[a-p]{32}");

  private static final Charset UTF_8 = Charset.forName("UTF-8");
  private static final SecureRandom RANDOM = new SecureRandom();

  /** What a call answered: the inner JSON, which carries its own `status`, and a note to send after it. */
  public static final class Answer {
    public final String json;
    public final File file;
    public final boolean forget;

    public Answer(String json, File file, boolean forget) {
      this.json = json;
      this.file = file;
      this.forget = forget;
    }
  }

  /** TypeScript's side: it shows the code and decides each call. */
  public interface Handler {
    /** A pairing started: the tablet shows `code` to the person. */
    void code(String code);

    /** A pairing ended: `paired`, or failed and `locked` after too many failures. */
    void ended(boolean paired, boolean locked);

    /** One decrypted request, as JSON; null when no answer came in time. */
    Answer call(String json) throws Exception;
  }

  /** One paired browser, as the pairings file keeps it. */
  static final class Pairing {
    final byte[] id;
    final byte[] key;
    final String origin;
    long counter;
    long used;

    Pairing(byte[] id, byte[] key, String origin, long counter, long used) {
      this.id = id;
      this.key = key;
      this.origin = origin;
      this.counter = counter;
      this.used = used;
    }
  }

  /** The pairing under way: its keys, the code and each side's commitment of the round. */
  private static final class Session {
    final byte[] sid;
    final byte[] pkE;
    final byte[] pkT;
    final byte[] dh;
    final int code;
    final String origin;
    final long until;
    int round;
    byte[] ca;
    byte[] nb;

    Session(byte[] sid, byte[] pkE, byte[] pkT, byte[] dh, int code, String origin, long until) {
      this.sid = sid;
      this.pkE = pkE;
      this.pkT = pkT;
      this.dh = dh;
      this.code = code;
      this.origin = origin;
      this.until = until;
    }
  }

  /** An answer with no encrypted body: a refusal, its status alone. */
  static final class Refusal extends Exception {
    final int status;

    Refusal(int status) {
      super("refused " + status);
      this.status = status;
    }
  }

  private final ServerSocket server;
  private final File folder;
  private final Handler handler;
  private final Thread thread;
  private Session session;
  private int failures;
  private volatile long now = -1;

  /** Starts serving on `server`; the pairings live in `folder`, the plugin's private folder. */
  public BrowserLink(ServerSocket server, File folder, Handler handler) {
    this.server = server;
    this.folder = folder;
    this.handler = handler;
    this.thread = new Thread(this::serve, "relay-browser");
    thread.setDaemon(true);
    thread.start();
  }

  public int port() {
    return server.getLocalPort();
  }

  /** Stops serving; a pairing under way ends with it. */
  public void close() {
    try (ServerSocket closing = server) {
      thread.interrupt();
      synchronized (this) {
        session = null;
      }
    } catch (IOException ignored) {
      // Closing is best effort.
    }
  }

  /** The JVM test moves the clock; -1 is the system's. */
  void clock(long at) {
    now = at;
  }

  private long time() {
    return now < 0 ? System.currentTimeMillis() : now;
  }

  private void serve() {
    while (!server.isClosed()) {
      Socket accepted;
      try {
        accepted = server.accept();
      } catch (IOException closed) {
        return;
      }
      try (Socket socket = accepted) {
        handle(socket);
      } catch (Exception dropped) {
        // A broken connection ends that request only.
      }
    }
  }

  private void handle(Socket socket) throws Exception {
    socket.setSoTimeout(HttpRequests.READ_MS);
    InputStream in = new Deadline(socket, System.currentTimeMillis() + REQUEST_MS);
    OutputStream out = socket.getOutputStream();
    if (!HttpRequests.isLocalPeer(socket.getInetAddress())) {
      respond(out, HttpURLConnection.HTTP_FORBIDDEN, null, null);
      return;
    }
    HttpRequests.Request request = HttpRequests.readHead(in);
    if (request == null) {
      respond(out, HttpURLConnection.HTTP_BAD_REQUEST, null, null);
      return;
    }
    String origin = request.headers.get("origin");
    // Before any body: a web page in the person's browser, or a name that rebinds to the tablet.
    if (!originTaken(origin) || !hostTaken(request.headers.get("host"), socket)) {
      refuseUnread(socket, HttpURLConnection.HTTP_FORBIDDEN, null);
      return;
    }
    String allowed = origin == null ? null : origin;
    boolean known = request.path.equals(PAIR_PATH) || request.path.equals(CALL_PATH);
    if (!known) {
      refuseUnread(socket, HttpURLConnection.HTTP_NOT_FOUND, allowed);
      return;
    }
    if (request.method.equals("OPTIONS")) {
      respondPreflight(out, allowed);
      return;
    }
    if (!request.method.equals("POST")) {
      refuseUnread(socket, HttpURLConnection.HTTP_BAD_METHOD, allowed);
      return;
    }
    byte[] body =
        readBody(
            in, request, request.path.equals(PAIR_PATH) ? Math.max(START_BYTES, ROUND_BYTES) : MAX_CALL_BYTES);
    if (body == null) {
      refuseUnread(socket, HttpURLConnection.HTTP_ENTITY_TOO_LARGE, allowed);
      return;
    }
    byte[] answer;
    try {
      answer = request.path.equals(PAIR_PATH) ? pair(body, origin) : call(body, origin);
    } catch (Refusal refusal) {
      respond(out, refusal.status, null, allowed);
      return;
    }
    respond(out, HttpURLConnection.HTTP_OK, answer, allowed);
  }

  /** No `Origin` (a program, or a request the browser makes for an extension), or an extension's. */
  static boolean originTaken(String origin) {
    return origin == null || EXTENSION_ORIGIN.matcher(origin).matches();
  }

  /** `Host` is exactly the IPv4 address and port the connection reached: a rebound name is not. */
  static boolean hostTaken(String host, Socket socket) {
    InetAddress local = socket.getLocalAddress();
    return host != null && host.equals(local.getHostAddress() + ":" + socket.getLocalPort());
  }

  // MARK: Pairing

  private byte[] pair(byte[] body, String origin) throws Exception {
    if (body.length == START_BYTES && body[0] == START) {
      return start(Arrays.copyOfRange(body, 1, START_BYTES), origin);
    }
    if (body.length == ROUND_BYTES && body[0] == ROUND) {
      return round(body, origin);
    }
    throw new Refusal(HttpURLConnection.HTTP_BAD_REQUEST);
  }

  private synchronized byte[] start(byte[] pkE, String origin) throws Exception {
    if (failures >= MAX_FAILURES) {
      throw new Refusal(LOCKED);
    }
    if (session != null && time() <= session.until) {
      throw new Refusal(HttpURLConnection.HTTP_CONFLICT);
    }
    session = null;
    PublicKey theirs = publicKey(pkE);
    KeyPairGenerator generator = KeyPairGenerator.getInstance("EC");
    generator.initialize(new ECGenParameterSpec("secp256r1"), RANDOM);
    KeyPair ours = generator.generateKeyPair();
    byte[] dh;
    try {
      KeyAgreement agreement = KeyAgreement.getInstance("ECDH");
      agreement.init(ours.getPrivate());
      agreement.doPhase(theirs, true);
      dh = agreement.generateSecret();
    } catch (java.security.InvalidKeyException otherCurve) {
      throw new Refusal(HttpURLConnection.HTTP_BAD_REQUEST);
    }
    byte[] pkT = ours.getPublic().getEncoded();
    byte[] sid = random(ID_BYTES);
    int code = RANDOM.nextInt(CODES);
    session = new Session(sid, pkE, pkT, dh, code, origin == null ? NO_ORIGIN : origin, time() + PAIR_MS);
    handler.code(String.format(Locale.ROOT, "%06d", code));
    return join(sid, pkT);
  }

  /**
   * Request `i` of 0 to {@link #ROUNDS}: the opening of round `i-1` (zeros at 0) and the commitment of
   * round `i` (zeros at the last). The tablet checks the opening against its own bit before it opens
   * its own nonce, so an answer never tells a bit to someone who did not prove it first.
   */
  private synchronized byte[] round(byte[] body, String origin) throws Exception {
    byte[] sid = Arrays.copyOfRange(body, 1, 1 + ID_BYTES);
    int index = body[1 + ID_BYTES] & 0xff;
    byte[] na = Arrays.copyOfRange(body, 2 + ID_BYTES, 2 + ID_BYTES + NONCE_BYTES);
    byte[] ca = Arrays.copyOfRange(body, 2 + ID_BYTES + NONCE_BYTES, ROUND_BYTES);
    Session current = session;
    if (current == null || !MessageDigest.isEqual(sid, current.sid)) {
      throw new Refusal(HttpURLConnection.HTTP_GONE);
    }
    if (time() > current.until) {
      // Too slow is no wrong code: the session ends and counts no failure.
      session = null;
      handler.ended(false, false);
      throw new Refusal(HttpURLConnection.HTTP_GONE);
    }
    if (!current.origin.equals(origin == null ? NO_ORIGIN : origin) || index != current.round) {
      fail();
      throw new Refusal(HttpURLConnection.HTTP_BAD_REQUEST);
    }
    byte[] opened = new byte[NONCE_BYTES];
    if (index > 0) {
      byte[] expected = commit(na, "extension", current, index - 1, bit(current.code, index - 1));
      if (!MessageDigest.isEqual(expected, current.ca)) {
        fail();
        throw new Refusal(HttpURLConnection.HTTP_FORBIDDEN);
      }
      opened = current.nb;
    }
    if (index == ROUNDS) {
      session = null;
      return join(opened, finish(current));
    }
    current.ca = ca;
    current.nb = random(NONCE_BYTES);
    current.round = index + 1;
    return join(opened, commit(current.nb, "tablet", current, index, bit(current.code, index)));
  }

  /** The code is proven: keeps the pairing and answers its id and the tablet's tag. */
  private byte[] finish(Session done) throws Exception {
    byte[] id = random(ID_BYTES);
    byte[] key =
        hkdf(sha256(join(done.sid, done.pkE, done.pkT)), done.dh, join(label("key"), id));
    List<Pairing> kept = load();
    if (kept.size() >= MAX_PAIRINGS) {
      Pairing oldest = kept.get(0);
      for (Pairing one : kept) {
        oldest = one.used < oldest.used ? one : oldest;
      }
      kept.remove(oldest);
    }
    kept.add(new Pairing(id, key, done.origin, 0, time()));
    save(kept);
    handler.ended(true, false);
    return join(id, hmac(derive(key, id, "confirm"), join(label("tablet"), done.sid)));
  }

  /** Ends the pairing under way as failed; the last failure allowed locks pairing. */
  private void fail() {
    session = null;
    failures += 1;
    handler.ended(false, failures >= MAX_FAILURES);
  }

  /** One side's commitment to bit `index` of the code, bound to this exchange's two keys. */
  static byte[] commit(
      byte[] nonce, String side, byte[] sid, byte[] pkE, byte[] pkT, int index, int bit)
      throws GeneralSecurityException {
    return hmac(
        nonce,
        join(
            label("commit"),
            side.getBytes(UTF_8),
            sid,
            new byte[] {(byte) index},
            pkE,
            pkT,
            new byte[] {(byte) bit}));
  }

  private static byte[] commit(byte[] nonce, String side, Session session, int index, int bit)
      throws GeneralSecurityException {
    return commit(nonce, side, session.sid, session.pkE, session.pkT, index, bit);
  }

  static int bit(int code, int index) {
    return (code >> index) & 1;
  }

  /** A P-256 public key in SPKI form, or a 400 for anything else. */
  static PublicKey publicKey(byte[] spki) throws Refusal {
    try {
      // The length is P-256's alone, and the agreement refuses a point of any other curve.
      PublicKey key = KeyFactory.getInstance("EC").generatePublic(new X509EncodedKeySpec(spki));
      if (spki.length != KEY_BYTES || !(key instanceof ECPublicKey)) {
        throw new Refusal(HttpURLConnection.HTTP_BAD_REQUEST);
      }
      return key;
    } catch (GeneralSecurityException notAKey) {
      throw new Refusal(HttpURLConnection.HTTP_BAD_REQUEST);
    }
  }

  // MARK: Calls

  private byte[] call(byte[] body, String origin) throws Exception {
    int head = ID_BYTES + COUNTER_BYTES + IV_BYTES;
    if (body.length < head + TAG_BITS / 8) {
      throw new Refusal(HttpURLConnection.HTTP_BAD_REQUEST);
    }
    byte[] id = Arrays.copyOfRange(body, 0, ID_BYTES);
    byte[] counterBytes = Arrays.copyOfRange(body, ID_BYTES, ID_BYTES + COUNTER_BYTES);
    byte[] iv = Arrays.copyOfRange(body, ID_BYTES + COUNTER_BYTES, head);
    byte[] sealed = Arrays.copyOfRange(body, head, body.length);
    long counter = 0;
    for (byte b : counterBytes) {
      counter = (counter << 8) | (b & 0xff);
    }
    byte[] plain;
    Pairing pairing;
    List<Pairing> kept;
    synchronized (this) {
      kept = load();
      pairing = find(kept, id);
      if (pairing == null || !pairing.origin.equals(origin == null ? NO_ORIGIN : origin)) {
        throw new Refusal(HttpURLConnection.HTTP_FORBIDDEN);
      }
      try {
        plain =
            open(derive(pairing.key, id, "request"), iv, sealed, join(label("request"), id, counterBytes));
      } catch (GeneralSecurityException changed) {
        // Not ours, or a byte changed: nothing moves, so a forged counter never blocks the browser.
        throw new Refusal(HttpURLConnection.HTTP_FORBIDDEN);
      }
      if (counter <= pairing.counter) {
        throw new Refusal(HttpURLConnection.HTTP_CONFLICT);
      }
      // On disk before the request runs: a restart never takes the same request twice.
      pairing.counter = counter;
      pairing.used = time();
      save(kept);
    }
    String json = unframe(plain);
    if (json == null) {
      return seal(pairing, counterBytes, "{\"status\":400,\"refusal\":\"bad-request\"}", null);
    }
    Answer answer = handler.call(json);
    if (answer == null) {
      return seal(pairing, counterBytes, "{\"status\":503,\"refusal\":\"no-answer\"}", null);
    }
    if (answer.forget) {
      synchronized (this) {
        List<Pairing> now = load();
        Pairing gone = find(now, id);
        if (gone != null) {
          now.remove(gone);
          save(now);
        }
      }
    }
    if (answer.file != null && answer.file.length() > MAX_NOTE_BYTES) {
      return seal(pairing, counterBytes, "{\"status\":413,\"refusal\":\"too-large\"}", null);
    }
    return seal(pairing, counterBytes, answer.json, answer.file);
  }

  private byte[] seal(Pairing pairing, byte[] counter, String json, File file) throws Exception {
    byte[] text = json.getBytes(UTF_8);
    if (text.length > MAX_ANSWER_JSON) {
      text = "{\"status\":500,\"refusal\":\"answer-too-large\"}".getBytes(UTF_8);
      file = null;
    }
    byte[] bytes = file == null ? new byte[0] : Files.readAllBytes(file.toPath());
    byte[] iv = random(IV_BYTES);
    byte[] sealed =
        close(
            derive(pairing.key, pairing.id, "answer"),
            iv,
            join(length(text.length), text, bytes),
            join(label("answer"), pairing.id, counter));
    return join(iv, sealed);
  }

  /** The JSON of a framed plain text, a 4-byte length then the JSON; null for any other shape. */
  static String unframe(byte[] plain) {
    if (plain.length < FRAME_BYTES) {
      return null;
    }
    int size = ByteBuffer.wrap(plain).getInt();
    if (size != plain.length - FRAME_BYTES) {
      return null;
    }
    return new String(plain, FRAME_BYTES, size, UTF_8);
  }

  static byte[] length(int size) {
    return ByteBuffer.allocate(FRAME_BYTES).putInt(size).array();
  }

  private static Pairing find(List<Pairing> kept, byte[] id) {
    for (Pairing one : kept) {
      if (MessageDigest.isEqual(one.id, id)) {
        return one;
      }
    }
    return null;
  }

  // MARK: The pairings file: one line per browser, `id key origin counter used`; a bad line is dropped.

  List<Pairing> load() throws IOException {
    String text = TextFiles.read(new File(folder, PAIRINGS_FILE));
    List<Pairing> kept = new ArrayList<>();
    if (text == null) {
      return kept;
    }
    for (String line : text.split("\n")) {
      String[] parts = line.split(" ");
      if (parts.length != PAIRING_FIELDS) {
        continue;
      }
      try {
        byte[] id = hex(parts[0]);
        byte[] key = hex(parts[1]);
        if (id.length == ID_BYTES && key.length == MAC_BYTES && kept.size() < MAX_PAIRINGS) {
          kept.add(new Pairing(id, key, parts[2], Long.parseLong(parts[3]), Long.parseLong(parts[4])));
        }
      } catch (IllegalArgumentException malformed) {
        // A line that does not read is no pairing.
      }
    }
    return kept;
  }

  private void save(List<Pairing> kept) throws IOException {
    StringBuilder text = new StringBuilder();
    for (Pairing one : kept) {
      text.append(hex(one.id)).append(' ').append(hex(one.key)).append(' ').append(one.origin)
          .append(' ').append(one.counter).append(' ').append(one.used).append('\n');
    }
    TextFiles.write(new File(folder, PAIRINGS_FILE), text.toString());
  }

  // MARK: Primitives: HKDF-SHA256 (RFC 5869, one block), HMAC-SHA256, AES-256-GCM.

  static byte[] hkdf(byte[] salt, byte[] ikm, byte[] info) throws GeneralSecurityException {
    byte[] prk = hmac(salt, ikm);
    return hmac(prk, join(info, new byte[] {1}));
  }

  /** A key for one use of a pairing's key: `request`, `answer` or `confirm`. */
  static byte[] derive(byte[] key, byte[] id, String use) throws GeneralSecurityException {
    return hkdf(id, key, label(use));
  }

  static byte[] hmac(byte[] key, byte[] data) throws GeneralSecurityException {
    Mac mac = Mac.getInstance("HmacSHA256");
    mac.init(new SecretKeySpec(key, "HmacSHA256"));
    return mac.doFinal(data);
  }

  static byte[] sha256(byte[] data) throws GeneralSecurityException {
    return MessageDigest.getInstance("SHA-256").digest(data);
  }

  static byte[] close(byte[] key, byte[] iv, byte[] plain, byte[] aad) throws GeneralSecurityException {
    Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
    cipher.init(Cipher.ENCRYPT_MODE, new SecretKeySpec(key, "AES"), new GCMParameterSpec(TAG_BITS, iv));
    cipher.updateAAD(aad);
    return cipher.doFinal(plain);
  }

  static byte[] open(byte[] key, byte[] iv, byte[] sealed, byte[] aad) throws GeneralSecurityException {
    Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
    cipher.init(Cipher.DECRYPT_MODE, new SecretKeySpec(key, "AES"), new GCMParameterSpec(TAG_BITS, iv));
    cipher.updateAAD(aad);
    return cipher.doFinal(sealed);
  }

  static byte[] label(String name) {
    return (LABEL + name).getBytes(UTF_8);
  }

  static byte[] random(int size) {
    byte[] bytes = new byte[size];
    RANDOM.nextBytes(bytes);
    return bytes;
  }

  static byte[] join(byte[]... parts) {
    ByteArrayOutputStream out = new ByteArrayOutputStream();
    for (byte[] part : parts) {
      out.write(part, 0, part.length);
    }
    return out.toByteArray();
  }

  static String hex(byte[] bytes) {
    StringBuilder text = new StringBuilder();
    for (byte b : bytes) {
      text.append(String.format(Locale.ROOT, "%02x", b & 0xff));
    }
    return text.toString();
  }

  static byte[] hex(String text) {
    if (text.length() % 2 != 0) {
      throw new IllegalArgumentException("odd hex");
    }
    byte[] bytes = new byte[text.length() / 2];
    for (int i = 0; i < bytes.length; i++) {
      int high = Character.digit(text.charAt(2 * i), 16);
      int low = Character.digit(text.charAt(2 * i + 1), 16);
      if (high < 0 || low < 0) {
        throw new IllegalArgumentException("not hex");
      }
      bytes[i] = (byte) (high * 16 + low);
    }
    return bytes;
  }

  // MARK: HTTP

  /** The body within `max` bytes, by `Content-Length` or `chunked`; null when longer or cut short. */
  private static byte[] readBody(InputStream in, HttpRequests.Request request, int max) throws IOException {
    ByteArrayOutputStream body = new ByteArrayOutputStream();
    return HttpRequests.copyBody(in, request, body, max) ? body.toByteArray() : null;
  }

  private static void respondPreflight(OutputStream out, String origin) throws IOException {
    String head =
        "HTTP/1.1 204 No Content" + CRLF
            + cors(origin)
            + "Access-Control-Allow-Methods: POST" + CRLF
            + "Access-Control-Allow-Headers: Content-Type" + CRLF
            + "Access-Control-Allow-Private-Network: true" + CRLF
            + "Access-Control-Max-Age: 600" + CRLF
            + "Content-Length: 0" + CRLF + CLOSE + CRLF + CRLF;
    write(out, head.getBytes(UTF_8), new byte[0]);
  }

  /**
   * Refuses a request whose body was not read. Closing with bytes unread resets the connection, which can
   * take the answer from the browser, so what still arrives is dropped first, for at most {@link #DROP_MS}.
   */
  private static void refuseUnread(Socket socket, int status, String origin) throws IOException {
    respond(socket.getOutputStream(), status, null, origin);
    socket.shutdownOutput();
    InputStream rest = new Deadline(socket, System.currentTimeMillis() + DROP_MS);
    byte[] dropped = new byte[PlainHttp.BUFFER_BYTES];
    int read = 0;
    while (read >= 0) {
      read = rest.read(dropped, 0, dropped.length);
    }
  }

  private static void respond(OutputStream out, int status, byte[] body, String origin)
      throws IOException {
    byte[] bytes = body == null ? new byte[0] : body;
    String head =
        "HTTP/1.1 " + status + " " + (status == HttpURLConnection.HTTP_OK ? "OK" : "Refused") + CRLF
            + cors(origin)
            + "Content-Type: application/octet-stream" + CRLF
            + "Cache-Control: no-store" + CRLF
            + "Content-Length: " + bytes.length + CRLF + CLOSE + CRLF + CRLF;
    write(out, head.getBytes(UTF_8), bytes);
  }

  /** The extension may read the answer; a request with no `Origin` needs no header. */
  private static String cors(String origin) {
    return origin == null ? "" : "Access-Control-Allow-Origin: " + origin + CRLF + "Vary: Origin" + CRLF;
  }

  private static void write(OutputStream out, byte[] head, byte[] body) throws IOException {
    try {
      out.write(head);
      out.write(body);
      out.flush();
    } catch (SocketException gone) {
      // The browser left; nothing to tell it.
    }
  }

  /** Reads from the socket until the request's deadline, each read within its own timeout too. */
  private static final class Deadline extends FilterInputStream {
    private final Socket socket;
    private final long until;

    Deadline(Socket socket, long until) throws IOException {
      super(socket.getInputStream());
      this.socket = socket;
      this.until = until;
    }

    private void left() throws IOException {
      long left = until - System.currentTimeMillis();
      if (left <= 0) {
        throw new SocketTimeoutException("the request took too long");
      }
      socket.setSoTimeout((int) Math.min(left, HttpRequests.READ_MS));
    }

    @Override
    public int read() throws IOException {
      left();
      return super.read();
    }

    @Override
    public int read(byte[] buffer, int offset, int length) throws IOException {
      left();
      return super.read(buffer, offset, length);
    }
  }
}
