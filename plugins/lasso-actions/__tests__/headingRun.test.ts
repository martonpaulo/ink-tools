/** One Headings press over a fake page (#252): the order of the calls and each failure. */
import {fail, ok, STROKE_TYPE, TEXT_TYPE, TITLE_STYLE} from '@ink-tools/sn-adapter/official';
import {lineHeight, typedWidth} from '@ink-tools/ink-core';
import {HEADING_FONT_SIZES, HEADING_LEVELS, HEADING_MARGIN, headingBox} from '../src/headings/levels';
import {applyHeading, DEVICE_HOST, hasStrokes, TYPED_LASSO_SPACE, HeadingHost} from '../src/headings/run';
import {working} from '../src/working';
import type {Problem} from '@ink-tools/ui-kit';
import {copy} from '../src/copy';
import {UNPLACED} from '../src/textBox';

const PAGE = {width: 1404, height: 1872};
const WORD = {left: 600, top: 400, right: 800, bottom: 460};

function fakeHost(over: Partial<HeadingHost> = {}) {
  const calls: string[] = [];
  const failures: Problem[] = [];
  const host: HeadingHost = {
    lassoRect: async () => ok(WORD),
    size: async () => 'own',
    moveFirst: async () => null,
    wait: async ms => {
      calls.push(`wait ${ms}`);
    },
    pageSize: async () => ok(PAGE),
    // A lassoed text box by default: the native title path; `STROKES` takes the typed path (#755).
    elements: async () => ok([{type: TEXT_TYPE}]),
    recognize: async () => ok('Shopping list'),
    erase: async () => {
      calls.push('erase');
      return ok(true);
    },
    insert: async box => {
      calls.push(`insert ${box.text} ${box.fontSize} bold ${box.style?.bold === true} ${box.rect.left},${box.rect.top},${box.rect.right},${box.rect.bottom}`);
      return ok(true);
    },
    setTitle: async style => {
      calls.push(`title ${style}`);
      return ok(true);
    },
    select: async rect => {
      calls.push(
        `select ${rect.left},${rect.top},${rect.right},${rect.bottom}`,
      );
      return ok(true);
    },
    resize: async rect => {
      calls.push(
        `resize ${rect.left},${rect.top},${rect.right},${rect.bottom}`,
      );
      return ok(true);
    },
    fail: problem => failures.push(problem),
    log: () => {},
    ...over,
  };
  return {host, calls, failures};
}

test('a lassoed word becomes a level 2 heading at the leading margin, at its own size', async () => {
  const {host, calls, failures} = fakeHost();
  const outcome = await applyHeading(2, host);
  expect(outcome).toEqual({
    ok: true,
    rect: {
      left: HEADING_MARGIN,
      top: 400,
      right: HEADING_MARGIN + 200,
      bottom: 460,
    },
  });
  // The title clears the lasso on the tablet (device round 6), so its strokes are lassoed again.
  // A move sent before the title in the same press was lost (device round 9): the title stays first.
  expect(calls).toEqual([
    `title ${TITLE_STYLE.lightGrey}`,
    'select 600,400,800,460',
    `resize ${HEADING_MARGIN},400,${HEADING_MARGIN + 200},460`,
  ]);
  expect(failures).toEqual([]);
});

