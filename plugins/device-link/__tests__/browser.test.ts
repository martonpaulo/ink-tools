/** Ink Pages' browser extension over Wi-Fi (#972): what each decrypted request does, and the receive loop. */
import {ActionRefused} from '@ink-tools/sn-adapter/official';
import {copy} from '../src/copy';
import {MAX_FILE_BYTES} from '../src/localsend/protocol';
import {handleBrowser, serveBrowser} from '../src/receive/browser';
import {clearPairing, onPairing, pairingLine} from '../src/receive/pairing';
import {receiveOne, resetPlacedForTests} from '../src/receive/receive';
import {fakeNote} from '../test-support/fakeNote';
import {fakeRelay} from '../test-support/fakeRelay';

const NOTE = '/storage/emulated/0/Note/Tests/Plans.note';
const BASE = 'ab'.repeat(32);
const log = () => {};

function served() {
  const actions = {
    edit: jest.fn(async () => ({line: 'DeviceLink: edit: 1 operations applied', results: [{ok: true}], written: 1})),
    editResult: jest.fn(async () => ({line: 'DeviceLink: edit-result: done', state: 'done'})),
    current: jest.fn(async () => ({line: 'DeviceLink: current: page 2', openNote: NOTE, page: 2})),
  };
  serveBrowser(actions);
  return actions;
}

const parsed = (answer: {body: string}) => JSON.parse(answer.body);

afterEach(clearPairing);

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
  const shown: string[] = [];
  const stop = onPairing(next => next !== null && shown.push(next.text));
  await receiveOne(api, host, 'Supernote', () => {}, undefined, undefined, line => lines.push(line));
  stop();
  // The pairing's lines go to the view, never through the item callback that closes it (#977).
  expect(lines).toEqual([]);
  expect(shown).toEqual([copy.browserCode('042917'), copy.browserPaired, copy.browserPairLocked]);
  expect(pairingLine()).toEqual({text: copy.browserPairLocked, ends: true});
  expect(calls.browserAnswers).toEqual([['7', JSON.stringify({status: 200, ok: true, openNote: NOTE, page: 2}), null, false]]);
  // The log names the request and its status, never its body or a path.
  expect(logged.filter(line => line.startsWith('browser:'))).toEqual(['browser: page answered 200']);
});
