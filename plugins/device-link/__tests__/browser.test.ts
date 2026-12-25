/** Ink Pages' browser extension over Wi-Fi (#972): what each decrypted request does, and the receive loop. */
import {ActionRefused} from '@ink-tools/sn-adapter/official';
import {clearPairing, onPairingNotice} from '../src/receive/pairingNotice';
import {copy} from '../src/copy';
import {EDITOR_FOLDER, parseRequest} from '../src/editor/operations';
import {MAX_FILE_BYTES} from '../src/localsend/protocol';
import {handleBrowser, serveBrowser} from '../src/receive/browser';
import {receiveOne, resetPlacedForTests} from '../src/receive/receive';
import {fakeNote} from '../test-support/fakeNote';
import {fakeRelay} from '../test-support/fakeRelay';

const NOTE = '/storage/emulated/0/Note/Tests/Plans.note';
const BASE = 'ab'.repeat(32);
const log = () => {};

/** A tablet's Note folder for `listFolder`: each folder's entries by its path, the rest missing. */
const FOLDERS: Record<string, {path: string; folder: boolean}[]> = {
  '/storage/emulated/0/Note/': [
    {path: '/storage/emulated/0/Note/Tests', folder: true},
    {path: '/storage/emulated/0/Note/Diary.note', folder: false},
    {path: '/storage/emulated/0/Note/cover.png', folder: false},
  ],
  '/storage/emulated/0/Note/Tests/': [{path: NOTE, folder: false}],
};

function served() {
  const actions = {
    listFolder: jest.fn(async (path: string) =>
      Object.hasOwn(FOLDERS, path) ? {ok: true as const, value: FOLDERS[path]} : {ok: false as const, code: -1, message: 'Dir is not exists'},
    ),
    edit: jest.fn(async () => ({line: 'DeviceLink: edit: 1 operations applied', results: [{ok: true}], written: 1})),
    editResult: jest.fn(async () => ({line: 'DeviceLink: edit-result: done', state: 'done'})),
    current: jest.fn(async () => ({line: 'DeviceLink: current: page 2', openNote: NOTE, page: 2})),
  };
  serveBrowser(actions);
  return actions;
}

const parsed = (answer: {body: string}) => JSON.parse(answer.body);

beforeEach(() => {
  resetPlacedForTests();
  serveBrowser(null);
});

test('a pull answers the note in the same request, its file sent after the JSON', async () => {
  const {api} = fakeRelay({fileInfo: jest.fn(async () => ({size: 12, sha256: BASE}))});
  const answer = await handleBrowser(api, JSON.stringify({request: 'pull', path: NOTE}), log);
  expect(parsed(answer)).toEqual({status: 200, bytes: 12, sha256: BASE});
  expect(answer.file).toBe(NOTE);
  expect(answer.forget).toBe(false);
});

test('a pull of anything but a note, a missing note or one too large sends no file', async () => {
  const outside = await handleBrowser(fakeRelay().api, JSON.stringify({request: 'pull', path: '/storage/emulated/0/Note/../x.note'}), log);
  expect([parsed(outside).status, outside.file]).toEqual([400, null]);
  const missing = fakeRelay({fileInfo: jest.fn(async () => Promise.reject(new Error('gone')))});
  const gone = await handleBrowser(missing.api, JSON.stringify({request: 'pull', path: NOTE}), log);
  expect([parsed(gone).status, gone.file]).toEqual([404, null]);
  const large = fakeRelay({fileInfo: jest.fn(async () => ({size: MAX_FILE_BYTES + 1, sha256: BASE}))});
  const big = await handleBrowser(large.api, JSON.stringify({request: 'pull', path: NOTE}), log);
  expect([parsed(big).status, big.file]).toEqual([413, null]);
});

// #493: the extension lists the tablet's notes, and asks whether one changed with no pull.
test('a list answers every note under the Note folder, by its path from that folder', async () => {
  const actions = served();
  const answer = await handleBrowser(fakeRelay().api, JSON.stringify({request: 'list'}), log);
  expect(parsed(answer)).toEqual({status: 200, folder: '/storage/emulated/0/Note/', notes: ['Diary.note', 'Tests/Plans.note'], more: false});
  expect(answer.file).toBeNull();
  expect(actions.listFolder).toHaveBeenCalledTimes(2);
});

