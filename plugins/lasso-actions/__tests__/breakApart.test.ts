/**
 * «Break Apart» over a fake page, one test per row of #848's table: the parts exist at the piece's
 * place and size, and the piece is gone; then one undo brings the piece back.
 */
import {ok, PICTURE_TYPE, STROKE_TYPE, TEXT_TYPE} from '@ink-tools/sn-adapter/official';
import type {Rect} from '@ink-tools/ink-core';
import {BREAK_APART_BUTTONS, BREAK_APART_ID, UNDO_BREAK_APART_ID} from '../src/breakApart/buttons';
import {runBreakApart, runUndoBreakApart, type ShowHost} from '../src/breakApart/run';
import {lastStrokes, setLastStrokes, type StrokeSpec, type StrokesHost} from '../src/breakApart/strokes';
import {copy} from '../src/copy';
import {UNDO_MERGE_ID} from '../src/merge/buttons';
import {type MergeHost, runMerge} from '../src/merge/run';
import {lastMerge, setLastMerge} from '../src/merge/undo';
import {MODULES} from '../src/modules';

beforeEach(() => {
  setLastMerge(null);
  setLastStrokes(null);
});

const PATH = '/Note/Tests/a.note';
const LASSO: Rect = {left: 400, top: 500, right: 800, bottom: 800};
/** Where the merge of LASSO puts its picture: the 412 x 312 preview centered at 1:1. */
const MERGED: Rect = {left: 394, top: 494, right: 806, bottom: 806};
const stroke = (num: number, rect: Rect = LASSO) => ({type: STROKE_TYPE, numInPage: num, layerNum: 0, rect});
const picture = (num: number, rect: Rect) => ({type: PICTURE_TYPE, numInPage: num, layerNum: 0, picture: {rect}});
const textBox = (num: number) => ({
  type: TEXT_TYPE,
  numInPage: num,
  layerNum: 0,
  textBox: {textRect: {left: 420, top: 520, right: 780, bottom: 600}, textContentFull: 'oi', fontSize: 40},
});

/** A 412 x 312 preview at MERGED, at 1:1: a black line 3 px thick across its middle. */
function linePreview(): {width: number; height: number; rows: string} {
  const rows = Array.from({length: 312}, (_, y) =>
    Array.from({length: 412}, (__, x) => (y >= 150 && y <= 152 && x >= 50 && x < 350 ? '3' : '0')).join(''),
  ).join('');
  return {width: 412, height: 312, rows};
}

type Page = {elements: object[]; calls: string[]; toasts: string[]; failures: string[]; made: StrokeSpec[]};

/** A fake page: `replace` takes the numbered elements off it and appends the new ones at its end. */
function breakHost(page: Page, over: Partial<StrokesHost & ShowHost> = {}): StrokesHost & ShowHost {
  let clock = 1000;
  return {
    elements: async () => ok(page.elements),
    lassoRect: async () => ok(LASSO),
    page: async () => ok(2),
    filePath: async () => ok(PATH),
    folder: async () => ok('/plugin'),
    preview: async path => {
      page.calls.push('preview');
      return ok(path);
    },
    levels: async () => ok(linePreview()),
    stroke: async spec => {
      page.made.push(spec);
      return ok({type: STROKE_TYPE, spec});
    },
    replace: async (nums, elements) => {
      page.calls.push(`replace ${nums.join(',')}: ${elements.length}`);
      const kept = (page.elements as {numInPage: number}[]).filter(each => !nums.includes(each.numInPage));
      const top = Math.max(0, ...kept.map(each => each.numInPage), ...nums);
      page.elements = [...kept, ...elements.map((each, i) => ({...each, numInPage: top + 1 + i}))];
      return ok(true);
    },
    reload: async () => ok(true),
    select: async () => ok(true),
    remove: async () => ok(true),
    copies: async (from, to) => ok([`/host/copy-${from}-${to}.png`]),
    dropCopies: async (since, until) => {
      page.calls.push(`drop since ${since}${until === undefined ? '' : ` until ${until}`}`);
    },
    recycle: async () => ok(true),
    ask: async question => {
      page.calls.push(`ask ${question}`);
      return ok(true);
    },
    now: () => (clock += 10),
    log: () => {},
    toast: text => page.toasts.push(text),
    fail: problem => page.failures.push(`${problem.what} ${problem.reason}`),
    ...over,
  };
}

