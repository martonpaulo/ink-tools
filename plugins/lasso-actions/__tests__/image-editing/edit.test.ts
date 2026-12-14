import {
  fail,
  MODULE_CODE,
  ok,
  PICTURE_TYPE,
  THROWN_CODE,
} from '@ink-tools/sn-adapter/official';
import {
  EditDeps,
  FRAME_TOLERANCE,
  historyPath,
  INK_ON_PICTURE,
  PICTURE_GONE,
  pictureAt,
  runEdit,
} from '../../src/image-editing/edit';
import {parseHistory} from '../../src/image-editing/history';
import {NO_OPTIONS, RetouchNative} from '../../src/image-editing/native';

/** The private plugin folder's work/ (#198), as getPluginDirPath would give it. */
const RETOUCH_DIR = '/data/user/0/com.ratta.supernote.pluginhost/files/plugins/retouch/work';
const HISTORY_PATH = historyPath(RETOUCH_DIR);

const RECT = {left: 100, top: 200, right: 500, bottom: 500};

/** A page with one picture, a file store and a Java module that halves wide pictures. */
function world() {
  const files = new Map<string, string>();
  const element = {
    type: PICTURE_TYPE,
    numInPage: 3,
    layerNum: 1,
    picture: {rect: {...RECT}, picturePath: '/storage/emulated/0/.data/plugin/a.png'},
  };
  const modified: {path: string; rect: typeof RECT; layer: number | null}[] = [];
  let clock = 1000;
  const native: RetouchNative = {
    edit: jest.fn(async (_edit, src, before, dest, width, height, pageWidth) => {
      expect(files.has(src)).toBe(true);
      if (before) {
        files.set(before, 'png');
      }
      files.set(dest, 'png');
      const w = Math.min(width, pageWidth);
      const h = Math.round((height * w) / width);
      return ok({width: w, height: h, left: 0, top: 0, ms: 5});
    }),
    crop: jest.fn(async (src, before, dest, _w, _h, _left, _top, width, height) => {
      expect(files.has(src)).toBe(true);
      if (before) {
        files.set(before, 'png');
      }
      files.set(dest, 'png');
      return ok({width, height, left: _left, top: _top, ms: 5});
    }),
    erase: jest.fn(async (src, before, dest, width, height) => {
      expect(files.has(src)).toBe(true);
      if (before) {
        files.set(before, 'png');
      }
      files.set(dest, 'png');
      return ok({width, height, left: 0, top: 0, ms: 5});
    }),
    setDebugFolder: jest.fn(async () => ok(true)),
    // A saved note with no picture at the rect, unless a test says otherwise (#522).
    notePicture: jest.fn(async () => ok({path: '', ms: 1})),
    readText: jest.fn(async path => ok(files.get(path) ?? null)),
    writeText: jest.fn(async (path, text) => {
      files.set(path, text);
      return ok(null);
    }),
    deleteFile: jest.fn(async path => ok(files.delete(path) || true)),
    listDir: jest.fn(async () => ok(null)),
    listSizes: jest.fn(async () => ok(null)),
  };
  const deps: EditDeps = {
    workDir: async () => ok(RETOUCH_DIR),
    lassoElements: jest.fn(async () => ok([element])),
    notePath: async () => ok('/Note/a.note'),
    pageNum: async () => ok(0),
    pageWidth: async () => ok(1920),
    preview: jest.fn(async path => {
      files.set(path, 'png');
      return ok(path);
    }),
    modify: jest.fn(async (elements, _page, layer) => {
      const changed = elements[0] as typeof element;
      modified.push({path: changed.picture.picturePath, rect: changed.picture.rect, layer});
      element.picture = {...changed.picture};
      return ok([3]);
    }),
    native,
    now: () => (clock += 10),
    log: jest.fn(),
  };
  const history = () => parseHistory(files.get(HISTORY_PATH) ?? null)!;
  const pngs = () => [...files.keys()].filter(k => k.endsWith('.png')).sort();
  return {files, element, modified, deps, native, history, pngs};
}

