/** Ink Pages' tablet helper (#312): each operation's calls in order, each refusal, the pen pause. */
import {ActionRefused, fail, HEADING_LEVELS, headingStyle, ok, TITLE_STYLE} from '@ink-tools/sn-adapter/official';
import {EditLedger} from '../src/editor/ledger';
import {EDITOR_FOLDER, editAction, editResultAction, HEADING_LASSO_MARGIN, headingMargin, LIMITS, NO_HEADING, NOTES_FOLDER, type EditHost} from '../src/editor/operations';
import {PEN_PAUSE, PenGate} from '../src/editor/penGate';
import {CUSTOM_TEMPLATE_FOLDER, templatesAction} from '../src/editor/templates';

const NOTE = `${NOTES_FOLDER}Tests/Editor.note`;
const OTHER = `${NOTES_FOLDER}Tests/Open.note`;
const RECT = {left: 100, top: 200, right: 300, bottom: 400};

function host(open: string | null = OTHER, overrides: Partial<EditHost> = {}) {
  const calls: string[] = [];
  // Each page's keywords, which insertKeyword and deleteKeyword change as the tablet does (#346).
  const keywords = new Map<number, string[]>();
  const keywordsOf = (page: number) => keywords.get(page) ?? keywords.set(page, ['k0', 'k1', 'k2', 'k3', 'k4', 'k5']).get(page)!;
  const record =
    <T>(name: string, value: T) =>
    async (...args: unknown[]) => {
      calls.push(`${name} ${JSON.stringify(args)}`);
      return ok(value);
    };
  const fake: EditHost = {
    openNote: async () => (open === null ? fail(1, 'no note open') : ok(open)),
    saveOpenNote: record('save', true),
    pageCount: async () => ok(3),
    build: async spec => {
      calls.push(`build ${spec.kind}`);
      return ok({built: spec.kind});
    },
    getElement: record('getElement', {type: 500}),
    place: record('place', {type: 500, placed: true}),
    retext: (element, text, fontSize) => {
      calls.push(`retext ${JSON.stringify([element, text, fontSize])}`);
      return ok({...element, retexted: text});
    },
    restyle: (element, style) => {
      calls.push(`restyle ${JSON.stringify([element, style])}`);
      return ok(element);
    },
    restroke: (element, page, change) => {
      calls.push(`restroke ${JSON.stringify([element, page, change])}`);
      return ok({...element, ...change});
    },
    transform: record('transform', {type: 0, transformed: true}),
    insertOpen: record('insertOpen', true),
    insertByPath: record('insertByPath', true),
    modifyOpen: record('modifyOpen', [4]),
    modifyByPath: record('modifyByPath', [4]),
    deleteOpen: record('deleteOpen', true),
    deleteByPath: record('deleteByPath', true),
    insertPage: record('insertPage', true),
    removePage: record('removePage', true),
    insertKeyword: async (...args) => {
      calls.push(`insertKeyword ${JSON.stringify(args)}`);
      keywordsOf(args[1]).push(args[2]);
      return ok(true);
    },
    deleteKeyword: async (...args) => {
      calls.push(`deleteKeyword ${JSON.stringify(args)}`);
      keywordsOf(args[1]).splice(args[2], 1);
      return ok(true);
    },
    keywords: async (_path, page) => ok([...keywordsOf(page)]),
    currentPage: async () => ok(1),
    bounds: async element => {
      calls.push(`bounds ${JSON.stringify(element)}`);
      return ok(RECT);
    },
    lasso: record('lasso', true),
    setTitle: record('setTitle', true),
    penIdle: async () => true,
    wait: () => new Promise<void>(() => {}),
    ...overrides,
  };
  return {fake, calls};
}

async function refusal(run: Promise<unknown>): Promise<ActionRefused> {
  try {
    await run;
  } catch (error) {
    expect(error).toBeInstanceOf(ActionRefused);
    return error as ActionRefused;
  }
  throw new Error('the edit was not refused');
}

const text = {kind: 'text', text: 'Agenda', rect: RECT, fontSize: 40};

