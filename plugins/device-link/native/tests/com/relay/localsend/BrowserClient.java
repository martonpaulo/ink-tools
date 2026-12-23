package com.relay.localsend;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.Socket;
import java.nio.charset.Charset;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.spec.ECGenParameterSpec;
import java.util.Arrays;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import javax.crypto.KeyAgreement;

/**
 * The extension's side of {@link BrowserLink}, in Java, for {@link BrowserLinkTest}: raw HTTP over a
 * loopback socket, so a test sets any `Origin` or `Host`, and the pairing and calls as `tablet.js` makes
 * them. The extension's own code is proven against the same listener by its own test.
 */
final class BrowserClient {
  static final String EXTENSION = "chrome-extension://abcdefghijklmnopabcdefghijklmnop";
  private static final Charset UTF_8 = Charset.forName("UTF-8");

  /** One HTTP answer: its status, its headers in lower case, its body. */
  static final class Reply {
    final int status;
    final Map<String, String> headers;
    final byte[] body;

    Reply(int status, Map<String, String> headers, byte[] body) {
      this.status = status;
      this.headers = headers;
      this.body = body;
    }
  }

  /** What one call answered: the JSON and the bytes after it. */
  static final class Answered {
    final String json;
    final byte[] bytes;

    Answered(String json, byte[] bytes) {
      this.json = json;
      this.bytes = bytes;
    }
  }

  final int port;
  String origin = EXTENSION;
  String host;
  byte[] id;
  byte[] key;
  long counter;
  /** The last call's body, as sent, so a test can send it again or change a byte. */
  byte[] lastCall;
  /** A `Content-Length` to claim instead of the body's own, for a test of the size limit. */
  long declared = -1;

  BrowserClient(int port) {
    this.port = port;
    this.host = "127.0.0.1:" + port;
  }

  Reply post(String path, byte[] body) throws IOException {
    return send("POST", path, body);
  }

  Reply send(String method, String path, byte[] body) throws IOException {
    Socket socket = new Socket(InetAddress.getLoopbackAddress(), port);
    try {
      socket.setSoTimeout(20000);
      StringBuilder head = new StringBuilder();
      head.append(method).append(' ').append(path).append(" HTTP/1.1\r\n");
      if (host != null) {
        head.append("Host: ").append(host).append("\r\n");
      }
      if (origin != null) {
        head.append("Origin: ").append(origin).append("\r\n");
      }
      head.append("Content-Type: application/octet-stream\r\nContent-Length: ")
          .append(declared < 0 ? body.length : declared)
          .append("\r\nConnection: close\r\n\r\n");
      OutputStream out = socket.getOutputStream();
      out.write(head.toString().getBytes(UTF_8));
      out.write(body);
      out.flush();
      return read(socket.getInputStream());
    } finally {
      socket.close();
    }
  }

  private static Reply read(InputStream in) throws IOException {
    ByteArrayOutputStream all = new ByteArrayOutputStream();
    byte[] buffer = new byte[8192];
    for (int read = in.read(buffer); read >= 0; read = in.read(buffer)) {
      all.write(buffer, 0, read);
    }
    byte[] bytes = all.toByteArray();
    int end = 0;
    while (end + 3 < bytes.length
        && !(bytes[end] == '\r' && bytes[end + 1] == '\n' && bytes[end + 2] == '\r' && bytes[end + 3] == '\n')) {
      end++;
    }
    String[] lines = new String(bytes, 0, end, UTF_8).split("\r\n");
    Map<String, String> headers = new LinkedHashMap<>();
    for (int i = 1; i < lines.length; i++) {
      int colon = lines[i].indexOf(':');
      headers.put(lines[i].substring(0, colon).trim().toLowerCase(Locale.ROOT), lines[i].substring(colon + 1).trim());
    }
    return new Reply(
        Integer.parseInt(lines[0].split(" ")[1]), headers, Arrays.copyOfRange(bytes, end + 4, bytes.length));
  }

  /** A pairing under way: the ephemeral keys and what the start answered. */
  static final class Started {
    final KeyPair keys;
    final byte[] sid;
    final byte[] pkT;
    final byte[] dh;

    Started(KeyPair keys, byte[] sid, byte[] pkT, byte[] dh) {
      this.keys = keys;
      this.sid = sid;
      this.pkT = pkT;
      this.dh = dh;
    }
  }

  /** The start; null with the status in `refused[0]` when the tablet refused it. */
  Started start(int[] refused) throws Exception {
    KeyPairGenerator generator = KeyPairGenerator.getInstance("EC");
    generator.initialize(new ECGenParameterSpec("secp256r1"));
    KeyPair keys = generator.generateKeyPair();
    Reply reply =
        post(BrowserLink.PAIR_PATH, BrowserLink.join(new byte[] {BrowserLink.START}, keys.getPublic().getEncoded()));
    if (reply.status != 200) {
      refused[0] = reply.status;
      return null;
    }
    byte[] sid = Arrays.copyOfRange(reply.body, 0, BrowserLink.ID_BYTES);
    byte[] pkT = Arrays.copyOfRange(reply.body, BrowserLink.ID_BYTES, reply.body.length);
    KeyAgreement agreement = KeyAgreement.getInstance("ECDH");
    agreement.init(keys.getPrivate());
    agreement.doPhase(BrowserLink.publicKey(pkT), true);
    return new Started(keys, sid, pkT, agreement.generateSecret());
  }

