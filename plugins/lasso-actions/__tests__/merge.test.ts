/** «Merge Into Picture» over a fake page (#712): the warning, Cancel, the delete list, the place and each failed call. */
import {fail, ok, PICTURE_TYPE, STROKE_TYPE, TEXT_TYPE} from '@ink-tools/sn-adapter/official';
import type {Rect} from '@ink-tools/ink-core';
import {MERGE_ID} from '../src/merge/buttons';
import {PASTE_ID} from '../src/collection/buttons';
import {commonLayer, deleteNums, kindsLost, pictureRect} from '../src/merge/merge';
import {MergeHost, runMerge} from '../src/merge/run';

const PAGE = {width: 1404, height: 1872};
const LASSO: Rect = {left: 400, top: 500, right: 800, bottom: 800};
const stroke = (num: number) => ({type: STROKE_TYPE, numInPage: num, layerNum: 0});

/** A fake page: the lasso's elements, the preview size, and every call in order. */
function fakeHost(over: Partial<MergeHost> = {}) {
  const calls: string[] = [];
  const toasts: string[] = [];
  /** What each held Error state names (#438). */
  const failures: string[] = [];
  const files = new Set<string>();
  /** Records `line` as one call and answers success. */
  const said = (line: string) => {
    calls.push(line);
    return ok(true);
  };
  const host: MergeHost = {
    elements: async () => ok([stroke(3), {type: TEXT_TYPE, numInPage: 7, layerNum: 0}, {type: PICTURE_TYPE, numInPage: 9, layerNum: 0}]),
    lassoRect: async () => ok(LASSO),
    pageSize: async () => ok(PAGE),
    page: async () => ok(2),
    folder: async () => ok('/plugin'),
    preview: async path => {
      files.add(path);
      calls.push('preview');
      return ok(path);
    },
    previewSize: async () => ok({width: 412, height: 312}),
    ask: async question => {
      calls.push(`ask ${question}`);
      return ok(true);
    },
    picture: async (file, rect) => ok({type: PICTURE_TYPE, picture: {picturePath: file, rect}}),
    replace: async (nums, elements, page, layer) =>
      said(`replace ${nums.join(',')} on page ${page} layer ${layer}: ${elements.length}`),
    reload: async () => said('reload'),
    select: async rect => said(`select ${rect.left},${rect.top},${rect.right},${rect.bottom}`),
    remove: async path => {
      files.delete(path);
      return said('remove');
    },
    now: () => 42,
    toast: text => toasts.push(text),
    fail: problem => failures.push(`${problem.what} ${problem.reason}`),
    log: () => {},
    ...over,
  };
  return {host, calls, toasts, failures, files};
}

test('the merge replaces the originals by number with one picture centred at 1:1, then lassoes it', async () => {
  const {host, calls, toasts, files} = fakeHost();
  const done = await runMerge(host);
  expect(done).toEqual({kind: 'merged', rect: {left: 394, top: 494, right: 806, bottom: 806}, shifted: false});
  expect(calls).toEqual(['preview', 'replace 3,7,9 on page 2 layer 0: 1', 'reload', 'select 394,494,806,806', 'remove']);
  expect(toasts).toEqual(['Merged into one picture.']);
  expect(files.size).toBe(0);
});

test('a heading, a link or a digest asks first, and Cancel changes nothing', async () => {
  const {host, calls} = fakeHost({
    elements: async () => ok([stroke(1), {type: 100, numInPage: 2}, {type: 600, numInPage: 3}]),
    ask: async question => {
      calls.push(`ask ${question}`);
      return ok(false);
    },
  });
  expect(await runMerge(host)).toEqual({kind: 'cancelled'});
  expect(calls).toEqual(['ask The selection holds a heading and a link. In the picture it stops working as one. Merge anyway?']);
});

test('kindsLost names each lost kind once, and nothing for strokes, shapes, text boxes and pictures', () => {
  expect(kindsLost([{type: 501}, {type: 502}, {type: 100}])).toEqual(['title', 'digest']);
  expect(kindsLost([{type: 0}, {type: 200}, {type: 500}, {type: 700}])).toEqual([]);
});

test('an element with no number stops the merge before any write, as the lasso delete would leave it (#477)', async () => {
  expect(deleteNums([{numInPage: 4}, {numInPage: 4}, {numInPage: 5}])).toEqual([4, 5]);
  expect(deleteNums([{numInPage: 4}, {}])).toBeNull();
  const {host, calls, failures} = fakeHost({elements: async () => ok([stroke(1), {type: 0}])});
  expect((await runMerge(host)).kind).toBe('failed');
  expect(calls).toEqual([]);
  expect(failures[0]).toContain('number of each element');
});

test('elements on two layers go in with the layer left to the host', () => {
  expect(commonLayer([stroke(1), {...stroke(2), layerNum: 1}])).toBeNull();
  expect(commonLayer([{...stroke(1), layerNum: 2}])).toBe(2);
});

test('a selection at the page edge is shifted onto the page and the toast says so', async () => {
  const edge: Rect = {left: 0, top: 1700, right: 100, bottom: 1872};
  expect(pictureRect(edge, {width: 180, height: 184}, PAGE)).toEqual({
    rect: {left: 0, top: 1688, right: 180, bottom: 1872},
    shifted: true,
  });
  const {host, toasts} = fakeHost({lassoRect: async () => ok(edge), previewSize: async () => ok({width: 180, height: 184})});
  expect((await runMerge(host)).kind).toBe('merged');
  expect(toasts).toEqual(['Merged into one picture, moved to stay on the page.']);
});

test('a selection under 180 px keeps its ink in place inside the padded preview', () => {
  const small: Rect = {left: 600, top: 600, right: 640, bottom: 630};
  expect(pictureRect(small, {width: 180, height: 180}, PAGE)).toEqual({
    rect: {left: 530, top: 525, right: 710, bottom: 705},
    shifted: false,
  });
  expect(pictureRect(small, {width: 1500, height: 180}, PAGE)).toBeNull();
});

test.each([
  ['generateLassoPreview', {preview: async () => fail(905, 'no preview')}],
  ['preview size', {previewSize: async () => fail(1, 'unreadable')}],
  ['createElement', {picture: async () => fail(2, 'refused')}],
  ['batchUpdatePageElements', {replace: async () => ok(false)}],
] as [string, Partial<MergeHost>][])('a failed %s names the call, writes nothing after it and removes the preview', async (call, over) => {
  const {host, calls, toasts, failures} = fakeHost(over);
  const done = await runMerge(host);
  expect(done.kind).toBe('failed');
  expect(failures[0]).toContain(call);
  expect(toasts).toEqual([]);
  expect(calls).not.toContain('reload');
  expect(calls[calls.length - 1]).toBe('remove');
});

test('a failed lasso read changes nothing', async () => {
  const {host, calls} = fakeHost({elements: async () => fail(904, 'no lasso')});
  expect((await runMerge(host)).kind).toBe('failed');
  expect(calls).toEqual([]);
});

test("Merge's button id skips the retired Convert to Text id (#609)", () => {
  expect(MERGE_ID).toBe(PASTE_ID + 2);
});