const newPage = (elements: object[]): Page => ({elements, calls: [], toasts: [], failures: [], made: []});

/** Runs a real «Merge Into Picture» of `originals` on a fake page, as the tablet would. */
async function mergeOnPage(originals: object[]): Promise<Page> {
  const page = newPage(originals);
  let clock = 100;
  const host: MergeHost = {
    elements: async () => ok(originals),
    lassoRect: async () => ok(LASSO),
    pageSize: async () => ok({width: 1404, height: 1872}),
    page: async () => ok(2),
    filePath: async () => ok(PATH),
    folder: async () => ok('/plugin'),
    preview: async path => ok(path),
    previewSize: async () => ok({width: 412, height: 312}),
    ask: async () => ok(true),
    picture: async (file, rect) => ok({type: PICTURE_TYPE, layerNum: 0, picture: {picturePath: file, rect}}),
    replace: async (_nums, elements) => {
      page.elements = elements.map((each, i) => ({...each, numInPage: 10 + i}));
      return ok(true);
    },
    reload: async () => ok(true),
    select: async () => ok(true),
    remove: async () => ok(true),
    now: () => (clock += 10),
    dropCopies: async () => {},
    recycle: async () => ok(true),
    toast: () => {},
    fail: () => {},
    log: () => {},
  };
  expect((await runMerge(host)).kind).toBe('merged');
  return page;
}

const inside = (spec: StrokeSpec, rect: Rect) =>
  spec.points.every(p => p.x >= rect.left && p.x <= rect.right && p.y >= rect.top && p.y <= rect.bottom);

test('row 1: a picture made by Merge Into Picture becomes its original elements, each at its place', async () => {
  const originals = [stroke(1, {left: 410, top: 510, right: 500, bottom: 560}), textBox(2), picture(3, {left: 600, top: 600, right: 790, bottom: 790})];
  const page = await mergeOnPage(originals);
  expect(lastMerge()).not.toBeNull();
  const done = await runBreakApart(breakHost(page));
  expect(done).toEqual({kind: 'converted', strokes: 0, restored: 3, lost: []});
  // The merged picture is gone; the three originals are on the page, of their own kind, in their own rects.
  expect(page.elements.map(each => (each as {type: number}).type)).toEqual([STROKE_TYPE, TEXT_TYPE, PICTURE_TYPE]);
  expect((page.elements[0] as {rect: Rect}).rect).toEqual({left: 410, top: 510, right: 500, bottom: 560});
  expect((page.elements[2] as {picture: {rect: Rect; picturePath: string}}).picture).toMatchObject({
    rect: {left: 600, top: 600, right: 790, bottom: 790},
    picturePath: expect.stringMatching(/^\/host\/copy-/),
  });
  expect(page.elements.every(each => (each as {pageNum?: number}).pageNum === 2)).toBe(true);
  expect(page.calls).not.toContain('preview');
  expect(page.toasts).toEqual(['Broken apart into 3 parts.']);
  // The merge is used up: «Undo Merge» has nothing left, and Break Apart's own undo holds the picture.
  expect(lastMerge()).toBeNull();
  expect(lastStrokes()?.originals).toHaveLength(1);
});