describe('the move-first flag of the settings file (#252)', () => {
  test('moves the lasso, waits, then titles it, with no second lasso', async () => {
    const lines: string[] = [];
    const {host, calls, failures} = fakeHost({moveFirst: async () => 250, log: line => lines.push(line)});
    expect(await applyHeading(2, host)).toMatchObject({ok: true});
    expect(calls).toEqual([
      `resize ${HEADING_MARGIN},400,${HEADING_MARGIN + 200},460`,
      'wait 250',
      `title ${TITLE_STYLE.lightGrey}`,
    ]);
    expect(failures).toEqual([]);
    expect(lines[0]).toMatch(/move first \(reads \d+, move \d+, wait \d+, title \d+\)$/);
  });

  test('a failed move titles nothing; a failed title after it says the heading failed', async () => {
    const unmoved = fakeHost({moveFirst: async () => 0, resize: async () => fail(904, 'no lasso')});
    expect(await applyHeading(2, unmoved.host)).toEqual({ok: false, why: 'resize'});
    expect(unmoved.calls).toEqual([]);
    expect(unmoved.failures).toEqual([{what: copy['heading.notMoved']}]);
    const untitled = fakeHost({moveFirst: async () => 0, setTitle: async () => ok(false)});
    expect(await applyHeading(2, untitled.host)).toEqual({ok: false, why: 'title'});
    expect(untitled.failures).toEqual([{what: copy['heading.failed'], reason: copy['heading.failedReason']}]);
  });
});

test('a lasso the title cleared and that cannot be made again keeps the title, unmoved, and says so', async () => {
  const {host, calls, failures} = fakeHost({
    select: async () => fail(904, 'No lasso action has been performed'),
  });
  expect(await applyHeading(2, host)).toEqual({ok: false, why: 'relasso'});
  expect(calls).toEqual([`title ${TITLE_STYLE.lightGrey}`]);
  expect(failures).toEqual([{what: copy['heading.notMoved']}]); // held, not a toast alone (#438)
});

test('a level pressed twice only sets the style again, at the same place', async () => {
  const {host, calls} = fakeHost();
  await applyHeading(1, host);
  await applyHeading(3, host);
  expect(calls.filter(call => call.startsWith('title'))).toEqual([
    `title ${TITLE_STYLE.black}`,
    `title ${TITLE_STYLE.darkGrey}`,
  ]);
  expect(new Set(calls.filter(call => call.startsWith('resize'))).size).toBe(1);
});

test('no lasso changes nothing and says to lasso first', async () => {
  const {host, calls, failures} = fakeHost({
    lassoRect: async () => fail(904, 'No lasso action has been performed'),
  });
  expect(await applyHeading(1, host)).toEqual({ok: false, why: 'lasso'});
  expect(calls).toEqual([]);
  expect(failures).toEqual([{what: copy['heading.noLasso']}]); // held, not a toast alone (#438)
});

test('a lasso padded past the page\'s bottom edge is moved back onto the page, not refused (#589)', async () => {
  const {host, failures} = fakeHost({
    lassoRect: async () => ok({left: 600, top: PAGE.height - 157, right: 800, bottom: PAGE.height + 23}),
  });
  expect(await applyHeading(1, host)).toMatchObject({ok: true});
  expect(failures).toEqual([]);
});

test("a pasted selection's local rect places nothing and holds the Error state (#165, #428)", async () => {
  const {host, calls, failures} = fakeHost({
    lassoRect: async () => ok({left: -90, top: -90, right: 90, bottom: 90}),
  });
  expect(await applyHeading(1, host)).toEqual({ok: false, why: 'unplaced'});
  expect(calls).toEqual([]);
  expect(failures).toEqual([UNPLACED]);
});

test('an unread page size changes nothing', async () => {
  const {host, calls} = fakeHost({pageSize: async () => fail(-1, 'thrown')});
  expect(await applyHeading(1, host)).toEqual({ok: false, why: 'page'});
  expect(calls).toEqual([]);
});

test('a refused title leaves the lasso untouched', async () => {
  const {host, calls, failures} = fakeHost({
    setTitle: async () => ok(false),
  });
  expect(await applyHeading(4, host)).toEqual({ok: false, why: 'title'});
  expect(calls).toEqual([]);
  expect(failures.map(failure => failure.what)).toEqual([copy['heading.failed']]);
});

