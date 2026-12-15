/** Smart Pen's needs through ui-kit's shared checkers (#866). */
import {knownFailureLine} from '@ink-tools/ui-kit';
import {PERMISSION_FILE_READ, PERMISSION_FILE_WRITE} from '@ink-tools/sn-adapter/official';
import {checkModules, forgetRequests, grantedOrUnasked, noteRequest} from '../src/needs';

const LINE = 'On, but not running: allow Read Files and Modify Files in Settings\u00A0> Apps\u00A0> Plugins\u00A0> Smart Pen\u00A0> Permissions.';

afterEach(forgetRequests);

test('a refused file permission is the status line of each module that writes to the note; Gestures declares none', async () => {
  const needs = await checkModules({granted: async permission => permission === PERMISSION_FILE_WRITE});
  for (const id of ['text', 'shapes', 'table'] as const) {
    expect(knownFailureLine(needs[id] ?? [])).toBe(LINE);
  }
  expect(needs.gestures).toEqual([]);
});

test('every permission granted adds no line, and each permission is read once', async () => {
  const granted = jest.fn(async (_permission: string) => true);
  const needs = await checkModules({granted});
  expect(Object.values(needs).map(results => knownFailureLine(results ?? []))).toEqual([null, null, null, null]);
  expect(granted.mock.calls.map(([permission]) => permission).sort()).toEqual([PERMISSION_FILE_READ, PERMISSION_FILE_WRITE].sort());
});

test('a host that cannot answer leaves the need unknown, never a failure line', async () => {
  const needs = await checkModules({granted: async () => {
    throw new Error('hasPermission FILE:READ: host busy');
  }});
  expect(needs.text?.[0]?.state.status).toBe('unknown');
  expect(knownFailureLine(needs.text ?? [])).toBeNull();
});

test('a permission not yet asked («Ask Every Time») stops nothing; only a refused request does, until granted', async () => {
  const notHeld = async () => ({ok: true as const, value: false});
  await expect(grantedOrUnasked(PERMISSION_FILE_WRITE, notHeld)).resolves.toBe(true);
  noteRequest(PERMISSION_FILE_WRITE, {ok: true, value: 0});
  await expect(grantedOrUnasked(PERMISSION_FILE_WRITE, notHeld)).resolves.toBe(false);
  noteRequest(PERMISSION_FILE_WRITE, {ok: true, value: 1});
  await expect(grantedOrUnasked(PERMISSION_FILE_WRITE, notHeld)).resolves.toBe(true);
});
