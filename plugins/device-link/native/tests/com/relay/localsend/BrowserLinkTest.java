package com.relay.localsend;

import com.inktools.http.HttpRequests;
import java.io.File;
import java.net.InetAddress;
import java.net.Socket;
import java.nio.charset.Charset;
import java.nio.file.Files;
import java.util.Arrays;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;

/**
 * Plain JVM test, no framework: run by `npm run test:native` (#972). {@link BrowserClient} pairs with a
 * loopback {@link BrowserLink} and calls it as the browser extension does; the handler stands in for
 * Device Link's TypeScript.
 */
public final class BrowserLinkTest {
  private static final Charset UTF_8 = Charset.forName("UTF-8");
  private static final byte[] NOTE = "a synthetic note's bytes".getBytes(UTF_8);

  /** The TypeScript side: it keeps each code shown and each call, and answers by the request's name. */
  static final class Side implements BrowserLink.Handler {
    final LinkedBlockingQueue<String> codes = new LinkedBlockingQueue<>();
    final LinkedBlockingQueue<String> calls = new LinkedBlockingQueue<>();
    final LinkedBlockingQueue<String> ends = new LinkedBlockingQueue<>();
    File note;

    @Override
    public void code(String code) {
      codes.add(code);
    }

    @Override
    public void ended(boolean paired, boolean locked) {
      ends.add(paired ? "paired" : locked ? "locked" : "failed");
    }

    @Override
    public BrowserLink.Answer call(String json) {
      calls.add(json);
      if (json.contains("\"pull\"")) {
        return new BrowserLink.Answer("{\"status\":200,\"bytes\":" + note.length() + "}", note, false);
      }
      if (json.contains("\"forget\"")) {
        return new BrowserLink.Answer("{\"status\":200}", null, true);
      }
      if (json.contains("\"slow\"")) {
        return null;
      }
      return new BrowserLink.Answer("{\"status\":200,\"echo\":" + json + "}", null, false);
    }

    int code() throws InterruptedException {
      String code = codes.poll(5, TimeUnit.SECONDS);
      check(code != null && code.matches("\\d{6}"), "the tablet shows a six-digit code");
      return Integer.parseInt(code);
    }
  }

  private static File folder;

  public static void main(String[] args) throws Exception {
    folder = Files.createTempDirectory("relay-browser-").toFile();
    try {
      pullAnsweredInTheRequest();
      pageAndEditAnsweredInTheRequest();
      wrongCode();
      tooManyWrongCodes();
      notPaired();
      replayed();
      changedByte();
      refusalOutlivesTheBody();
      webPageOrigin();
      reboundHost();
      answerBelongsToItsRequest();
      bounds();
      forgetEndsThePairing();
      expiredCodeIsNoFailure();
      pairingsKeptAtMost();
      primitives();
    } finally {
      for (File file : folder.listFiles()) {
        file.delete();
      }
      folder.delete();
    }
    System.out.println("BrowserLinkTest ok");
  }

  private static BrowserLink listen(Side side) throws Exception {
    for (File file : folder.listFiles()) {
      file.delete();
    }
    return relisten(side);
  }

  /** A listener over the pairings already kept, as after a restart of the plugin. */
  private static BrowserLink relisten(Side side) throws Exception {
    return new BrowserLink(HttpRequests.plainSocket(InetAddress.getLoopbackAddress(), 0), folder, side);
  }

  private static BrowserClient paired(BrowserLink link, Side side) throws Exception {
    BrowserClient client = new BrowserClient(link.port());
    BrowserClient.Started started = client.start(new int[1]);
    check(started != null, "the start is answered");
    check(client.finish(started, side.code()) == 200, "the right code pairs");
    check("paired".equals(side.ends.poll(5, TimeUnit.SECONDS)), "TypeScript hears the pairing");
    return client;
  }

