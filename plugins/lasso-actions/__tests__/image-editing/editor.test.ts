/** The editor view's actions (#226): open on the lassoed picture, run each edit, draw, close. */
import {
  fail,
  NO_LASSO_CODE,
  ok,
  PICTURE_TYPE,
  STROKE_TYPE,
} from '@ink-tools/sn-adapter/official';
import type {Rect} from '@ink-tools/ink-core';
import {copy} from '../../src/image-editing/copy';
import {Done} from '../../src/image-editing/edit';
import {
  addMark,
  applyDrawing,
  cancelDrawing,
  cancelEditor,
  closeEditor,
  DRAW_EDITS,
  EDITOR_DEVICE,
  EDITOR_TABS,
  HISTORY_EDITS,
  EditorDeps,
  editorState,
  finishErase,
  leaveImageEditing,
  onEditorState,
  openEditor,
  openTab,
  redoMark,
  resetEditorForTests,
  runDrawn,
  runEditorEdit,
  runEditorStyle,
  stylesDone,
  undoMark,
} from '../../src/image-editing/editor';
import {EDITS, editOf, EditId} from '../../src/image-editing/edits';
import * as edit from '../../src/image-editing/edit';
import {runPress} from '../../src/image-editing/press';

const RECT: Rect = {left: 100, top: 200, right: 300, bottom: 400};
const MOVED: Rect = {left: 100, top: 200, right: 280, bottom: 380};
const picture = (rect: Rect = RECT) => ({type: PICTURE_TYPE, picture: {rect}});
const stroke = {type: STROKE_TYPE, numInPage: 3};

function fakeDeps(
  lassoed: object[] = [picture()],
  done: Done = {kind: 'edited', edit: 'enhance', ms: 5, rect: MOVED},
) {
  let previews = 0;
  const lassoes: Rect[] = [];
  const removed: string[] = [];
  const presses: EditId[] = [];
  const toasts: string[] = [];
  /** Each view erase: its source, destination and marks, in call order (#278). */
  const erased: {src: string; dest: string; marks: edit.Marks}[] = [];
  /** Each preview cut: its file and the picture size it was cut to, in call order (#132). */
  const cuts: {path: string; width: number; height: number}[] = [];
  const deps: EditorDeps = {
    missing: jest.fn(async () => []),
    ask: jest.fn(async () => undefined),
    lassoed: jest.fn(async () => ok(lassoed)),
    recycle: jest.fn(async () => undefined),
    lasso: jest.fn(async rect => {
      lassoes.push(rect);
      return ok(true);
    }),
    where: jest.fn(async () => ({note: '/n.note', page: 0})),
    workDir: async () => ok('/w'),
    preview: jest.fn(async path => {
      previews += 1;
      return ok(path);
    }),
    cut: jest.fn(async (path, rect) => {
      cuts.push({path, width: rect.right - rect.left, height: rect.bottom - rect.top});
      return ok(path);
    }),
    remove: jest.fn(async path => {
      removed.push(path);
    }),
    press: jest.fn(async (pressed, run, message) => {
      presses.push(pressed.id);
      // Each edit's own code has its own tests; only the pen edits' runs are checked here.
      const result = DRAW_EDITS.includes(pressed.id)
        ? await run(pressed.id)
        : done;
      if (result.kind !== 'edited') {
        message(`reason: ${result.kind}`);
      }
      return result;
    }),
    drawn: jest.fn(async () => done),
    // The real press, so a spy on an edit's own code sees the run (#522).
    run: jest.fn((id, target) => runPress(id, target)),
    eraseView: jest.fn(async (src, dest, _picture, marks) => {
      erased.push({src, dest, marks});
      return ok(null);
    }),
    styles: jest.fn(async () => undefined),
    style: jest.fn(async () => done),
    back: jest.fn(async () => done),
    history: jest.fn(async () => ({steps: {undo: false, redo: false, revert: false}, top: null})),
    confirm: jest.fn(async () => ok(true)),
    toast: text => toasts.push(text),
    dropCopies: jest.fn(async () => undefined),
    now: () => previews,
    log: () => undefined,
  };
  return {deps, lassoes, removed, presses, toasts, erased, cuts};
}

const close = jest.fn();

beforeEach(() => {
  resetEditorForTests();
  close.mockClear();
  jest.restoreAllMocks();
});

/** Stands in for every edit's own code, which its own tests cover. */
function stubPress(done: Done) {
  return jest.spyOn(edit, 'runEdit').mockResolvedValue(done);
}

test('every edit has exactly one place: a tab or the history pill (#672)', () => {
  const placed = [...EDITOR_TABS.flatMap(tab => tab.edits), ...HISTORY_EDITS];
  expect([...placed].sort()).toEqual(EDITS.map(e => e.id).sort());
  expect(new Set(placed).size).toBe(placed.length);
});