test('a failed resize keeps the title and says the heading was not moved', async () => {
  const {host, calls, failures} = fakeHost({
    resize: async () => fail(-1, 'thrown'),
  });
  expect(await applyHeading(2, host)).toEqual({ok: false, why: 'resize'});
  expect(calls).toEqual([`title ${TITLE_STYLE.lightGrey}`, 'select 600,400,800,460']);
  expect(failures).toEqual([{what: copy['heading.notMoved']}]); // held, not a toast alone (#438)
});

/**
 * The Manta's page as device round 7 recorded it (#252): «save», 280 x 75 px of strokes, lassoed
 * as a 290 x 180 box on a 1920 x 2560 page. `resizeLassoRect` maps the strokes from the lasso box
 * onto the new rect, scaling them (a 1,728 px target gave a 1,666 px title, TITLERECT
 * 130,841,1666,75), and the title's box is the strokes' box.
 */
function mantaPage() {
  const page = {width: 1920, height: 2560};
  let lasso = {left: 465, top: 789, right: 755, bottom: 969};
  let strokes = {left: 470, top: 841, right: 750, bottom: 916};
  const map = (value: number, from0: number, from1: number, to0: number, to1: number) =>
    to0 + ((value - from0) * (to1 - to0)) / (from1 - from0);
  const {host} = fakeHost({
    lassoRect: async () => ok(lasso),
    pageSize: async () => ok(page),
    resize: async rect => {
      strokes = {
        left: map(strokes.left, lasso.left, lasso.right, rect.left, rect.right),
        right: map(strokes.right, lasso.left, lasso.right, rect.left, rect.right),
        top: map(strokes.top, lasso.top, lasso.bottom, rect.top, rect.bottom),
        bottom: map(strokes.bottom, lasso.top, lasso.bottom, rect.top, rect.bottom),
      };
      lasso = rect;
      return ok(true);
    },
  });
  return {host, title: () => strokes};
}

test('on the Manta a heading keeps the handwriting at its size and moves it to the margin (#252)', async () => {
  const manta = mantaPage();
  const outcome = await applyHeading(2, manta.host);
  expect(outcome.ok).toBe(true);
  const title = manta.title();
  expect(title.right - title.left).toBeCloseTo(280);
  expect(title.bottom - title.top).toBeCloseTo(75);
  expect(title.left).toBeCloseTo(HEADING_MARGIN + 5);
});

test('the press asks for the lasso and the page size together, before the title', async () => {
  const order: string[] = [];
  const {host} = fakeHost({
    lassoRect: async () => {
      order.push('lasso asked');
      await Promise.resolve();
      order.push('lasso answered');
      return ok(WORD);
    },
    pageSize: async () => {
      order.push('page asked');
      return ok(PAGE);
    },
  });
  await applyHeading(1, host);
  expect(order.slice(0, 2)).toEqual(['lasso asked', 'page asked']);
});

test('each press uses Settings › Heading Size: own size keeps the width, full width spans the page (owner D90)', async () => {
  const own = fakeHost();
  expect(await applyHeading(2, own.host)).toMatchObject({ok: true, rect: {left: HEADING_MARGIN, right: HEADING_MARGIN + 200}});
  const full = fakeHost({size: async () => 'full'});
  // The lasso box spans the margins, so neither edge sits under a toolbar band (#577).
  const rect = {left: HEADING_MARGIN, top: 400, right: PAGE.width - HEADING_MARGIN, bottom: 460};
  expect(await applyHeading(2, full.host)).toMatchObject({ok: true, rect});
  expect(full.calls.at(-1)).toBe(`resize ${rect.left},400,${rect.right},460`);
});

test("on the tablet a pasted selection holds ui-kit's Error state with its reason (#428)", async () => {
  const host: HeadingHost = {
    ...DEVICE_HOST,
    lassoRect: async () => ok({left: -90, top: -90, right: 90, bottom: 90}),
    size: async () => 'own',
    moveFirst: async () => null,
    pageSize: async () => ok(PAGE),
    log: () => {},
  };
  expect(await applyHeading(1, host)).toEqual({ok: false, why: 'unplaced'});
  expect(working.heldState()).toBe('error');
  expect(working.problem()).toEqual({
    what: copy['error.unplacedWhat'],
    reason: copy['error.unplaced'],
  });
  await working.dismiss();
});

