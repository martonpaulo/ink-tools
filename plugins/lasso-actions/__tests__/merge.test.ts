/** «Merge Into Picture» over a fake page (#712): the warning, Cancel, the delete list, the place and each failed call. */
import {fail, ok, PICTURE_TYPE, STROKE_TYPE, TEXT_TYPE} from '@ink-tools/sn-adapter/official';
import type {Rect} from '@ink-tools/ink-core';
import {MERGE_ID, UNDO_MERGE_ID} from '../src/merge/buttons';
import {commonLayer, deleteNums, kindsLost, pictureRect} from '../src/merge/merge';
import {merge, MergeHost, runMerge} from '../src/merge/run';
import {copy} from '../src/copy';
import {lastMerge, mergedNumber, runUndoMerge, setLastMerge, UndoMergeHost, withCopies} from '../src/merge/undo';

beforeEach(() => setLastMerge(null));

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
    filePath: async () => ok('/Note/Tests/a.note'),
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
    dropCopies: async (since, until) => {
      calls.push(until === undefined ? `drop since ${since}` : `drop since ${since} until ${until}`);
    },
    recycle: async () => ok(true),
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
  // The lasso held a picture: its host copy goes once the merge cannot be undone (#641).
  expect(calls.slice(-2)).toEqual(['remove', 'drop since 42']);
  expect(lastMerge()).toBeNull();
});

test('a failed lasso read changes nothing', async () => {
  const {host, calls} = fakeHost({elements: async () => fail(904, 'no lasso')});
  expect((await runMerge(host)).kind).toBe('failed');
  expect(calls).toEqual([]);
});

test("Merge's button id stays past the retired Collection and Convert to Text ids (#609, #741)", () => {
  // A tablet keeps the button registered by this id: Headings' 2000 to 2003, then four retired ids.
  expect(MERGE_ID).toBe(2008);
});

/** A fake page for «Undo Merge»: the lassoed merged picture, the host copies, and every call. */
function fakeUndo(over: Partial<UndoMergeHost> = {}) {
  const calls: string[] = [];
  const toasts: string[] = [];
  const failures: string[] = [];
  const inserted: object[][] = [];
  const said = (line: string) => {
    calls.push(line);
    return ok(true);
  };
  const host: UndoMergeHost = {
    filePath: async () => ok('/Note/Tests/a.note'),
    page: async () => ok(2),
    elements: async () => ok([{type: PICTURE_TYPE, numInPage: 12, picture: {rect: {left: 395, top: 493, right: 806, bottom: 806}}}]),
    copies: async (from, to) => {
      calls.push(`copies ${from}-${to}`);
      return ok(['/copy/1.png']);
    },
    replace: async (nums, elements, page, layer) => {
      inserted.push(elements);
      calls.push(`replace ${nums.join(',')} on page ${page} layer ${layer}: ${elements.length}`);
      return ok(true);
    },
    reload: async () => said('reload'),
    select: async rect => said(`select ${rect.left},${rect.top},${rect.right},${rect.bottom}`),
    dropCopies: async since => {
      calls.push(`drop since ${since}`);
    },
    recycle: async () => ok(true),
    now: () => 99,
    toast: text => toasts.push(text),
    fail: problem => failures.push(`${problem.what} ${problem.reason}`),
    log: () => {},
    ...over,
  };
  return {host, calls, toasts, failures, inserted};
}

/** Merges the fake page's stroke, text box and picture, so «Undo Merge» has a record. */
async function merged(): Promise<void> {
  let clock = 40;
  const {host} = fakeHost({now: () => (clock += 1)});
  expect((await runMerge(host)).kind).toBe('merged');
}

test('a merge keeps its originals and its lasso read for Undo Merge, and the next merge that is done replaces them', async () => {
  await merged();
  expect(lastMerge()).toMatchObject({
    path: '/Note/Tests/a.note',
    page: 2,
    layer: 0,
    lasso: LASSO,
    picture: {left: 394, top: 494, right: 806, bottom: 806},
    read: {from: 41, to: 42},
  });
  expect(lastMerge()?.originals).toHaveLength(3);
  const recycled: object[] = [];
  const {host, calls} = fakeHost({
    now: () => 42042,
    recycle: async each => {
      recycled.push(each);
      return ok(true);
    },
  });
  await runMerge(host);
  // The next press that merges removes the last merge's copies, up to its own start less twice the slack.
  expect(calls).toContain('drop since 41 until 40042');
  expect(recycled).toHaveLength(3);
  expect(lastMerge()).toMatchObject({read: {from: 42042, to: 42042}});
});

test('a cancelled or failed Merge press keeps the last merge for Undo Merge (#865)', async () => {
  await merged();
  const cancelled = fakeHost({
    elements: async () => ok([stroke(1), {type: 100, numInPage: 2}]),
    ask: async () => ok(false),
  });
  expect(await runMerge(cancelled.host)).toEqual({kind: 'cancelled'});
  const empty = fakeHost({elements: async () => ok([])});
  expect((await runMerge(empty.host)).kind).toBe('failed');
  const tooLarge = fakeHost({previewSize: async () => ok({width: 5000, height: 5000})});
  expect((await runMerge(tooLarge.host)).kind).toBe('failed');
  // Only the failed press's own read goes (from 42); the kept merge's copies, from 41, stay.
  expect([...cancelled.calls, ...empty.calls, ...tooLarge.calls].filter(line => line.startsWith('drop'))).toEqual(['drop since 42']);
  expect(lastMerge()).toMatchObject({read: {from: 41, to: 42}});
  expect(await runUndoMerge(fakeUndo().host)).toEqual({kind: 'undone'});
});

