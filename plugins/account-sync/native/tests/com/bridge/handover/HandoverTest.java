package com.bridge.handover;

import com.inktools.http.HttpRequests;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.io.PrintStream;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.Socket;
import java.net.URI;
import java.nio.charset.Charset;
import java.util.Map;
import java.util.concurrent.LinkedBlockingQueue;
import java.util.concurrent.TimeUnit;

/**
 * Plain JVM test, no framework: run by `npm run test:native` (#714). A loopback client asks the
 * {@link Handover} page as a phone would: the page, a wrong path, a body too large, an empty token,
 * the one token, a second send, the window's end, and nothing printed with the token or the path;
 * then one OAuth redirect taken once with its code, state and error, and the PKCE pair (#770).
 */
public final class HandoverTest {
  private static final Charset UTF_8 = Charset.forName("UTF-8");
  private static final String FORM = "application/x-www-form-urlencoded";
  private static final String PAGE = "<!doctype html><title>Send</title><form method=post>";
  private static final String DONE = "<!doctype html><title>Sent</title>";
  private static final String OLD = "<!doctype html><title>This sign-in link is old</title>";
  private static final String LATE = "<!doctype html><title>Todoist did not finish</title>";
  private static final String SIGNED_IN = "<!doctype html><title>Signed in to Todoist</title>";
  private static final String TOKEN = "0123456789abcdef0123456789abcdef01234567";
  private static final String CODE = "synthetic-code-0123456789";
  private static final long WINDOW_MS = 60000;
  private static final long SHORT_WINDOW_MS = 300;
  private static final long WAIT_MS = 5000;

  /** The Wi-Fi interface's address wins over a USB network's or a VPN's listed first (#493). */
  private static void lanAddress() throws Exception {
    Map<String, java.util.List<InetAddress>> faces = new java.util.LinkedHashMap<>();
    faces.put("rndis0", java.util.Arrays.asList(InetAddress.getByName("192.168.42.129")));
    faces.put("tun0", java.util.Arrays.asList(InetAddress.getByName("10.8.0.2")));
    faces.put("wlan0", java.util.Arrays.asList(InetAddress.getByName("fe80::1"), InetAddress.getByName("192.168.1.20")));
    check("192.168.1.20".equals(Handover.lanAddress(faces).getHostAddress()), "the Wi-Fi address wins");
    faces.remove("wlan0");
    check("192.168.42.129".equals(Handover.lanAddress(faces).getHostAddress()), "with no Wi-Fi, the first site-local one");
    faces.clear();
    faces.put("wlan0", java.util.Arrays.asList(InetAddress.getByName("8.8.8.8")));
    check(Handover.lanAddress(faces) == null, "no site-local address: none");
  }

  public static void main(String[] args) throws Exception {
    PrintStream out = System.out;
    PrintStream err = System.err;
    ByteArrayOutputStream printed = new ByteArrayOutputStream();
    PrintStream capture = new PrintStream(printed, true, "UTF-8");
    String path;
    try {
      System.setOut(capture);
      System.setErr(capture);
      path = oneToken();
      window();
      forms();
      redirect();
      late();
      pkce();
      lanAddress();
    } finally {
      System.setOut(out);
      System.setErr(err);
    }
    String text = new String(printed.toByteArray(), UTF_8);
    check(!text.contains(TOKEN) && !text.contains(path) && !text.contains(CODE), "nothing printed names the token, the code or the path");
    System.out.println("HandoverTest ok");
  }

  /** The whole exchange; returns the page's path, for the log check. */
  private static String oneToken() throws Exception {
    final LinkedBlockingQueue<String> tokens = new LinkedBlockingQueue<>();
    final LinkedBlockingQueue<Boolean> ends = new LinkedBlockingQueue<>();
    Handover handover = start(tokens, ends, WINDOW_MS);
    try {
      String url = handover.url("127.0.0.1");
      String path = URI.create(url).getRawPath();
      check(path.length() == 1 + 2 * Handover.PATH_BYTES, "the path holds 128 random bits");
      check(url.startsWith("http://127.0.0.1:" + handover.port() + "/"), "the URL names the host and port");

      Answer page = get(handover, path);
      check(page.status == 200 && page.body.equals(PAGE), "GET of the path serves the page");
      check(page.head.contains("Cache-Control: no-store"), "the page is never cached");
      check(get(handover, "/" + new String(new char[2 * Handover.PATH_BYTES]).replace('\0', '0')).status == 404, "a wrong path is 404");
      check(post(handover, "/", "token=" + TOKEN).status == 404, "a POST to another path is 404");

      StringBuilder large = new StringBuilder("token=");
      while (large.length() <= Handover.MAX_BODY_BYTES) {
        large.append('a');
      }
      check(post(handover, path, large.toString()).status == 413, "a body over 4 KB is 413");
      Answer empty = post(handover, path, "token=%20%0D%0A");
      check(empty.status == 400 && empty.body.equals(PAGE), "an empty token is 400 with the page again");
      check(tokens.isEmpty(), "no token went on before the real one");

      Answer sent = post(handover, path, "token=%20" + TOKEN + "%0D%0A");
      check(sent.status == 200 && sent.body.equals(DONE), "the token is 200 with the done page");
      check(TOKEN.equals(tokens.poll(WAIT_MS, TimeUnit.MILLISECONDS)), "the sink gets the token, trimmed");
      check(post(handover, path, "token=other").status == 410, "a second POST is 410");
      check(get(handover, path).status == 410, "the page is gone once a token was taken");
      check(tokens.isEmpty(), "the second POST reached no sink");
      check(ends.isEmpty(), "the window has not closed");
      return path;
    } finally {
      handover.close();
    }
  }