test('Enhance keeps the original, replaces the picture in place and removes the preview', async () => {
  const w = world();
  const done = await runEdit('enhance', w.deps);
  expect(done.kind).toBe('edited');
  expect(w.modified).toHaveLength(1);
  expect(w.modified[0].path).toMatch(new RegExp(`^${RETOUCH_DIR}/\\d+-enhance\\.png$`));
  expect(w.modified[0].rect).toEqual(RECT);
  expect(w.modified[0].layer).toBe(1);
  // The Java side crops the lasso margin to the picture's own size.
  expect(w.native.edit).toHaveBeenCalledWith(
    'enhance',
    expect.stringContaining('/preview-'),
    expect.stringMatching(/-original\.png$/),
    w.modified[0].path,
    400,
    300,
    1920,
    false,
    false,
  );
  const states = w.history().entries[0].states;
  expect(states.map(s => s.path)).toEqual([
    expect.stringMatching(/-original\.png$/),
    w.modified[0].path,
  ]);
  expect(w.pngs()).toEqual(states.map(s => s.path).sort());
});

test('every working file stays in the private plugin folder, out of Supernote Cloud sync (#198)', async () => {
  const w = world();
  await runEdit('enhance', w.deps);
  await runEdit('undo', w.deps);
  const written = [
    ...w.files.keys(),
    ...(w.deps.preview as jest.Mock).mock.calls.map(call => String(call[0])),
  ];
  expect(written.length).toBeGreaterThan(0);
  expect(written.filter(path => !path.startsWith(`${RETOUCH_DIR}/`))).toEqual([]);
});

test('no private plugin folder: the press fails and the page is left as it was (#198)', async () => {
  const w = world();
  w.deps.workDir = async () => fail(THROWN_CODE, 'getPluginDirPath returned nothing');
  const done = await runEdit('enhance', w.deps);
  expect(done).toEqual({
    kind: 'failed',
    why: `getPluginDirPath: ${THROWN_CODE} getPluginDirPath returned nothing`,
  });
  expect(w.modified).toEqual([]);
  expect(w.files.size).toBe(0);
});

test('a second edit saves no new original, Undo then Revert bring the original back, and Undo takes the Revert back (#672)', async () => {
  const w = world();
  await runEdit('enhance', w.deps);
  await runEdit('lighter', w.deps);
  expect((w.native.edit as jest.Mock).mock.calls[1][2]).toBe('');
  const [original, enhanced] = w.history().entries[0].states;
  expect(await runEdit('undo', w.deps)).toMatchObject({kind: 'edited'});
  expect(w.element.picture.picturePath).toBe(enhanced.path);
  expect(await runEdit('restore', w.deps)).toMatchObject({kind: 'edited'});
  expect(w.element.picture.picturePath).toBe(original.path);
  // The Revert is one more state, over the original's own file; the state Redo held is dropped.
  expect(w.history().entries.map(e => e.states)).toEqual([[original, enhanced, original]]);
  expect(w.pngs().sort()).toEqual([original.path, enhanced.path].sort());
  expect(await runEdit('restore', w.deps)).toMatchObject({kind: 'nothing'});
  expect(await runEdit('undo', w.deps)).toMatchObject({kind: 'edited'});
  expect(w.element.picture.picturePath).toBe(enhanced.path);
  expect(w.pngs().sort()).toEqual([original.path, enhanced.path].sort());
});