test('the editor opens on the lassoed picture with its preview', async () => {
  const {deps} = fakeDeps();
  await openEditor(deps);
  const state = editorState();
  expect(state).toMatchObject({
    phase: 'ready',
    rect: RECT,
    guided: false,
    busy: null,
    draw: null,
  });
  expect(state.phase === 'ready' && state.preview).toBe('/w/editor-0.png');
  expect(deps.recycle).toHaveBeenCalledTimes(1);
});

test('a press after the view closed with × reads the new lasso, never the old picture (#132, #522)', async () => {
  const lassoed: object[] = [picture()];
  const f = fakeDeps(lassoed);
  await openEditor(f.deps);
  // × closes the view without Close: the editor still holds the first picture.
  lassoed.splice(0, 1, picture(MOVED));
  await openEditor(f.deps);
  expect(editorState()).toMatchObject({phase: 'ready', rect: MOVED, preview: '/w/editor-1.png'});
  expect(f.removed).toEqual(['/w/editor-0.png']);
});

test('a press while an edit runs changes nothing', async () => {
  const f = fakeDeps();
  await openEditor(f.deps);
  let release!: () => void;
  f.deps.press = jest.fn(
    () =>
      new Promise(resolve => {
        release = () => resolve({kind: 'edited', edit: 'enhance', ms: 1, rect: MOVED});
      }),
  );
  const running = runEditorEdit(editOf('enhance'), close, f.deps);
  for (let i = 0; i < 20; i += 1) {
    await Promise.resolve();
  }
  await openEditor(f.deps);
  expect(editorState()).toMatchObject({phase: 'ready', busy: 'enhance'});
  release();
  await running;
});

test('a lasso that is not one picture says so, and a missing permission asks', async () => {
  const two = fakeDeps([picture(), picture(MOVED)]);
  await openEditor(two.deps);
  expect(editorState()).toEqual({
    phase: 'failed',
    message: copy['press.notPicture'],
  });
  resetEditorForTests();
  const missing = fakeDeps();
  missing.deps.missing = async () => ['plugin.permission.FILE:READ'];
  await openEditor(missing.deps);
  expect(editorState()).toEqual({
    phase: 'failed',
    message: copy['press.permission'],
  });
  expect(missing.deps.ask).toHaveBeenCalledTimes(1);
  expect(missing.deps.lassoed).not.toHaveBeenCalled();
});

test('an Allow answered in the press opens the editor in that same press (#538)', async () => {
  const allowed = fakeDeps();
  let asked = false;
  allowed.deps.missing = async () => (asked ? [] : ['plugin.permission.FILE:READ']);
  allowed.deps.ask = jest.fn(async () => {
    asked = true;
  });
  await openEditor(allowed.deps);
  expect(allowed.deps.ask).toHaveBeenCalledTimes(1);
  expect(editorState()).toMatchObject({phase: 'ready'});
});

describe('a press with nothing lassoed, as from the toolbar button (#248)', () => {
  test('an empty lasso shows what the editor needs, not a failure', async () => {
    const {deps} = fakeDeps([]);
    await openEditor(deps);
    expect(editorState()).toEqual({phase: 'needs'});
  });

  test('a lasso of strokes alone, which the row lets through, shows the same Needs state (#756)', async () => {
    const {deps} = fakeDeps([stroke, {...stroke, numInPage: 4}]);
    await openEditor(deps);
    expect(editorState()).toEqual({phase: 'needs'});
  });

  test("the host's no-lasso code 904 shows the same Needs state", async () => {
    const {deps} = fakeDeps();
    deps.lassoed = jest.fn(async () =>
      fail(NO_LASSO_CODE, 'No lasso action has been performed. Cannot call the API!'),
    );
    await openEditor(deps);
    expect(editorState()).toEqual({phase: 'needs'});
  });

  test('any other refused lasso read is a failure that names it', async () => {
    const {deps} = fakeDeps();
    deps.lassoed = jest.fn(async () => fail(7, 'host busy'));
    await openEditor(deps);
    expect(editorState()).toEqual({
      phase: 'failed',
      message: copy['press.failed'](copy.title, 'getLassoElements: 7 host busy'),
    });
  });

  test('after Close, a press with a lassoed picture opens the editor clean', async () => {
    const empty = fakeDeps([]);
    await openEditor(empty.deps);
    await closeEditor(close, empty.deps);
    expect(editorState()).toEqual({phase: 'idle'});
    const {deps} = fakeDeps();
    await openEditor(deps);
    expect(editorState()).toMatchObject({phase: 'ready', rect: RECT, message: null});
  });

  test('a second press on the Needs state reads the lasso again', async () => {
    const empty = fakeDeps([]);
    await openEditor(empty.deps);
    const {deps} = fakeDeps();
    await openEditor(deps);
    expect(editorState()).toMatchObject({phase: 'ready'});
  });
});

test('a picture lassoed with pen marks opens guided', async () => {
  const {deps} = fakeDeps([picture(), stroke]);
  await openEditor(deps);
  expect(editorState()).toMatchObject({phase: 'ready', guided: true});
});