  /** The window closes the listener and tells the sink once. */
  private static void window() throws Exception {
    LinkedBlockingQueue<String> tokens = new LinkedBlockingQueue<>();
    LinkedBlockingQueue<Boolean> ends = new LinkedBlockingQueue<>();
    Handover handover = start(tokens, ends, SHORT_WINDOW_MS);
    int port = handover.port();
    check(Boolean.TRUE.equals(ends.poll(WAIT_MS, TimeUnit.MILLISECONDS)), "the window's end reaches the sink");
    boolean refused = false;
    try (Socket socket = new Socket()) {
      socket.connect(new InetSocketAddress(InetAddress.getLoopbackAddress(), port), (int) WAIT_MS);
    } catch (java.io.IOException closed) {
      refused = true;
    }
    check(refused, "after the window the URL answers nothing");
    check(tokens.isEmpty(), "no token came");
  }

  private static void forms() {
    check(Handover.tokenOf("a=1&token=x%2By&b=2").equals("x+y"), "the token field is URL-decoded");
    check(Handover.tokenOf("other=1").isEmpty(), "a form without the field has no token");
    check(Handover.tokenOf("token=%zz").isEmpty(), "a malformed escape has no token");
  }

  /**
   * One OAuth redirect at `/callback/<service>` (Workbench's URL standard, workbench#2547): taken once,
   * only for this page's secret, and answered with the result page JavaScript gives; any other state or
   * a second redirect is 400 with the old-link page; the page's own path stays the token form.
   */
  private static void redirect() throws Exception {
    LinkedBlockingQueue<String> tokens = new LinkedBlockingQueue<>();
    LinkedBlockingQueue<Boolean> ends = new LinkedBlockingQueue<>();
    final Handover handover = start(tokens, ends, WINDOW_MS);
    try {
      String path = URI.create(handover.url("127.0.0.1")).getRawPath();
      String state = "127.0.0.1.1." + path.substring(1);
      String wrong = "127.0.0.1.1." + path.substring(1).replaceAll("[0-9a-f]", "0");
      check(get(handover, path + "?state=" + state + "&code=" + CODE).body.equals(PAGE), "the page path is still the token form");
      Answer other = get(handover, "/callback/todoist?state=" + wrong + "&code=" + CODE);
      check(other.status == 400 && other.body.equals(OLD), "another secret is 400 with the old-link page");
      check(get(handover, "/callback/todoist?code=" + CODE).status == 400, "no state is 400");
      check(get(handover, "/callback/Todo-ist?state=" + state + "&code=" + CODE).status == 404, "a service name off [a-z] is 404");
      check(get(handover, "/other?state=" + state + "&code=" + CODE).status == 404, "another path is 404");
      check(tokens.isEmpty(), "no refused redirect reached the sink");
      Thread javascript =
          new Thread(
              new Runnable() {
                @Override
                public void run() {
                  try {
                    if (tokens.poll(WAIT_MS, TimeUnit.MILLISECONDS) != null) {
                      tokens.add("seen");
                      handover.answer(200, SIGNED_IN);
                    }
                  } catch (InterruptedException ignored) {
                    // The test ends.
                  }
                }
              });
      javascript.start();
      Answer taken = get(handover, "/callback/todoist?code=" + CODE + "&state=" + state);
      javascript.join(WAIT_MS);
      check(taken.status == 200 && taken.body.equals(SIGNED_IN), "the redirect gets the result page JavaScript gave");
      check("seen".equals(tokens.poll()), "the sink got the redirect before the answer");
      Answer again = get(handover, "/callback/todoist?error=access_denied&state=" + state);
      check(again.status == 400 && again.body.equals(OLD), "a second redirect is 400 with the old-link page");
      check(post(handover, path, "token=" + TOKEN).status == 410, "a token after the redirect is 410");
      check(tokens.isEmpty(), "nothing more reached the sink");
    } finally {
      handover.close();
    }
  }