test('the done line gives each step its time, for the device round (#252)', async () => {
  const lines: string[] = [];
  const {host} = fakeHost({log: line => lines.push(line)});
  await applyHeading(2, host);
  expect(lines.at(-1)).toMatch(/^heading 2: done at .* in \d+ ms \(reads \d+, title \d+, lasso again \d+, move \d+\)$/);
});

test("the tablet's move-first wait spends its time on lasso reads, not a timer (#252)", async () => {
  const {PluginCommAPI} = require('sn-plugin-lib');
  const reads = jest.spyOn(PluginCommAPI, 'getLassoRect');
  reads.mockClear();
  await DEVICE_HOST.wait(0);
  expect(reads).not.toHaveBeenCalled();
  await DEVICE_HOST.wait(5);
  expect(reads).toHaveBeenCalled();
  reads.mockRestore();
});

describe('a lassoed line becomes a typed heading (#755)', () => {
  const STROKES = {elements: async () => ok([{type: STROKE_TYPE}, {type: STROKE_TYPE}])};

  test('the strokes are removed and one bold text box of the level is written and titled at the #252 place', async () => {
    const {host, calls, failures} = fakeHost(STROKES);
    const outcome = await applyHeading(2, host);
    const box = headingBox('Shopping list', 2, WORD, PAGE)!;
    expect(box.left).toBe(HEADING_MARGIN);
    expect(box.top).toBe(WORD.top);
    expect(outcome).toEqual({ok: true, rect: box});
    const s = TYPED_LASSO_SPACE;
    expect(calls).toEqual([
      'erase',
      `insert Shopping list 56 bold true ${box.left},${box.top},${box.right},${box.bottom}`,
      `select ${box.left - s},${box.top - s},${box.right + s},${box.bottom + s}`,
      `title ${TITLE_STYLE.lightGrey}`,
    ]);
    expect(failures).toEqual([]);
  });

  test('an empty or failed recognition leaves the page as it was and holds the Error state', async () => {
    for (const recognize of [async () => ok('  \n '), async () => fail(1, 'recognition gave no text')]) {
      const {host, calls, failures} = fakeHost({...STROKES, recognize});
      expect(await applyHeading(1, host)).toEqual({ok: false, why: 'text'});
      expect(calls).toEqual([]);
      expect(failures).toEqual([{what: copy['heading.noText'], reason: copy['heading.noTextReason']}]);
    }
  });

  test('a failed write says the handwriting is gone and Undo brings it back', async () => {
    const {host, calls, failures} = fakeHost({...STROKES, insert: async () => ok(false)});
    expect(await applyHeading(3, host)).toEqual({ok: false, why: 'insert'});
    expect(calls).toEqual(['erase']);
    expect(failures[0].reason).toBe(copy['heading.notWrittenReason']);
  });

  test('a failed removal writes nothing', async () => {
    const {host, calls} = fakeHost({...STROKES, erase: async () => ok(false)});
    expect(await applyHeading(4, host)).toEqual({ok: false, why: 'erase'});
    expect(calls).toEqual([]);
  });

  test('a lassoed text box with no strokes is titled as it is, with no recognition', async () => {
    let read = false;
    const {host, calls} = fakeHost({
      recognize: async () => {
        read = true;
        return ok('x');
      },
    });
    expect(await applyHeading(2, host)).toMatchObject({ok: true});
    expect(read).toBe(false);
    expect(calls[0]).toBe(`title ${TITLE_STYLE.lightGrey}`);
  });
});