describe('operations on a closed note go through the file API by path', () => {
  it('sends a target layer with an insert and a modify, by path and on the open note (#334)', async () => {
    const insert = {op: 'insertElements', page: 1, elements: [text], layer: 2};
    const modify = {op: 'modifyElements', page: 0, num: 4, rect: RECT, layer: 3};
    const closed = host();
    const answer = await editAction(closed.fake, () => 0)({path: NOTE, ops: [insert, modify]});
    expect(closed.calls).toContain(`insertByPath ${JSON.stringify([NOTE, 1, [{built: 'text'}], 2])}`);
    expect(closed.calls).toContain(`modifyByPath ${JSON.stringify([NOTE, 0, [{type: 500, placed: true}], 3])}`);
    expect(answer).toMatchObject({results: [{op: 'insertElements', layer: 2}, {op: 'modifyElements', layer: 3}]});
    const open = host(NOTE);
    await editAction(open.fake)({path: NOTE, ops: [insert, modify]});
    expect(open.calls).toContain(`insertOpen ${JSON.stringify([1, [{built: 'text'}], 2])}`);
    expect(open.calls).toContain(`modifyOpen ${JSON.stringify([0, [{type: 500, placed: true}], 3])}`);
  });

  // After hardware Back getCurrentFilePath still names the closed note, where the open-note calls
  // failed with «The handwriting app is not open» (Manta, 2026-12-14, #316).
  it('takes a note NOTE no longer shows by path, with no save, and answers no open note (#316)', async () => {
    const modify = {op: 'modifyElements', page: 0, num: 4, rect: RECT};
    const back = host(NOTE);
    const answer = await editAction(back.fake, () => 0)({path: NOTE, ops: [{op: 'insertElements', page: 1, elements: [text]}, modify], shown: false});
    expect(back.calls).toContain(`insertByPath ${JSON.stringify([NOTE, 1, [{built: 'text'}]])}`);
    expect(back.calls.some(call => /^(insertOpen|modifyOpen|save) /.test(call))).toBe(false);
    expect(answer).toMatchObject({open: false, openNote: null});
    const shown = host(NOTE);
    expect(await editAction(shown.fake)({path: NOTE, ops: [modify], shown: true})).toMatchObject({open: true, openNote: NOTE});
    expect(shown.calls.some(call => call.startsWith('modifyOpen '))).toBe(true);
  });

  it('refuses a shown that is not true or false, and writes nothing (#316)', async () => {
    const fake = host(NOTE);
    const refused = await refusal(editAction(fake.fake)({path: NOTE, ops: [{op: 'insertElements', page: 1, elements: [text]}], shown: 'no'}));
    expect(refused.message).toContain('shown must be true or false');
    expect(fake.calls.some(call => /^(insert|modify)/.test(call))).toBe(false);
  });

  it.each([-1, 4, 1.5, '1'])('refuses the layer %p, and writes nothing (#334)', async layer => {
    const {fake, calls} = host();
    const refused = await refusal(editAction(fake)({path: NOTE, ops: [{op: 'insertElements', page: 0, elements: [text], layer}]}));
    expect(refused.detail).toMatchObject({refusal: 'bad-request'});
    expect(refused.message).toContain('layer must be a layer number from 0 to 3');
    expect(calls).toEqual([]);
  });

  it('inserts each element built, then inserts them in one call', async () => {
    const {fake, calls} = host();
    const stroke = {kind: 'stroke', points: [[10, 10], [20, 30]], penColor: 0x9d, thickness: 400};
    const answer = await editAction(fake, () => 0)({path: NOTE, ops: [{op: 'insertElements', page: 1, elements: [text, stroke]}]});
    expect(calls).toEqual(['build text', 'build stroke', `insertByPath ${JSON.stringify([NOTE, 1, [{built: 'text'}, {built: 'stroke'}]])}`]);
    expect(answer).toMatchObject({path: NOTE, open: false, openNote: OTHER, results: [{ok: true, op: 'insertElements', inserted: 2}]});
  });

  it('modifies one element: read by its number, placed at the rect, written back', async () => {
    const {fake, calls} = host();
    await editAction(fake)({path: NOTE, ops: [{op: 'modifyElements', page: 0, num: 4, rect: RECT}]});
    expect(calls).toEqual([
      `getElement ${JSON.stringify([NOTE, 0, 4])}`,
      `getElement ${JSON.stringify([NOTE, 0, 4])}`,
      `place ${JSON.stringify([{type: 500}, 0, RECT])}`,
      `modifyByPath ${JSON.stringify([NOTE, 0, [{type: 500, placed: true}]])}`,
    ]);
  });

  it("changes a text box's text and font size with its rect, in one modify (#264)", async () => {
    const {fake, calls} = host();
    const answer = await editAction(fake)({path: NOTE, ops: [{op: 'modifyElements', page: 0, num: 4, rect: RECT, text: 'New\nline', fontSize: 48}]});
    expect(calls).toEqual([
      `getElement ${JSON.stringify([NOTE, 0, 4])}`,
      `getElement ${JSON.stringify([NOTE, 0, 4])}`,
      `place ${JSON.stringify([{type: 500}, 0, RECT])}`,
      `retext ${JSON.stringify([{type: 500, placed: true}, 'New\nline', 48])}`,
      `modifyByPath ${JSON.stringify([NOTE, 0, [{type: 500, placed: true, retexted: 'New\nline'}]])}`,
    ]);
    expect(answer).toMatchObject({results: [{ok: true, op: 'modifyElements', num: 4, retexted: true}]});
  });

  it("passes a text box's style to the build and to a retext; a text with none keeps the box's own (#404)", async () => {
    const built: unknown[] = [];
    const styles: unknown[] = [];
    const {fake} = host(OTHER, {
      build: async spec => {
        built.push(spec);
        return ok({built: spec.kind});
      },
      restyle: (element, style) => {
        styles.push(style);
        return ok(element);
      },
    });
    const font = `${EDITOR_FOLDER}Serif.ttf`;
    await editAction(fake)({
      path: NOTE,
      ops: [
        {op: 'insertElements', page: 0, elements: [{...text, bold: true, italic: false, align: 'center', font}, text]},
        {op: 'modifyElements', page: 0, num: 4, rect: RECT, text: 'Heading', fontSize: 48, bold: true},
        {op: 'modifyElements', page: 0, num: 5, rect: RECT, text: 'Plain', fontSize: 40},
      ],
    });
    expect(built).toEqual([
      {kind: 'text', text: 'Agenda', fontSize: 40, rect: RECT, style: {bold: true, italic: false, align: 'center', fontPath: font}},
      {kind: 'text', text: 'Agenda', fontSize: 40, rect: RECT},
    ]);
    expect(styles).toEqual([{bold: true}]);
  });

  it('refuses a text for an element that is not a text box, and writes nothing (#264)', async () => {
    const {fake, calls} = host(OTHER, {getElement: async () => ok({type: 0})});
    const refused = await refusal(editAction(fake)({path: NOTE, ops: [{op: 'modifyElements', page: 0, num: 2, rect: RECT, text: 'x', fontSize: 40}]}));
    expect(refused.detail).toMatchObject({refusal: 'bad-request', step: 1});
    expect(calls).toEqual([]);
  });

  it('moves a picture as the moved picture inserted, then the old one deleted (#312)', async () => {
    const file = `${EDITOR_FOLDER}picture-1.png`;
    const {fake, calls} = host(OTHER, {getElement: async () => ok({type: 200})});
    const answer = await editAction(fake)({path: NOTE, ops: [{op: 'modifyElements', page: 0, num: 5, rect: RECT, file}]});
    expect(calls).toEqual(['build picture', `insertByPath ${JSON.stringify([NOTE, 0, [{built: 'picture'}]])}`, `deleteByPath ${JSON.stringify([NOTE, 0, [5]])}`]);
    expect(answer).toMatchObject({results: [{ok: true, op: 'modifyElements', num: 5, replaced: true}]});
  });

  it('moves a picture on the open note through the open-note calls (#312)', async () => {
    const {fake, calls} = host(NOTE, {getElement: async () => ok({type: 200})});
    await editAction(fake)({path: NOTE, ops: [{op: 'modifyElements', page: 0, num: 1, rect: RECT, file: `${EDITOR_FOLDER}p.png`}]});
    expect(calls.map(call => call.split(' ')[0])).toEqual(['save', 'build', 'insertOpen', 'deleteOpen', 'save']);
  });

  it('refuses a picture move with no file, and never modifies it in place (#312)', async () => {
    const {fake, calls} = host(OTHER, {getElement: async () => ok({type: 200})});
    const refused = await refusal(editAction(fake)({path: NOTE, ops: [{op: 'modifyElements', page: 0, num: 5, rect: RECT}]}));
    expect(refused.detail).toMatchObject({refusal: 'bad-request', step: 1});
    expect(calls).toEqual([]);
  });

  it('refuses a picture move with no file before writing the operations ahead of it (#470)', async () => {
    const matrix = [0, 1, -1, 0, 2000, 0];
    const {fake, calls} = host(OTHER, {getElement: async (...args) => ok({type: args[2] === 508 ? 200 : 0})});
    const refused = await refusal(
      editAction(fake)({path: NOTE, ops: [{op: 'transformElements', page: 0, nums: [444], matrix}, {op: 'modifyElements', page: 0, num: 508, rect: RECT}]}),
    );
    expect(refused.message).toContain('operation 2 (modifyElements)');
    expect(refused.message).toContain('nothing was written');
    expect(refused.detail).toMatchObject({refusal: 'bad-request', step: 2, written: 0});
    expect(calls.filter(call => /^(transform|modify|insert|delete)/.test(call))).toEqual([]);
  });

  it('refuses a file sent with an element that is no picture, before any write (#355)', async () => {
    const {fake, calls} = host(OTHER, {getElement: async () => ok({type: 0})});
    const refused = await refusal(
      editAction(fake)({path: NOTE, ops: [{op: 'modifyElements', page: 0, num: 549, rect: RECT, file: `${EDITOR_FOLDER}p.png`}]}),
    );
    expect(refused.message).toContain('element 549 is not a picture: only a picture moves with a file');
    expect(refused.detail).toMatchObject({refusal: 'bad-request', step: 1, written: 0});
    expect(calls.filter(call => /^(modify|insert|delete)/.test(call))).toEqual([]);
  });

  it('names the operations written when a host call fails on operation N (#470)', async () => {
    const {fake} = host(OTHER, {deleteByPath: async () => fail(7, 'no space')});
    const refused = await refusal(
      editAction(fake)({
        path: NOTE,
        ops: [{op: 'insertElements', page: 0, elements: [text]}, {op: 'insertElements', page: 0, elements: [text]}, {op: 'deleteElements', page: 0, nums: [1]}],
      }),
    );
    expect(refused.message).toContain('operation 3 (deleteElements)');
    expect(refused.message).toContain('operations 1 to 2 were written');
    expect(refused.detail).toMatchObject({step: 3, written: 2});
  });

  it('transforms each stroke, read by its number, then modifies them in one call (#326)', async () => {
    const {fake, calls} = host(OTHER, {getElement: async (...args) => ok({type: 0, num: args[2]})});
    const matrix = [0, 1, -1, 0, 2000, 0];
    const answer = await editAction(fake)({path: NOTE, ops: [{op: 'transformElements', page: 1, nums: [2, 7], matrix}]});
    expect(calls).toEqual([
      `transform ${JSON.stringify([{type: 0, num: 2}, 1, matrix])}`,
      `transform ${JSON.stringify([{type: 0, num: 7}, 1, matrix])}`,
      `modifyByPath ${JSON.stringify([NOTE, 1, [{type: 0, transformed: true}, {type: 0, transformed: true}]])}`,
    ]);
    expect(answer).toMatchObject({results: [{ok: true, op: 'transformElements', transformed: 2}]});
  });

  it('refuses to transform a picture or a text box, which is sent a rect, and modifies nothing (#326)', async () => {
    const {fake, calls} = host(OTHER, {getElement: async () => ok({type: 200})});
    const refused = await refusal(editAction(fake)({path: NOTE, ops: [{op: 'transformElements', page: 0, nums: [3], matrix: [-1, 0, 0, 1, 500, 0]}]}));
    expect(refused.detail).toMatchObject({refusal: 'bad-request', step: 1});
    expect(calls).toEqual([]);
  });

  it('sets the pen colour and thickness of strokes and shapes in place, in one modify (#510)', async () => {
    const types: Record<number, number> = {2: 0, 5: 700};
    const {fake, calls} = host(OTHER, {getElement: async (...args) => ok({type: types[args[2] as number], num: args[2]})});
    const answer = await editAction(fake)({path: NOTE, ops: [{op: 'restyleElements', page: 1, nums: [2, 5], penColor: 0x9d, thickness: 800}]});
    expect(calls).toEqual([
      `restroke ${JSON.stringify([{type: 0, num: 2}, 1, {penColor: 0x9d, thickness: 800}])}`,
      `restroke ${JSON.stringify([{type: 700, num: 5}, 1, {penColor: 0x9d, thickness: 800}])}`,
      `modifyByPath ${JSON.stringify([NOTE, 1, [{type: 0, num: 2, penColor: 0x9d, thickness: 800}, {type: 700, num: 5, penColor: 0x9d, thickness: 800}]])}`,
    ]);
    expect(answer).toMatchObject({results: [{ok: true, op: 'restyleElements', restyled: 2}]});
  });

  it('refuses to restyle a text box or a picture, before any write (#510)', async () => {
    for (const type of [500, 200]) {
      const {fake, calls} = host(OTHER, {getElement: async () => ok({type})});
      const refused = await refusal(editAction(fake)({path: NOTE, ops: [{op: 'restyleElements', page: 0, nums: [3], thickness: 400}]}));
      expect(refused.detail).toMatchObject({refusal: 'bad-request', step: 1});
      expect(calls).toEqual([]);
    }
  });

  it.each([
    ['no pen change', {}],
    ['a colour that is no pen tone', {penColor: 0x80}],
    ['a thickness under the least', {thickness: 50}],
    ['a thickness that is not whole', {thickness: 400.5}],
  ])('refuses a restyle with %s (#510)', async (_name, pen) => {
    const {fake} = host();
    const refused = await refusal(editAction(fake)({path: NOTE, ops: [{op: 'restyleElements', page: 0, nums: [1], ...pen}]}));
    expect(refused.detail).toMatchObject({refusal: 'bad-request'});
  });

  it('transforms on the open note after a save, through the open-note modify (#326)', async () => {
    const {fake, calls} = host(NOTE, {getElement: async () => ok({type: 0})});
    await editAction(fake)({path: NOTE, ops: [{op: 'transformElements', page: 0, nums: [1], matrix: [1, 0, 0, -1, 0, 800]}]});
    expect(calls.map(call => call.split(' ')[0])).toEqual(['save', 'transform', 'modifyOpen', 'save']);
  });

  it('refuses a modify file outside the helper folder (#312)', async () => {
    const {fake} = host();
    const refused = await refusal(editAction(fake)({path: NOTE, ops: [{op: 'modifyElements', page: 0, num: 5, rect: RECT, file: '/sdcard/x.png'}]}));
    expect(refused.detail).toMatchObject({refusal: 'bad-request'});
  });

  it('deletes, inserts a page and removes a page, in the order sent', async () => {
    const {fake, calls} = host();
    await editAction(fake)({
      path: NOTE,
      ops: [
        {op: 'deleteElements', page: 2, nums: [1, 5]},
        {op: 'insertPage', page: 3, template: 'style_white'},
        {op: 'removePage', page: 0},
      ],
    });
    expect(calls).toEqual([
      `deleteByPath ${JSON.stringify([NOTE, 2, [1, 5]])}`,
      `insertPage ${JSON.stringify([NOTE, 3, 'style_white'])}`,
      `removePage ${JSON.stringify([NOTE, 0])}`,
    ]);
  });

  it('adds and removes a keyword by the note path, in the order sent (#346)', async () => {
    const {fake, calls} = host();
    const answer = await editAction(fake)({
      path: NOTE,
      ops: [
        {op: 'insertKeyword', page: 1, text: 'plan'},
        {op: 'deleteKeyword', page: 2, index: 0},
      ],
    });
    expect(calls).toEqual([`insertKeyword ${JSON.stringify([NOTE, 1, 'plan'])}`, `deleteKeyword ${JSON.stringify([NOTE, 2, 0])}`]);
    expect(answer).toMatchObject({results: [{ok: true, op: 'insertKeyword', page: 1}, {ok: true, op: 'deleteKeyword', page: 2, index: 0}]});
  });

  it(`takes a keyword of exactly ${LIMITS.keyword} characters (#346)`, async () => {
    const {fake, calls} = host();
    await editAction(fake)({path: NOTE, ops: [{op: 'insertKeyword', page: 0, text: 'k'.repeat(LIMITS.keyword)}]});
    expect(calls).toHaveLength(1);
  });

  it('openNote alone reads only, and answers the open note', async () => {
    const {fake, calls} = host();
    expect(await editAction(fake)({path: NOTE, ops: [{op: 'openNote'}]})).toMatchObject({openNote: OTHER});
    expect(calls).toEqual([]);
  });
});

