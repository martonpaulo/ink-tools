package com.relay.localsend;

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
 * A tablet for the contract tests of the extension's connections (`connection.test.mjs`, #903): the real
 * {@link BrowserLink} of Device Link on loopback, with a far side that holds a folder of notes and a ledger
 * of edits as Device Link's does. It is compiled from Device Link's sources by the test and never shipped.
 *
 * <p>`java com.relay.localsend.ContractTabletStandIn <keys folder> <notes folder>` prints `port <n>`, then
 * `code <six digits>` and `ended <paired|failed|locked>` for each pairing. A request names a note by its
 * path; the note is the file of that name in the notes folder, which `list` answers as the tablet's
 * `Note/Tests/`. `pull` answers the file, or 404 `no-note`, and `look` its SHA-256 alone; `forget` ends
 * the pairing.
 * `edit` answers 404 `no-note` for a missing note, 409 `changed` when `base` is not the note's SHA-256,
 * and else applies once per id. An edit of a note named `Stopped.note` stops half-way: the ledger keeps it
 * `started` and the answer is 500, as when the helper stops in the middle. `edit-result` answers `done`,
 * `started` or `none`. It stops when its standard input closes.
 */
public final class ContractTabletStandIn {
  private static final Pattern EDIT_ID = Pattern.compile("\"edit\":\"([0-9a-f]{32})\"");
  private static final Pattern BASE = Pattern.compile("\"base\":\"([0-9a-f]{64})\"");
  private static final Pattern PATH = Pattern.compile("\"path\":\"([^\"]+)\"");
  private static final String STOPPED = "Stopped.note";
  /** The tablet's Note folder, and the folder under it that `list` names the notes in. */
  private static final String ROOT = "/storage/emulated/0/Note/";
  private static final String FOLDER = "Tests/";

  private ContractTabletStandIn() {}

  public static void main(String[] args) throws Exception {
    final File notes = new File(args[1]);
    final Map<String, String> ledger = new HashMap<>();
    BrowserLink link =
        new BrowserLink(
            Handover.plainSocket(InetAddress.getLoopbackAddress(), 0),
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
                if (json.startsWith("{\"request\":\"forget\"")) {
                  return new BrowserLink.Answer("{\"status\":200,\"forgotten\":true}", null, true);
                }
                if (json.startsWith("{\"request\":\"list\"")) {
                  StringBuilder names = new StringBuilder();
                  String[] files = notes.list();
                  java.util.Arrays.sort(files);
                  for (String name : files) {
                    names.append(names.length() == 0 ? "" : ",").append("\"").append(FOLDER).append(name).append("\"");
                  }
                  return answer("{\"status\":200,\"folder\":\"" + ROOT + "\",\"notes\":[" + names + "],\"more\":false}");
                }
                if (json.startsWith("{\"request\":\"edit-result\"")) {
                  Matcher id = EDIT_ID.matcher(json);
                  if (!id.find()) {
                    return answer("{\"status\":400,\"refusal\":\"bad-request\"}");
                  }
                  String state = ledger.containsKey(id.group(1)) ? ledger.get(id.group(1)) : "none";
                  return answer("{\"status\":200,\"ok\":true,\"state\":\"" + state + "\"}");
                }
                Matcher path = PATH.matcher(json);
                if (!path.find()) {
                  return answer("{\"status\":400,\"refusal\":\"bad-request\"}");
                }
                File note = new File(notes, new File(path.group(1)).getName());
                if (!note.isFile()) {
                  return answer("{\"status\":404,\"refusal\":\"no-note\"}");
                }
                if (json.startsWith("{\"request\":\"look\"")) {
                  return answer("{\"status\":200,\"sha256\":\"" + PinnedClient.sha256Hex(note) + "\"}");
                }
                if (json.startsWith("{\"request\":\"pull\"")) {
                  String sum = PinnedClient.sha256Hex(note);
                  return new BrowserLink.Answer(
                      "{\"status\":200,\"bytes\":" + note.length() + ",\"sha256\":\"" + sum + "\"}", note, false);
                }
                Matcher id = EDIT_ID.matcher(json);
                if (!json.startsWith("{\"request\":\"edit\"") || !id.find()) {
                  return answer("{\"status\":400,\"refusal\":\"bad-request\"}");
                }
                Matcher base = BASE.matcher(json);
                if (base.find() && !base.group(1).equals(PinnedClient.sha256Hex(note))) {
                  return answer("{\"status\":409,\"refusal\":\"changed\",\"ok\":false,\"written\":0}");
                }
                if (note.getName().equals(STOPPED)) {
                  ledger.put(id.group(1), "started");
                  return answer("{\"status\":500,\"ok\":false,\"message\":\"stopped\"}");
                }
                ledger.put(id.group(1), "done");
                return answer("{\"status\":200,\"ok\":true,\"written\":1}");
              }
            });
    say("port " + link.port());
    BufferedReader in = new BufferedReader(new InputStreamReader(System.in, Charset.forName("UTF-8")));
    while (in.readLine() != null) {
      // Standard input open: keep serving.
    }
    link.close();
  }

  private static BrowserLink.Answer answer(String json) {
    return new BrowserLink.Answer(json, null, false);
  }

  private static synchronized void say(String line) {
    System.out.println(line);
    System.out.flush();
  }
}