test('a list that does not fit one answer says there is more, and a folder that fails is not left out in silence', async () => {
  const actions = served();
  const many = Array.from({length: 5000}, (_, at) => ({path: `/storage/emulated/0/Note/A note with a long name ${at}.note`, folder: false}));
  actions.listFolder.mockImplementationOnce(async () => ({ok: true as const, value: many}));
  const long = parsed(await handleBrowser(fakeRelay().api, JSON.stringify({request: 'list'}), log));
  expect([long.status, long.more]).toEqual([200, true]);
  expect(JSON.stringify(long).length).toBeLessThanOrEqual(60 * 1024);
  actions.listFolder.mockImplementationOnce(async () => ({ok: false as const, code: -1, message: 'refused'}));
  expect(parsed(await handleBrowser(fakeRelay().api, JSON.stringify({request: 'list'}), log))).toEqual({status: 500, ok: false, message: 'refused'});
});

test('a look answers the note\'s SHA-256 and sends no file', async () => {
  const {api} = fakeRelay({fileInfo: jest.fn(async () => ({size: 12, sha256: BASE}))});
  const answer = await handleBrowser(api, JSON.stringify({request: 'look', path: NOTE}), log);
  expect(parsed(answer)).toEqual({status: 200, sha256: BASE});
  expect(answer.file).toBeNull();
  const missing = fakeRelay({fileInfo: jest.fn(async () => Promise.reject(new Error('gone')))});
  expect(parsed(await handleBrowser(missing.api, JSON.stringify({request: 'look', path: NOTE}), log)).status).toBe(404);
  expect(parsed(await handleBrowser(api, JSON.stringify({request: 'look', path: '/storage/emulated/0/x.note'}), log)).status).toBe(400);
});

test('the open page is answered from the action `current`', async () => {
  const actions = served();
  const answer = await handleBrowser(fakeRelay().api, JSON.stringify({request: 'page'}), log);
  expect(parsed(answer)).toEqual({status: 200, ok: true, openNote: NOTE, page: 2});
  expect(actions.current).toHaveBeenCalledTimes(1);
});

test('an edit made on the same copy runs and its answer comes back', async () => {
  const actions = served();
  const {api} = fakeRelay({fileInfo: jest.fn(async () => ({size: 12, sha256: BASE}))});
  const args = {path: NOTE, ops: [{op: 'deleteElements', page: 0, nums: [3]}], edit: 'c'.repeat(32)};
  const answer = await handleBrowser(api, JSON.stringify({request: 'edit', args, base: BASE}), log);
  expect(actions.edit).toHaveBeenCalledWith(args);
  expect(parsed(answer)).toEqual({status: 200, ok: true, results: [{ok: true}], written: 1});
});

// #995: a picture moves only with its file, so its PNG comes in the edit and is a file while the edit runs.
const PNG = 'iVBORw0KGgoAAAA=';
const RECT = {left: 10, top: 20, right: 110, bottom: 220};
const moved = (picture: object) => ({
  path: NOTE,
  ops: [{op: 'modifyElements', page: 0, num: 1, rect: RECT}, {op: 'modifyElements', page: 0, num: 2, rect: RECT, ...picture}],
  edit: 'c'.repeat(32),
});

test('the PNG of a moved picture is a file the helper reads, gone once the edit ends', async () => {
  const FILE = `${EDITOR_FOLDER}browser-1.png`;
  for (const refused of [false, true]) {
    const actions = served();
    const {api, native, calls} = fakeRelay({writePart: jest.fn(async () => true)});
    actions.edit.mockImplementationOnce(async () => {
      expect(native.writePart).toHaveBeenCalledWith(FILE, PNG, 0);
      expect(calls.removed).toEqual([]);
      if (refused) {
        throw new ActionRefused('no', undefined, {refusal: 'no-element', written: 0});
      }
      return {line: '', results: [], written: 1};
    });
    const answer = await handleBrowser(api, JSON.stringify({request: 'edit', args: moved({png: PNG})}), log);
    expect(parsed(answer).status).toBe(refused ? 422 : 200);
    expect(actions.edit).toHaveBeenCalledWith(moved({file: FILE}));
    // The helper takes the request as it comes: the name is one it reads.
    expect(() => parseRequest(moved({file: FILE}))).not.toThrow();
    expect(calls.removed).toEqual([FILE]);
  }
});