  private static void pullAnsweredInTheRequest() throws Exception {
    Side side = new Side();
    side.note = new File(folder, "Plans.note");
    BrowserLink link = listen(side);
    try {
      Files.write(side.note.toPath(), NOTE);
      BrowserClient client = paired(link, side);
      int[] status = new int[1];
      BrowserClient.Answered answer =
          client.call("{\"request\":\"pull\",\"path\":\"/storage/emulated/0/Note/Tests/Plans.note\"}", status);
      check(status[0] == 200, "a pull is answered 200");
      check(answer.json.equals("{\"status\":200,\"bytes\":" + NOTE.length + "}"), "its JSON comes first");
      check(Arrays.equals(answer.bytes, NOTE), "the note's bytes come in the same answer");
      check(side.calls.poll().contains("Plans.note"), "TypeScript got the decrypted request");
      // The note crosses the network encrypted: its bytes are not in the answer as sent.
      byte[] sent = client.post(BrowserLink.CALL_PATH, client.seal("{\"request\":\"pull\"}")).body;
      check(indexOf(sent, NOTE) < 0, "the note is not in clear on the network");
    } finally {
      link.close();
    }
  }

  private static void pageAndEditAnsweredInTheRequest() throws Exception {
    Side side = new Side();
    BrowserLink link = listen(side);
    try {
      BrowserClient client = paired(link, side);
      int[] status = new int[1];
      BrowserClient.Answered page = client.call("{\"request\":\"page\"}", status);
      check(status[0] == 200 && page.json.contains("\"echo\":{\"request\":\"page\"}"), "the open page is answered");
      String edit = "{\"request\":\"edit\",\"args\":{\"path\":\"/n.note\",\"ops\":[]}}";
      BrowserClient.Answered answered = client.call(edit, status);
      check(status[0] == 200 && answered.json.contains(edit), "an edit's answer comes in the same request");
      check(answered.bytes.length == 0, "an edit's answer carries no bytes");
    } finally {
      link.close();
    }
  }

  private static void wrongCode() throws Exception {
    Side side = new Side();
    BrowserLink link = listen(side);
    try {
      BrowserClient client = new BrowserClient(link.port());
      BrowserClient.Started started = client.start(new int[1]);
      int code = side.code();
      // One bit wrong, the highest: the tablet finds it only in the last round.
      check(client.finish(started, code ^ (1 << (BrowserLink.ROUNDS - 1))) == 403, "a wrong code is refused");
      check("failed".equals(side.ends.poll(5, TimeUnit.SECONDS)), "TypeScript hears the failure");
      check(link.load().isEmpty(), "a wrong code keeps no pairing");
      check(client.finish(started, code) == 410, "the code is used up: the right one is refused after");
      BrowserClient.Started again = client.start(new int[1]);
      check(again != null && client.finish(again, side.code()) == 200, "a new pairing with its own code works");
    } finally {
      link.close();
    }
  }

  private static void tooManyWrongCodes() throws Exception {
    Side side = new Side();
    BrowserLink link = listen(side);
    try {
      BrowserClient client = new BrowserClient(link.port());
      for (int attempt = 0; attempt < BrowserLink.MAX_FAILURES; attempt++) {
        BrowserClient.Started started = client.start(new int[1]);
        check(client.finish(started, side.code() ^ 1) == 403, "a wrong code is refused at the first bit");
      }
      check(side.ends.toString().endsWith("locked]"), "the last failure allowed locks pairing");
      int[] refused = new int[1];
      check(client.start(refused) == null && refused[0] == 423, "a fourth try is refused before any code shows");
      check(side.codes.isEmpty(), "no code is shown while locked");
    } finally {
      link.close();
    }
    BrowserLink restarted = relisten(side);
    try {
      BrowserClient client = new BrowserClient(restarted.port());
      BrowserClient.Started started = client.start(new int[1]);
      check(started != null && client.finish(started, side.code()) == 200, "a new start of Receive unlocks pairing");
    } finally {
      restarted.close();
    }
  }