test('an edit right after an Undo back to the original reads the original, with no lasso preview (#134)', async () => {
  for (const back of ['undo', 'restore'] as const) {
    const w = world();
    await runEdit('enhance', w.deps);
    const original = w.history().entries[0].states[0].path;
    expect(await runEdit(back, w.deps)).toMatchObject({kind: 'edited'});
    (w.deps.preview as jest.Mock).mockClear();
    expect(await runEdit('lighter', w.deps)).toMatchObject({kind: 'edited'});
    expect(w.deps.preview).not.toHaveBeenCalled();
    const call = (w.native.edit as jest.Mock).mock.calls[1];
    expect(call[1]).toBe(original);
    // No second original is written: the kept one stays the first state.
    expect(call[2]).toBe('');
    const states = w.history().entries[0].states.map(s => s.path);
    // Undo left the original alone; Revert left it as one more step after the edit (#672).
    const before = back === 'undo' ? [original] : [original, states[1], original];
    expect(states).toEqual([...before, w.element.picture.picturePath]);
    expect(await runEdit('undo', w.deps)).toMatchObject({kind: 'edited'});
    expect(w.element.picture.picturePath).toBe(original);
  }
});

test('an edit after the first reads the state Retouch put on the page, with no lasso preview (#134)', async () => {
  const w = world();
  await runEdit('enhance', w.deps);
  const enhanced = w.history().entries[0].states[1].path;
  (w.deps.preview as jest.Mock).mockClear();
  expect(await runEdit('lighter', w.deps)).toMatchObject({kind: 'edited'});
  expect(w.deps.preview).not.toHaveBeenCalled();
  expect((w.native.edit as jest.Mock).mock.calls[1][1]).toBe(enhanced);
  // The state it read stays: Undo puts it back.
  expect(w.files.has(enhanced)).toBe(true);
  expect(await runEdit('undo', w.deps)).toMatchObject({kind: 'edited'});
  expect(w.element.picture.picturePath).toBe(enhanced);
});

test('a state of another size than the picture on the page is read through the lasso preview (#134)', async () => {
  const w = world();
  await runEdit('enhance', w.deps);
  // The host now reports the picture 40 px wider than the state Retouch wrote.
  w.element.picture = {...w.element.picture, rect: {...RECT, right: RECT.right + 40}};
  (w.deps.preview as jest.Mock).mockClear();
  w.files.set(HISTORY_PATH, JSON.stringify({
    ...w.history(),
    entries: w.history().entries.map(e => ({...e, rect: {...e.rect, right: e.rect.right + 40}})),
  }));
  expect(await runEdit('lighter', w.deps)).toMatchObject({kind: 'edited'});
  expect(w.deps.preview).toHaveBeenCalledTimes(1);
  expect((w.native.edit as jest.Mock).mock.calls[1][1]).toContain('/preview-');
});

test('the done line names where each step of the press went (#134)', async () => {
  const w = world();
  const lines: string[] = [];
  w.deps.log = line => lines.push(line);
  await runEdit('enhance', w.deps);
  await runEdit('lighter', w.deps);
  await runEdit('undo', w.deps);
  expect(lines).toEqual([
    expect.stringMatching(
      /^enhance: done in \d+ ms; steps lasso \d+, history \d+, page \d+, preview \d+, native \d+, modify \d+, save \d+, remove \d+$/,
    ),
    expect.stringMatching(
      /^lighter: done in \d+ ms; steps lasso \d+, history \d+, page \d+, native \d+, modify \d+, save \d+, remove \d+$/,
    ),
    expect.stringMatching(/^undo: done in \d+ ms; steps lasso \d+, history \d+, page \d+, modify \d+, save \d+$/),
  ]);
});

test('Crop cuts to its box and keeps the kept area where it was on the page (#132)', async () => {
  const w = world();
  const box = {left: 40, top: 30, width: 120, height: 100};
  const done = await runEdit('crop', w.deps, {...NO_OPTIONS, box});
  expect(done.kind).toBe('edited');
  expect(w.native.crop).toHaveBeenCalledWith(
    expect.stringContaining('/preview-'),
    expect.stringMatching(/-original\.png$/),
    w.modified[0].path,
    400,
    300,
    40,
    30,
    120,
    100,
  );
  expect(w.native.edit).not.toHaveBeenCalled();
  expect(w.modified[0].rect).toEqual({left: 140, top: 230, right: 260, bottom: 330});
  // Undo brings the whole picture back at its old place.
  expect(await runEdit('undo', w.deps)).toMatchObject({kind: 'edited'});
  expect(w.modified[1].rect).toEqual(RECT);
});