// #264: a picture inserted from the browser comes with its PNG on its element, a file while the edit runs.
const inserted = (picture: object) => ({
  path: NOTE,
  ops: [{op: 'insertElements', page: 0, elements: [{kind: 'picture', rect: RECT, ...picture}]}],
  edit: 'd'.repeat(32),
});

test('the PNG of an inserted picture is a file the helper reads, gone once the edit ends', async () => {
  const FILE = `${EDITOR_FOLDER}browser-0-0.png`;
  const actions = served();
  const {api, native, calls} = fakeRelay({writePart: jest.fn(async () => true)});
  actions.edit.mockImplementationOnce(async () => {
    expect(native.writePart).toHaveBeenCalledWith(FILE, PNG, 0);
    return {line: '', results: [], written: 1};
  });
  const answer = await handleBrowser(api, JSON.stringify({request: 'edit', args: inserted({png: PNG})}), log);
  expect(parsed(answer).status).toBe(200);
  expect(actions.edit).toHaveBeenCalledWith(inserted({file: FILE}));
  expect(() => parseRequest(inserted({file: FILE}))).not.toThrow();
  expect(calls.removed).toEqual([FILE]);
  // A picture that is no PNG, or names a file too, runs nothing.
  for (const bad of [{png: 'AQID'}, {png: PNG, file: `${EDITOR_FOLDER}x.png`}]) {
    const other = fakeRelay();
    expect(parsed(await handleBrowser(other.api, JSON.stringify({request: 'edit', args: inserted(bad)}), log))).toEqual({status: 400, refusal: 'bad-request'});
    expect(other.native.writePart).not.toHaveBeenCalled();
  }
});

test('a picture that is no PNG, names a file too, or does not write runs nothing', async () => {
  const actions = served();
  for (const bad of [{png: 7}, {png: 'AQID'}, {png: `${PNG}!`}, {png: PNG, file: `${EDITOR_FOLDER}x.png`}]) {
    const {api, native} = fakeRelay();
    expect(parsed(await handleBrowser(api, JSON.stringify({request: 'edit', args: moved(bad)}), log))).toEqual({status: 400, refusal: 'bad-request'});
    expect(native.writePart).not.toHaveBeenCalled();
  }
  const full = fakeRelay({writePart: jest.fn(async () => Promise.reject(new Error('no space')))});
  expect(parsed(await handleBrowser(full.api, JSON.stringify({request: 'edit', args: moved({png: PNG})}), log)).status).toBe(500);
  expect(full.calls.removed).toHaveLength(1);
  expect(actions.edit).not.toHaveBeenCalled();
});

test('an edit on a note that changed since its copy is refused with nothing run', async () => {
  const actions = served();
  const {api} = fakeRelay({fileInfo: jest.fn(async () => ({size: 12, sha256: 'cd'.repeat(32)}))});
  const answer = await handleBrowser(api, JSON.stringify({request: 'edit', args: {path: NOTE, ops: []}, base: BASE}), log);
  expect(parsed(answer)).toEqual({status: 409, refusal: 'changed', ok: false, written: 0});
  expect(actions.edit).not.toHaveBeenCalled();
});

test('a refused edit answers 422 with its named refusal', async () => {
  const actions = served();
  actions.edit.mockRejectedValueOnce(new ActionRefused('pen-down: the pen stayed on the page', undefined, {refusal: 'pen-down', written: 0}));
  const answer = await handleBrowser(fakeRelay().api, JSON.stringify({request: 'edit', args: {path: NOTE, ops: []}}), log);
  expect(parsed(answer)).toMatchObject({status: 422, ok: false, refusal: 'pen-down', written: 0});
});

test('an edit in doubt is asked by its id; forget ends the pairing; anything else is refused', async () => {
  const actions = served();
  const {api} = fakeRelay();
  const known = await handleBrowser(api, JSON.stringify({request: 'edit-result', edit: 'c'.repeat(32)}), log);
  expect(parsed(known)).toEqual({status: 200, ok: true, state: 'done'});
  expect(actions.editResult).toHaveBeenCalledWith({edit: 'c'.repeat(32)});
  const forget = await handleBrowser(api, JSON.stringify({request: 'forget'}), log);
  expect([parsed(forget).status, forget.forget]).toEqual([200, true]);
  for (const text of ['not json', '[]', JSON.stringify({request: 'delete'}), JSON.stringify({request: 'edit', args: {}, base: 'short'})]) {
    expect(parsed(await handleBrowser(api, text, log)).status).toBe(400);
  }
});

