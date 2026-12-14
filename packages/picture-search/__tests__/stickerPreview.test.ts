/** The tile and the sticker on the page are drawn from the same strokes (#847). */
import '../testing/profile';
import {fail, ok, THROWN_CODE} from '@ink-tools/sn-adapter/official';
import {resetStickerPreviews, stickerFor, type MakeStrokes} from '../src/insert/sticker';
import type {SearchResult} from '../src/types';

const APPLE = {id: 'apple'} as SearchResult;
const LINE = [[{x: 0, y: 0}, {x: 100, y: 50}]];

beforeEach(() => resetStickerPreviews());

it('gives the insert the very strokes the preview drew, made once', async () => {
  const make = jest.fn<ReturnType<MakeStrokes>, Parameters<MakeStrokes>>(async () => ok({strokes: LINE, source: 'trace'}));
  const preview = await stickerFor(APPLE, '/thumbs/apple.png', 200, make);
  const inserted = await stickerFor(APPLE, '/pictures/apple-full.png', 200, make);
  expect(inserted).toEqual(preview);
  expect(make).toHaveBeenCalledTimes(1);
  expect(make).toHaveBeenCalledWith(APPLE, '/thumbs/apple.png', 200);
});

it('scales the kept strokes to another width, never traces again', async () => {
  const make = jest.fn<ReturnType<MakeStrokes>, Parameters<MakeStrokes>>(async () => ok({strokes: LINE, source: 'svg'}));
  await stickerFor(APPLE, '/thumbs/apple.png', 200, make);
  expect(await stickerFor(APPLE, '/x.png', 100, make)).toEqual(ok({strokes: [[{x: 0, y: 0}, {x: 50, y: 25}]], source: 'svg'}));
  expect(make).toHaveBeenCalledTimes(1);
});

it('keeps nothing from a failed trace, so the next call tries again', async () => {
  const make = jest.fn<ReturnType<MakeStrokes>, Parameters<MakeStrokes>>(async () => fail(THROWN_CODE, 'no ink'));
  expect((await stickerFor(APPLE, '/a.png', 200, make)).ok).toBe(false);
  await stickerFor(APPLE, '/a.png', 200, make);
  expect(make).toHaveBeenCalledTimes(2);
});