test('Crop without its box fails before anything is read or written (#132)', async () => {
  const w = world();
  expect(await runEdit('crop', w.deps)).toEqual({kind: 'failed', why: 'Crop has no box'});
  expect(w.deps.preview).not.toHaveBeenCalled();
  expect(w.modified).toEqual([]);
});

test('Erase sends its marks and keeps the picture in place, with Undo (#134)', async () => {
  const w = world();
  const marks = {points: [10, 20, 30, 40, 50.5, 60], ends: [1, 3]};
  const done = await runEdit('erase', w.deps, {...NO_OPTIONS, marks});
  expect(done.kind).toBe('edited');
  expect(w.native.erase).toHaveBeenCalledWith(
    expect.stringContaining('/preview-'),
    expect.stringMatching(/-original\.png$/),
    w.modified[0].path,
    400,
    300,
    marks.points,
    marks.ends,
  );
  expect(w.native.edit).not.toHaveBeenCalled();
  expect(w.modified[0].rect).toEqual(RECT);
  expect(await runEdit('undo', w.deps)).toMatchObject({kind: 'edited'});
  expect(w.modified[1].rect).toEqual(RECT);
});

test('Erase without its marks fails before anything is read or written (#134)', async () => {
  const w = world();
  expect(await runEdit('erase', w.deps)).toEqual({kind: 'failed', why: 'Erase has no marks'});
  expect(w.deps.preview).not.toHaveBeenCalled();
  expect(w.modified).toEqual([]);
});

test('Enhance scales a picture wider than the page down to its width', async () => {
  const w = world();
  w.element.picture.rect = {left: 0, top: 0, right: 3000, bottom: 1500};
  await runEdit('enhance', w.deps);
  expect(w.modified[0].rect).toEqual({left: 0, top: 0, right: 1920, bottom: 960});
});

test('a lasso that is not one picture changes nothing', async () => {
  const w = world();
  (w.deps.lassoElements as jest.Mock).mockResolvedValueOnce(ok([{type: 0}]));
  expect(await runEdit('enhance', w.deps)).toMatchObject({kind: 'nothing'});
  (w.deps.lassoElements as jest.Mock).mockResolvedValueOnce(ok([w.element, w.element]));
  expect(await runEdit('enhance', w.deps)).toMatchObject({kind: 'nothing'});
  expect(w.modified).toEqual([]);
  expect(w.files.size).toBe(0);
});

test('a failed edit or replace leaves the page and the history as they were', async () => {
  const w = world();
  (w.native.edit as jest.Mock).mockResolvedValueOnce(fail(MODULE_CODE, 'too large', 'TOO_LARGE'));
  expect(await runEdit('enhance', w.deps)).toMatchObject({kind: 'failed'});
  (w.deps.modify as jest.Mock).mockResolvedValueOnce(fail(THROWN_CODE, 'refused'));
  expect(await runEdit('darker', w.deps)).toMatchObject({kind: 'failed'});
  expect(w.modified).toEqual([]);
  expect(w.files.has(HISTORY_PATH)).toBe(false);
  expect(w.pngs()).toEqual([]);
});

test('a delete the host refuses is logged and the edit still lands (#182)', async () => {
  const w = world();
  const lines: string[] = [];
  w.deps.log = line => lines.push(line);
  (w.native.deleteFile as jest.Mock).mockResolvedValue(
    fail(MODULE_CODE, 'IO: java.lang.SecurityException: has no DELETE permission', 'IO'),
  );
  expect(await runEdit('enhance', w.deps)).toMatchObject({kind: 'edited'});
  expect(lines).toContainEqual(
    expect.stringMatching(/^delete .*\/preview-\d+\.png: .*no DELETE permission$/),
  );
});