test('each edit lassoes the picture again, runs, and shows the picture at its new place', async () => {
  for (const id of [
    'enhance',
    'lighter',
    'darker',
    'document',
    'background',
    'undo',
    'restore',
  ] as EditId[]) {
    resetEditorForTests();
    const f = fakeDeps();
    await openEditor(f.deps);
    await runEditorEdit(editOf(id), close, f.deps);
    expect(f.presses).toEqual([id]);
    expect(f.lassoes).toEqual([RECT, MOVED]);
    expect(f.removed).toEqual(['/w/editor-0.png']);
    expect(editorState()).toMatchObject({
      phase: 'ready',
      rect: MOVED,
      preview: '/w/editor-1.png',
      busy: null,
      // The status line after every edit says how to take it back (#672).
      message:
        id === 'undo'
          ? copy['editor.undone'](copy['editor.someEdit'])
          : expect.stringContaining('Undo takes it back.'),
    });
    expect(close).not.toHaveBeenCalled();
  }
});

test('the host copies go after the read that shows the edited picture, and at close (#641)', async () => {
  // Shift 33: the copy of the edited picture was made 0.4 s after the press's own drop.
  const f = fakeDeps();
  const calls: string[] = [];
  f.deps.lassoed = jest.fn(async () => {
    calls.push('read');
    return ok([picture()]);
  });
  f.deps.dropCopies = jest.fn(async () => {
    calls.push('drop');
  });
  await openEditor(f.deps);
  calls.length = 0;
  await runEditorEdit(editOf('darker'), close, f.deps);
  expect(calls[calls.length - 1]).toBe('drop');
  expect(calls.filter(call => call === 'read').length).toBeGreaterThanOrEqual(2);
  calls.length = 0;
  await closeEditor(close, f.deps);
  expect(calls).toEqual(['drop']);
});

test('an edit that changes nothing keeps the picture and shows its reason in the view', async () => {
  const f = fakeDeps();
  f.deps.press = jest.fn(async (_edit, _run, message) => {
    message(copy['press.notEdited']);
    return {kind: 'nothing' as const, why: edit.NOT_EDITED};
  });
  await openEditor(f.deps);
  await runEditorEdit(editOf('undo'), close, f.deps);
  expect(editorState()).toMatchObject({
    rect: RECT,
    preview: '/w/editor-0.png',
    message: copy['press.notEdited'],
  });
});

test('a picture no longer on the page says so and runs nothing', async () => {
  const f = fakeDeps();
  await openEditor(f.deps);
  f.deps.lasso = async () => ok(false);
  await runEditorEdit(editOf('enhance'), close, f.deps);
  expect(f.presses).toEqual([]);
  expect(editorState()).toMatchObject({
    busy: null,
    message: copy['editor.gone'],
  });
});

