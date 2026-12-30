/** The sticker paste over a fake page (#35, #249): moved to its place, then laid on the page. */
import {fail, ok, Result} from '@ink-tools/sn-adapter/official';
import type {Rect} from '@ink-tools/ink-core';
import {
  PASTE_MOVE_REPEATS,
  PASTE_SETTLE_TRIES,
  pasteStickerAt,
  type StickerHost,
} from '../src/stickerPaste';

const NO_LASSO = fail(904, 'No lasso action has been performed. Cannot call the API!');

/** A fake page: the lasso NOTE answers, and every call in order. */
function fakeHost(over: Partial<StickerHost> = {}) {
  const calls: string[] = [];
  const logs: string[] = [];
  let lasso: Result<Rect> = NO_LASSO;
  /** A clock that moves 7 ms a read, about one bridge call, so a paste's wait ends. */
  let clock = 0;
  const host: StickerHost = {
    lassoRect: async () => lasso,
    insertSticker: async path => {
      calls.push(`insert ${path}`);
      // The pasted piece is lassoed in its own rect, as NOTE does.
      lasso = ok({left: -40, top: calls.length, right: 140, bottom: 181});
      return ok(true);
    },
    resize: async rect => {
      calls.push(`move ${rect.left},${rect.top},${rect.right},${rect.bottom}`);
      lasso = ok(rect);
      return ok(true);
    },
    saveNote: async () => {
      calls.push('save note');
      lasso = NO_LASSO;
      return ok(true);
    },
    now: () => (clock += 7),
    log: line => logs.push(line),
    ...over,
  };
  return {host, calls, logs};
}

/** The move a paste sends, then sends again while NOTE may not have readied the piece (#249). */
const moves = (rect: string) => Array(PASTE_MOVE_REPEATS + 1).fill(`move ${rect}`);
const TARGET = {left: 100, top: 300, right: 280, bottom: 481};

/** Lookup's «Insert Sticker» (#35): insertSticker alone left the sticker at the page centre. */
test('a sticker is moved to the target of its pasted rect, then laid on the page', async () => {
  const fake = fakeHost();
  const seen: Rect[] = [];
  const result = await pasteStickerAt('/s/apple.sticker', pasted => {
    seen.push(pasted);
    return TARGET;
  }, fake.host);
  expect(result).toEqual(ok(true));
  expect(seen).toEqual([{left: -40, top: 1, right: 140, bottom: 181}]);
  expect(fake.calls).toEqual(['insert /s/apple.sticker', ...moves('100,300,280,481'), 'save note']);
});

test('a sticker with no place by the word stays where it was pasted, and is laid on the page', async () => {
  const fake = fakeHost();
  expect(await pasteStickerAt('/s/apple.sticker', () => null, fake.host)).toEqual(ok(true));
  expect(fake.calls).toEqual(['insert /s/apple.sticker', 'save note']);
});

test('a sticker that cannot be moved fails, naming the call, and is not saved', async () => {
  const fake = fakeHost({resize: async () => ok(false)});
  const result = await pasteStickerAt('/s/apple.sticker', () => TARGET, fake.host);
  expect(result.ok).toBe(false);
  expect(result.ok ? '' : result.message).toBe('resizeLassoRect answered false');
  expect(fake.calls).toEqual(['insert /s/apple.sticker']);
});

test('a sticker the save cannot lay on the page fails, naming the call', async () => {
  const fake = fakeHost({saveNote: async () => fail(-1, 'thrown')});
  const result = await pasteStickerAt('/s/apple.sticker', () => null, fake.host);
  expect(result).toEqual(fail(-1, 'saveCurrentNote: thrown'));
});