describe('operations on the open note use the open-note calls', () => {
  it('element calls go through the page calls, then one save puts them in the file (#880)', async () => {
    const {fake, calls} = host(NOTE);
    await editAction(fake)({
      path: NOTE,
      ops: [
        {op: 'insertElements', page: 0, elements: [text]},
        {op: 'deleteElements', page: 0, nums: [2]},
      ],
    });
    expect(calls).toEqual(['build text', `insertOpen ${JSON.stringify([0, [{built: 'text'}]])}`, `deleteOpen ${JSON.stringify([0, [2]])}`, 'save []']);
  });

  it('a save that fails after the edit is refused save-failed, and names what was written (#880)', async () => {
    const {fake} = host(NOTE, {saveOpenNote: async () => ok(false)});
    const refused = await refusal(editAction(fake)({path: NOTE, ops: [{op: 'insertElements', page: 0, elements: [text]}]}));
    expect(refused.detail).toMatchObject({refusal: 'save-failed', step: 1, written: 1});
    expect(refused.message).toContain('operation 1 was written');
  });

  it('saves nothing after an edit to a note that is not open (#880)', async () => {
    const {fake, calls} = host(OTHER);
    await editAction(fake)({path: NOTE, ops: [{op: 'insertElements', page: 0, elements: [text]}]});
    expect(calls).not.toContain('save []');
  });

  it('saves first for a modify or a page change, then runs it', async () => {
    const {fake, calls} = host(NOTE);
    await editAction(fake)({path: NOTE, ops: [{op: 'modifyElements', page: 1, num: 2, rect: RECT}, {op: 'removePage', page: 2}]});
    expect(calls[0]).toBe('save []');
    expect(calls.slice(1).map(call => call.split(' ')[0])).toEqual(['getElement', 'getElement', 'place', 'modifyOpen', 'removePage', 'save']);
  });

  it('saves first for a keyword, which goes by path on the open note too (#346)', async () => {
    const {fake, calls} = host(NOTE);
    await editAction(fake)({path: NOTE, ops: [{op: 'insertKeyword', page: 0, text: 'idea'}, {op: 'deleteKeyword', page: 0, index: 1}]});
    expect(calls).toEqual(['save []', `insertKeyword ${JSON.stringify([NOTE, 0, 'idea'])}`, `deleteKeyword ${JSON.stringify([NOTE, 0, 1])}`]);
  });

  it('a failed save is refused save-failed, and nothing runs', async () => {
    const {fake, calls} = host(NOTE, {saveOpenNote: async () => ok(false)});
    const refused = await refusal(editAction(fake)({path: NOTE, ops: [{op: 'insertPage', page: 1, template: 'style_white'}]}));
    expect(refused.detail).toMatchObject({refusal: 'save-failed', openNote: NOTE, step: 1, results: []});
    expect(calls).toEqual([]);
  });
});