  /** A taken redirect that JavaScript never answers gets the late page with 502. */
  private static void late() throws Exception {
    LinkedBlockingQueue<String> tokens = new LinkedBlockingQueue<>();
    LinkedBlockingQueue<Boolean> ends = new LinkedBlockingQueue<>();
    Handover handover = start(tokens, ends, WINDOW_MS);
    handover.answerWithin(SHORT_WINDOW_MS);
    try {
      String path = URI.create(handover.url("127.0.0.1")).getRawPath();
      Answer late = get(handover, "/callback/todoist?code=" + CODE + "&state=127.0.0.1.1." + path.substring(1));
      check(late.status == 502 && late.body.equals(LATE), "no result page in time is 502 with the late page");
    } finally {
      handover.close();
    }
  }

  /** RFC 7636 appendix B's verifier and challenge, and a fresh pair of the right shape. */
  private static void pkce() {
    check(
        Handover.challenge("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk")
            .equals("E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM"),
        "the S256 challenge of RFC 7636 appendix B");
    String[] pair = Handover.pkce();
    check(pair[0].matches("[A-Za-z0-9_-]{43}"), "the verifier is 43 base64url characters");
    check(pair[1].equals(Handover.challenge(pair[0])), "the pair's challenge is its verifier's");
    check(!Handover.pkce()[0].equals(pair[0]), "each pair is new");
    check(Handover.base64Url(new byte[] {(byte) 0xfb, (byte) 0xff}).equals("-_8"), "base64url, no padding");
  }

  private static Handover start(
      final LinkedBlockingQueue<String> tokens, final LinkedBlockingQueue<Boolean> ends, long windowMs)
      throws Exception {
    return new Handover(
        HttpRequests.plainSocket(InetAddress.getLoopbackAddress(), 0),
        PAGE,
        DONE,
        OLD,
        LATE,
        new Handover.Sink() {
          @Override
          public void token(String token) {
            tokens.add(token);
          }

          @Override
          public void callback(String code, String state, String error) {
            tokens.add("callback " + code + " " + state + " " + error);
          }

          @Override
          public void expired() {
            ends.add(Boolean.TRUE);
          }
        },
        windowMs);
  }

  private static Answer post(Handover handover, String path, String form) throws Exception {
    byte[] body = form.getBytes(UTF_8);
    String head =
        "POST " + path + " HTTP/1.1\r\nHost: tablet\r\nContent-Type: " + FORM + "\r\nContent-Length: "
            + body.length + "\r\nConnection: close\r\n\r\n";
    return exchange(handover, head, body);
  }

  private static Answer get(Handover handover, String path) throws Exception {
    return exchange(handover, "GET " + path + " HTTP/1.1\r\nHost: tablet\r\nConnection: close\r\n\r\n", new byte[0]);
  }

  /** One request on its own loopback connection, as a phone's browser sends it, read to its end. */
  private static Answer exchange(Handover handover, String request, byte[] body) throws Exception {
    try (Socket socket = new Socket()) {
      socket.connect(new InetSocketAddress(InetAddress.getLoopbackAddress(), handover.port()), (int) WAIT_MS);
      socket.setSoTimeout((int) WAIT_MS);
      OutputStream out = socket.getOutputStream();
      out.write(request.getBytes(UTF_8));
      out.write(body);
      out.flush();
      InputStream in = socket.getInputStream();
      ByteArrayOutputStream all = new ByteArrayOutputStream();
      byte[] buffer = new byte[4096];
      for (int read = in.read(buffer); read != -1; read = in.read(buffer)) {
        all.write(buffer, 0, read);
      }
      String text = new String(all.toByteArray(), UTF_8);
      int split = text.indexOf("\r\n\r\n");
      String head = text.substring(0, split);
      return new Answer(Integer.parseInt(head.split(" ")[1]), head, text.substring(split + 4));
    }
  }

  private static final class Answer {
    final int status;
    final String head;
    final String body;

    Answer(int status, String head, String body) {
      this.status = status;
      this.head = head;
      this.body = body;
    }
  }

  private static void check(boolean ok, String what) {
    if (!ok) {
      throw new AssertionError(what);
    }
  }
}
