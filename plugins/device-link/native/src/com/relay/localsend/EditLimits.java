// Written by scripts/registry.py from registry/edit-requests.json (#894); never edit it by hand.
package com.relay.localsend;

/** The most one edit request holds, for the limits Device Link's native code checks. */
public final class EditLimits {
  /** At most this many: the bytes of the request file inkctl writes for Device Link, which its native reader reads whole. */
  public static final int REQUEST_BYTES = 65536;

  private EditLimits() {}
}
