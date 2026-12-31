/** «Break Apart»'s stroke conversion over a fake page (#711): pictures and text boxes become strokes in place, with one undo. */
import {fail, ok, PICTURE_TYPE, STROKE_TYPE, TEXT_TYPE} from '@ink-tools/sn-adapter/official';
import type {Rect} from '@ink-tools/ink-core';
import {
  breakIntoStrokes,
  lastStrokes,
  madeNumbers,
  pictureStrokes,
  previewOrigin,
  setLastStrokes,
  StrokesHost,
  StrokeSpec,
  textBoxStrokes,
  undoStrokes,
} from '../src/breakApart/strokes';

beforeEach(() => setLastStrokes(null));

const LASSO: Rect = {left: 100, top: 100, right: 140, bottom: 120};
/** A 40 x 20 preview at the lasso, at 1:1: a black horizontal line 3 px thick on rows 9 to 11. */
function linePreview(level = '3'): {width: number; height: number; rows: string} {
  const rows = Array.from({length: 20}, (_, y) =>
    Array.from({length: 40}, (__, x) => (y >= 9 && y <= 11 && x >= 5 && x < 35 ? level : '0')).join(''),
  ).join('');
  return {width: 40, height: 20, rows};
}
const picture = (num: number, rect: Rect = LASSO) => ({type: PICTURE_TYPE, numInPage: num, layerNum: 0, picture: {rect}});
const textBox = (num: number, text = 'oi') => ({
  type: TEXT_TYPE,
  numInPage: num,
  layerNum: 0,
  textBox: {textRect: {left: 200, top: 300, right: 600, bottom: 400}, textContentFull: text, fontSize: 40},
});

function fakeHost(over: Partial<StrokesHost> = {}) {
  const calls: string[] = [];
  const files = new Set<string>();
  const made: StrokeSpec[] = [];
  const said = (line: string) => {
    calls.push(line);
    return ok(true);
  };
  const host: StrokesHost = {
    elements: async () => ok([{type: STROKE_TYPE, numInPage: 1, layerNum: 0}, picture(4)]),
    lassoRect: async () => ok(LASSO),
    page: async () => ok(2),
    filePath: async () => ok('/Note/Tests/a.note'),
    folder: async () => ok('/plugin'),
    preview: async path => {
      files.add(path);
      calls.push('preview');
      return ok(path);
    },
    levels: async () => ok(linePreview()),
    stroke: async spec => {
      made.push(spec);
      return ok({type: STROKE_TYPE, spec});
    },
    replace: async (nums, elements, page, layer) => said(`replace ${nums.join(',')} on page ${page} layer ${layer}: ${elements.length}`),
    reload: async () => said('reload'),
    select: async rect => said(`select ${rect.left},${rect.top},${rect.right},${rect.bottom}`),
    remove: async path => {
      files.delete(path);
      return said('remove');
    },
    copies: async () => ok(['/host/copy-1.png']),
    dropCopies: async since => {
      calls.push(`drop since ${since}`);
    },
    recycle: async () => ok(true),
    ask: async question => said(`ask ${question}`),
    now: () => 42,
    log: () => {},
    ...over,
  };
  return {host, calls, files, made};
}

test('a lassoed picture becomes one stroke along its line, in place, and the picture is removed by number', async () => {
  const {host, calls, files, made} = fakeHost();
  const done = await breakIntoStrokes(host);
  expect(done).toEqual({kind: 'converted', strokes: 1, restored: 0, lost: []});
  expect(calls).toEqual(['preview', 'remove', 'replace 4 on page 2 layer 0: 1', 'reload', 'select 100,100,140,120']);
  expect(files.size).toBe(0);
  const [line] = made;
  expect(line.penColor).toBe(0x00);
  const ys = line.points.map(p => p.y);
  expect(Math.min(...ys)).toBeGreaterThanOrEqual(110 - 2);
  expect(Math.max(...ys)).toBeLessThanOrEqual(111 + 2);
  expect(line.thickness).toBe(300);
});

test('only pixels inside a picture are traced, so lassoed handwriting is not doubled', () => {
  const outside = {left: 0, top: 0, right: 50, bottom: 50};
  expect(pictureStrokes(linePreview(), previewOrigin(LASSO, {width: 40, height: 20}), [outside])).toEqual([]);
});

test('a dark grey picture line keeps its grey', () => {
  const [line] = pictureStrokes(linePreview('2'), {x: 100, y: 100}, [LASSO]) ?? [];
  expect(line.penColor).toBe(0x9d);
});

test('a picture whose lines pass the point budget is refused by name, the preview removed', async () => {
  expect(pictureStrokes(linePreview(), {x: 100, y: 100}, [LASSO], 1)).toBeNull();
  // A long text uses the whole budget first, so the picture's line no longer fits.
  const {host, calls, files} = fakeHost({elements: async () => ok([picture(4), textBox(5, 'o'.repeat(400))])});
  expect(await breakIntoStrokes(host)).toEqual({kind: 'refused', why: 'the picture has too many lines to draw as strokes'});
  expect(calls).toEqual(['preview', 'remove', 'drop since 42']);
  expect(files.size).toBe(0);
  expect(lastStrokes()).toBeNull();
});