test('a history file that is not Retouch\'s is never written over', async () => {
  const w = world();
  w.files.set(HISTORY_PATH, 'not json');
  expect(await runEdit('enhance', w.deps)).toMatchObject({kind: 'failed'});
  expect(w.files.get(HISTORY_PATH)).toBe('not json');
  expect(w.modified).toEqual([]);
});

test('Rotate puts the turned picture at the same top left, and Undo turns it back (#131)', async () => {
  const w = world();
  (w.native.edit as jest.Mock).mockImplementationOnce(
    async (_edit, _src, before, dest, width, height) => {
      w.files.set(before, 'png');
      w.files.set(dest, 'png');
      return ok({width: height, height: width, left: 0, top: 0, ms: 5});
    },
  );
  expect(await runEdit('rotate', w.deps)).toMatchObject({kind: 'edited'});
  expect((w.native.edit as jest.Mock).mock.calls[0][0]).toBe('rotate');
  expect(w.modified[0].path).toMatch(/-rotate\.png$/);
  expect(w.modified[0].rect).toEqual({left: 100, top: 200, right: 400, bottom: 600});
  expect(await runEdit('undo', w.deps)).toMatchObject({kind: 'edited'});
  expect(w.modified[1].rect).toEqual(RECT);
});

test('Trim keeps the picture where it was on the page, less its margin (#132)', async () => {
  const w = world();
  (w.native.edit as jest.Mock).mockImplementationOnce(
    async (_edit, _src, before, dest) => {
      w.files.set(before, 'png');
      w.files.set(dest, 'png');
      return ok({width: 300, height: 200, left: 40, top: 30, ms: 5});
    },
  );
  expect(await runEdit('trim', w.deps)).toMatchObject({kind: 'edited'});
  expect(w.modified[0].rect).toEqual({
    left: 140,
    top: 230,
    right: 440,
    bottom: 430,
  });
  const [original, trimmed] = w.history().entries[0].states;
  expect(trimmed).toEqual({
    path: w.modified[0].path,
    width: 300,
    height: 200,
    left: 140,
    top: 230,
  });
  expect(original).toMatchObject({
    left: 100,
    top: 200,
    width: 400,
    height: 300,
  });
  // Undo puts the untrimmed picture back where it was, not at the trimmed top left.
  expect(await runEdit('undo', w.deps)).toMatchObject({kind: 'edited'});
  expect(w.modified[1].rect).toEqual(RECT);
});

test('Document runs as a pixel edit and is recorded in the history (#137)', async () => {
  const w = world();
  (w.native.edit as jest.Mock).mockImplementationOnce(
    async (_edit, _src, before, dest) => {
      w.files.set(before, 'png');
      w.files.set(dest, 'png');
      // The warp straightens the page to a smaller upright rectangle.
      return ok({width: 320, height: 240, left: 0, top: 0, ms: 5, quad: '12,9 380,4 391,290 8,296'});
    },
  );
  const lines: string[] = [];
  w.deps.log = line => lines.push(line);
  const done = await runEdit('document', w.deps);
  expect(done).toMatchObject({kind: 'edited', edit: 'document'});
  // The page quad the Java side found is logged, so a device round can check it (#137).
  expect(lines).toEqual([expect.stringMatching(/^document: done in \d+ ms; page quad 12,9 380,4 391,290 8,296; steps /)]);
  expect(w.native.edit).toHaveBeenCalledWith(
    'document',
    expect.stringContaining('/preview-'),
    expect.stringMatching(/-original\.png$/),
    expect.stringMatching(/-document\.png$/),
    400,
    300,
    1920,
    false,
    false,
  );
  const [, straightened] = w.history().entries[0].states;
  expect(straightened).toMatchObject({width: 320, height: 240});
});