  private static void notPaired() throws Exception {
    Side side = new Side();
    BrowserLink link = listen(side);
    try {
      BrowserClient stranger = new BrowserClient(link.port());
      stranger.id = BrowserLink.random(BrowserLink.ID_BYTES);
      stranger.key = BrowserLink.random(BrowserLink.MAC_BYTES);
      int[] status = new int[1];
      check(stranger.call("{\"request\":\"pull\"}", status) == null && status[0] == 403, "an unknown pairing is refused");
      BrowserClient client = paired(link, side);
      // The right id with another key: a guess of the key.
      stranger.id = client.id;
      check(stranger.call("{\"request\":\"pull\"}", status) == null && status[0] == 403, "a wrong key is refused");
      check(side.calls.isEmpty(), "TypeScript never sees a request that is not paired");
    } finally {
      link.close();
    }
  }

  private static void replayed() throws Exception {
    Side side = new Side();
    BrowserLink link = listen(side);
    BrowserClient client;
    byte[] recorded;
    try {
      client = paired(link, side);
      int[] status = new int[1];
      client.call("{\"request\":\"edit\",\"args\":{}}", status);
      recorded = client.lastCall;
      check(status[0] == 200, "the first send runs");
      check(client.post(BrowserLink.CALL_PATH, recorded).status == 409, "the same bytes again are refused");
      check(side.calls.size() == 1, "a replayed request runs nothing");
    } finally {
      link.close();
    }
    BrowserLink restarted = relisten(side);
    try {
      BrowserClient again = new BrowserClient(restarted.port());
      check(again.post(BrowserLink.CALL_PATH, recorded).status == 409, "the counter is kept across a restart");
      check(side.calls.size() == 1, "nothing ran after the restart");
    } finally {
      restarted.close();
    }
  }

  private static void changedByte() throws Exception {
    Side side = new Side();
    BrowserLink link = listen(side);
    try {
      BrowserClient client = paired(link, side);
      int[] places = {0, BrowserLink.ID_BYTES + 7, BrowserLink.ID_BYTES + BrowserLink.COUNTER_BYTES + 3, -1};
      for (int place : places) {
        byte[] body = client.seal("{\"request\":\"edit\",\"args\":{}}");
        int at = place < 0 ? body.length - 1 : place;
        body[at] ^= 0x01;
        check(client.post(BrowserLink.CALL_PATH, body).status == 403, "a changed byte at " + at + " is refused");
      }
      check(side.calls.isEmpty(), "a changed request runs nothing");
      // A forged counter far ahead must not have moved the real one.
      byte[] forged = client.seal("{\"request\":\"edit\",\"args\":{}}");
      forged[BrowserLink.ID_BYTES] = 0x7f;
      check(client.post(BrowserLink.CALL_PATH, forged).status == 403, "a forged counter is refused");
      int[] status = new int[1];
      client.call("{\"request\":\"page\"}", status);
      check(status[0] == 200, "the browser's next request still runs");
    } finally {
      link.close();
    }
  }

  private static void webPageOrigin() throws Exception {
    Side side = new Side();
    BrowserLink link = listen(side);
    try {
      BrowserClient client = paired(link, side);
      int[] status = new int[1];
      for (String page : new String[] {"https://example.com", "http://192.0.2.20:8080", "null", "file://"}) {
        BrowserClient web = new BrowserClient(link.port());
        web.origin = page;
        int[] refused = new int[1];
        check(web.start(refused) == null && refused[0] == 403, "a pairing from " + page + " is refused");
        check(web.send("OPTIONS", BrowserLink.CALL_PATH, new byte[0]).status == 403, "its preflight is refused");
        client.origin = page;
        check(client.call("{\"request\":\"pull\"}", status) == null && status[0] == 403, "a call from " + page + " is refused");
      }
      check(side.codes.isEmpty() && side.calls.isEmpty(), "a web page shows no code and runs nothing");
      client.origin = "chrome-extension://bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";
      check(client.call("{\"request\":\"page\"}", status) == null && status[0] == 403, "another extension is refused");
      client.origin = BrowserClient.EXTENSION;
      BrowserClient.Reply preflight = client.send("OPTIONS", BrowserLink.CALL_PATH, new byte[0]);
      check(preflight.status == 204, "the extension's preflight is answered");
      check(BrowserClient.EXTENSION.equals(preflight.headers.get("access-control-allow-origin")), "for its origin alone");
      check(client.call("{\"request\":\"page\"}", status) != null && status[0] == 200, "the paired extension still runs");
    } finally {
      link.close();
    }
  }

