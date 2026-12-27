package com.relay.localsend;

import com.inktools.http.HttpRequests;
import java.io.BufferedReader;
import java.io.File;
import java.io.InputStreamReader;
import java.net.InetAddress;
import java.nio.charset.Charset;
import java.util.HashMap;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * The real {@link BrowserLink} on loopback, with a stand-in for Device Link's TypeScript, for the browser
 * extension's own tests (`apps/ink-pages/extension/test/tablet.test.mjs`, #972): they prove that the
 * extension's Web Crypto and this Java speak the same protocol. Not a test itself: its name does not end
 * in `Test`, so `npm run test:native` compiles it and never runs it.
 *
 * <p>`java com.relay.localsend.BrowserLinkStandIn <folder> <note>` prints `port <n>`, then a line for each
 * code shown, pairing ended and request taken: `code <six digits>`, `ended <paired|failed|locked>`,
 * `call <request JSON>`. Its handler answers `pull` with the file `<note>`, `page` with one fixed page, an
 * `edit` once per id as the ledger does, `edit-result` from those ids, and `forget`. It stops when its
 * standard input closes.
 */
public final class BrowserLinkStandIn {
  private static final Pattern EDIT_ID = Pattern.compile("\"edit\":\"([0-9a-f]{32})\"");
  private static final Pattern BASE = Pattern.compile("\"base\":\"([0-9a-f]{64})\"");

  private BrowserLinkStandIn() {}

  public static void main(String[] args) throws Exception {
    final File note = new File(args[1]);
    final Map<String, Integer> edits = new HashMap<>();
    BrowserLink link =
        new BrowserLink(
            HttpRequests.plainSocket(InetAddress.getLoopbackAddress(), 0),
            new File(args[0]),
            new BrowserLink.Handler() {
              @Override
              public void code(String code) {
                say("code " + code);
              }

              @Override
              public void ended(boolean paired, boolean locked) {
                say("ended " + (paired ? "paired" : locked ? "locked" : "failed"));
              }

              @Override
              public synchronized BrowserLink.Answer call(String json) throws Exception {
                say("call " + json);
                if (json.startsWith("{\"request\":\"pull\"")) {
                  String sum = PinnedClient.sha256Hex(note);
                  return new BrowserLink.Answer(
                      "{\"status\":200,\"bytes\":" + note.length() + ",\"sha256\":\"" + sum + "\"}", note, false);
                }
                if (json.startsWith("{\"request\":\"page\"")) {
                  return new BrowserLink.Answer(
                      "{\"status\":200,\"ok\":true,\"openNote\":\"/storage/emulated/0/Note/Tests/Plans.note\",\"page\":1}", null, false);
                }
                if (json.startsWith("{\"request\":\"forget\"")) {
                  return new BrowserLink.Answer("{\"status\":200,\"forgotten\":true}", null, true);
                }
                Matcher id = EDIT_ID.matcher(json);
                if (!id.find()) {
                  return new BrowserLink.Answer("{\"status\":400,\"refusal\":\"bad-request\"}", null, false);
                }
                if (json.startsWith("{\"request\":\"edit-result\"")) {
                  String state = edits.containsKey(id.group(1)) ? "done" : "none";
                  return new BrowserLink.Answer("{\"status\":200,\"ok\":true,\"state\":\"" + state + "\"}", null, false);
                }
                if (json.contains("/Gone.note")) {
                  return new BrowserLink.Answer("{\"status\":404,\"refusal\":\"no-note\"}", null, false);
                }
                Matcher base = BASE.matcher(json);
                if (base.find() && !base.group(1).equals(PinnedClient.sha256Hex(note))) {
                  return new BrowserLink.Answer("{\"status\":409,\"refusal\":\"changed\",\"ok\":false,\"written\":0}", null, false);
                }
                Integer times = edits.get(id.group(1));
                edits.put(id.group(1), times == null ? 1 : times + 1);
                return new BrowserLink.Answer("{\"status\":200,\"ok\":true,\"written\":1}", null, false);
              }
            });
    say("port " + link.port());
    BufferedReader in = new BufferedReader(new InputStreamReader(System.in, Charset.forName("UTF-8")));
    while (in.readLine() != null) {
      // Standard input open: keep serving.
    }
    link.close();
  }

  private static synchronized void say(String line) {
    System.out.println(line);
    System.out.flush();
  }
}