describe('the Ink form keeps the handwriting (#820)', () => {
  const STROKES = {elements: async () => ok([{type: STROKE_TYPE}, {type: TEXT_TYPE}])};

  test('lassoed strokes are titled, lassoed again and moved, with no recognition and no erase', async () => {
    let read = false;
    const lines: string[] = [];
    const {host, calls, failures} = fakeHost({
      ...STROKES,
      recognize: async () => {
        read = true;
        return ok('x');
      },
      log: line => lines.push(line),
    });
    const outcome = await applyHeading(2, host, 'ink');
    expect(outcome).toEqual({ok: true, rect: {left: HEADING_MARGIN, top: 400, right: HEADING_MARGIN + 200, bottom: 460}});
    expect(read).toBe(false);
    expect(calls).toEqual([
      `title ${TITLE_STYLE.lightGrey}`,
      'select 600,400,800,460',
      `resize ${HEADING_MARGIN},400,${HEADING_MARGIN + 200},460`,
    ]);
    expect(failures).toEqual([]);
    expect(lines.at(-1)).toMatch(/^heading 2 ink: done/);
  });

  test('a lassoed text box is titled the same way whichever form is asked', async () => {
    for (const form of ['typed', 'ink'] as const) {
      const {host, calls} = fakeHost();
      await applyHeading(3, host, form);
      expect(calls[0]).toBe(`title ${TITLE_STYLE.darkGrey}`);
      expect(calls).not.toContain('erase');
    }
  });

  test('hasStrokes is true only when a stroke is lassoed', () => {
    expect(hasStrokes([{type: STROKE_TYPE}])).toBe(true);
    expect(hasStrokes([{type: TEXT_TYPE}])).toBe(false);
    expect(hasStrokes([])).toBe(false);
  });
});

describe('the typed heading box (#755)', () => {
  test('each level is bold at 64, 56, 48 and 40 px', () => {
    expect(HEADING_LEVELS.map(level => HEADING_FONT_SIZES[level])).toEqual([64, 56, 48, 40]);
  });

  test('Full Width makes the box as wide as the writing area; Own Size as wide as the text', () => {
    const full = headingBox('Shopping list', 1, WORD, PAGE, 'full')!;
    expect(full).toEqual({
      left: HEADING_MARGIN,
      right: PAGE.width - HEADING_MARGIN,
      top: WORD.top,
      bottom: WORD.top + lineHeight(64),
    });
    const own = headingBox('Shopping list', 1, WORD, PAGE, 'own')!;
    expect(own.left).toBe(HEADING_MARGIN);
    expect(own.right - own.left).toBeLessThan(full.right - full.left);
    expect(own.bottom - own.top).toBe(lineHeight(64));
  });

  test('Own Size holds the word on one line: «notes» at level 4 is wider than its Roboto measure (#820)', () => {
    const box = headingBox('notes', 4, WORD, PAGE, 'own')!;
    expect(box.right - box.left).toBeGreaterThanOrEqual(typedWidth('notes', 40) + 2 * 40);
    expect(box.bottom - box.top).toBe(lineHeight(40));
  });

  test('a box shorter than the lassoed writing ends at its bottom, with no space left below (#869)', () => {
    const TALL = {left: 292, top: 589, right: 734, bottom: 769};
    for (const level of HEADING_LEVELS) {
      const box = headingBox('Garden', level, TALL, PAGE, 'own')!;
      expect(box.bottom).toBe(TALL.bottom);
      expect(box.bottom - box.top).toBe(lineHeight(HEADING_FONT_SIZES[level]));
    }
  });

  test('a long line wraps inside the writing area, and no text gives no box', () => {
    const long = headingBox('word '.repeat(60).trim(), 4, WORD, PAGE, 'own')!;
    expect(long.right).toBe(PAGE.width - HEADING_MARGIN);
    expect(long.bottom - long.top).toBeGreaterThan(lineHeight(40));
    expect(headingBox(' ', 1, WORD, PAGE)).toBeNull();
  });
});