describe('a Heading is made from a lasso on the page on screen (#345)', () => {
  it('saves, lassoes the union of the named elements with a margin, then sets the level\'s style', async () => {
    const rects = [RECT, {left: 50, top: 250, right: 200, bottom: 450}];
    const {fake, calls} = host(NOTE, {bounds: async () => ok(rects.shift() ?? RECT)});
    const answer = await editAction(fake)({path: NOTE, ops: [{op: 'setHeading', page: 1, nums: [2, 3], level: 2}]});
    // Wider than the points, as a lasso of one stroke's point rect was refused on the tablet (row 156).
    const m = HEADING_LASSO_MARGIN;
    const union = {left: 50 - m, top: 200 - m, right: 300 + m, bottom: 450 + m};
    expect(calls).toEqual([
      'save []',
      `getElement ${JSON.stringify([NOTE, 1, 2])}`,
      `getElement ${JSON.stringify([NOTE, 1, 3])}`,
      `lasso ${JSON.stringify([union])}`,
      `setTitle ${JSON.stringify([headingStyle(2)])}`,
      'save []',
    ]);
    expect(answer).toMatchObject({results: [{ok: true, op: 'setHeading', page: 1, nums: [2, 3], level: 2, rect: union, numsMoved: true}]});
  });

  it('maps each level as the tablet\'s Heading buttons do, and level 0 removes the Heading', async () => {
    for (const level of HEADING_LEVELS) {
      const {fake, calls} = host(NOTE);
      await editAction(fake)({path: NOTE, ops: [{op: 'setHeading', page: 1, nums: [2], level}]});
      expect(calls.slice(-2)).toEqual([`setTitle ${JSON.stringify([headingStyle(level)])}`, 'save []']);
    }
    const {fake, calls} = host(NOTE);
    await editAction(fake)({path: NOTE, ops: [{op: 'setHeading', page: 1, nums: [2], level: NO_HEADING}]});
    expect(calls.slice(-2)).toEqual([`setTitle ${JSON.stringify([TITLE_STYLE.none])}`, 'save []']);
  });

  it.each([
    ['a closed note', OTHER, {}, 'not-open'],
    ['a page not on screen', NOTE, {currentPage: async () => ok(0)}, 'page-not-shown'],
    ['an element with no bounds', NOTE, {bounds: async () => ok(null)}, 'bad-request'],
    ['a lasso the tablet refuses', NOTE, {lasso: async () => ok(false)}, 'tablet-refused'],
    ['a title the tablet refuses', NOTE, {setTitle: async () => fail(905, 'no lasso')}, 'tablet-refused'],
  ] as const)('%s is refused, named', async (_name, open, overrides, name) => {
    const {fake, calls} = host(open, overrides as Partial<EditHost>);
    const refused = await refusal(editAction(fake)({path: NOTE, ops: [{op: 'setHeading', page: 1, nums: [2], level: 1}]}));
    expect(refused.detail).toMatchObject({refusal: name, step: 1, results: []});
    if (name === 'not-open' || name === 'page-not-shown') {
      expect(calls.filter(call => call.startsWith('lasso') || call.startsWith('setTitle'))).toEqual([]);
    }
  });

  it('a page not on screen names that pages count from 0 and element numbers from 1', async () => {
    // Tablet shift 33: `setHeading` takes page from 0 and nums from 1, `inkctl note element` both from 1.
    const {fake} = host(NOTE, {currentPage: async () => ok(0)});
    const refused = await refusal(editAction(fake)({path: NOTE, ops: [{op: 'setHeading', page: 1, nums: [2], level: 1}]}));
    expect(refused.message).toContain('pages count from 0, nums from 1');
  });

  it('numbers on the page after a Heading in the same request are refused before any write (#606)', async () => {
    // Tablet row 164: the title block took a number, so a picture that was element 7 became element 8.
    const {fake, calls} = host(NOTE);
    const refused = await refusal(editAction(fake)({path: NOTE, ops: [
      {op: 'setHeading', page: 1, nums: [2], level: 1},
      {op: 'setHeading', page: 1, nums: [7], level: 2},
    ]}));
    expect(refused.detail).toMatchObject({refusal: 'bad-request'});
    expect(refused.message).toContain('the Heading of operation 1 moved the element numbers of page 1');
    expect(calls).toEqual([]);
  });

  it('numbers named before the Heading in the same request still run (#606)', async () => {
    const {fake} = host(NOTE);
    const answer = await editAction(fake)({path: NOTE, ops: [
      {op: 'readElement', page: 1, num: 3},
      {op: 'setHeading', page: 1, nums: [2], level: 1},
    ]});
    expect(answer).toMatchObject({results: [{ok: true, op: 'readElement'}, {ok: true, op: 'setHeading'}]});
  });

  it('a picture among the elements is refused before any lasso, named', async () => {
    // Tablet row 156: the tablet refused a lasso that held the picture, «not a stroke, geometry, or plain text».
    const {fake, calls} = host(NOTE, {getElement: async () => ok({type: 200})});
    const refused = await refusal(editAction(fake)({path: NOTE, ops: [{op: 'setHeading', page: 1, nums: [7], level: 2}]}));
    expect(refused.detail).toMatchObject({refusal: 'bad-request'});
    expect(refused.message).toContain('element 7 is a picture');
    expect(calls.filter(call => call.startsWith('lasso') || call.startsWith('setTitle'))).toEqual([]);
  });

  it('a lasso near the page edge stays on the page', async () => {
    const {fake, calls} = host(NOTE, {bounds: async () => ok({left: 5, top: 10, right: 1910, bottom: 2550})});
    await editAction(fake)({path: NOTE, ops: [{op: 'setHeading', page: 1, nums: [2], level: 1}]});
    expect(calls).toContain(`lasso ${JSON.stringify([{left: 0, top: 0, right: 1920, bottom: 2560}])}`);
  });

  it.each([
    ['a level above 4', {level: 5}],
    ['a level that is not a number', {level: 'h1'}],
    ['no element', {nums: []}],
  ])('%s is a bad request', async (_name, change) => {
    const {fake} = host(NOTE);
    const refused = await refusal(editAction(fake)({path: NOTE, ops: [{op: 'setHeading', page: 1, nums: [2], level: 1, ...change}]}));
    expect(refused.detail).toMatchObject({refusal: 'bad-request'});
  });
});

describe('a text element with `heading` is also a Heading, in the same operation (#404)', () => {
  const heading = (level: unknown) => ({op: 'insertElements', page: 1, elements: [{...text, heading: level}, {...text, text: 'Body', rect: {left: 100, top: 500, right: 300, bottom: 600}}]});

  it('inserts the boxes, then lassoes the heading box by its rect and titles it with the level\'s style', async () => {
    const {fake, calls} = host(NOTE);
    const answer = await editAction(fake)({path: NOTE, ops: [heading(2)]});
    const m = HEADING_LASSO_MARGIN;
    const lassoed = {left: RECT.left - m, top: RECT.top - m, right: RECT.right + m, bottom: RECT.bottom + m};
    expect(calls.filter(call => !call.startsWith('build'))).toEqual([
      expect.stringMatching(/^insertOpen /),
      `lasso ${JSON.stringify([lassoed])}`,
      `setTitle ${JSON.stringify([headingStyle(2)])}`,
      'save []',
    ]);
    expect(answer).toMatchObject({results: [{ok: true, op: 'insertElements', inserted: 2, headings: 1, numsMoved: true}]});
  });

  it('keeps the heading lasso within half the gap to the next box at small font sizes (#704)', async () => {
    for (const fontSize of [8, 12, 24]) {
      // Ink Pages stacks the boxes `min(fontSize)` apart.
      const body = {left: 100, top: RECT.bottom + fontSize, right: 300, bottom: RECT.bottom + fontSize + 100};
      const above = {left: 100, top: RECT.top - fontSize - 100, right: 300, bottom: RECT.top - fontSize};
      const {fake, calls} = host(NOTE);
      await editAction(fake)({path: NOTE, ops: [{op: 'insertElements', page: 1, elements: [
        {...text, text: 'Intro', rect: above, fontSize},
        {...text, rect: RECT, fontSize, heading: 1},
        {...text, text: 'Body', rect: body, fontSize},
      ]}]});
      const m = Math.min(HEADING_LASSO_MARGIN, Math.floor(fontSize / 2));
      const lassoed = {left: RECT.left - m, top: RECT.top - m, right: RECT.right + m, bottom: RECT.bottom + m};
      expect(calls.filter(call => call.startsWith('lasso'))).toEqual([`lasso ${JSON.stringify([lassoed])}`]);
      expect(lassoed.bottom - RECT.bottom).toBeLessThanOrEqual((body.top - RECT.bottom) / 2);
      expect(RECT.top - lassoed.top).toBeLessThanOrEqual((RECT.top - above.bottom) / 2);
    }
  });

  it('bounds the heading margin by strokes, pictures and shapes of the same insert too (#704)', () => {
    const stroke = [{left: 150, top: 410, right: 250, bottom: 420}];
    expect(headingMargin(RECT, stroke)).toBe(5);
    expect(headingMargin(RECT, [])).toBe(HEADING_LASSO_MARGIN);
    expect(headingMargin(RECT, [{left: 400, top: 0, right: 500, bottom: 100}])).toBe(HEADING_LASSO_MARGIN);
  });

  it('a text element without `heading` inserts as before, with no lasso', async () => {
    const {fake, calls} = host(NOTE);
    const answer = await editAction(fake)({path: NOTE, ops: [{op: 'insertElements', page: 1, elements: [text]}]});
    expect(calls.filter(call => call.startsWith('lasso') || call.startsWith('setTitle'))).toEqual([]);
    expect((answer as unknown as {results: object[]}).results[0]).not.toHaveProperty('headings');
  });

  it.each([
    ['a closed note', OTHER, {}, 'not-open'],
    ['a page not on screen', NOTE, {currentPage: async () => ok(0)}, 'page-not-shown'],
  ] as const)('on %s it is refused before any box is written', async (_name, open, overrides, name) => {
    const {fake, calls} = host(open, overrides as Partial<EditHost>);
    const refused = await refusal(editAction(fake)({path: NOTE, ops: [heading(1)]}));
    expect(refused.detail).toMatchObject({refusal: name, step: 1, results: []});
    expect(calls.filter(call => call.startsWith('insert') || call.startsWith('build'))).toEqual([]);
  });

  it.each([
    ['a level above 4', 5],
    ['level 0', 0],
    ['a level that is not a number', 'h1'],
  ])('%s is a bad request', async (_name, level) => {
    const {fake, calls} = host(NOTE);
    const refused = await refusal(editAction(fake)({path: NOTE, ops: [heading(level)]}));
    expect(refused.detail).toMatchObject({refusal: 'bad-request'});
    expect(calls).toEqual([]);
  });

  it('`heading` on a picture is a bad request', async () => {
    const {fake} = host(NOTE);
    const picture = {kind: 'picture', file: `${EDITOR_FOLDER}a.png`, rect: RECT, heading: 1};
    const refused = await refusal(editAction(fake)({path: NOTE, ops: [{op: 'insertElements', page: 1, elements: [picture]}]}));
    expect(refused.message).toContain('heading goes only on a text element');
  });

  it('numbers on the page after it in the same request are refused, as after setHeading (#606)', async () => {
    const {fake, calls} = host(NOTE);
    const refused = await refusal(editAction(fake)({path: NOTE, ops: [heading(1), {op: 'deleteElements', page: 1, nums: [3]}]}));
    expect(refused.message).toContain('the Heading of operation 1 moved the element numbers of page 1');
    expect(calls).toEqual([]);
  });
});