test('A style passes its options to the Java side and is recorded as an edit (#133)', async () => {
  const w = world();
  const done = await runEdit('line_art', w.deps, {transparent: true, thick: true});
  expect(done).toMatchObject({kind: 'edited', edit: 'line_art'});
  expect(w.native.edit).toHaveBeenCalledWith(
    'line_art',
    expect.stringContaining('/preview-'),
    expect.stringMatching(/-original\.png$/),
    expect.stringMatching(/-line_art\.png$/),
    400,
    300,
    1920,
    true,
    true,
  );
  expect(await runEdit('undo', w.deps)).toMatchObject({kind: 'edited'});
});

// The SDK's own check of modifyPageElements' elements (sn-plugin-lib 0.2.3 VerifyUtils), which
// refused the lassoed picture's pageNum below 0 with 107 on beta 7 (#170). Required, not imported,
// so tsc never type-checks the SDK's own source; its element model needs the tablet's module.
jest.mock('../../node_modules/sn-plugin-lib/src/module/NativePluginAPI', () => ({}));
const {ElementSchema, verifyParams} =
  require('../../node_modules/sn-plugin-lib/src/sdk/utils/VerifyUtils') as {
    ElementSchema: object;
    verifyParams(schema: object, params: unknown, options: object): void;
  };

test.each(['enhance', 'undo'] as const)(
  '%s writes the page it read into pageNum, so the SDK takes a lassoed pageNum below 0 (#170)',
  async edit => {
    const w = world();
    (w.element as {pageNum?: number}).pageNum = -1;
    w.deps.pageNum = async () => ok(9);
    const pages: number[] = [];
    const modify = w.deps.modify;
    w.deps.modify = jest.fn(async (elements, page, layer) => {
      verifyParams({elements: {type: 'array', required: true, items: ElementSchema}}, {elements}, {
        allowUnknown: true,
        rootName: 'modifyPageElements',
      });
      pages.push((elements[0] as {pageNum: number}).pageNum);
      return modify(elements, page, layer);
    });
    if (edit === 'undo') {
      expect((await runEdit('enhance', w.deps)).kind).toBe('edited');
      (w.element as {pageNum?: number}).pageNum = -1;
    }
    expect((await runEdit(edit, w.deps)).kind).toBe('edited');
    expect(pages.every(page => page === 9)).toBe(true);
  },
);

