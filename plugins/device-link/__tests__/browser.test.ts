/** Ink Pages' browser extension over Wi-Fi (#972): what each decrypted request does, and the receive loop. */
import {ActionRefused} from '@ink-tools/sn-adapter/official';
import {clearPairing, onPairingNotice} from '../src/receive/pairingNotice';
import {copy} from '../src/copy';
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
