package com.inktools.http;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.net.InetAddress;
import java.util.Map;

/**
 * JVM checks of the shared HTTP reading (#791), moved from Device Link's ReceiverTest; run by the
 * packages gate, `npm run test:native` in packages/ (#254).
 */
public final class HttpRequestsTest {
  public static void main(String[] args) throws Exception {
    chunked();
    lengths();
    peers();
    lanAddress();
    System.out.println("HttpRequestsTest ok");
  }

  /** A chunked body arrives whole; a cut one and one over the limit do not. */
  private static void chunked() throws Exception {
    HttpRequests.Request request =
        HttpRequests.readHead(
            new ByteArrayInputStream(
                bytes("POST /api/localsend/v2/upload?a=1&b=x%20y HTTP/1.1\r\n"
                    + "Transfer-Encoding: chunked\r\n\r\n")));
    check(request != null && "x y".equals(request.query.get("b")), "the query is decoded");
    ByteArrayOutputStream out = new ByteArrayOutputStream();
    check(HttpRequests.copyBody(new ByteArrayInputStream(bytes("3\r\nabc\r\n2;x=1\r\nde\r\n0\r\n\r\n")),
        request, out, 100), "a chunked body is read");
    check(new String(out.toByteArray(), "UTF-8").equals("abcde"), "the chunks join in order");
    check(!HttpRequests.copyBody(new ByteArrayInputStream(bytes("3\r\nab")), request,
        new ByteArrayOutputStream(), 100), "a cut chunk is not whole");
    check(!HttpRequests.copyBody(new ByteArrayInputStream(bytes("ff\r\n")), request,
        new ByteArrayOutputStream(), 100), "a chunk over the limit is refused");
    check(HttpRequests.readHead(new ByteArrayInputStream(bytes("nonsense\r\n\r\n"))) == null,
        "a malformed request line is refused");
  }

  /** A body with a Content-Length arrives whole only when it is all there and inside the limit. */
  private static void lengths() throws Exception {
    HttpRequests.Request request =
        HttpRequests.readHead(
            new ByteArrayInputStream(
                bytes("POST /api/localsend/v2/upload HTTP/1.1\r\nContent-Length: 5\r\n\r\n")));
    ByteArrayOutputStream out = new ByteArrayOutputStream();
    check(HttpRequests.copyBody(new ByteArrayInputStream(bytes("abcde")), request, out, 100),
        "a body of its Content-Length is read");
    check(new String(out.toByteArray(), "UTF-8").equals("abcde"), "the body arrives whole");
    check(!HttpRequests.copyBody(new ByteArrayInputStream(bytes("abc")), request,
        new ByteArrayOutputStream(), 100), "a body shorter than its Content-Length is not whole");
    check(!HttpRequests.copyBody(new ByteArrayInputStream(bytes("abcde")), request,
        new ByteArrayOutputStream(), 4), "a Content-Length over the limit is refused");
  }

  /** Only a LAN or loopback IPv4 peer is served (#302). */
  private static void peers() throws Exception {
    check(HttpRequests.isLocalPeer(InetAddress.getByAddress(new byte[] {(byte) 192, (byte) 168, 1, 5})),
        "a 192.168 peer is served");
    check(HttpRequests.isLocalPeer(InetAddress.getByAddress(new byte[] {10, 0, 0, 7})),
        "a 10. peer is served");
    check(HttpRequests.isLocalPeer(InetAddress.getByAddress(new byte[] {127, 0, 0, 1})),
        "the loopback peer is served");
    check(!HttpRequests.isLocalPeer(InetAddress.getByAddress(new byte[] {(byte) 203, 0, 113, 9})),
        "a public peer is refused");
    check(!HttpRequests.isLocalPeer(InetAddress.getByAddress(new byte[] {(byte) 169, (byte) 254, 1, 1})),
        "a link-local peer is refused");
    byte[] six = new byte[16];
    six[15] = 1;
    check(!HttpRequests.isLocalPeer(InetAddress.getByAddress(six)), "an IPv6 peer is refused");
  }

  private static byte[] bytes(String text) throws Exception {
    return text.getBytes("UTF-8");
  }

  /** The Wi-Fi interface's address wins over a USB network's or a VPN's listed first (#493). */
  private static void lanAddress() throws Exception {
    Map<String, java.util.List<InetAddress>> faces = new java.util.LinkedHashMap<>();
    faces.put("rndis0", java.util.Arrays.asList(InetAddress.getByName("192.168.42.129")));
    faces.put("tun0", java.util.Arrays.asList(InetAddress.getByName("10.8.0.2")));
    faces.put("wlan0", java.util.Arrays.asList(InetAddress.getByName("fe80::1"), InetAddress.getByName("192.168.1.20")));
    check("192.168.1.20".equals(HttpRequests.lanAddress(faces).getHostAddress()), "the Wi-Fi address wins");
    faces.remove("wlan0");
    check("192.168.42.129".equals(HttpRequests.lanAddress(faces).getHostAddress()), "with no Wi-Fi, the first site-local one");
    faces.clear();
    faces.put("wlan0", java.util.Arrays.asList(InetAddress.getByName("8.8.8.8")));
    check(HttpRequests.lanAddress(faces) == null, "no site-local address: none");
  }

  private static void check(boolean condition, String what) {
    if (!condition) {
      throw new AssertionError(what);
    }
  }
}