  /** A refusal reaches a browser that reads it late, with its body still unread by the tablet. */
  private static void refusalOutlivesTheBody() throws Exception {
    Side side = new Side();
    BrowserLink link = listen(side);
    try (Socket late = new Socket(InetAddress.getLoopbackAddress(), link.port())) {
      late.setSoTimeout(20000);
      String head =
          "POST /nowhere HTTP/1.1\r\nHost: 127.0.0.1:" + link.port() + "\r\nContent-Length: 4096\r\n\r\n";
      late.getOutputStream().write(BrowserLink.join(head.getBytes(UTF_8), new byte[4096]));
      // The listener serves one connection at a time: this answer means that the first one is closed.
      check(new BrowserClient(link.port()).send("GET", "/nowhere", new byte[0]).status == 404, "the next one is served");
      check(BrowserClient.read(late.getInputStream()).status == 404, "the refusal is there to read to its end");
    } finally {
      link.close();
    }
  }

  private static void reboundHost() throws Exception {
    Side side = new Side();
    BrowserLink link = listen(side);
    try {
      for (String host : new String[] {"tablet.example:" + link.port(), "127.0.0.1", "127.0.0.1:1", null}) {
        BrowserClient rebound = new BrowserClient(link.port());
        rebound.host = host;
        int[] refused = new int[1];
        check(rebound.start(refused) == null && refused[0] == 403, "the Host " + host + " is refused");
      }
      check(side.codes.isEmpty(), "no code shows for a rebound name");
    } finally {
      link.close();
    }
  }

  private static void answerBelongsToItsRequest() throws Exception {
    Side side = new Side();
    BrowserLink link = listen(side);
    try {
      BrowserClient client = paired(link, side);
      byte[] first = client.seal("{\"request\":\"page\"}");
      byte[] answer = client.post(BrowserLink.CALL_PATH, first).body;
      byte[] second = client.seal("{\"request\":\"page\"}");
      check(client.open(first, answer).json.contains("page"), "an answer opens for its own request");
      check(!opens(client, second, answer), "a recorded answer does not open for a later request");
      answer[answer.length - 1] ^= 0x01;
      check(!opens(client, first, answer), "a changed answer does not open");
    } finally {
      link.close();
    }
  }

  private static void bounds() throws Exception {
    Side side = new Side();
    side.note = new File(folder, "Large.note");
    BrowserLink link = listen(side);
    try {
      BrowserClient client = paired(link, side);
      client.declared = BrowserLink.MAX_CALL_BYTES + 1;
      check(client.post(BrowserLink.CALL_PATH, new byte[16]).status == 413, "a call over its limit is refused unread");
      client.declared = -1;
      check(client.post(BrowserLink.PAIR_PATH, new byte[BrowserLink.START_BYTES + 1]).status == 413, "a long pairing body is refused");
      check(client.post(BrowserLink.PAIR_PATH, new byte[7]).status == 400, "a pairing body of another shape is refused");
      check(client.post("/inktools/v1/other", new byte[0]).status == 404, "another path is unknown");
      check(client.send("GET", BrowserLink.CALL_PATH, new byte[0]).status == 405, "only POST is taken");
      java.io.RandomAccessFile large = new java.io.RandomAccessFile(side.note, "rw");
      large.setLength(BrowserLink.MAX_NOTE_BYTES + 1);
      large.close();
      int[] status = new int[1];
      BrowserClient.Answered answer = client.call("{\"request\":\"pull\"}", status);
      check(answer.json.contains("\"status\":413") && answer.bytes.length == 0, "a note over the limit is not sent");
      answer = client.call("{\"request\":\"slow\"}", status);
      check(answer.json.contains("\"status\":503"), "no answer from TypeScript in time is a 503, encrypted");
    } finally {
      link.close();
    }
  }

