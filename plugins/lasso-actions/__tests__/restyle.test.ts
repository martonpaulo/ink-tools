/** «Restyle…» (#877): what the panel offers and opens on, its side, the press, the write, the merge and each failure. */
import {fail, ok, PICTURE_TYPE, restrokeElement, STROKE_TYPE} from '@ink-tools/sn-adapter/official';
import type {Problem} from '@ink-tools/ui-kit';
import {copy} from '../src/copy';
import {RESTYLE_BUTTONS, RESTYLE_ID} from '../src/restyle/buttons';
import {UNDO_BREAK_APART_ID} from '../src/breakApart/buttons';
import {
  panelSide,
  readSelection,
  RESTYLE_TONES,
  RESTYLE_WIDTHS,
  restyleChange,
  sharedValue,
  startChoice,
  TONE_NAMES,
  toneName,
} from '../src/restyle/restyle';
import {
  applyRestyle,
  closeRestyle,
  currentRestyle,
  onRestyle,
  pressRestyle,
  resetRestyleForTests,
  type RestyleDeps,
} from '../src/restyle/run';
import {UNPLACED} from '../src/textBox';
import {MODULES} from '../src/modules';
import {DEFAULT_MODULES} from '../src/settings';

const PAGE = {width: 1404, height: 1872};
const LASSO = {left: 400, top: 300, right: 800, bottom: 600};
const [BLACK, DARK, LIGHT] = RESTYLE_TONES;
const stroke = (num: number, penColor = BLACK, thickness = 400) => ({type: STROKE_TYPE, numInPage: num, stroke: {penColor}, thickness});
const shape = (num: number, penColor = BLACK, penWidth = 400) => ({type: 700, numInPage: num, geometry: {penColor, penWidth}});
const picture = (num: number) => ({type: PICTURE_TYPE, numInPage: num, picture: {}});

beforeEach(() => resetRestyleForTests());

test('the panel offers the four pen tones and the widths of the registry item Ink Pages offers too', () => {
  expect(RESTYLE_TONES).toHaveLength(TONE_NAMES.length);
  expect(RESTYLE_TONES.map(toneName)).toEqual([...TONE_NAMES]);
  expect(toneName(12)).toBeNull();
  expect(RESTYLE_WIDTHS.length).toBeGreaterThan(1);
  expect([...RESTYLE_WIDTHS].sort((a, b) => a - b)).toEqual(RESTYLE_WIDTHS);
});

test('a value every pen shares is the shared one; values that differ, or none, share nothing', () => {
  expect(sharedValue([3, 3])).toBe(3);
  expect(sharedValue([3, 4])).toBeNull();
  expect(sharedValue([])).toBeNull();
});

test('the selection counts every element, the strokes and shapes, and what their pens share', () => {
  expect(readSelection([stroke(1), shape(2), picture(3)])).toEqual({count: 3, pens: 2, tone: BLACK, width: 400});
  expect(readSelection([stroke(1, BLACK, 400), stroke(2, DARK, 800)])).toEqual({count: 2, pens: 2, tone: null, width: null});
  expect(readSelection([picture(1)])).toBeNull();
  expect(readSelection([])).toBeNull();
});

test('a choice changes only what differs from what every pen has, and a choice of nothing changes nothing', () => {
  const selection = {count: 2, pens: 2, tone: BLACK, width: 400};
  expect(restyleChange(selection, startChoice(selection))).toBeNull();
  expect(restyleChange(selection, {tone: DARK, width: 400})).toEqual({penColor: DARK});
  expect(restyleChange(selection, {tone: BLACK, width: 800})).toEqual({thickness: 800});
  // Pens that differ take the picked value even when one of them has it already.
  const mixed = {count: 2, pens: 2, tone: null, width: null};
  expect(restyleChange(mixed, startChoice(mixed))).toBeNull();
  expect(restyleChange(mixed, {tone: BLACK, width: null})).toEqual({penColor: BLACK});
});

test('the panel takes the side of the page with more room past the lasso', () => {
  expect(panelSide({left: 0, top: 100, right: 10, bottom: 400}, PAGE)).toBe('bottom');
  expect(panelSide({left: 0, top: 1400, right: 10, bottom: 1700}, PAGE)).toBe('top');
  expect(panelSide({left: 0, top: 836, right: 10, bottom: 1036}, PAGE)).toBe('bottom');
});

