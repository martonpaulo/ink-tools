package com.relay.localsend;

import com.inktools.http.HttpRequests;

/**
 * Every fixed wait of Device Link's Java, in one place (#295); a request's read wait is the shared
 * {@link HttpRequests#READ_MS} (#791). Pure Java.
 */
public final class Timeouts {
  /** How long the receiver waits for JS to decide an offer before it answers 500. */
  public static final long DECIDE_MS = 10000;
  /** How long a browser's pairing may take from its start, the life of its code on the screen (#972). */
  public static final long BROWSER_PAIR_MS = 2L * 60 * 1000;
  /** A browser request's whole time on its connection, two read windows (#972). */
  public static final long BROWSER_REQUEST_MS = 2L * HttpRequests.READ_MS;

  private Timeouts() {}
}
