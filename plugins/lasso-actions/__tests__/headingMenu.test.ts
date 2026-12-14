/** «Make Heading…» (#820): the press opens the Headings screen, a tap makes one heading, × changes nothing. */
import {fail, ok, STROKE_TYPE, TEXT_TYPE} from '@ink-tools/sn-adapter/official';
import type {Problem} from '@ink-tools/ui-kit';
import {copy} from '../src/copy';
import {
  closeHeadings,
  currentHeadingChoice,
  makeHeading,
  onHeadingChoice,
  pressHeadings,
  resetHeadingMenuForTests,
  type HeadingMenuDeps,
} from '../src/headings/menu';
import type {HeadingOutcome} from '../src/headings/run';
import {UNPLACED} from '../src/textBox';

const PAGE = {width: 1404, height: 1872};
const WORD = {left: 600, top: 400, right: 800, bottom: 460};
const DONE: HeadingOutcome = {ok: true, rect: WORD};

function fakeDeps(over: Partial<HeadingMenuDeps> = {}) {
  const calls: string[] = [];
  const failures: Problem[] = [];
  const deps: HeadingMenuDeps = {
    lassoRect: async () => ok(WORD),
    pageSize: async () => ok(PAGE),
    elements: async () => ok([{type: STROKE_TYPE}]),
    select: async rect => {
      calls.push(`select ${rect.left},${rect.top},${rect.right},${rect.bottom}`);
      return ok(true);
    },
    form: async () => 'typed',
    saveForm: async form => {
      calls.push(`save ${form}`);
    },
    show: async () => {
      calls.push('show');
      return ok(true);
    },
    close: async () => {
      calls.push('close');
      return ok(true);
    },
    run: async task => {
      calls.push('strip');
      return task();
    },
    heading: async (level, form) => {
      calls.push(`heading ${level} ${form}`);
      return DONE;
    },
    fail: problem => failures.push(problem),
    log: () => {},
    ...over,
  };
  return {deps, calls, failures};
}

beforeEach(resetHeadingMenuForTests);

test('a press keeps the lasso, the saved form and whether it holds strokes, then opens the screen', async () => {
  const seen: unknown[] = [];
  onHeadingChoice(next => seen.push(next));
  const {deps, calls} = fakeDeps({form: async () => 'ink'});
  expect(await pressHeadings(deps)).toBe(true);
  expect(currentHeadingChoice()).toEqual({rect: WORD, strokes: true, form: 'ink'});
  expect(seen).toEqual([{rect: WORD, strokes: true, form: 'ink'}]);
  expect(calls).toEqual(['show']);
});

test('a lassoed text box opens the screen with no strokes', async () => {
  const {deps} = fakeDeps({elements: async () => ok([{type: TEXT_TYPE}])});
  await pressHeadings(deps);
  expect(currentHeadingChoice()?.strokes).toBe(false);
});

test('a press that cannot use the lasso holds the Error state and opens no screen', async () => {
  const cases: [Partial<HeadingMenuDeps>, Problem][] = [
    [{lassoRect: async () => fail(1, 'no lasso')}, {what: copy['heading.noLasso']}],
    [{elements: async () => fail(1, 'no lasso')}, {what: copy['heading.noLasso']}],
    [{pageSize: async () => fail(1, 'no page')}, {what: copy['heading.failed'], reason: copy['heading.failedReason']}],
    // A pasted selection's local rect (#165).
    [{lassoRect: async () => ok({left: -50, top: -20, right: 50, bottom: 20})}, UNPLACED],
  ];
  for (const [over, problem] of cases) {
    const {deps, calls, failures} = fakeDeps(over);
    expect(await pressHeadings(deps)).toBe(false);
    expect(failures).toEqual([problem]);
    expect(calls).toEqual([]);
    expect(currentHeadingChoice()).toBeNull();
  }
});

test('a view that does not open drops the kept lasso', async () => {
  const {deps} = fakeDeps({show: async () => fail(1, 'refused')});
  expect(await pressHeadings(deps)).toBe(false);
  expect(currentHeadingChoice()).toBeNull();
});

test('a tap makes the heading under the strip with the held lasso, and drops the choice', async () => {
  const {deps, calls} = fakeDeps();
  await pressHeadings(deps);
  expect(await makeHeading(3, 'typed', deps)).toEqual(DONE);
  expect(calls).toEqual(['show', 'strip', 'heading 3 typed']);
  expect(currentHeadingChoice()).toBeNull();
});

test('a changed form is saved for the next press; the same form is not written again', async () => {
  const {deps, calls} = fakeDeps();
  await pressHeadings(deps);
  await makeHeading(1, 'ink', deps);
  expect(calls).toEqual(['show', 'save ink', 'strip', 'heading 1 ink']);

  const again = fakeDeps({form: async () => 'ink'});
  await pressHeadings(again.deps);
  await makeHeading(1, 'ink', again.deps);
  expect(again.calls).not.toContain('save ink');
});

test('a text box made as typed text keeps the saved «Ink» for the next stroke lasso', async () => {
  const {deps, calls} = fakeDeps({form: async () => 'ink', elements: async () => ok([{type: TEXT_TYPE}])});
  await pressHeadings(deps);
  await makeHeading(2, 'typed', deps);
  expect(calls).toEqual(['show', 'strip', 'heading 2 typed']);
});

test('a failed save still makes the heading', async () => {
  const {deps, calls} = fakeDeps({saveForm: async () => Promise.reject(new Error('disk full'))});
  await pressHeadings(deps);
  expect(await makeHeading(2, 'ink', deps)).toEqual(DONE);
  expect(calls).toContain('heading 2 ink');
});

test('a lasso lost while the view was open is lassoed again by its kept rect', async () => {
  let reads = 0;
  const lassoRect = async () => (reads++ === 0 ? ok(WORD) : fail(1, 'no lasso'));
  const {deps, calls} = fakeDeps({lassoRect});
  await pressHeadings(deps);
  await makeHeading(2, 'typed', deps);
  expect(calls).toEqual(['show', 'strip', 'select 600,400,800,460', 'heading 2 typed']);
});

test('a lasso that cannot be made again holds the Error state and makes no heading', async () => {
  let reads = 0;
  const lassoRect = async () => (reads++ === 0 ? ok(WORD) : fail(1, 'no lasso'));
  const {deps, calls, failures} = fakeDeps({lassoRect, select: async () => ok(false)});
  await pressHeadings(deps);
  expect(await makeHeading(2, 'typed', deps)).toEqual({ok: false, why: 'lasso'});
  expect(calls).not.toContain('heading 2 typed');
  expect(failures).toEqual([{what: copy['heading.lassoLost']}]);
});

test('a second tap while a heading runs, or a tap with no lasso waiting, does nothing', async () => {
  expect(await makeHeading(1, 'typed', fakeDeps().deps)).toBeNull();

  let finish: (outcome: HeadingOutcome) => void = () => {};
  const {deps, calls} = fakeDeps({heading: () => new Promise(resolve => (finish = resolve))});
  await pressHeadings(deps);
  const first = makeHeading(1, 'typed', deps);
  expect(await makeHeading(2, 'typed', deps)).toBeNull();
  await closeHeadings(deps);
  expect(calls).not.toContain('close');
  await Promise.resolve();
  await Promise.resolve();
  finish(DONE);
  expect(await first).toEqual(DONE);
});

test('× or Back drops the lasso and closes the view, with nothing made', async () => {
  const {deps, calls} = fakeDeps();
  await pressHeadings(deps);
  await closeHeadings(deps);
  expect(calls).toEqual(['show', 'close']);
  expect(currentHeadingChoice()).toBeNull();
});