test('every exit of Undo Merge after an ink-only merge removes the host copy of its own read (#865)', async () => {
  const ink = async () => {
    setLastMerge(null);
    expect((await runMerge(fakeHost({elements: async () => ok([stroke(3), stroke(4)])}).host)).kind).toBe('merged');
    expect(lastMerge()?.read).toBeNull();
  };
  await ink();
  const refused = fakeUndo({replace: async () => ok(false)});
  expect((await runUndoMerge(refused.host)).kind).toBe('failed');
  expect(refused.calls).toContain('drop since 99');
  await ink();
  const unread = fakeUndo({elements: async () => fail(904, 'gone')});
  expect((await runUndoMerge(unread.host)).kind).toBe('failed');
  expect(unread.calls).toEqual(['drop since 99']);
  await ink();
  const other = fakeUndo({elements: async () => ok([stroke(4)])});
  expect((await runUndoMerge(other.host)).kind).toBe('nothing');
  expect(other.calls).toEqual(['drop since 99']);
});

test('Undo Merge puts the originals back in place of the picture in one call, the picture from its host copy', async () => {
  await merged();
  const {host, calls, toasts, inserted} = fakeUndo();
  expect(await runUndoMerge(host)).toEqual({kind: 'undone'});
  expect(calls).toEqual([
    'copies 41-42',
    'replace 12 on page 2 layer 0: 3',
    'reload',
    'select 400,500,800,800',
    'drop since 41',
  ]);
  expect(inserted[0][2]).toMatchObject({type: PICTURE_TYPE, numInPage: 9, picture: {picturePath: '/copy/1.png'}});
  expect(toasts).toEqual(['The merge is undone.']);
  expect(lastMerge()).toBeNull();
});

test('Undo Merge puts each original back on the page, though the lasso read gave its pageNum as -1', async () => {
  // The 2026-12-14 round: the write refused «elements[11].pageNum must be >= 0», code 107.
  const read = [{...stroke(3), pageNum: -1}, {type: PICTURE_TYPE, numInPage: 9, layerNum: 0, pageNum: -1, picture: {rect: LASSO}}];
  let clock = 40;
  expect((await runMerge(fakeHost({elements: async () => ok(read), now: () => (clock += 1)}).host)).kind).toBe('merged');
  const {host, inserted} = fakeUndo();
  expect(await runUndoMerge(host)).toEqual({kind: 'undone'});
  expect(inserted[0].map(each => (each as {pageNum?: number}).pageNum)).toEqual([2, 2]);
});

test('Undo Merge with no merge, on another page or with another lasso changes nothing', async () => {
  const none = fakeUndo();
  expect(await runUndoMerge(none.host)).toEqual({kind: 'nothing', why: 'There is no merge to undo.'});
  await merged();
  const elsewhere = fakeUndo({page: async () => ok(3)});
  expect((await runUndoMerge(elsewhere.host)).kind).toBe('nothing');
  expect(elsewhere.toasts).toEqual(['The last merge is on another page.']);
  const other = fakeUndo({elements: async () => ok([stroke(4)])});
  expect(await runUndoMerge(other.host)).toEqual({kind: 'nothing', why: 'Lasso the merged picture, then press Undo Merge.'});
  expect(other.calls).toEqual([]);
  expect(lastMerge()).not.toBeNull();
});

test('a failed Undo Merge names the call and keeps the merge, so the press can be tried again', async () => {
  await merged();
  const refused = fakeUndo({replace: async () => ok(false)});
  expect(await runUndoMerge(refused.host)).toEqual({kind: 'failed', why: 'batchUpdatePageElements answered false'});
  expect(refused.failures).toEqual(['The merge was not undone. batchUpdatePageElements answered false']);
  expect(refused.calls).not.toContain('reload');
  const copyless = fakeUndo({copies: async () => ok([])});
  expect((await runUndoMerge(copyless.host)).kind).toBe('failed');
  expect(copyless.failures[0]).toContain('no copy of a merged picture');
  expect(lastMerge()).not.toBeNull();
});

test('withCopies gives each picture the next copy, and refuses when they differ in number', () => {
  const a = {type: PICTURE_TYPE, picture: {rect: LASSO}};
  const b = {type: PICTURE_TYPE, picture: {rect: LASSO}};
  expect(withCopies([stroke(1), a, b], ['/1.png', '/2.png'])?.map(each => (each as {picture?: {picturePath?: string}}).picture?.picturePath)).toEqual([undefined, '/1.png', '/2.png']);
  expect(withCopies([a], [])).toBeNull();
  expect(withCopies([stroke(1)], [])).toEqual([stroke(1)]);
  expect(mergedNumber({path: '', page: 0, layer: null, lasso: LASSO, picture: LASSO, originals: [], read: null}, [{type: PICTURE_TYPE, numInPage: 5, picture: {rect: {...LASSO, left: 405}}}])).toBeNull();
});

test("Undo Merge's id skips Make Heading…'s 2009", () => {
  expect(UNDO_MERGE_ID).toBe(2010);
});

test('a merge another action asks for refuses a lasso of more or fewer elements, and skips a question it answered (#877)', async () => {
  const grown = fakeHost();
  expect(await merge(grown.host, {count: 2})).toEqual({kind: 'failed', why: copy['merge.otherElements'](2, 3)});
  // Nothing is written; the host copies its read left are removed.
  expect(grown.calls).toEqual(['drop since 42']);
  expect(grown.toasts).toEqual([]);
  expect(grown.failures).toEqual([]);
  const asked = fakeHost({elements: async () => ok([stroke(1), {type: 100, numInPage: 2}])});
  expect(await merge(asked.host, {count: 2, asked: true})).toMatchObject({kind: 'merged'});
  expect(asked.calls.some(call => call.startsWith('ask'))).toBe(false);
});
