/**
 * Pastes a `.sticker` file on the page and moves it into place: Lookup's «Insert Sticker» (#35),
 * with the waits measured for the removed Collection's paste (#249, #741). Each step runs over a
 * host interface, so the tests use a fake page; `STICKER_HOST` is the tablet's.
 */
import type {Rect} from '@ink-tools/ink-core';
import {
  fail,
  getLassoRect,
  insertSticker,
  NO_LASSO_CODE,
  ok,
  resizeLassoRect,
  Result,
  saveCurrentNote,
  THROWN_CODE,
} from '@ink-tools/sn-adapter/official';
import {lookupLog} from './textBox';

export type StickerHost = {
  lassoRect: () => Promise<Result<Rect>>;
  insertSticker: (path: string) => Promise<Result<boolean>>;
  resize: (rect: Rect) => Promise<Result<boolean>>;
  /** Saves the open note, which lays a pasted piece on the page and ends its lasso (#249). */
  saveNote: () => Promise<Result<boolean>>;
  /** The time in ms: a paste waits by it with no timer, which never fires with the view closed. */
  now: () => number;
  log: (line: string) => void;
};

const done = (result: Result<boolean>) => result.ok && result.value;

/** The most asks NOTE took to lasso a pasted piece: 620 ms (Ink Tools Probe, Manta, 2026-11-27). */
const SLOWEST_SETTLE_ASKS = 72;

/**
 * `insertSticker` answers before NOTE lassoes the pasted piece: about 250 ms later on the Manta
 * (device round 9, #249). Until then the lasso is the one there before the paste: none, so a move
 * answers 904 (piece 1 took 56 asks), or the piece pasted before it, so a move answers success and
 * moves that piece instead (piece 2 moved piece 1 off its place, and the union lasso then failed).
 * So the paste asks `getLassoRect` again at once until it answers a rect other than the one before
 * the paste, up to this many times: no timer, since a paste waiting on `setTimeout` with the view
 * closed never asked again (device round 9). Each ask is one bridge round trip, about 6 to 9 ms.
 */
export const PASTE_SETTLE_TRIES = 2 * SLOWEST_SETTLE_ASKS;

/**
 * NOTE answers `resizeLassoRect` with success but leaves the piece where it was pasted when the
 * move comes before its selection is ready: SELECTION_READY_MS after `getLassoRect` first answered, the
 * plugin view having just closed, the move sent 7 ms after that answer never moved the piece, and
 * the save laid both pieces at the page centre (device round 16, Manta, 2026-11-27, #249). No call
 * tells when the selection is ready, and a move to the same place again changes nothing once one
 * took, so the paste sends the move again every PASTE_MOVE_GAP_MS, PASTE_MOVE_REPEATS times,
 * before the save.
 */
const SELECTION_READY_MS = 311;
export const PASTE_MOVE_GAP_MS = SELECTION_READY_MS;
export const PASTE_MOVE_REPEATS = 3;

const sameRect = (a: Rect, b: Rect) =>
  a.left === b.left && a.top === b.top && a.right === b.right && a.bottom === b.bottom;

/** The lasso now, or null when there is none (904). */
async function currentLasso(host: StickerHost): Promise<Result<Rect | null>> {
  const rect = await host.lassoRect();
  if (rect.ok) {
    return rect;
  }
  return rect.code === NO_LASSO_CODE ? ok(null) : rect;
}

/**
 * Moves the pasted piece to `rect`, then again every PASTE_MOVE_GAP_MS while the selection may
 * not be ready, asking `getLassoRect` meanwhile so the wait needs no timer; the failed call, or
 * null when every move answered success.
 * `resizeLassoRect` moves whatever is lassoed, so a repeat goes only while the lasso is still the
 * piece, at its pasted rect or at `rect`; a lasso that became anything else is never moved (#844).
 */