describe('an edit on the editor picture, found among what the lasso holds (#522)', () => {
  const ink = {type: 0, numInPage: 9};

  test('ink in the lasso: a picture Retouch edited before is edited from its own state, ink left alone', async () => {
    const w = world();
    await runEdit('enhance', w.deps);
    const shown = w.modified[0].path;
    (w.deps.lassoElements as jest.Mock).mockResolvedValue(ok([ink, w.element]));
    (w.deps.preview as jest.Mock).mockClear();
    const done = await runEdit('invert', w.deps, {...NO_OPTIONS, target: RECT});
    expect(done.kind).toBe('edited');
    // No lasso preview: it would draw the ink into the picture (#130).
    expect(w.deps.preview).not.toHaveBeenCalled();
    expect(w.native.edit).toHaveBeenLastCalledWith(
      'invert', shown, '', expect.stringMatching(/-invert\.png$/), 400, 300, 1920, false, false,
    );
    const written = (w.deps.modify as jest.Mock).mock.calls[1][0] as object[];
    expect(written).toHaveLength(1);
    expect((written[0] as {type: number}).type).toBe(PICTURE_TYPE);
    // The state the edit read stays: the history still lists it for Undo.
    expect(w.files.has(shown)).toBe(true);
    expect(w.history().entries[0].states.map(s => s.path)).toContain(shown);
  });

  test('ink in the lasso on a picture never edited: its own PNG comes from the saved note, ink left alone', async () => {
    const w = world();
    (w.deps.lassoElements as jest.Mock).mockResolvedValue(ok([w.element, ink]));
    (w.native.notePicture as jest.Mock).mockImplementation(async (...args: unknown[]) => {
      const dest = args[10] as string;
      w.files.set(dest, 'png');
      return ok({path: dest, ms: 40});
    });
    const done = await runEdit('invert', w.deps, {...NO_OPTIONS, target: RECT});
    expect(done.kind).toBe('edited');
    expect(w.native.notePicture).toHaveBeenCalledWith(
      // At the picture's size on the page, 400 x 300, as a lasso preview is: the note may keep a
      // small picture at its source size.
      '/Note/a.note', 0, 1920, 100, 200, 500, 500, FRAME_TOLERANCE, 400, 300, expect.stringMatching(/-note\.png$/),
    );
    // Never the lasso preview, which would draw the ink into the picture (#130).
    expect(w.deps.preview).not.toHaveBeenCalled();
    const noted = (w.native.notePicture as jest.Mock).mock.calls[0][10] as string;
    expect(w.native.edit).toHaveBeenLastCalledWith(
      'invert', noted, expect.stringMatching(/-original\.png$/), expect.stringMatching(/-invert\.png$/), 400, 300, 1920, false, false,
    );
    const written = (w.deps.modify as jest.Mock).mock.calls[0][0] as object[];
    expect(written).toHaveLength(1);
    expect((written[0] as {type: number}).type).toBe(PICTURE_TYPE);
    // The copy read from the note goes with the edit's other temporary files.
    expect(w.files.has(noted)).toBe(false);
  });

  test('ink in the lasso on a picture the saved note does not hold: nothing runs and it says why', async () => {
    const w = world();
    (w.deps.lassoElements as jest.Mock).mockResolvedValue(ok([w.element, ink]));
    const done = await runEdit('invert', w.deps, {...NO_OPTIONS, target: RECT});
    expect(done).toEqual({kind: 'nothing', why: INK_ON_PICTURE});
    expect(w.deps.preview).not.toHaveBeenCalled();
    expect(w.modified).toEqual([]);
  });

  test('ink in the lasso and a note the reader cannot read: nothing runs, and the log says why', async () => {
    const w = world();
    (w.deps.lassoElements as jest.Mock).mockResolvedValue(ok([w.element, ink]));
    (w.native.notePicture as jest.Mock).mockResolvedValue(
      fail(MODULE_CODE, 'picture 2 holds no data where its PNG is kept', 'NOTE_FORMAT'),
    );
    const done = await runEdit('invert', w.deps, {...NO_OPTIONS, target: RECT});
    expect(done).toEqual({kind: 'nothing', why: INK_ON_PICTURE});
    expect(w.deps.preview).not.toHaveBeenCalled();
    expect(w.modified).toEqual([]);
    expect((w.deps.log as jest.Mock).mock.calls.flat().join('\n')).toContain('holds no data where its PNG is kept');
  });

  test('no picture at the target: the picture is gone and nothing runs', async () => {
    const w = world();
    (w.deps.lassoElements as jest.Mock).mockResolvedValue(ok([ink]));
    const done = await runEdit('enhance', w.deps, {...NO_OPTIONS, target: RECT});
    expect(done).toEqual({kind: 'nothing', why: PICTURE_GONE});
    expect(w.modified).toEqual([]);
  });

  test('of two overlapping pictures the one that matches the target is taken, never the first', () => {
    const other = {type: PICTURE_TYPE, picture: {rect: {left: 150, top: 250, right: 450, bottom: 450}}};
    const mine = {type: PICTURE_TYPE, picture: {rect: {...RECT}}};
    expect(pictureAt([other, ink, mine], RECT)).toBe(mine);
    // A Mac-inserted picture's stored box reaches past its frame (registry, #324).
    const frame = {left: 720, top: 1120, right: 1200, bottom: 1440};
    const box = {left: 720, top: 1120, right: 1428, bottom: 1668};
    const stored = {type: PICTURE_TYPE, picture: {rect: box}};
    expect(pictureAt([stored], frame)).toBe(stored);
    expect(FRAME_TOLERANCE).toBeGreaterThanOrEqual(1428 - 1200);
    expect(pictureAt([stored], {left: 0, top: 0, right: 100, bottom: 100})).toBeNull();
  });
});