describe('the editor finds its picture again by its rect, within the measured tolerance (#522)', () => {
  // A Mac-inserted picture: its stored box reaches past its drawn frame (content.note, #324).
  const BOX: Rect = {left: 720, top: 1120, right: 1428, bottom: 1668};
  const FRAME: Rect = {left: 720, top: 1120, right: 1200, bottom: 1440};

  test('a rect that lassoes nothing is tried grown, and the edit runs on the picture found', async () => {
    const lassoed: object[] = [picture(BOX)];
    const f = fakeDeps(lassoed);
    await openEditor(f.deps);
    // The reported rect lassoes nothing; the picture is drawn at its frame.
    f.deps.lasso = jest.fn(async (rect: Rect) => ok(rect.left < BOX.left));
    lassoed.splice(0, 1, picture(FRAME));
    const runs: Rect[] = [];
    f.deps.press = jest.fn(async (_edit, run) => {
      const spy = jest.spyOn(edit, 'runEdit').mockImplementation(async (_e, _d, options) => {
        runs.push(options!.target!);
        return {kind: 'edited', edit: 'invert', ms: 1, rect: FRAME};
      });
      const done = await run('invert');
      spy.mockRestore();
      return done;
    });
    await runEditorEdit(editOf('invert'), close, f.deps);
    expect(f.deps.lasso).toHaveBeenCalledWith(BOX);
    expect(f.deps.lasso).toHaveBeenCalledWith(
      expect.objectContaining({left: BOX.left - edit.FRAME_TOLERANCE}),
    );
    expect(runs).toEqual([FRAME]);
    expect(editorState()).toMatchObject({
      rect: FRAME,
      message: copy['editor.takeBack'](copy['done.invert']),
      busy: null,
    });
  });

  test('a deleted picture says so, and no edit runs', async () => {
    const lassoed: object[] = [picture()];
    const f = fakeDeps(lassoed);
    await openEditor(f.deps);
    lassoed.splice(0, 1, stroke);
    await runEditorEdit(editOf('enhance'), close, f.deps);
    expect(f.presses).toEqual([]);
    expect(editorState()).toMatchObject({busy: null, message: copy['editor.gone']});
  });

  test('a page turned under the editor says so, and no edit runs', async () => {
    const f = fakeDeps();
    await openEditor(f.deps);
    f.deps.where = async () => ({note: '/n.note', page: 1});
    await runEditorEdit(editOf('enhance'), close, f.deps);
    expect(f.presses).toEqual([]);
    expect(f.lassoes).toEqual([]);
    expect(editorState()).toMatchObject({busy: null, message: copy['editor.changed']});
  });

  test('of two pictures in the lasso the edit runs on the one at its rect', async () => {
    const lassoed: object[] = [picture()];
    const f = fakeDeps(lassoed);
    await openEditor(f.deps);
    lassoed.splice(0, 1, picture({left: 150, top: 250, right: 350, bottom: 450}), stroke, picture());
    let target: Rect | undefined;
    f.deps.press = jest.fn(async (_edit, run) => {
      const spy = jest.spyOn(edit, 'runEdit').mockImplementation(async (_e, _d, options) => {
        target = options!.target;
        return {kind: 'edited', edit: 'enhance', ms: 1, rect: RECT};
      });
      const done = await run('enhance');
      spy.mockRestore();
      return done;
    });
    await runEditorEdit(editOf('enhance'), close, f.deps);
    expect(target).toEqual(RECT);
  });

  test('a picture lassoed with a shape over it opens the editor on the picture (#522)', async () => {
    const {deps} = fakeDeps([{type: 700}, picture(), stroke]);
    await openEditor(deps);
    expect(editorState()).toMatchObject({phase: 'ready', rect: RECT, guided: false});
  });

  test('after an edit whose lasso holds more than the picture, the view shows the state it wrote, and keeps it at Close', async () => {
    const lassoed: object[] = [picture()];
    const f = fakeDeps(lassoed, {
      kind: 'edited',
      edit: 'mirror',
      ms: 5,
      rect: MOVED,
      path: '/w/9-mirror.png',
    });
    await openEditor(f.deps);
    // The lasso after the edit took the pictures beside it too (measured on the Manta, 2026-11-27).
    lassoed.push(picture({left: 400, top: 200, right: 600, bottom: 400}), stroke);
    lassoed.splice(0, 1, picture(MOVED));
    await runEditorEdit(editOf('mirror'), close, f.deps);
    expect(editorState()).toMatchObject({
      rect: MOVED,
      preview: '/w/9-mirror.png',
      previewKept: true,
      message: copy['editor.takeBack'](copy['done.mirror']),
    });
    expect(f.removed).toEqual(['/w/editor-0.png']);
    await closeEditor(close, f.deps);
    expect(f.removed).toEqual(['/w/editor-0.png']);
  });

  test('Styles with ink on the picture says why: its grid would draw the ink in', async () => {
    const lassoed: object[] = [picture()];
    const f = fakeDeps(lassoed);
    await openEditor(f.deps);
    lassoed.push(stroke);
    await runEditorEdit(editOf('styles'), close, f.deps);
    expect(f.deps.styles).not.toHaveBeenCalled();
    expect(editorState()).toMatchObject({busy: null, message: copy['editor.inkOnPicture']});
  });
});

test('the editor holds no page-wide edit: every edit works on its one picture (#672)', () => {
  const ids: string[] = EDITS.map(e => e.id);
  expect(ids).not.toContain('enhance_all');
  expect(ids).not.toContain('undo_all');
});

test('Styles opens the grid on the picture, and a picked style shows the picture again', async () => {
  const f = fakeDeps();
  await openEditor(f.deps);
  await runEditorEdit(editOf('styles'), close, f.deps);
  expect(f.deps.styles).toHaveBeenCalledTimes(1);
  expect(f.lassoes).toEqual([RECT]);
  expect(f.presses).toEqual([]);
  await stylesDone(
    {kind: 'edited', edit: 'dither', ms: 3, rect: MOVED},
    f.deps,
  );
  expect(editorState()).toMatchObject({
    rect: MOVED,
    preview: '/w/editor-1.png',
  });
});

test('Crop draws with the pen in the view, then runs with the marks', async () => {
  const f = fakeDeps();
  await openEditor(f.deps);
  await runEditorEdit(editOf('crop'), close, f.deps);
  expect(editorState()).toMatchObject({draw: 'crop', marks: []});
  expect(f.presses).toEqual([]);
  await addMark(
    [
      {x: 120, y: 220},
      {x: 180, y: 260},
    ],
    f.deps,
  );
  await addMark([{x: 150, y: 300}], f.deps);
  // Crop's marks are only shown, never erased in the view.
  expect(f.erased).toEqual([]);
  await applyDrawing(editOf('crop'), close, f.deps);
  expect(f.deps.drawn).toHaveBeenCalledWith('crop', RECT, [
    [
      {x: 120, y: 220},
      {x: 180, y: 260},
    ],
    [{x: 150, y: 300}],
  ]);
  expect(f.presses).toEqual(['crop']);
  expect(editorState()).toMatchObject({draw: null, marks: [], rect: MOVED});
});