describe('each refusal is named, with the open note', () => {
  it.each([
    ['a path outside Note/', {path: '/storage/emulated/0/Document/a.note', ops: [{op: 'openNote'}]}, 'not-a-note'],
    ['a path with ..', {path: `${NOTES_FOLDER}../a.note`, ops: [{op: 'openNote'}]}, 'not-a-note'],
    ['no operation', {path: NOTE, ops: []}, 'bad-request'],
    ['too many operations', {path: NOTE, ops: Array.from({length: LIMITS.operations + 1}, () => ({op: 'openNote'}))}, 'bad-request'],
    ['an unknown op', {path: NOTE, ops: [{op: 'format'}]}, 'bad-request'],
    ['a colour that is not a pen tone', {path: NOTE, ops: [{op: 'insertElements', page: 0, elements: [{kind: 'stroke', points: [[1, 1], [2, 2]], penColor: 0xff0000, thickness: 400}]}]}, 'bad-request'],
    ['a matrix of five numbers', {path: NOTE, ops: [{op: 'transformElements', page: 0, nums: [1], matrix: [1, 0, 0, 1, 0]}]}, 'bad-request'],
    ['a matrix that flattens the stroke', {path: NOTE, ops: [{op: 'transformElements', page: 0, nums: [1], matrix: [1, 2, 2, 4, 0, 0]}]}, 'bad-request'],
    ['a matrix with no number', {path: NOTE, ops: [{op: 'transformElements', page: 0, nums: [1], matrix: [1, 0, 0, 1, 0, null]}]}, 'bad-request'],
    ['a transform of no element', {path: NOTE, ops: [{op: 'transformElements', page: 0, nums: [], matrix: [1, 0, 0, 1, 0, 0]}]}, 'bad-request'],
    ['a text with no font size', {path: NOTE, ops: [{op: 'modifyElements', page: 0, num: 1, rect: RECT, text: 'x'}]}, 'bad-request'],
    ['a blank text', {path: NOTE, ops: [{op: 'modifyElements', page: 0, num: 1, rect: RECT, text: '  ', fontSize: 40}]}, 'bad-request'],
    ['a text and a file', {path: NOTE, ops: [{op: 'modifyElements', page: 0, num: 1, rect: RECT, text: 'x', fontSize: 40, file: `${EDITOR_FOLDER}p.png`}]}, 'bad-request'],
    ['a rect off the page', {path: NOTE, ops: [{op: 'modifyElements', page: 0, num: 1, rect: {left: 0, top: 0, right: 5000, bottom: 10}}]}, 'bad-request'],
    ['a template path outside MyStyle', {path: NOTE, ops: [{op: 'insertPage', page: 0, template: '/storage/emulated/0/Document/grid.png'}]}, 'bad-request'],
    ['a template path that climbs out of MyStyle', {path: NOTE, ops: [{op: 'insertPage', page: 0, template: `${CUSTOM_TEMPLATE_FOLDER}/../Note/grid.png`}]}, 'bad-request'],
    ['a template in a folder of MyStyle', {path: NOTE, ops: [{op: 'insertPage', page: 0, template: `${CUSTOM_TEMPLATE_FOLDER}/fonts/grid.png`}]}, 'bad-request'],
    ['an empty keyword', {path: NOTE, ops: [{op: 'insertKeyword', page: 0, text: ''}]}, 'bad-request'],
    ['a blank keyword', {path: NOTE, ops: [{op: 'insertKeyword', page: 0, text: '   '}]}, 'bad-request'],
    ['a keyword one character too long', {path: NOTE, ops: [{op: 'insertKeyword', page: 0, text: 'k'.repeat(LIMITS.keyword + 1)}]}, 'bad-request'],
    ['a keyword with a line break', {path: NOTE, ops: [{op: 'insertKeyword', page: 0, text: 'two\nlines'}]}, 'bad-request'],
    ['a keyword that is not a text', {path: NOTE, ops: [{op: 'insertKeyword', page: 0, text: 7}]}, 'bad-request'],
    ['a keyword index below 0', {path: NOTE, ops: [{op: 'deleteKeyword', page: 0, index: -1}]}, 'bad-request'],
    ['a keyword index that is not whole', {path: NOTE, ops: [{op: 'deleteKeyword', page: 0, index: 0.5}]}, 'bad-request'],
    ['a bold that is not true or false (#404)', {path: NOTE, ops: [{op: 'insertElements', page: 0, elements: [{...text, bold: 1}]}]}, 'bad-request'],
    ['a style object in place of the text fields (#404)', {path: NOTE, ops: [{op: 'insertElements', page: 0, elements: [{...text, style: {bold: true}}]}]}, 'bad-request'],
    ['a style object on a text modify (#404)', {path: NOTE, ops: [{op: 'modifyElements', page: 0, num: 1, rect: RECT, text: 'x', fontSize: 40, style: {italic: true}}]}, 'bad-request'],
    ['an align the text box lacks (#404)', {path: NOTE, ops: [{op: 'insertElements', page: 0, elements: [{...text, align: 'justify'}]}]}, 'bad-request'],
    ['a font outside the helper folder (#404)', {path: NOTE, ops: [{op: 'insertElements', page: 0, elements: [{...text, font: '/system/fonts/Roboto.ttf'}]}]}, 'bad-request'],
    ['a font that is no .ttf or .otf (#404)', {path: NOTE, ops: [{op: 'insertElements', page: 0, elements: [{...text, font: `${EDITOR_FOLDER}f.png`}]}]}, 'bad-request'],
    ['a picture outside the helper folder', {path: NOTE, ops: [{op: 'insertElements', page: 0, elements: [{kind: 'picture', file: '/sdcard/x.png', rect: RECT}]}]}, 'bad-request'],
  ])('%s is refused before any call', async (_name, args, name) => {
    const {fake, calls} = host();
    const refused = await refusal(editAction(fake)(args as Record<string, unknown>));
    expect(refused.code).toBe(2);
    expect(refused.message.startsWith(`${name}: `)).toBe(true);
    expect(refused.detail).toEqual({refusal: name, openNote: OTHER, written: 0, partial: false});
    expect(calls).toEqual([]);
  });

  it('a picture in the helper folder is taken', async () => {
    const {fake, calls} = host();
    await editAction(fake)({path: NOTE, ops: [{op: 'insertElements', page: 0, elements: [{kind: 'picture', file: `${EDITOR_FOLDER}p1.png`, rect: RECT}]}]});
    expect(calls[0]).toBe('build picture');
  });

  it('a custom template is taken as the full path of its PNG in MyStyle (#451)', async () => {
    const {fake, calls} = host();
    await editAction(fake)({path: NOTE, ops: [{op: 'insertPage', page: 1, template: `${CUSTOM_TEMPLATE_FOLDER}/Week plan.png`}]});
    expect(calls).toEqual([`insertPage ${JSON.stringify([NOTE, 1, `${CUSTOM_TEMPLATE_FOLDER}/Week plan.png`])}`]);
  });

  it('a page past the note is page-out-of-range; inserting at the end is allowed', async () => {
    const {fake} = host();
    const refused = await refusal(editAction(fake)({path: NOTE, ops: [{op: 'removePage', page: 3}]}));
    expect(refused.detail).toMatchObject({refusal: 'page-out-of-range', step: 1});
    await editAction(fake)({path: NOTE, ops: [{op: 'insertPage', page: 3, template: 'style_white'}]});
  });

  it('an element the page does not hold is no-element', async () => {
    const {fake} = host(OTHER, {getElement: async () => fail(-1, 'page 0 has no element 9')});
    const refused = await refusal(editAction(fake)({path: NOTE, ops: [{op: 'modifyElements', page: 0, num: 9, rect: RECT}]}));
    expect(refused.detail).toMatchObject({refusal: 'no-element'});
  });

  it('an SDK error stops the batch as tablet-refused with code 1; the steps before it stay in the answer', async () => {
    const {fake, calls} = host(OTHER, {insertPage: async () => fail(802, 'bad template')});
    const refused = await refusal(
      editAction(fake, () => 0)({
        path: NOTE,
        ops: [{op: 'deleteElements', page: 0, nums: [1]}, {op: 'insertPage', page: 1, template: 'style_white'}, {op: 'removePage', page: 0}],
      }),
    );
    expect(refused.code).toBe(1);
    expect(refused.message).toBe('tablet-refused: operation 2 (insertPage): insertNotePage: bad template; operation 1 was written');
    expect(refused.detail).toMatchObject({refusal: 'tablet-refused', step: 2, sdkCode: 802, results: [{ok: true, op: 'deleteElements'}]});
    expect(calls.some(call => call.startsWith('removePage'))).toBe(false);
  });

  it('a keyword the tablet refuses is tablet-refused, with its SDK code (#346)', async () => {
    const {fake} = host(OTHER, {deleteKeyword: async () => fail(904, 'no keyword 5')});
    const refused = await refusal(editAction(fake)({path: NOTE, ops: [{op: 'deleteKeyword', page: 0, index: 5}]}));
    expect(refused.message).toBe('tablet-refused: operation 1 (deleteKeyword): deleteKeyWord of keyword 5: no keyword 5');
    expect(refused.detail).toMatchObject({refusal: 'tablet-refused', sdkCode: 904});
  });

  it('a keyword index past the page\'s last is no-element, and nothing is deleted (#346)', async () => {
    const {fake, calls} = host(OTHER, {keywords: async () => ok(['plan'])});
    const refused = await refusal(editAction(fake)({path: NOTE, ops: [{op: 'deleteKeyword', page: 0, index: 1}]}));
    expect(refused.message).toBe('no-element: operation 1 (deleteKeyword): page 0 holds 1 keywords: no keyword 1');
    expect(calls.some(call => call.startsWith('deleteKeyword'))).toBe(false);
  });

  it('a delete the tablet answers as a success but leaves the keyword is tablet-refused (#346)', async () => {
    const {fake} = host(OTHER, {keywords: async () => ok(['plan', 'idea'])});
    const refused = await refusal(editAction(fake)({path: NOTE, ops: [{op: 'deleteKeyword', page: 0, index: 0}]}));
    expect(refused.message).toBe('tablet-refused: operation 1 (deleteKeyword): deleteKeyWord of keyword 0 answered success, but page 0 still holds 2 keywords');
  });

  it('a keyword on a page past the note is page-out-of-range (#346)', async () => {
    const {fake, calls} = host();
    const refused = await refusal(editAction(fake)({path: NOTE, ops: [{op: 'insertKeyword', page: 3, text: 'plan'}]}));
    expect(refused.detail).toMatchObject({refusal: 'page-out-of-range'});
    expect(calls).toEqual([]);
  });

  it('with no note open, openNote is null', async () => {
    const {fake} = host(null);
    expect(await editAction(fake)({path: NOTE, ops: [{op: 'openNote'}]})).toMatchObject({openNote: null, open: false});
  });

  it('the pen down past the wait is pen-down, and nothing runs', async () => {
    const {fake, calls} = host(OTHER, {penIdle: async () => false});
    const refused = await refusal(editAction(fake)({path: NOTE, ops: [{op: 'deleteElements', page: 0, nums: [1]}]}));
    expect(refused.detail).toEqual({refusal: 'pen-down', openNote: OTHER, written: 0, partial: false});
    expect(calls).toEqual([]);
  });
});