test('a sticker that is never lassoed fails within the settle limit, with no move', async () => {
  let asked = 0;
  const fake = fakeHost({
    lassoRect: async () => {
      asked += 1;
      return NO_LASSO;
    },
  });
  const result = await pasteStickerAt('/s/apple.sticker', () => TARGET, fake.host);
  expect(result.ok).toBe(false);
  expect(result.ok ? '' : result.message).toBe(
    `getLassoRect: no new lasso after ${PASTE_SETTLE_TRIES} asks`,
  );
  expect(asked).toBe(PASTE_SETTLE_TRIES + 1);
  expect(fake.calls.some(call => call.startsWith('move'))).toBe(false);
});

/**
 * The Manta as device rounds 9 and 16 recorded it (#249): NOTE lassoes the pasted piece some 56
 * asks after `insertSticker`, and answers a move sent before the piece is ready with success but
 * leaves it where it was pasted, about 310 ms after the lasso showed.
 */
test('on the Manta the sticker waits for its lasso and lands at its place (#249, rounds 9 and 16)', async () => {
  const MANTA_ASKS = 56;
  const MANTA_READY_MS = 310;
  let asks = 0;
  let clock = 0;
  let readyAt = Infinity;
  let pasted = false;
  let at: Rect | null = null;
  const fake = fakeHost({
    insertSticker: async () => {
      pasted = true;
      return ok(true);
    },
    lassoRect: async () => {
      if (pasted && ++asks === MANTA_ASKS) {
        readyAt = clock + MANTA_READY_MS;
        at = {left: 600, top: 800, right: 780, bottom: 980};
      }
      return asks >= MANTA_ASKS ? ok({left: 0, top: 0, right: 180, bottom: 180}) : NO_LASSO;
    },
    resize: async rect => {
      if (clock >= readyAt) {
        at = rect;
      }
      return ok(true);
    },
    now: () => (clock += 7),
  });
  expect(await pasteStickerAt('/s/apple.sticker', () => TARGET, fake.host)).toEqual(ok(true));
  expect(at).toEqual(TARGET);
  expect(fake.logs).toContain(`sticker: the pasted piece was lassoed after ${MANTA_ASKS} asks`);
});

/**
 * Insert Sticker changed other elements of the note (#844): `resizeLassoRect` moves whatever is
 * lassoed, and the paste sent its move again three times. A page with the word and ink around it:
 * after the first move NOTE lassoes the word again, and no later move may touch it.
 */
test('a lasso that is no longer the pasted piece is never moved, and the ink around the word stays (#844)', async () => {
  const WORD = {left: 650, top: 1500, right: 920, bottom: 1630};
  const page = new Map<string, Rect>([
    ['word', WORD],
    ['left', {left: 305, top: 1500, right: 520, bottom: 1600}],
    ['below', {left: 650, top: 1680, right: 900, bottom: 1760}],
  ]);
  const before = new Map(page);
  let lassoed: string | null = null;
  const fake = fakeHost({
    lassoRect: async () => (lassoed ? ok(page.get(lassoed)!) : NO_LASSO),
    insertSticker: async () => {
      page.set('sticker', {left: -40, top: 1, right: 140, bottom: 181});
      lassoed = 'sticker';
      return ok(true);
    },
    resize: async rect => {
      fake.calls.push(`move ${lassoed}`);
      if (lassoed === null) {
        return NO_LASSO;
      }
      page.set(lassoed, rect);
      // NOTE lassoes the word again once the piece moved, as a lasso that changed under the paste.
      lassoed = 'word';
      return ok(true);
    },
    saveNote: async () => ok(true),
  });
  expect(await pasteStickerAt('/s/star.sticker', () => TARGET, fake.host)).toEqual(ok(true));
  expect(fake.calls.filter(call => call.startsWith('move'))).toEqual(['move sticker']);
  for (const [name, rect] of before) {
    expect([name, page.get(name)]).toEqual([name, rect]);
  }
  expect(page.get('sticker')).toEqual(TARGET);
  expect(fake.logs).toContain('sticker: the lasso is no longer the pasted piece after 1 moves; no more moves');
});