test('Apply with nothing drawn in Crop leaves the pen mode, with no edit and no message (#843)', async () => {
  const f = fakeDeps();
  await openEditor(f.deps);
  await runEditorEdit(editOf('crop'), close, f.deps);
  await applyDrawing(editOf('crop'), close, f.deps);
  expect(editorState()).toMatchObject({draw: null, message: null});
  expect(f.deps.drawn).not.toHaveBeenCalled();
  expect(f.presses).toEqual([]);
});

test('after Crop the preview is cut to the new picture, so it fills its frame (#132)', async () => {
  // The host pads a small picture's lasso preview to 180 x 180 px; the cut keeps the picture alone.
  const cropped: Rect = {left: 150, top: 250, right: 196, bottom: 277};
  const f = fakeDeps([picture()], {kind: 'edited', edit: 'crop', ms: 5, rect: cropped});
  await openEditor(f.deps);
  expect(f.cuts).toEqual([{path: '/w/editor-0.png', width: 200, height: 200}]);
  (f.deps.lassoed as jest.Mock).mockResolvedValue(ok([picture(cropped)]));
  await runEditorEdit(editOf('crop'), close, f.deps);
  await addMark([{x: 150, y: 250}, {x: 196, y: 277}], f.deps);
  await applyDrawing(editOf('crop'), close, f.deps);
  expect(editorState()).toMatchObject({rect: cropped, preview: '/w/editor-1.png'});
  expect(f.cuts[f.cuts.length - 1]).toEqual({path: '/w/editor-1.png', width: 46, height: 27});
});

test('a failed cut still shows the padded preview, logged (#132)', async () => {
  const f = fakeDeps();
  const lines: string[] = [];
  f.deps.log = line => lines.push(line);
  f.deps.cut = jest.fn(async () => fail(7, 'no room'));
  await openEditor(f.deps);
  expect(editorState()).toMatchObject({phase: 'ready', preview: '/w/editor-0.png'});
  expect(lines).toContain('editor: cut the preview to the picture: 7 no room');
});

test('the device cuts the preview into a new file with the page edit\'s own Java crop, to the whole picture', async () => {
  // The Java side never replaces a file: an in-place cut answered -2 «will not replace» (#132).
  const native = jest
    .spyOn(edit.DEVICE.native, 'crop')
    .mockResolvedValue(ok({width: 200, height: 200, left: 0, top: 0, ms: 1}));
  const cut = await EDITOR_DEVICE.cut('/w/a.png', RECT);
  expect(native).toHaveBeenCalledWith('/w/a.png', '', '/w/a-cut.png', 200, 200, 0, 0, 200, 200);
  expect(cut).toEqual(ok('/w/a-cut.png'));
});

test('the editor shows the cut file, not the padded preview it was cut from (#132)', async () => {
  const f = fakeDeps();
  f.deps.cut = jest.fn(async path => ok(path.replace('.png', '-cut.png')));
  await openEditor(f.deps);
  expect(editorState()).toMatchObject({phase: 'ready', preview: '/w/editor-0-cut.png'});
});

/** An editor in Erase mode, its stroke images named by a counter. */
async function erasing() {
  const f = fakeDeps();
  let ms = 100;
  f.deps.now = () => (ms += 1);
  await openEditor(f.deps);
  await runEditorEdit(editOf('erase'), close, f.deps);
  return f;
}
const shownOf = () => {
  const state = editorState();
  return state.phase === 'ready'
    ? state.strokes[state.strokes.length - 1] ?? state.preview
    : null;
};

test('each Erase stroke is erased in the view when the pen lifts, the page untouched (#278)', async () => {
  const f = await erasing();
  const preview = shownOf();
  await addMark([{x: 120, y: 220}], f.deps);
  expect(f.erased).toEqual([
    {
      src: preview,
      dest: '/w/102-stroke.png',
      marks: {points: [20, 20], ends: [1]},
    },
  ]);
  expect(shownOf()).toBe('/w/102-stroke.png');
  await addMark([{x: 150, y: 300}], f.deps);
  // The second stroke erases the picture the first one left.
  expect(f.erased[1].src).toBe('/w/102-stroke.png');
  expect(shownOf()).toBe('/w/103-stroke.png');
  expect(f.presses).toEqual([]);
  expect(f.deps.drawn).not.toHaveBeenCalled();
});

test('strokes lifted while one is erased wait their turn, in order (#278)', async () => {
  const f = await erasing();
  const first = addMark([{x: 120, y: 220}], f.deps);
  await addMark([{x: 150, y: 300}], f.deps);
  await first;
  expect(f.erased.map(e => e.marks.points)).toEqual([
    [20, 20],
    [50, 100],
  ]);
  expect(editorState()).toMatchObject({
    strokes: ['/w/102-stroke.png', '/w/103-stroke.png'],
  });
});