test('with no editor served, a request that needs it answers 503', async () => {
  const answer = await handleBrowser(fakeRelay().api, JSON.stringify({request: 'page'}), log);
  expect(parsed(answer)).toEqual({status: 503, refusal: 'no-editor'});
  expect(parsed(await handleBrowser(fakeRelay().api, JSON.stringify({request: 'list'}), log))).toEqual({status: 503, refusal: 'no-editor'});
});

test('the receive shows the code and the pairing, and answers each request by its number', async () => {
  served();
  const {api, calls} = fakeRelay({}, [
    {kind: 'browser-code', code: '042917'},
    {kind: 'browser-ended', paired: true, locked: false},
    {kind: 'browser', seq: '7', body: JSON.stringify({request: 'page'})},
    {kind: 'browser-ended', paired: false, locked: true},
  ]);
  const lines: string[] = [];
  const logged: string[] = [];
  const host = {...fakeNote(), log: (line: string) => logged.push(line)};
  const shown: Array<[string, string]> = [];
  const stop = onPairingNotice(notice => notice !== null && shown.push([notice.phase, notice.text]));
  await receiveOne(api, host, 'Supernote', () => {}, undefined, undefined, line => lines.push(line));
  stop();
  clearPairing();
  // The code and its end stay in the Receive view, never a toast (#977).
  expect(lines).toEqual([]);
  expect(shown).toEqual([
    ['code', copy.browserCode('042917')],
    ['ended', copy.browserPaired],
    ['ended', copy.browserPairLocked],
  ]);
  expect(calls.browserAnswers).toEqual([['7', JSON.stringify({status: 200, ok: true, openNote: NOTE, page: 2}), null, false]]);
  // The log names the request and its status, never its body or a path.
  expect(logged.filter(line => line.startsWith('browser:'))).toEqual(['browser: page answered 200']);
});