describe('an edit sent with no note open names that cause (#878)', () => {
  const remove = {op: 'deleteElements', page: 0, nums: [1]};
  const NOT_OPEN = fail(118, 'The handwriting app is not open');
  const never = () => new Promise<never>(() => {});
  const wrote = (calls: string[]) => calls.some(call => /^(insert|modify|delete|remove|save|setTitle)/.test(call));

  it.each<[string, string | null, Partial<EditHost>]>([
    ['a file call answers 118', null, {pageCount: async () => NOT_OPEN}],
    ['a file call answers 118 while the note NOTE closed is still named', NOTE, {pageCount: async () => NOT_OPEN}],
    ['a file call never answers', null, {pageCount: never, wait: async () => undefined}],
    ['no call answers at all', null, {openNote: never, pageCount: never, wait: async () => undefined}],
  ])('%s: no-note-open, with nothing written', async (_, open, overrides) => {
    const {fake, calls} = host(open, overrides);
    const refused = await refusal(editAction(fake)({path: NOTE, ops: [remove]}));
    expect(refused.detail).toEqual({refusal: 'no-note-open', openNote: null, written: 0, partial: false});
    expect(refused.message).toContain('no note is open on the tablet');
    expect(wrote(calls)).toBe(false);
  });

  it('a note closed between the first read and the write is no-note-open too', async () => {
    const {fake} = host(OTHER, {deleteByPath: async () => NOT_OPEN});
    const refused = await refusal(editAction(fake)({path: NOTE, ops: [remove]}));
    expect(refused.detail).toMatchObject({refusal: 'no-note-open', written: 0, partial: false});
  });

  it('a note closed after an operation was written stays tablet-refused, since the note changed', async () => {
    let deletes = 0;
    const {fake} = host(OTHER, {deleteByPath: async () => (deletes++ === 0 ? ok(true) : NOT_OPEN)});
    const refused = await refusal(editAction(fake)({path: NOTE, ops: [remove, remove]}));
    expect(refused.detail).toMatchObject({refusal: 'tablet-refused', written: 1});
  });

  it('is not the name of another open note, whose edit still goes by path, nor of a refusal by the tablet', async () => {
    const other = host(OTHER);
    expect(await editAction(other.fake)({path: NOTE, ops: [remove]})).toMatchObject({open: false, openNote: OTHER, written: 1});
    const failed = host(OTHER, {pageCount: async () => fail(802, 'no such page')});
    expect((await refusal(editAction(failed.fake)({path: NOTE, ops: [remove]}))).detail).toMatchObject({refusal: 'tablet-refused', sdkCode: 802});
  });

  it('the same edit id sent again once a note is open runs, once', async () => {
    let kept: string | null = null;
    const ledger = new EditLedger({
      read: async () => ok(kept),
      write: async next => {
        kept = next;
        return ok(true);
      },
    });
    let closed = true;
    const {fake, calls} = host(OTHER, {pageCount: async () => (closed ? NOT_OPEN : ok(3))});
    const run = editAction(fake, () => 0, ledger);
    const request = {path: NOTE, ops: [remove], edit: 'a'.repeat(32)};
    expect((await refusal(run(request))).detail).toMatchObject({refusal: 'no-note-open', edit: request.edit});
    closed = false;
    await run(request);
    await run(request);
    expect(calls.filter(call => call.startsWith('deleteByPath'))).toHaveLength(1);
  });
});