  private static void forgetEndsThePairing() throws Exception {
    Side side = new Side();
    BrowserLink link = listen(side);
    try {
      BrowserClient client = paired(link, side);
      int[] status = new int[1];
      check(client.call("{\"request\":\"forget\"}", status).json.contains("200"), "forget is answered");
      check(link.load().isEmpty(), "forget deletes the tablet's key");
      check(client.call("{\"request\":\"page\"}", status) == null && status[0] == 403, "a forgotten pairing is refused");
    } finally {
      link.close();
    }
  }

  private static void expiredCodeIsNoFailure() throws Exception {
    Side side = new Side();
    BrowserLink link = listen(side);
    try {
      BrowserClient client = new BrowserClient(link.port());
      link.clock(1000);
      BrowserClient.Started started = client.start(new int[1]);
      int code = side.code();
      link.clock(1000 + BrowserLink.PAIR_MS + 1);
      check(client.finish(started, code) == 410, "a code past its two minutes is refused");
      for (int attempt = 0; attempt < BrowserLink.MAX_FAILURES; attempt++) {
        BrowserClient.Started late = client.start(new int[1]);
        side.code();
        link.clock(1000 + (attempt + 2) * (BrowserLink.PAIR_MS + 1));
        check(client.finish(late, 0) == 410, "each late code is refused");
      }
      link.clock(-1);
      BrowserClient.Started now = client.start(new int[1]);
      check(now != null && client.finish(now, side.code()) == 200, "late codes lock nothing");
    } finally {
      link.close();
    }
  }

  private static void pairingsKeptAtMost() throws Exception {
    Side side = new Side();
    BrowserLink link = listen(side);
    try {
      BrowserClient first = paired(link, side);
      for (int more = 1; more < BrowserLink.MAX_PAIRINGS + 1; more++) {
        paired(link, side);
      }
      check(link.load().size() == BrowserLink.MAX_PAIRINGS, "at most " + BrowserLink.MAX_PAIRINGS + " browsers are kept");
      int[] status = new int[1];
      check(first.call("{\"request\":\"page\"}", status) == null && status[0] == 403, "the one used longest ago went");
    } finally {
      link.close();
    }
  }

  /** HKDF-SHA256 against RFC 5869's test case 1, which Web Crypto's HKDF also meets. */
  private static void primitives() throws Exception {
    byte[] ikm = BrowserLink.hex("0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b0b");
    byte[] salt = BrowserLink.hex("000102030405060708090a0b0c");
    byte[] info = BrowserLink.hex("f0f1f2f3f4f5f6f7f8f9");
    check(
        BrowserLink.hex(BrowserLink.hkdf(salt, ikm, info))
            .equals("3cb25f25faacd57a90434f64d0362f2a2d2d0a90cf1a5a4c5db02d56ecc4c5bf"),
        "HKDF meets RFC 5869");
  }

  private static boolean opens(BrowserClient client, byte[] call, byte[] answer) {
    try {
      client.open(call, answer);
      return true;
    } catch (Exception refused) {
      return false;
    }
  }

  private static int indexOf(byte[] haystack, byte[] needle) {
    for (int at = 0; at + needle.length <= haystack.length; at++) {
      if (Arrays.equals(Arrays.copyOfRange(haystack, at, at + needle.length), needle)) {
        return at;
      }
    }
    return -1;
  }

  private static void check(boolean condition, String what) {
    if (!condition) {
      throw new AssertionError(what);
    }
  }
}