async function moveUntilReady(
  host: StickerHost,
  pasted: Rect,
  rect: Rect,
  tag: string,
): Promise<{call: string; result: Result<boolean>} | null> {
  for (let sent = 0; sent <= PASTE_MOVE_REPEATS; sent++) {
    if (sent > 0) {
      const until = host.now() + PASTE_MOVE_GAP_MS;
      while (host.now() < until) {
        const lasso = await currentLasso(host);
        if (!lasso.ok) {
          return {call: 'getLassoRect', result: lasso};
        }
        if (lasso.value === null || !(sameRect(lasso.value, pasted) || sameRect(lasso.value, rect))) {
          host.log(`${tag}: the lasso is no longer the pasted piece after ${sent} moves; no more moves`);
          return null;
        }
      }
    }
    const moved = await host.resize(rect);
    if (!done(moved)) {
      return {call: 'resizeLassoRect', result: moved};
    }
  }
  return null;
}

/**
 * Pastes one piece, moves it to `rect` once NOTE has lassoed it (the lasso differs from `before`,
 * the one read before the paste), then saves the note. Logs how many asks the new lasso took.
 *
 * A moved piece stays a pasted selection, still answering its local rect such as
 * `{0, 0, 180, 180}`, and the next `insertSticker` drops it from the page: device round 12 lost
 * piece 1 that way, and two pieces of the same size never told their lassoes apart. The save lays
 * the piece on the page and ends its lasso (`getLassoRect` answers 904 at once), so the next piece
 * is the only lasso and nothing pasted before it can be dropped [measured, Ink Tools Probe, Manta,
 * 2026-11-27, #249].
 */
export async function pasteAndMove(
  host: StickerHost,
  path: string,
  target: Rect | ((pasted: Rect) => Rect | null),
  tag: string,
): Promise<{call: string; result: Result<boolean>}> {
  const before = await currentLasso(host);
  if (!before.ok) {
    return {call: 'getLassoRect', result: before};
  }
  const inserted = await host.insertSticker(path);
  if (!done(inserted)) {
    return {call: 'insertSticker', result: inserted};
  }
  for (let tries = 1; tries <= PASTE_SETTLE_TRIES; tries++) {
    const now = await currentLasso(host);
    if (!now.ok) {
      return {call: 'getLassoRect', result: now};
    }
    if (now.value !== null && (before.value === null || !sameRect(now.value, before.value))) {
      if (tries > 1) {
        host.log(`${tag}: the pasted piece was lassoed after ${tries} asks`);
      }
      // A target read from the pasted piece's own rect; null leaves it where NOTE pasted it.
      const rect = typeof target === 'function' ? target(now.value) : target;
      const moved = rect ? await moveUntilReady(host, now.value, rect, tag) : null;
      if (moved) {
        return moved;
      }
      return {call: 'saveCurrentNote', result: await host.saveNote()};
    }
  }
  return {
    call: 'getLassoRect',
    result: fail(NO_LASSO_CODE, `no new lasso after ${PASTE_SETTLE_TRIES} asks`),
  };
}

/**
 * Pastes one `.sticker` file and moves it to `target` of its pasted rect, then saves the note: Lookup's «Insert Sticker» (#35), whose `insertSticker` alone
 * left the sticker at the page centre. True once the piece is on the page.
 */
export async function pasteStickerAt(
  path: string,
  target: (pasted: Rect) => Rect | null,
  host: StickerHost = STICKER_HOST,
): Promise<Result<boolean>> {
  const {call, result} = await pasteAndMove(host, path, target, 'sticker');
  if (!done(result)) {
    return result.ok ? fail(THROWN_CODE, `${call} answered false`) : {...result, message: `${call}: ${result.message}`};
  }
  return result;
}

export const STICKER_HOST: StickerHost = {
  lassoRect: getLassoRect,
  insertSticker,
  resize: resizeLassoRect,
  saveNote: saveCurrentNote,
  now: Date.now,
  log: lookupLog,
};