test('row 2: any other picture, with no kept originals, is traced in place, never refused', async () => {
  const page = newPage([picture(4, MERGED)]);
  const done = await runBreakApart(breakHost(page));
  expect(done).toMatchObject({kind: 'converted', restored: 0});
  expect(page.made.length).toBeGreaterThan(0);
  expect(page.made.every(spec => inside(spec, MERGED))).toBe(true);
  expect(page.elements.some(each => (each as {type: number}).type === PICTURE_TYPE)).toBe(false);
  expect(page.calls).toContain('preview');
});

test('a picture the last merge did not make is traced even while a merge is kept', async () => {
  await mergeOnPage([stroke(1)]);
  const page = newPage([picture(4, {left: 0, top: 0, right: 412, bottom: 312})]);
  const done = await runBreakApart(breakHost(page, {lassoRect: async () => ok({left: 0, top: 0, right: 412, bottom: 312})}));
  expect(done).toMatchObject({kind: 'converted', restored: 0});
  expect(lastMerge()).not.toBeNull();
});

test('row 3: a sticker is its strokes already, each selectable alone, and nothing changes', async () => {
  const page = newPage([stroke(1), stroke(2), stroke(3), stroke(4)]);
  expect(await runBreakApart(breakHost(page))).toEqual({kind: 'parts'});
  expect(page.calls).toEqual([]);
  expect(page.toasts).toEqual([copy['breakApart.parts']]);
});

test('row 4: a typed text box becomes strokes inside its rect, and the box is gone', async () => {
  const page = newPage([textBox(5)]);
  expect(await runBreakApart(breakHost(page))).toMatchObject({kind: 'converted', restored: 0});
  expect(page.made.every(spec => inside(spec, {left: 420, top: 520, right: 780, bottom: 600}))).toBe(true);
  expect(page.elements.every(each => (each as {type: number}).type === STROKE_TYPE)).toBe(true);
});

test('row 5: a pasted block of strokes and shapes is its elements already, and nothing changes', async () => {
  const page = newPage([stroke(1), {type: 700, numInPage: 2, layerNum: 0}]);
  expect(await runBreakApart(breakHost(page))).toEqual({kind: 'parts'});
  expect(page.calls).toEqual([]);
});

test('one undo brings the merged picture back in place of its restored originals', async () => {
  const page = await mergeOnPage([stroke(1), textBox(2)]);
  await runBreakApart(breakHost(page));
  expect(page.elements).toHaveLength(2);
  expect(await runUndoBreakApart(breakHost(page))).toEqual({kind: 'undone'});
  expect(page.elements).toHaveLength(1);
  expect(page.elements[0]).toMatchObject({type: PICTURE_TYPE, picture: {rect: MERGED}});
  expect(page.toasts).toEqual(['Broken apart into 2 parts.', 'Break Apart is undone.']);
  expect(lastStrokes()).toBeNull();
});

test('one undo brings a traced text box back in place of its strokes', async () => {
  const page = newPage([stroke(1), textBox(5)]);
  await runBreakApart(breakHost(page));
  expect(await runUndoBreakApart(breakHost(page))).toEqual({kind: 'undone'});
  expect(page.elements.map(each => (each as {type: number}).type).sort()).toEqual([STROKE_TYPE, TEXT_TYPE]);
});

test('a refusal holds the Error state with its reason', async () => {
  const page = newPage([{type: 600, numInPage: 1}]);
  await runBreakApart(breakHost(page));
  expect(page.failures).toEqual([`${copy['breakApart.failed']} ${copy['breakApart.nothing']}`]);
});

test('the button and its module in Settings take one copy value, «Break Apart»', () => {
  expect(copy['button.breakApart']).toBe('Break Apart');
  const row = MODULES.find(each => each.id === 'breakApart');
  expect(row?.title).toBe(copy['button.breakApart']);
  expect(BREAK_APART_BUTTONS.map(button => button.name)).toEqual([copy['button.breakApart'], copy['button.undoBreakApart']]);
  expect([BREAK_APART_ID, UNDO_BREAK_APART_ID]).toEqual([UNDO_MERGE_ID + 1, UNDO_MERGE_ID + 2]);
});