test('«Restyle…» is the id after «Undo Break Apart», opens the panel, and its module starts off (owner D204)', () => {
  expect(RESTYLE_ID).toBe(UNDO_BREAK_APART_ID + 1);
  expect(RESTYLE_BUTTONS).toHaveLength(1);
  expect(RESTYLE_BUTTONS[0]).toMatchObject({name: copy['button.restyle'], opensView: true, lasso: 'anything'});
  expect(copy['button.restyle'].endsWith('…')).toBe(true);
  expect(MODULES.find(row => row.id === 'restyle')?.buttons).toBe(RESTYLE_BUTTONS);
  expect(DEFAULT_MODULES.restyle).toBe(false);
});

/** A fake tablet: the lasso, the page and every call in order. */
function fakeDeps(over: Partial<RestyleDeps> = {}) {
  const calls: string[] = [];
  const toasts: string[] = [];
  const failures: Problem[] = [];
  let lassoed = true;
  /** Records `line` as one call and answers success. */
  const said = (line: string) => {
    calls.push(line);
    return ok(true);
  };
  const deps: RestyleDeps = {
    lassoRect: async () => (lassoed ? ok(LASSO) : fail(904, 'no lasso')),
    pageSize: async () => ok(PAGE),
    elements: async () => ok([stroke(1), stroke(2)]),
    filePath: async () => ok('/Note/Tests/a.note'),
    page: async () => ok(3),
    select: async rect => said(`select ${rect.left},${rect.top},${rect.right},${rect.bottom}`),
    ask: async () => said('ask'),
    restroke: restrokeElement,
    modify: async (elements, page) => {
      calls.push(`modify ${JSON.stringify(elements)} on page ${page}`);
      return ok(elements.map((_, index) => index));
    },
    merge: async options => {
      calls.push(`merge ${JSON.stringify(options)}`);
      return {kind: 'merged', rect: LASSO, shifted: false};
    },
    recycle: async () => ok(true),
    show: async () => said('show'),
    close: async () => said('close'),
    run: async task => {
      calls.push('strip');
      return task();
    },
    toast: text => toasts.push(text),
    fail: problem => failures.push(problem),
    log: () => {},
    ...over,
  };
  return {deps, calls, toasts, failures, dropLasso: () => (lassoed = false)};
}

test('the press reads the lasso with no view, then opens the panel away from the lasso', async () => {
  const {deps, calls} = fakeDeps();
  const seen: unknown[] = [];
  onRestyle(next => seen.push(next));
  expect(await pressRestyle(deps)).toBe(true);
  expect(calls).toEqual(['show']);
  const panel = {selection: {count: 2, pens: 2, tone: BLACK, width: 400}, side: 'bottom'};
  expect(currentRestyle()).toEqual(panel);
  expect(seen).toEqual([panel]);
});

test('a lasso with no stroke or shape, no lasso, or one off the page opens no panel and holds why', async () => {
  const none = fakeDeps({elements: async () => ok([picture(1)])});
  expect(await pressRestyle(none.deps)).toBe(false);
  expect(none.failures).toEqual([{what: copy['restyle.failed'], reason: copy['restyle.noPen']}]);
  const lost = fakeDeps({lassoRect: async () => fail(904, 'no lasso')});
  expect(await pressRestyle(lost.deps)).toBe(false);
  expect(lost.failures).toEqual([{what: copy['restyle.noLasso']}]);
  const off = fakeDeps({lassoRect: async () => ok({left: 0, top: 0, right: 5000, bottom: 5000})});
  expect(await pressRestyle(off.deps)).toBe(false);
  expect(off.failures).toEqual([UNPLACED]);
  for (const each of [none, lost, off]) {
    expect(each.calls).not.toContain('show');
    expect(currentRestyle()).toBeNull();
  }
});

test('several elements take the new pen in place, by number, then are lassoed again and merged into one picture', async () => {
  const {deps, calls, toasts} = fakeDeps();
  await pressRestyle(deps);
  const done = await applyRestyle({tone: DARK, width: 400}, deps);
  expect(done).toEqual({kind: 'merged', changed: 2, shifted: false});
  expect(calls).toEqual([
    'show',
    'strip',
    `modify ${JSON.stringify([
      {...stroke(1, DARK), pageNum: 3},
      {...stroke(2, DARK), pageNum: 3},
    ])} on page 3`,
    'select 400,300,800,600',
    'merge {"count":2,"asked":true}',
  ]);
  expect(toasts).toEqual([copy['restyle.doneMerged']]);
  expect(currentRestyle()).toBeNull();
});