test('a text box becomes black strokes inside its rect and is removed', async () => {
  const {host, calls, made} = fakeHost({elements: async () => ok([textBox(7)])});
  const done = await breakIntoStrokes(host);
  expect(done.kind).toBe('converted');
  expect(calls[0]).toBe(`replace 7 on page 2 layer 0: ${made.length}`);
  expect(calls).not.toContain('preview');
  for (const p of made.flatMap(s => s.points)) {
    expect(p.x).toBeGreaterThanOrEqual(200);
    expect(p.x).toBeLessThanOrEqual(600);
    expect(p.y).toBeGreaterThanOrEqual(300);
    expect(p.y).toBeLessThanOrEqual(400);
  }
});

test('a character the font lacks refuses by name and writes nothing', async () => {
  expect(textBoxStrokes(textBox(7, '漢'))).toEqual({ok: false, why: 'the handwriting font cannot draw «漢»'});
  const {host, calls} = fakeHost({elements: async () => ok([textBox(7, '漢')])});
  expect((await breakIntoStrokes(host)).kind).toBe('refused');
  expect(calls).toEqual([]);
});

test('a selection of only strokes is already its parts and changes nothing (#848)', async () => {
  const {host, calls} = fakeHost({elements: async () => ok([{type: STROKE_TYPE, numInPage: 1}])});
  expect(await breakIntoStrokes(host)).toEqual({kind: 'parts'});
  expect(calls).toEqual([]);
});

test('a selection of only a heading or a link is refused and changes nothing', async () => {
  const {host, calls} = fakeHost({elements: async () => ok([{type: 100, numInPage: 1}])});
  expect(await breakIntoStrokes(host)).toEqual({kind: 'refused', why: 'the selection holds no picture or text box'});
  expect(calls).toEqual([]);
});

test('a digest text box asks first, then converts and is named as lost (#848)', async () => {
  const {host, calls} = fakeHost({elements: async () => ok([{...textBox(3), type: 501}])});
  const done = await breakIntoStrokes(host);
  expect(done).toMatchObject({kind: 'converted', lost: ['digest']});
  expect(calls[0]).toBe('ask The selection has a digest. Its strokes do not keep it. Break apart anyway?');
});

test('Cancel on the question changes nothing on the page', async () => {
  const {host, calls} = fakeHost({
    elements: async () => ok([textBox(3), {type: 100, numInPage: 4}]),
    ask: async () => ok(false),
  });
  expect(await breakIntoStrokes(host)).toEqual({kind: 'cancelled'});
  expect(calls).toEqual([]);
  expect(lastStrokes()).toBeNull();
});

test.each([
  ['generateLassoPreview', {preview: async () => fail(905, 'no preview')}],
  ['readInkLevels', {levels: async () => fail(1, 'unreadable')}],
  ['createElement', {stroke: async () => fail(2, 'refused')}],
  ['batchUpdatePageElements', {replace: async () => ok(false)}],
] as [string, Partial<StrokesHost>][])('a failed %s names the call, keeps no record and removes the host copy', async (call, over) => {
  const {host, calls, files} = fakeHost(over);
  const done = await breakIntoStrokes(host);
  expect(done.kind).toBe('failed');
  expect(done.kind === 'failed' && done.why).toContain(call);
  expect(calls).not.toContain('reload');
  expect(calls.slice(-1)).toEqual(['drop since 42']);
  expect(files.size).toBe(0);
  expect(lastStrokes()).toBeNull();
});

test('undo puts the picture back, with its host copy, in place of the newest strokes', async () => {
  const {host} = fakeHost();
  await breakIntoStrokes(host);
  const {host: again, calls} = fakeHost({
    elements: async () => ok([{type: STROKE_TYPE, numInPage: 1}, {type: STROKE_TYPE, numInPage: 9}]),
  });
  expect(await undoStrokes(again)).toEqual({kind: 'undone'});
  expect(calls).toEqual(['replace 9 on page 2 layer 0: 1', 'reload', 'select 100,100,140,120', 'drop since 42']);
  expect(lastStrokes()).toBeNull();
});

test('undo with nothing kept, on another page or without the strokes lassoed changes nothing', async () => {
  expect((await undoStrokes(fakeHost().host)).kind).toBe('nothing');
  await breakIntoStrokes(fakeHost().host);
  const elsewhere = fakeHost({page: async () => ok(3)});
  expect(await undoStrokes(elsewhere.host)).toEqual({kind: 'nothing', why: 'The last Break Apart is on another page.'});
  const none = fakeHost({elements: async () => ok([])});
  expect((await undoStrokes(none.host)).kind).toBe('nothing');
  expect(none.calls).toEqual(['drop since 42']);
  expect(lastStrokes()).not.toBeNull();
});

test('madeNumbers takes the highest-numbered elements of any kind (#848)', () => {
  const record = {path: '', page: 0, layer: 0, lasso: LASSO, made: 2, originals: [], read: null};
  expect(madeNumbers(record, [{type: STROKE_TYPE, numInPage: 3}, {type: STROKE_TYPE, numInPage: 8}, {type: STROKE_TYPE, numInPage: 5}, {type: PICTURE_TYPE, numInPage: 9}])).toEqual([9, 8]);
  expect(madeNumbers(record, [{type: STROKE_TYPE, numInPage: 3}])).toBeNull();
});
