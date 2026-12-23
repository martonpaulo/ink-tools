package com.relay.localsend;

import java.io.BufferedInputStream;
import java.io.BufferedOutputStream;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.InetSocketAddress;
import java.net.Proxy;
import java.net.Socket;
import java.net.SocketTimeoutException;
import java.net.URI;
import java.nio.charset.Charset;
import java.util.Locale;
import java.util.Map;

/**
 * One HTTP/1.1 POST over a plain socket, for a LocalSend receiver that announced `protocol: http`
 * (#637). On the tablet the plugin host's network security policy refuses cleartext to the
 * platform HTTP client («Cleartext HTTP traffic to ... not permitted»); that policy is honoured by
 * the HTTP stack only, and Android documents that `java.net.Socket` does not honour it
 * (https://developer.android.com/reference/android/security/NetworkSecurityPolicy#isCleartextTrafficPermitted()).
 * Pure Java, so the JVM test runs it against a loopback server. Never logs a body.
 */
final class PlainHttp {
  /** The longest status or header line we read; LocalSend's are far shorter. */
  static final int MAX_LINE_BYTES = 8 * 1024;

  /** The port of an `http` URL that names none. */
  private static final int DEFAULT_PORT = 80;

  /** The send buffer, as large as {@link PinnedClient}'s file chunks. */
  static final int BUFFER_BYTES = 64 * 1024;

  /** A status code's digits; the status line's parts: version, code, an optional reason. */
  private static final int STATUS_DIGITS = 3;

  private static final int STATUS_PARTS = 3;

  /** The first status past the 1xx interim answers. */
  private static final int FIRST_FINAL_STATUS = HttpURLConnection.HTTP_OK;

  private static final Charset ASCII = Charset.forName("ISO-8859-1");

  private PlainHttp() {}

  static PinnedClient.Response post(
      URI target,
      Map<String, String> headers,
      byte[] body,
      File file,
      int connectMs,
      int readMs)
      throws IOException {
    String host = target.getHost();
    if (host == null) {
      throw new IOException("a receiver URL needs a host");
    }
    int port = target.getPort() == -1 ? DEFAULT_PORT : target.getPort();
    String path = target.getRawPath() == null || target.getRawPath().isEmpty() ? "/" : target.getRawPath();
    if (target.getRawQuery() != null) {
      path += "?" + target.getRawQuery();
    }
    long length = body != null ? body.length : file.length();
    StringBuilder head = new StringBuilder();
    head.append("POST ").append(path).append(" HTTP/1.1\r\n");
    head.append("Host: ").append(host).append(':').append(port).append("\r\n");
    for (Map.Entry<String, String> header : headers.entrySet()) {
      String name = header.getKey().toLowerCase(Locale.ROOT);
      if (name.equals("host") || name.equals("content-length") || name.equals("connection")
          || name.equals("transfer-encoding")) {
        continue;
      }
      head.append(header.getKey()).append(": ").append(header.getValue()).append("\r\n");
    }
    head.append("Content-Length: ").append(length).append("\r\n");
    head.append("Connection: close\r\n\r\n");

    // LAN only: never through a proxy.
    Socket socket = new Socket(Proxy.NO_PROXY);
    try {
      // TCP first: a failure here never reached the receiver.
      socket.connect(new InetSocketAddress(host, port), connectMs);
      socket.setSoTimeout(readMs);
      try {
        OutputStream out = new BufferedOutputStream(socket.getOutputStream(), BUFFER_BYTES);
        out.write(head.toString().getBytes(ASCII));
        if (body != null) {
          out.write(body);
        } else {
          PinnedClient.copy(file, out);
        }
        out.flush();
        return read(new BufferedInputStream(socket.getInputStream()));
      } catch (SocketTimeoutException late) {
        PinnedClient.NoAnswer waited = new PinnedClient.NoAnswer(readMs);
        waited.initCause(late);
        throw waited;
      }
    } finally {
      socket.close();
    }
  }