test('only strokes and shapes are written; a picture lassoed with them is merged as it is', async () => {
  const {deps, calls} = fakeDeps({elements: async () => ok([stroke(1), picture(2), shape(3)])});
  await pressRestyle(deps);
  await applyRestyle({tone: BLACK, width: 800}, deps);
  const modify = calls.find(call => call.startsWith('modify'));
  expect(modify).toBe(`modify ${JSON.stringify([
    {...stroke(1, BLACK, 800), pageNum: 3},
    {...shape(3, BLACK, 800), pageNum: 3},
  ])} on page 3`);
  expect(calls).toContain('merge {"count":3,"asked":true}');
});

test('one stroke is restyled and stays lassoed; no merge, and the lasso is drawn again only when it is gone', async () => {
  const one = fakeDeps({elements: async () => ok([stroke(1)])});
  await pressRestyle(one.deps);
  expect(await applyRestyle({tone: LIGHT, width: 400}, one.deps)).toEqual({kind: 'restyled', changed: 1});
  expect(one.calls.filter(call => call.startsWith('select') || call.startsWith('merge'))).toEqual([]);
  expect(one.toasts).toEqual([copy['restyle.done']]);

  const gone = fakeDeps({elements: async () => ok([stroke(1)])});
  await pressRestyle(gone.deps);
  gone.dropLasso();
  await applyRestyle({tone: LIGHT, width: 400}, gone.deps);
  expect(gone.calls).toContain('select 400,300,800,600');
});

test('a heading in a selection of several asks first; Cancel writes nothing', async () => {
  const {deps, calls, toasts, failures} = fakeDeps({
    elements: async () => ok([stroke(1), {type: 100, numInPage: 2}]),
    ask: async () => {
      calls.push('ask');
      return ok(false);
    },
  });
  await pressRestyle(deps);
  expect(await applyRestyle({tone: DARK, width: 400}, deps)).toEqual({kind: 'cancelled'});
  expect(calls).toEqual(['show', 'strip', 'ask']);
  expect(toasts).toEqual([]);
  expect(failures).toEqual([]);
});

test('a refused write changes nothing and holds the call that failed', async () => {
  const {deps, calls, failures} = fakeDeps({modify: async () => fail(107, 'refused')});
  await pressRestyle(deps);
  expect(await applyRestyle({tone: DARK, width: 400}, deps)).toMatchObject({kind: 'failed'});
  expect(calls.some(call => call.startsWith('merge'))).toBe(false);
  expect(failures).toEqual([{what: copy['restyle.failed'], reason: 'modifyPageElements 107 refused'}]);
});

test('a merge that does not write leaves the restyle done and says it was not merged', async () => {
  const {deps, failures, toasts} = fakeDeps({merge: async () => ({kind: 'failed', why: 'the lasso took 3 elements'})});
  await pressRestyle(deps);
  expect(await applyRestyle({tone: DARK, width: 400}, deps)).toEqual({kind: 'notMerged', changed: 2, why: 'the lasso took 3 elements'});
  expect(toasts).toEqual([]);
  expect(failures).toEqual([{what: copy['restyle.notMerged'], reason: 'the lasso took 3 elements'}]);
});

test('a choice that changes nothing, or a second tap, writes nothing', async () => {
  const {deps, calls} = fakeDeps();
  await pressRestyle(deps);
  expect(await applyRestyle({tone: BLACK, width: 400}, deps)).toBeNull();
  expect(calls).toEqual(['show']);
  expect(await applyRestyle({tone: DARK, width: 400}, fakeDeps().deps)).not.toBeNull();
  expect(await applyRestyle({tone: DARK, width: 400}, deps)).toBeNull();
});

test('× changes nothing on the page and closes the view', async () => {
  const {deps, calls} = fakeDeps();
  await pressRestyle(deps);
  await closeRestyle(deps);
  expect(calls).toEqual(['show', 'close']);
  expect(currentRestyle()).toBeNull();
});