describe("shapes go as the tablet's own geometry element (#463)", () => {
  const line = {kind: 'geometry', shape: 'straightLine', points: [[10, 20], [300, 20]], penColor: 0, penWidth: 400};
  const square = [[100, 100], [300, 100], [300, 200], [100, 200], [100, 100]];
  const rectangle = {kind: 'geometry', shape: 'GEO_polygon', points: square, penColor: 0, penWidth: 400};
  const ellipse = {kind: 'geometry', shape: 'GEO_ellipse', center: [600, 800], major: 200, minor: 120, angle: 0, penColor: 0x9d, penWidth: 200};

  it('builds a line, a rectangle and an ellipse, then inserts them in one call', async () => {
    const built: unknown[] = [];
    const {fake, calls} = host(OTHER, {
      build: async spec => {
        built.push(spec);
        return ok({built: spec.kind});
      },
    });
    await editAction(fake, () => 0)({path: NOTE, ops: [{op: 'insertElements', page: 0, elements: [line, rectangle, ellipse]}]});
    expect(built).toEqual([
      {kind: 'geometry', shape: 'straightLine', points: [{x: 10, y: 20}, {x: 300, y: 20}], ellipse: null, penColor: 0, penWidth: 400},
      {kind: 'geometry', shape: 'GEO_polygon', points: square.map(([x, y]) => ({x, y})), ellipse: null, penColor: 0, penWidth: 400},
      {kind: 'geometry', shape: 'GEO_ellipse', points: [], ellipse: {center: {x: 600, y: 800}, major: 200, minor: 120, angle: 0}, penColor: 0x9d, penWidth: 200},
    ]);
    expect(calls).toEqual([`insertByPath ${JSON.stringify([NOTE, 0, [{built: 'geometry'}, {built: 'geometry'}, {built: 'geometry'}]])}`]);
  });

  it.each([
    ['a line of 3 points', {...line, points: [[1, 1], [2, 2], [3, 3]]}],
    ['an open polygon', {...rectangle, points: square.slice(0, 4)}],
    ['a polygon of 65 points', {...rectangle, points: [...Array.from({length: 64}, (_, i) => [10 + i, 10]), [10, 10]]}],
    ['a point off the page', {...line, points: [[10, 20], [2000, 20]]}],
    ['an ellipse past the page edge', {...ellipse, center: [100, 800]}],
    ['a circle with two radii', {...ellipse, shape: 'GEO_circle'}],
    ['a turned ellipse', {...ellipse, angle: 30}],
    ['an ellipse given points', {...ellipse, points: [[1, 1]]}],
    ['a colour outside the pen tones', {...line, penColor: 0x80}],
    ['a pen width outside the range', {...line, penWidth: 50}],
    ['a kind the tablet has but the helper does not send', {...line, shape: 'fiveStarsSignal'}],
  ])('%s is refused before any call', async (_name, element) => {
    const {fake, calls} = host();
    const refused = await refusal(editAction(fake)({path: NOTE, ops: [{op: 'insertElements', page: 0, elements: [element]}]}));
    expect(refused.detail).toEqual({refusal: 'bad-request', openNote: OTHER, written: 0, partial: false});
    expect(calls).toEqual([]);
  });
});

describe('the pen pause', () => {
  function clock() {
    let time = 10_000;
    return {
      now: () => time,
      sleep: jest.fn(async (ms: number) => {
        time += ms;
      }),
      advance: (ms: number) => (time += ms),
    };
  }

  it('waits while the pen is down and applies once it is up and quiet', async () => {
    const time = clock();
    const gate = new PenGate(time);
    gate.motion({action: 0});
    const waiting = gate.idle();
    // The pen lifts during the wait: the gate's own sleep advances the clock.
    time.sleep.mockImplementationOnce(async ms => {
      time.advance(ms);
      gate.motion({action: 1});
    });
    expect(await waiting).toBe(true);
    expect(time.now()).toBeGreaterThanOrEqual(10_000 + PEN_PAUSE.quietMs);
  });

  it('answers false when the pen stays down for PEN_PAUSE.waitMs', async () => {
    const time = clock();
    const gate = new PenGate(time);
    gate.motion({action: 0});
    gate.motion({action: 2});
    expect(await gate.idle()).toBe(false);
    expect(time.now()).toBe(10_000 + PEN_PAUSE.waitMs);
  });

  it('runs at once when the pen has not touched the page', async () => {
    const time = clock();
    expect(await new PenGate(time).idle()).toBe(true);
    expect(time.sleep).not.toHaveBeenCalled();
  });
});

describe('the action templates (#451)', () => {
  const entry = (name: string, folder = false) => ({path: `${CUSTOM_TEMPLATE_FOLDER}/${name}`, folder});

  it('lists the system templates by name and the PNGs straight in MyStyle by path, nothing else', async () => {
    const folders: string[] = [];
    const answer = await templatesAction({
      systemTemplates: async () => ok(['style_white', 'style_8mm_lines']),
      listFolder: async path => {
        folders.push(path);
        return ok([entry('week.png'), entry('Device Link 0.2.0.snplg'), entry('fonts', true), entry('Lookup', true), entry('Grid.PNG'), entry('.hidden.png')]);
      },
    })();
    expect(folders).toEqual([CUSTOM_TEMPLATE_FOLDER]);
    expect(answer).toEqual({
      line: 'DeviceLink: templates: 2 system, 2 custom',
      system: [{name: 'style_white'}, {name: 'style_8mm_lines'}],
      custom: [
        {name: 'Grid', path: `${CUSTOM_TEMPLATE_FOLDER}/Grid.PNG`},
        {name: 'week', path: `${CUSTOM_TEMPLATE_FOLDER}/week.png`},
      ],
    });
  });

  it('an empty MyStyle gives no custom template', async () => {
    const answer = await templatesAction({systemTemplates: async () => ok(['style_white']), listFolder: async () => ok([])})();
    expect(answer).toMatchObject({custom: []});
  });

  it('a failed system list or folder read is a failure, never an empty list', async () => {
    await expect(templatesAction({systemTemplates: async () => fail(-1, 'no list'), listFolder: async () => ok([])})()).rejects.toThrow('getNoteSystemTemplates failed: -1 no list');
    await expect(templatesAction({systemTemplates: async () => ok(['style_white']), listFolder: async () => fail(-1, 'Dir is not exists')})()).rejects.toThrow('Dir is not exists');
  });
});

describe('readElement reads one element back (#404)', () => {
  const box = {
    textContentFull: 'Bold style',
    fontSize: 40,
    fontPath: null,
    textRect: RECT,
    textAlign: 1,
    textBold: 1,
    textItalics: 0,
    textDigestData: 'not answered',
  };

  it('answers a text box\'s style fields as the tablet keeps them, and writes nothing', async () => {
    const {fake, calls} = host(OTHER, {getElement: async () => ok({type: 500, layerNum: 0, numInPage: 3, textBox: box, contoursSrc: [[1, 2]]})});
    const answer = await editAction(fake, () => 0)({path: NOTE, ops: [{op: 'readElement', page: 0, num: 3}]});
    expect(answer).toMatchObject({
      results: [{ok: true, op: 'readElement', page: 0, num: 3, element: {type: 500, layer: 0, num: 3, textBox: {textContentFull: 'Bold style', fontSize: 40, fontPath: null, textRect: RECT, textAlign: 1, textBold: 1, textItalics: 0}}}],
    });
    expect(JSON.stringify(answer)).not.toContain('contoursSrc');
    expect(JSON.stringify(answer)).not.toContain('not answered');
    expect(calls.filter(call => /^(insert|modify|delete|save)/.test(call))).toEqual([]);
  });

  it('saves the open note first, so the read sees its newest ink', async () => {
    const {fake, calls} = host(NOTE);
    await editAction(fake, () => 0)({path: NOTE, ops: [{op: 'readElement', page: 0, num: 1}]});
    expect(calls[0]).toBe('save []');
  });

  it('a missing element is a no-element refusal, and a bad number is refused before any read', async () => {
    const missing = host(OTHER, {getElement: async () => fail(-1, 'page 0 has no element 9')});
    expect((await refusal(editAction(missing.fake)({path: NOTE, ops: [{op: 'readElement', page: 0, num: 9}]}))).message).toMatch(/^no-element: /);
    const bad = host(OTHER);
    expect((await refusal(editAction(bad.fake)({path: NOTE, ops: [{op: 'readElement', page: 0, num: 0}]}))).message).toMatch(/num must be an element number from 1/);
    expect(bad.calls).toEqual([]);
  });
});

