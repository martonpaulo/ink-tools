package com.inktools.http;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.NetworkInterface;
import java.net.ServerSocket;
import java.net.SocketException;
import java.net.URLDecoder;
import java.nio.charset.Charset;
import java.util.Collections;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * The HTTP/1.1 reading every listener of the plugins shares (#791): the plain server socket, the
 * request head, a bounded body by `Content-Length` or `chunked`, and the local-peer rule. Moved whole
 * from Device Link's `Receiver` and `Handover` with its limits unchanged. Pure Java, no Android or plugin import, so the packages
 * gate's JVM test runs it. Never logs a request.
 */
public final class HttpRequests {
  /** How long a listener waits for the next bytes of a request before it drops the connection. */
  public static final int READ_MS = 15000;
  /** The longest request line and headers a listener reads. */
  public static final int MAX_HEAD_BYTES = 16 * 1024;

  private static final Charset UTF_8 = Charset.forName("UTF-8");

  private HttpRequests() {}

  /** The request line, its decoded query, and the headers in lower case. */
  public static final class Request {
    public String method;
    public String path;
    public Map<String, String> query = new HashMap<>();
    public Map<String, String> headers = new HashMap<>();
  }

  /** A plain server socket on `bind`, port 0 picking a free one (null `bind`: every address). */
  public static ServerSocket plainSocket(InetAddress bind, int port) throws IOException {
    ServerSocket socket = new ServerSocket();
    socket.setReuseAddress(true);
    socket.bind(new InetSocketAddress(bind, port));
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
  public static InetAddress lanAddress(Map<String, List<InetAddress>> faces) {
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

  /** True for a peer on the LAN (or loopback, for the test): a listener serves no one else. */
  public static boolean isLocalPeer(InetAddress address) {
    return address instanceof Inet4Address
        && (address.isSiteLocalAddress() || address.isLoopbackAddress());
  }

  /** The request line and headers, within {@link #MAX_HEAD_BYTES}; null when malformed. */
  public static Request readHead(InputStream in) throws IOException {
    ByteArrayOutputStream head = new ByteArrayOutputStream();
    int matched = 0;
    while (matched < 4) {
      int next = in.read();
      if (next < 0 || head.size() >= MAX_HEAD_BYTES) {
        return null;
      }
      head.write(next);
      matched = (next == (matched % 2 == 0 ? '\r' : '\n')) ? matched + 1 : (next == '\r' ? 1 : 0);
    }
    String[] lines = new String(head.toByteArray(), UTF_8).split("\r\n");
    String[] first = lines[0].split(" ");
    if (first.length != 3 || !first[2].startsWith("HTTP/1.")) {
      return null;
    }
    Request request = new Request();
    request.method = first[0];
    String target = first[1];
    int question = target.indexOf('?');
    request.path = question < 0 ? target : target.substring(0, question);
    if (question >= 0) {
      for (String pair : target.substring(question + 1).split("&")) {
        int equals = pair.indexOf('=');
        if (equals > 0) {
          request.query.put(
              URLDecoder.decode(pair.substring(0, equals), "UTF-8"),
              URLDecoder.decode(pair.substring(equals + 1), "UTF-8"));
        }
      }
    }
    for (int i = 1; i < lines.length; i++) {
      int colon = lines[i].indexOf(':');
      if (colon > 0) {
        request.headers.put(
            lines[i].substring(0, colon).trim().toLowerCase(Locale.ROOT),
            lines[i].substring(colon + 1).trim());
      }
    }
    return request;
  }

  /**
   * Copies the body, by `Content-Length` or `chunked`, to `out`; false when it is longer than
   * `max` or cut short. A request with neither has no body.
   */
  public static boolean copyBody(InputStream in, Request request, OutputStream out, long max)
      throws IOException {
    String encoding = request.headers.get("transfer-encoding");
    if (encoding != null && encoding.toLowerCase(Locale.ROOT).contains("chunked")) {
      long total = 0;
      while (true) {
        String line = readLine(in);
        if (line == null) {
          return false;
        }
        int semicolon = line.indexOf(';');
        long size;
        try {
          size = Long.parseLong((semicolon < 0 ? line : line.substring(0, semicolon)).trim(), 16);
        } catch (NumberFormatException malformed) {
          return false;
        }
        if (size == 0) {
          // Trailers end with an empty line.
          String trailer;
          do {
            trailer = readLine(in);
          } while (trailer != null && !trailer.isEmpty());
          return true;
        }
        total += size;
        if (size < 0 || total > max || !copy(in, out, size)) {
          return false;
        }
        String end = readLine(in);
        if (end == null || !end.isEmpty()) {
          return false;
        }
      }
    }
    String length = request.headers.get("content-length");
    if (length == null) {
      return true;
    }
    long size;
    try {
      size = Long.parseLong(length);
    } catch (NumberFormatException malformed) {
      return false;
    }
    return size >= 0 && size <= max && copy(in, out, size);
  }

  private static boolean copy(InputStream in, OutputStream out, long size) throws IOException {
    byte[] buffer = new byte[64 * 1024];
    long left = size;
    while (left > 0) {
      int read = in.read(buffer, 0, (int) Math.min(buffer.length, left));
      if (read < 0) {
        return false;
      }
      out.write(buffer, 0, read);
      left -= read;
    }
    return true;
  }

  /** One CRLF line of at most 1 KiB, without its end; null at the end of the stream. */
  private static String readLine(InputStream in) throws IOException {
    StringBuilder line = new StringBuilder();
    while (line.length() <= 1024) {
      int next = in.read();
      if (next < 0) {
        return null;
      }
      if (next == '\n') {
        int end = line.length();
        return end > 0 && line.charAt(end - 1) == '\r' ? line.substring(0, end - 1) : line.toString();
      }
      line.append((char) next);
    }
    return null;
  }
}