  /** The status and body of one answer; a 1xx interim answer is skipped. */
  static PinnedClient.Response read(InputStream in) throws IOException {
    while (true) {
      int status = status(line(in));
      long contentLength = -1;
      boolean chunked = false;
      for (String header = line(in); !header.isEmpty(); header = line(in)) {
        int colon = header.indexOf(':');
        if (colon <= 0) {
          throw new IOException("a malformed header line");
        }
        String name = header.substring(0, colon).trim().toLowerCase(Locale.ROOT);
        String value = header.substring(colon + 1).trim();
        if (name.equals("content-length")) {
          try {
            contentLength = Long.parseLong(value);
          } catch (NumberFormatException error) {
            throw new IOException("a malformed Content-Length");
          }
          if (contentLength < 0) {
            throw new IOException("a malformed Content-Length");
          }
        } else if (name.equals("transfer-encoding")) {
          chunked = value.toLowerCase(Locale.ROOT).contains("chunked");
        }
      }
      if (status < FIRST_FINAL_STATUS) {
        continue;
      }
      if (status == HttpURLConnection.HTTP_NO_CONTENT
          || status == HttpURLConnection.HTTP_NOT_MODIFIED) {
        return new PinnedClient.Response(status, "");
      }
      InputStream bodyIn;
      if (chunked) {
        bodyIn = new ByteArrayInputStream(dechunk(in));
      } else if (contentLength >= 0) {
        bodyIn = new Bounded(in, contentLength);
      } else {
        bodyIn = in;
      }
      return new PinnedClient.Response(status, PinnedClient.readLimited(bodyIn));
    }
  }

  private static int status(String line) throws IOException {
    // `HTTP/1.1 200 OK`; the reason is optional.
    String[] parts = line.split(" ", STATUS_PARTS);
    if (parts.length < 2 || !parts[0].startsWith("HTTP/") || parts[1].length() != STATUS_DIGITS) {
      throw new IOException("a malformed status line");
    }
    try {
      return Integer.parseInt(parts[1]);
    } catch (NumberFormatException error) {
      throw new IOException("a malformed status line");
    }
  }

  /** A chunked body, at most {@link PinnedClient#MAX_ANSWER_BYTES} and one byte more. */
  private static byte[] dechunk(InputStream in) throws IOException {
    ByteArrayOutputStream out = new ByteArrayOutputStream();
    while (out.size() <= PinnedClient.MAX_ANSWER_BYTES) {
      String sizeLine = line(in);
      int semicolon = sizeLine.indexOf(';');
      String hex = (semicolon >= 0 ? sizeLine.substring(0, semicolon) : sizeLine).trim();
      long size;
      try {
        size = Long.parseLong(hex, 16);
      } catch (NumberFormatException error) {
        throw new IOException("a malformed chunk size");
      }
      if (size < 0) {
        throw new IOException("a malformed chunk size");
      }
      if (size == 0) {
        break;
      }
      InputStream chunk = new Bounded(in, size);
      byte[] buffer = new byte[4096];
      int read;
      while ((read = chunk.read(buffer)) > 0) {
        if (out.size() <= PinnedClient.MAX_ANSWER_BYTES) {
          out.write(buffer, 0, Math.min(read, PinnedClient.MAX_ANSWER_BYTES + 1 - out.size()));
        }
      }
      if (out.size() > PinnedClient.MAX_ANSWER_BYTES) {
        break;
      }
      if (!line(in).isEmpty()) {
        throw new IOException("a malformed chunk end");
      }
    }
    return out.toByteArray();
  }

  /** One CRLF- or LF-ended line without its end; the stream's end before it is an error. */
  private static String line(InputStream in) throws IOException {
    ByteArrayOutputStream text = new ByteArrayOutputStream();
    while (true) {
      int b = in.read();
      if (b == -1) {
        throw new IOException("the receiver closed the connection before its answer ended");
      }
      if (b == '\n') {
        break;
      }
      if (text.size() >= MAX_LINE_BYTES) {
        throw new IOException("an answer line is too long");
      }
      text.write(b);
    }
    String value = new String(text.toByteArray(), ASCII);
    return value.endsWith("\r") ? value.substring(0, value.length() - 1) : value;
  }

  /** At most `remaining` bytes of `in`, which it never closes. */
  private static final class Bounded extends InputStream {
    private final InputStream in;
    private long remaining;

    Bounded(InputStream in, long remaining) {
      this.in = in;
      this.remaining = remaining;
    }

    @Override
    public int read() throws IOException {
      byte[] one = new byte[1];
      return read(one, 0, 1) == -1 ? -1 : one[0] & 0xff;
    }

    @Override
    public int read(byte[] buffer, int offset, int count) throws IOException {
      if (remaining <= 0) {
        return -1;
      }
      int read = in.read(buffer, offset, (int) Math.min(count, remaining));
      if (read == -1) {
        throw new IOException("the receiver closed the connection before its answer ended");
      }
      remaining -= read;
      return read;
    }

    @Override
    public void close() {}
  }
}