describe('an edit with an id runs once (#888)', () => {
  const EDIT = 'ab12'.repeat(8);
  const ops = [{op: 'deleteElements', page: 0, nums: [1]}, {op: 'insertElements', page: 0, elements: [text]}];
  const request = {path: NOTE, ops, edit: EDIT};
  const writesOf = (calls: string[]) => calls.filter(call => /^(insert|modify|delete|remove|setTitle)/.test(call));

  /** The ledger's file in memory, which outlives a ledger as the tablet's file outlives the plugin's process. */
  function ledgerFile() {
    const file = {text: null as string | null, saves: true};
    const ledger = () =>
      new EditLedger({
        read: async () => ok(file.text),
        write: async value => {
          if (!file.saves) {
            return fail(-1, 'no space left');
          }
          file.text = value;
          return ok(true);
        },
      });
    return {file, ledger};
  }

  it('a repeat writes once and gets the same answer, after a restart too', async () => {
    const {file, ledger} = ledgerFile();
    const {fake, calls} = host();
    const first = await editAction(fake, () => 0, ledger())(request);
    expect(first).toMatchObject({edit: EDIT, written: 2, partial: false});
    const wrote = writesOf(calls).length;
    expect(await editAction(fake, () => 0, ledger())(request)).toEqual(first);
    expect(writesOf(calls)).toHaveLength(wrote);
    expect(file.text).not.toContain('Agenda');
    expect(file.text).not.toContain(NOTE);
  });

  it('is on disk as started before the first write to the note', async () => {
    const {file, ledger} = ledgerFile();
    const seen: (string | null)[] = [];
    const {fake} = host(OTHER, {
      deleteByPath: async () => {
        seen.push(file.text);
        return ok(true);
      },
    });
    await editAction(fake, () => 0, ledger())(request);
    expect(seen).toEqual([expect.stringContaining('"state":"started"')]);
  });

  it('a repeat during the run joins it, and cable then Wi-Fi with one id writes once', async () => {
    const shared = ledgerFile().ledger();
    let release = () => {};
    const held = new Promise<void>(resolve => (release = resolve));
    const {fake, calls} = host(OTHER, {
      deleteByPath: async () => {
        calls.push('deleteByPath');
        await held;
        return ok(true);
      },
    });
    const cable = editAction(fake, () => 0, shared);
    const wifi = editAction({...fake, penIdle: async () => true}, () => 0, shared);
    const first = cable(request);
    const second = wifi(request);
    const other = refusal(wifi({...request, ops: [ops[1]]}));
    release();
    expect(await second).toEqual(await first);
    expect((await other).detail).toMatchObject({refusal: 'bad-request', edit: EDIT});
    expect(await wifi(request)).toEqual(await first);
    expect(writesOf(calls)).toHaveLength(2);
  });

  it('a run cut after the first write is edit-unknown when repeated, and never runs again', async () => {
    const {ledger} = ledgerFile();
    const cut = host(OTHER, {insertByPath: () => new Promise(() => {})});
    editAction(cut.fake, () => 0, ledger())(request).catch(() => {});
    await new Promise(resolve => setImmediate(resolve));
    expect(writesOf(cut.calls)).toHaveLength(1);
    const {fake, calls} = host();
    const restarted = ledger();
    const refused = await refusal(editAction(fake, () => 0, restarted)(request));
    expect(refused.detail).toEqual({refusal: 'edit-unknown', openNote: OTHER, path: NOTE, edit: EDIT});
    expect(calls).toEqual([]);
    expect(await editResultAction(restarted)({edit: EDIT})).toMatchObject({state: 'started'});
  });

  it('the same id with other operations or another note is bad-request, and writes nothing', async () => {
    const shared = ledgerFile().ledger();
    const {fake, calls} = host();
    const edit = editAction(fake, () => 0, shared);
    await edit(request);
    const wrote = writesOf(calls).length;
    for (const other of [{...request, ops: [ops[0]]}, {...request, path: OTHER}]) {
      expect((await refusal(edit(other))).detail).toMatchObject({refusal: 'bad-request', written: 0, edit: EDIT});
    }
    expect(writesOf(calls)).toHaveLength(wrote);
  });

  it('a refusal that wrote nothing leaves the id free: the pen down, or a write the tablet refused', async () => {
    const shared = ledgerFile().ledger();
    const down = await refusal(editAction(host(OTHER, {penIdle: async () => false}).fake, () => 0, shared)(request));
    expect(down.detail).toMatchObject({refusal: 'pen-down', written: 0, edit: EDIT});
    const full = await refusal(editAction(host(OTHER, {deleteByPath: async () => fail(801, 'busy')}).fake, () => 0, shared)(request));
    expect(full.detail).toMatchObject({refusal: 'tablet-refused', written: 0, partial: false});
    expect(await editResultAction(shared)({edit: EDIT})).toMatchObject({state: 'none'});
    expect(await editAction(host().fake, () => 0, shared)(request)).toMatchObject({written: 2});
  });

  it('a refusal that wrote something answers a repeat with the same counts', async () => {
    const shared = ledgerFile().ledger();
    const {fake, calls} = host(OTHER, {insertByPath: async () => fail(802, 'bad element')});
    const edit = editAction(fake, () => 0, shared);
    const first = await refusal(edit(request));
    expect(first.detail).toMatchObject({refusal: 'tablet-refused', step: 2, written: 1, partial: false});
    const again = await refusal(edit(request));
    expect(again.detail).toEqual(first.detail);
    expect(again.code).toBe(first.code);
    expect(again.message).toContain('operation 1 was written');
    expect(writesOf(calls)).toHaveLength(1);
    expect(await editResultAction(shared)({edit: EDIT})).toMatchObject({state: 'refused', answer: {refusal: 'tablet-refused', written: 1}});
  });

  it('a picture whose old copy stayed is partial, as the new one is on the page', async () => {
    const shared = ledgerFile().ledger();
    const {fake} = host(OTHER, {getElement: async () => ok({type: 200}), deleteByPath: async () => fail(803, 'busy')});
    const move = {op: 'modifyElements', page: 0, num: 1, rect: RECT, file: `${EDITOR_FOLDER}p.png`};
    const refused = await refusal(editAction(fake, () => 0, shared)({path: NOTE, ops: [move], edit: EDIT}));
    expect(refused.detail).toMatchObject({written: 0, partial: true});
    expect(await editResultAction(shared)({edit: EDIT})).toMatchObject({state: 'refused', answer: {written: 0, partial: true}});
  });

  it('an id that does not reach the disk refuses the edit, and writes nothing', async () => {
    const {file, ledger} = ledgerFile();
    file.saves = false;
    const log = jest.spyOn(console, 'error').mockImplementation(() => {});
    const {fake, calls} = host();
    const refused = await refusal(editAction(fake, () => 0, ledger())(request));
    log.mockRestore();
    expect(refused.detail).toMatchObject({refusal: 'ledger-failed', written: 0, partial: false});
    expect(writesOf(calls)).toEqual([]);
  });

  it('an end that does not reach the disk still answers the truth, and a repeat does not run', async () => {
    const {file, ledger} = ledgerFile();
    const log = jest.spyOn(console, 'error').mockImplementation(() => {});
    const {fake, calls} = host(OTHER, {
      insertByPath: async () => {
        calls.push('insertByPath');
        file.saves = false;
        return ok(true);
      },
    });
    const edit = editAction(fake, () => 0, ledger());
    expect(await edit(request)).toMatchObject({written: 2});
    expect((await refusal(edit(request))).detail).toMatchObject({refusal: 'edit-unknown'});
    log.mockRestore();
    expect(writesOf(calls)).toHaveLength(2);
  });

  it('with no id runs each time, keeps nothing and echoes no id', async () => {
    const {file, ledger} = ledgerFile();
    const {fake, calls} = host();
    const edit = editAction(fake, () => 0, ledger());
    const answer = await edit({path: NOTE, ops});
    await edit({path: NOTE, ops});
    expect(answer).not.toHaveProperty('edit');
    expect(writesOf(calls)).toHaveLength(4);
    expect(file.text).toBeNull();
  });

  it.each(['', 'AB12'.repeat(8), 'ab12'.repeat(7), 7, null])('refuses the id %p, and edit-result does too', async edit => {
    const {fake, calls} = host();
    const shared = ledgerFile().ledger();
    expect((await refusal(editAction(fake, () => 0, shared)({...request, edit}))).detail).toMatchObject({refusal: 'bad-request'});
    expect((await refusal(editResultAction(shared)({edit}))).detail).toEqual({refusal: 'bad-request'});
    expect(calls).toEqual([]);
  });

  it('edit-result answers done with the counts, none for another id, and no-ledger before the first edit', async () => {
    const shared = ledgerFile().ledger();
    const result = editResultAction(shared);
    expect(await result({edit: EDIT})).toMatchObject({state: 'no-ledger', edit: EDIT});
    await editAction(host().fake, () => 0, shared)(request);
    expect(await result({edit: EDIT})).toMatchObject({state: 'done', answer: {open: false, written: 2, partial: false}});
    expect(await result({edit: 'cd34'.repeat(8)})).toEqual({line: 'DeviceLink: edit-result: none', edit: 'cd34'.repeat(8), state: 'none'});
  });
});
