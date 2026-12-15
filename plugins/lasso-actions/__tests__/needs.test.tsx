/** Lasso Actions' needs through ui-kit's shared checkers (#866). */
import React from 'react';
import {Dimensions, NativeModules} from 'react-native';
import renderer, {act, ReactTestRenderer} from 'react-test-renderer';
import {knownFailureLine, SwitchRow} from '@ink-tools/ui-kit';
import {ok, PERMISSION_FILE_DELETE, PERMISSION_FILE_WRITE} from '@ink-tools/sn-adapter/official';
import App from '../App';
import {copy} from '../src/copy';
import {PRESS_NEEDS} from '../src/image-editing/press';
import {askFilePermissions} from '../src/image-editing/permissions';
import {checkModules, forgetRequests, grantedOrUnasked, IMAGE_FILES} from '../src/needs';
import {resetSettingsForTests} from '../src/profile';
import {resetButtonsForTests} from '../src/buttons';

// A no-break space before each «>», so a wrapped line never starts with one.
const LINE = 'On, but not running: allow Read Files and Modify Files in Settings\u00A0> Apps\u00A0> Plugins\u00A0> Lasso Actions\u00A0> Permissions.';

beforeEach(() => {
  jest.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(() => {
  forgetRequests();
  jest.restoreAllMocks();
});

test('Image Editing declares the permissions its press needs', () => {
  expect([...IMAGE_FILES]).toEqual([...PRESS_NEEDS]);
});

test('a refused file permission is Image Editing\'s status line; the other modules declare none', async () => {
  const needs = await checkModules({granted: async permission => permission !== PERMISSION_FILE_WRITE});
  expect(knownFailureLine(needs.imageEditing ?? [])).toBe(LINE);
  expect([needs.lookup, needs.headings, needs.merge]).toEqual([[], [], []]);
});

test('a host that cannot answer leaves the need unknown, never a failure line', async () => {
  const needs = await checkModules({granted: async () => {
    throw new Error('hasPermission: host busy');
  }});
  expect(needs.imageEditing?.[0]?.state.status).toBe('unknown');
  expect(knownFailureLine(needs.imageEditing ?? [])).toBeNull();
});

test('a permission not yet asked stops nothing; one a press saw refused does, until granted', async () => {
  const notHeld = async () => ({ok: true as const, value: false});
  await expect(grantedOrUnasked(PERMISSION_FILE_WRITE, notHeld)).resolves.toBe(true);
  const answer = {value: 0};
  const deps = {has: jest.fn(async () => ok(false)), request: jest.fn(async () => ok(answer.value)), log: () => {}};
  await askFilePermissions(deps);
  await expect(grantedOrUnasked(PERMISSION_FILE_WRITE, notHeld)).resolves.toBe(false);
  answer.value = 1;
  await askFilePermissions(deps);
  await expect(grantedOrUnasked(PERMISSION_FILE_WRITE, notHeld)).resolves.toBe(true);
  await expect(grantedOrUnasked(PERMISSION_FILE_DELETE, notHeld)).resolves.toBe(true);
});

test('Settings shows the line in the Image Editing row while the module is on (#866)', async () => {
  jest.spyOn(Dimensions, 'get').mockReturnValue({width: 1024, height: 1365.3, scale: 1.875, fontScale: 1});
  NativeModules.LookupFiles = {readText: jest.fn(async () => null), writeText: jest.fn(async () => null)};
  resetSettingsForTests();
  resetButtonsForTests();
  const checkNeeds = () => checkModules({granted: async permission => permission !== PERMISSION_FILE_WRITE});
  let tree!: ReactTestRenderer;
  await act(async () => {
    tree = renderer.create(<App checkNeeds={checkNeeds} />);
  });
  await act(async () => {});
  const row = (title: string) => tree.root.findAllByType(SwitchRow).find(each => each.props.title === title)!;
  expect(row(copy['module.imageEditing']).props.subtitle).toBe(LINE);
  expect(row(copy['module.lookup']).props.subtitle).toBe(copy['module.lookupNote']);
  await act(async () => tree.unmount());
});