test('Undo shows the picture before the last stroke; Cancel the one before Erase (#278)', async () => {
  const f = await erasing();
  const preview = shownOf();
  await addMark([{x: 120, y: 220}], f.deps);
  await addMark([{x: 150, y: 300}], f.deps);
  await undoMark(f.deps);
  expect(shownOf()).toBe('/w/102-stroke.png');
  expect(editorState()).toMatchObject({marks: [[{x: 120, y: 220}]]});
  expect(f.removed).toEqual(['/w/103-stroke.png']);
  cancelDrawing(f.deps);
  await Promise.resolve();
  expect(editorState()).toMatchObject({draw: null, marks: [], strokes: []});
  expect(shownOf()).toBe(preview);
  expect(f.removed).toEqual(['/w/103-stroke.png', '/w/102-stroke.png']);
  expect(f.deps.drawn).not.toHaveBeenCalled();
  expect(f.presses).toEqual([]);
});

test('Apply runs one page erase with every stroke shown, then removes the stroke images (#278)', async () => {
  const f = await erasing();
  await addMark([{x: 120, y: 220}], f.deps);
  await addMark([{x: 150, y: 300}], f.deps);
  // While the page erase runs, the view keeps the last stroke image, never the old picture.
  const whileBusy: string[][] = [];
  onEditorState(next => {
    if (next.phase === 'ready' && next.busy === 'erase') {
      whileBusy.push(next.strokes);
    }
  });
  await finishErase(close, f.deps);
  expect(whileBusy.length).toBeGreaterThan(0);
  for (const strokes of whileBusy) {
    expect(strokes[strokes.length - 1]).toBe('/w/103-stroke.png');
  }
  expect(f.presses).toEqual(['erase']);
  expect(f.deps.drawn).toHaveBeenCalledTimes(1);
  expect(f.deps.drawn).toHaveBeenCalledWith('erase', RECT, [
    [{x: 120, y: 220}],
    [{x: 150, y: 300}],
  ]);
  expect(editorState()).toMatchObject({draw: null, strokes: [], rect: MOVED});
  expect(f.removed).toEqual(
    expect.arrayContaining(['/w/102-stroke.png', '/w/103-stroke.png']),
  );
});

test('Apply with no stroke left, or after Undo took them all, runs no page edit (#278)', async () => {
  const f = await erasing();
  await addMark([{x: 120, y: 220}], f.deps);
  await undoMark(f.deps);
  await finishErase(close, f.deps);
  expect(editorState()).toMatchObject({draw: null, marks: [], strokes: []});
  expect(f.presses).toEqual([]);
});

test('a stroke off the picture or one that fails to erase drops out and says why (#278)', async () => {
  const f = await erasing();
  await addMark([{x: 10, y: 10}], f.deps);
  expect(editorState()).toMatchObject({
    marks: [],
    strokes: [],
    message: copy['editor.strokeOutside'],
  });
  f.deps.eraseView = async () => fail(1, 'no', 'IO');
  await addMark([{x: 120, y: 220}], f.deps);
  expect(editorState()).toMatchObject({
    marks: [],
    strokes: [],
    message: copy['editor.strokeFailed'],
  });
  expect(f.removed).toEqual(['/w/102-stroke.png']);
});

test('Close keeps the strokes shown erased on the page, as Apply does, and leaves no stroke image (#278)', async () => {
  const f = await erasing();
  await addMark([{x: 120, y: 220}], f.deps);
  await addMark([{x: 150, y: 300}], f.deps);
  await closeEditor(close, f.deps);
  expect(f.deps.drawn).toHaveBeenCalledWith('erase', RECT, [
    [{x: 120, y: 220}],
    [{x: 150, y: 300}],
  ]);
  expect(close).toHaveBeenCalledTimes(1);
  expect(editorState()).toEqual({phase: 'idle'});
  expect(f.removed).toEqual(
    expect.arrayContaining(['/w/102-stroke.png', '/w/103-stroke.png']),
  );
});

test('Cancel with a stroke still being erased leaves the page as it was and no stroke image (#278)', async () => {
  const f = await erasing();
  await addMark([{x: 120, y: 220}], f.deps);
  const pending = addMark([{x: 150, y: 300}], f.deps);
  cancelDrawing(f.deps);
  await pending;
  // The second stroke was never erased: Cancel came first.
  expect(f.erased).toHaveLength(1);
  expect(f.removed).toEqual(['/w/102-stroke.png']);
  expect(f.presses).toEqual([]);
});

test('the device erases the view with the page edit\'s own Java erase', async () => {
  const native = jest
    .spyOn(edit.DEVICE.native, 'erase')
    .mockResolvedValue(ok({width: 200, height: 200, left: 0, top: 0, ms: 1}));
  await EDITOR_DEVICE.eraseView('/w/a.png', '/w/b.png', RECT, {
    points: [1, 2],
    ends: [1],
  });
  expect(native).toHaveBeenCalledWith('/w/a.png', '', '/w/b.png', 200, 200, [1, 2], [1]);
});