  /**
   * The 21 round requests with `code`; answers 200 when paired, else the status of the refusal, or -1
   * when the tablet's own opening did not match (a tablet that does not know the code).
   */
  int finish(Started started, int code) throws Exception {
    byte[] pkE = started.keys.getPublic().getEncoded();
    byte[] na = new byte[BrowserLink.NONCE_BYTES];
    byte[] cb = null;
    for (int index = 0; index <= BrowserLink.ROUNDS; index++) {
      byte[] opening = index == 0 ? new byte[BrowserLink.NONCE_BYTES] : na;
      byte[] next = BrowserLink.random(BrowserLink.NONCE_BYTES);
      byte[] ca =
          index == BrowserLink.ROUNDS
              ? new byte[BrowserLink.MAC_BYTES]
              : BrowserLink.commit(next, "extension", started.sid, pkE, started.pkT, index, BrowserLink.bit(code, index));
      Reply reply =
          post(
              BrowserLink.PAIR_PATH,
              BrowserLink.join(new byte[] {BrowserLink.ROUND}, started.sid, new byte[] {(byte) index}, opening, ca));
      if (reply.status != 200) {
        return reply.status;
      }
      if (index > 0) {
        byte[] nb = Arrays.copyOfRange(reply.body, 0, BrowserLink.NONCE_BYTES);
        byte[] expected =
            BrowserLink.commit(nb, "tablet", started.sid, pkE, started.pkT, index - 1, BrowserLink.bit(code, index - 1));
        if (!Arrays.equals(expected, cb)) {
          return -1;
        }
      }
      if (index == BrowserLink.ROUNDS) {
        int at = BrowserLink.NONCE_BYTES;
        id = Arrays.copyOfRange(reply.body, at, at + BrowserLink.ID_BYTES);
        byte[] tag = Arrays.copyOfRange(reply.body, at + BrowserLink.ID_BYTES, reply.body.length);
        byte[] salt = BrowserLink.sha256(BrowserLink.join(started.sid, pkE, started.pkT));
        key = BrowserLink.hkdf(salt, started.dh, BrowserLink.join(BrowserLink.label("key"), id));
        byte[] expected =
            BrowserLink.hmac(
                BrowserLink.derive(key, id, "confirm"), BrowserLink.join(BrowserLink.label("tablet"), started.sid));
        return Arrays.equals(expected, tag) ? 200 : -1;
      }
      cb = Arrays.copyOfRange(reply.body, BrowserLink.NONCE_BYTES, reply.body.length);
      na = next;
    }
    throw new IllegalStateException("unreachable");
  }

  /** The bytes of one call of `json`, with the next counter, as `tablet.js` seals them. */
  byte[] seal(String json) throws Exception {
    counter = Math.max(counter + 1, System.currentTimeMillis());
    byte[] count = new byte[BrowserLink.COUNTER_BYTES];
    for (int i = 0; i < count.length; i++) {
      count[i] = (byte) (counter >>> (8 * (count.length - 1 - i)));
    }
    byte[] text = json.getBytes(UTF_8);
    byte[] iv = BrowserLink.random(BrowserLink.IV_BYTES);
    byte[] sealed =
        BrowserLink.close(
            BrowserLink.derive(key, id, "request"),
            iv,
            BrowserLink.join(BrowserLink.length(text.length), text),
            BrowserLink.join(BrowserLink.label("request"), id, count));
    lastCall = BrowserLink.join(id, count, iv, sealed);
    return lastCall;
  }

  /** Opens an answer to the call whose body was `call`; throws when it is not the tablet's for it. */
  Answered open(byte[] call, byte[] answer) throws Exception {
    byte[] count = Arrays.copyOfRange(call, BrowserLink.ID_BYTES, BrowserLink.ID_BYTES + BrowserLink.COUNTER_BYTES);
    byte[] plain =
        BrowserLink.open(
            BrowserLink.derive(key, id, "answer"),
            Arrays.copyOfRange(answer, 0, BrowserLink.IV_BYTES),
            Arrays.copyOfRange(answer, BrowserLink.IV_BYTES, answer.length),
            BrowserLink.join(BrowserLink.label("answer"), id, count));
    int size = ((plain[0] & 0xff) << 24) | ((plain[1] & 0xff) << 16) | ((plain[2] & 0xff) << 8) | (plain[3] & 0xff);
    return new Answered(new String(plain, 4, size, UTF_8), Arrays.copyOfRange(plain, 4 + size, plain.length));
  }

  /** One call: the reply, and its opened answer when it is a 200. */
  Answered call(String json, int[] status) throws Exception {
    byte[] body = seal(json);
    Reply reply = post(BrowserLink.CALL_PATH, body);
    status[0] = reply.status;
    return reply.status == 200 ? open(body, reply.body) : null;
  }
}