// #994: a whole note is saved in parts, written beside the note, and swapped in one step.
describe('saving a whole note', () => {
  const COPY = '/storage/emulated/0/Note/Tests/.Plans.note.part';
  const NEW = 'cd'.repeat(32);
  const ask = (request: object, relay = fakeRelay().api) => handleBrowser(relay, JSON.stringify(request), log);

  test('a part is written at its offset into a hidden copy, and the last one answers the copy as read back', async () => {
    const {api, native} = fakeRelay({fileInfo: jest.fn(async () => ({size: 6, sha256: NEW}))});
    const first = await ask({request: 'stage', path: NOTE, offset: 0, data: 'AQID'}, api);
    expect(parsed(first)).toEqual({status: 200});
    const last = await ask({request: 'stage', path: NOTE, offset: 3, data: 'BAUG', last: true}, api);
    expect(parsed(last)).toEqual({status: 200, bytes: 6, sha256: NEW});
    expect(native.writePart).toHaveBeenNthCalledWith(1, COPY, 'AQID', 0);
    expect(native.writePart).toHaveBeenNthCalledWith(2, COPY, 'BAUG', 3);
    expect(native.fileInfo).toHaveBeenCalledWith(COPY);
  });

  // #1003: the sender's full part, 512 KiB, ends in base64 padding, which is no byte of the note.
  test('a part of exactly 512 KiB is written, and one byte more is refused', async () => {
    const PART = 512 * 1024;
    const full = fakeRelay();
    const data = Buffer.alloc(PART, 7).toString('base64');
    expect(data.endsWith('=')).toBe(true);
    expect(parsed(await ask({request: 'stage', path: NOTE, offset: 0, data}, full.api))).toEqual({status: 200});
    expect(full.native.writePart).toHaveBeenCalledWith(COPY, data, 0);
    const over = fakeRelay();
    const more = Buffer.alloc(PART + 1, 7).toString('base64');
    expect(parsed(await ask({request: 'stage', path: NOTE, offset: 0, data: more}, over.api))).toEqual({status: 400, refusal: 'bad-request'});
    expect(over.native.writePart).not.toHaveBeenCalled();
  });

  test('a part that is not where the copy ends, is too large or is not base64 writes nothing wrong', async () => {
    const off = fakeRelay({writePart: jest.fn(async () => false)});
    expect(parsed(await ask({request: 'stage', path: NOTE, offset: 9, data: 'AQID'}, off.api))).toEqual({status: 409, refusal: 'offset'});
    for (const bad of [{offset: -1, data: 'AQID'}, {offset: 0, data: 'not base64!'}, {offset: 0, data: 7}, {offset: 0, data: 'A'.repeat(800 * 1024)}]) {
      const none = fakeRelay();
      expect(parsed(await ask({request: 'stage', path: NOTE, ...bad}, none.api)).status).toBe(400);
      expect(none.native.writePart).not.toHaveBeenCalled();
    }
    const big = fakeRelay();
    expect(parsed(await ask({request: 'stage', path: NOTE, offset: MAX_FILE_BYTES, data: 'AQID'}, big.api)).status).toBe(413);
    expect(parsed(await ask({request: 'stage', path: '/storage/emulated/0/Note/x.png', offset: 0, data: 'AQID'}, big.api)).status).toBe(400);
    expect(big.native.writePart).not.toHaveBeenCalled();
  });

  /** A tablet whose copy has `NEW` and whose note has `now`, or none; `open` is the note open on it. */
  function tablet(now: string | null, open: string | null = null) {
    const relay = fakeRelay({
      fileInfo: jest.fn(async (path: string) => {
        if (path === COPY) {
          return {size: 3, sha256: NEW};
        }
        if (now === null) {
          throw new Error('gone');
        }
        return {size: 3, sha256: now};
      }),
    });
    const actions = served();
    actions.current.mockImplementation(async () => ({line: '', openNote: open, page: 1}) as never);
    return relay;
  }

  test('a swap puts the copy in the note\'s place only while the note is the one that was read', async () => {
    const swapped = tablet(BASE);
    expect(parsed(await ask({request: 'swap', path: NOTE, part: NEW, replacing: BASE}, swapped.api))).toEqual({status: 200, swapped: true});
    expect(swapped.native.replace).toHaveBeenCalledWith(COPY, NOTE);
    const changed = tablet('ee'.repeat(32));
    expect(parsed(await ask({request: 'swap', path: NOTE, part: NEW, replacing: BASE}, changed.api))).toEqual({status: 409, refusal: 'changed'});
    expect(changed.native.replace).not.toHaveBeenCalled();
  });

  test('a swap of a new note needs no note there, and one that is there stays', async () => {
    const free = tablet(null);
    expect(parsed(await ask({request: 'swap', path: NOTE, part: NEW, replacing: null}, free.api)).status).toBe(200);
    const taken = tablet(BASE);
    expect(parsed(await ask({request: 'swap', path: NOTE, part: NEW, replacing: null}, taken.api)).status).toBe(409);
    expect(taken.native.replace).not.toHaveBeenCalled();
    const gone = tablet(null);
    expect(parsed(await ask({request: 'swap', path: NOTE, part: NEW, replacing: BASE}, gone.api)).status).toBe(409);
  });

  test('a swap is refused for the note that is open on the tablet, and for a copy that is not the one named', async () => {
    const open = tablet(BASE, NOTE);
    expect(parsed(await ask({request: 'swap', path: NOTE, part: NEW, replacing: BASE}, open.api))).toEqual({status: 409, refusal: 'open'});
    expect(open.native.replace).not.toHaveBeenCalled();
    const other = tablet(BASE);
    expect(parsed(await ask({request: 'swap', path: NOTE, part: 'ff'.repeat(32), replacing: BASE}, other.api))).toEqual({status: 404, refusal: 'no-copy'});
    expect(other.native.replace).not.toHaveBeenCalled();
    serveBrowser(null);
    const none = fakeRelay();
    expect(parsed(await ask({request: 'swap', path: NOTE, part: NEW, replacing: BASE}, none.api)).status).toBe(503);
    expect(none.native.replace).not.toHaveBeenCalled();
  });

  test('a discard removes the copy beside the note, and a swap or discard of anything else is refused', async () => {
    const {api, native} = fakeRelay();
    expect(parsed(await ask({request: 'discard', path: NOTE}, api))).toEqual({status: 200});
    expect(native.remove).toHaveBeenCalledWith(COPY);
    expect(parsed(await ask({request: 'discard', path: '/storage/emulated/0/x'}, api)).status).toBe(400);
    expect(parsed(await ask({request: 'swap', path: NOTE, part: 'xyz', replacing: null}, api)).status).toBe(400);
  });
});