test('in a pen mode Undo takes the last mark back, Redo draws it again, a new mark drops Redo (#672)', async () => {
  const f = fakeDeps();
  await openEditor(f.deps);
  await runEditorEdit(editOf('crop'), close, f.deps);
  expect(editorState()).toMatchObject({draw: 'crop', message: copy['editor.drawCrop']});
  await addMark([{x: 120, y: 220}], f.deps);
  await addMark([{x: 130, y: 230}], f.deps);
  await undoMark(f.deps);
  expect(editorState()).toMatchObject({marks: [[{x: 120, y: 220}]], undoneMarks: [[{x: 130, y: 230}]]});
  await redoMark(f.deps);
  expect(editorState()).toMatchObject({
    marks: [[{x: 120, y: 220}], [{x: 130, y: 230}]],
    undoneMarks: [],
  });
  await undoMark(f.deps);
  await addMark([{x: 140, y: 240}], f.deps);
  expect(editorState()).toMatchObject({undoneMarks: []});
  cancelDrawing(f.deps);
  expect(editorState()).toMatchObject({draw: null, marks: [], message: null});
  expect(f.deps.drawn).not.toHaveBeenCalled();
});

test('Undo names the edit it took back, and Redo puts it back (#672)', async () => {
  const f = fakeDeps();
  await openEditor(f.deps);
  await runEditorEdit(editOf('rotate'), close, f.deps);
  await runEditorEdit(editOf('undo'), close, f.deps);
  expect(editorState()).toMatchObject({
    message: copy['editor.undone'](copy['edit.rotate']),
    changes: 0,
    ahead: [copy['edit.rotate']],
  });
  await runEditorEdit(editOf('redo'), close, f.deps);
  expect(editorState()).toMatchObject({
    message: copy['editor.redone'](copy['edit.rotate']),
    changes: 1,
    ahead: [],
  });
});

test('the history pill follows the history read after each edit (#672)', async () => {
  const f = fakeDeps();
  f.deps.history = jest
    .fn()
    .mockResolvedValueOnce({steps: {undo: false, redo: false, revert: false}, top: null})
    .mockResolvedValue({steps: {undo: true, redo: false, revert: true}, top: '/w/1.png'});
  await openEditor(f.deps);
  expect(editorState()).toMatchObject({opening: null, steps: {undo: false}});
  await runEditorEdit(editOf('lighter'), close, f.deps);
  expect(editorState()).toMatchObject({steps: {undo: true, revert: true}, opening: null});
});

test('Cancel with no edit closes at once and writes nothing (#672)', async () => {
  const f = fakeDeps();
  await openEditor(f.deps);
  await cancelEditor(close, f.deps);
  expect(f.deps.confirm).not.toHaveBeenCalled();
  expect(f.deps.back).not.toHaveBeenCalled();
  expect(close).toHaveBeenCalledTimes(1);
  expect(editorState()).toEqual({phase: 'idle'});
});

test('Cancel after edits asks, puts back the state of the open in one write, and closes (#672)', async () => {
  const f = fakeDeps();
  f.deps.history = jest.fn(async () => ({steps: {undo: true, redo: false, revert: true}, top: '/w/open.png'}));
  await openEditor(f.deps);
  await runEditorEdit(editOf('lighter'), close, f.deps);
  await runEditorEdit(editOf('rotate'), close, f.deps);
  // The put-back runs through the same press as every edit.
  f.deps.press = jest.fn(async (_edit, run) => run('undo'));
  await cancelEditor(close, f.deps);
  expect(f.deps.confirm).toHaveBeenCalledWith(
    // It counts nothing, so Undo alone never reads as «edits» (#672's audit).
    'Discard your changes?',
    copy['editor.discardAction'],
    copy['editor.keepEditing'],
  );
  expect(f.deps.back).toHaveBeenCalledTimes(1);
  expect(f.deps.back).toHaveBeenCalledWith('/w/open.png', RECT);
  expect(close).toHaveBeenCalledTimes(1);
  expect(editorState()).toEqual({phase: 'idle'});
});

test('Keep Editing, or a dialog that cannot show, discards nothing (#672)', async () => {
  const f = fakeDeps();
  await openEditor(f.deps);
  await runEditorEdit(editOf('darker'), close, f.deps);
  f.deps.confirm = jest.fn(async () => ok(false));
  await cancelEditor(close, f.deps);
  expect(f.deps.back).not.toHaveBeenCalled();
  expect(close).not.toHaveBeenCalled();
  f.deps.confirm = jest.fn(async () => fail(5, 'no dialog'));
  await cancelEditor(close, f.deps);
  expect(f.deps.back).not.toHaveBeenCalled();
  expect(close).not.toHaveBeenCalled();
  expect(editorState()).toMatchObject({message: copy['editor.discardUnasked']});
});

test('a put-back that fails keeps the editor open with why (#672)', async () => {
  const f = fakeDeps();
  await openEditor(f.deps);
  await runEditorEdit(editOf('darker'), close, f.deps);
  f.deps.press = jest.fn(async (_edit, run) => run('undo'));
  f.deps.back = jest.fn(async () => ({kind: 'failed', why: 'disk full'}) as Done);
  await cancelEditor(close, f.deps);
  expect(close).not.toHaveBeenCalled();
  expect(editorState()).toMatchObject({phase: 'ready', busy: null});
});

test('Done keeps the last state: the editor closes with no write (#672)', async () => {
  const f = fakeDeps();
  await openEditor(f.deps);
  await runEditorEdit(editOf('darker'), close, f.deps);
  await closeEditor(close, f.deps);
  expect(f.deps.back).not.toHaveBeenCalled();
  expect(close).toHaveBeenCalledTimes(1);
});

test('a style card runs that style on the picture, with no grid (#672)', async () => {
  const f = fakeDeps();
  await openEditor(f.deps);
  openTab('style');
  expect(editorState()).toMatchObject({tab: 'style'});
  f.deps.press = jest.fn(async (_edit, run) => run('styles'));
  await runEditorStyle('line_art', close, f.deps);
  expect(f.deps.style).toHaveBeenCalledWith('line_art', RECT);
  expect(f.deps.styles).not.toHaveBeenCalled();
  expect(editorState()).toMatchObject({
    message: copy['editor.takeBack'](copy['done.style'](copy['style.line_art'])),
  });
});

test('with pen marks lassoed with the picture, Erase runs at once through the lasso', async () => {
  const f = fakeDeps([picture(), stroke]);
  await openEditor(f.deps);
  const runErase = jest
    .spyOn(require('../../src/image-editing/erase'), 'runErase')
    .mockResolvedValue({
      kind: 'edited',
      edit: 'erase',
      ms: 4,
      rect: MOVED,
    });
  await runEditorEdit(editOf('erase'), close, f.deps);
  expect(runErase).toHaveBeenCalledTimes(1);
  expect(f.presses).toEqual(['erase']);
  // The marks were deleted with the edit, so the next Erase draws in the view.
  expect(editorState()).toMatchObject({guided: false, draw: null});
});

test('drawn marks run through the same marks and box as the page-drawn path', async () => {
  const run = stubPress({kind: 'edited', edit: 'erase', ms: 1});
  await runDrawn('erase', RECT, [
    [
      {x: 110, y: 210},
      {x: 120, y: 230},
    ],
  ]);
  expect(run).toHaveBeenCalledWith(
    'erase',
    undefined,
    expect.objectContaining({
      marks: {points: [10, 10, 20, 30], ends: [2]},
    }),
  );
  await runDrawn('crop', RECT, [
    [
      {x: 120, y: 220},
      {x: 180, y: 290},
    ],
  ]);
  expect(run).toHaveBeenLastCalledWith(
    'crop',
    undefined,
    expect.objectContaining({
      box: {left: 20, top: 20, width: 60, height: 70},
    }),
  );
  run.mockClear();
  expect(await runDrawn('erase', RECT, [[{x: 10, y: 10}]])).toEqual({
    kind: 'nothing',
    why: 'the pen marks are not on the picture',
  });
  expect(run).not.toHaveBeenCalled();
});

test('Close and Back keep the edited picture on the page and remove the preview; never mid-edit', async () => {
  const f = fakeDeps();
  await openEditor(f.deps);
  let release!: () => void;
  f.deps.press = jest.fn(
    () =>
      new Promise(resolve => {
        release = () =>
          resolve({kind: 'edited', edit: 'enhance', ms: 1, rect: MOVED});
      }),
  );
  const running = runEditorEdit(editOf('enhance'), close, f.deps);
  // The relasso's host calls settle first (#522).
  for (let i = 0; i < 20; i += 1) {
    await Promise.resolve();
  }
  await closeEditor(close, f.deps);
  expect(close).not.toHaveBeenCalled();
  release();
  await running;
  await closeEditor(close, f.deps);
  expect(close).toHaveBeenCalledTimes(1);
  expect(editorState()).toEqual({phase: 'idle'});
  expect(f.removed).toEqual(['/w/editor-0.png', '/w/editor-1.png']);
});

test('a failed preview read is said in the view', async () => {
  const f = fakeDeps();
  f.deps.preview = async () => fail(9, 'no preview');
  await openEditor(f.deps);
  expect(editorState()).toEqual({
    phase: 'failed',
    message: copy['editor.noPreview'],
  });
});

test("the host's Settings entry closes an editor left open, keeping its edits, and the view stays (#717)", async () => {
  const f = fakeDeps();
  await openEditor(f.deps);
  expect(editorState().phase).toBe('ready');
  await leaveImageEditing(f.deps);
  expect(editorState().phase).toBe('idle');
  // The open's read made a copy, which goes as Close removes it; nothing was put back.
  expect(f.deps.dropCopies).toHaveBeenCalled();
  // With nothing open it changes nothing.
  await leaveImageEditing(f.deps);
  expect(editorState().phase).toBe('idle');
});
