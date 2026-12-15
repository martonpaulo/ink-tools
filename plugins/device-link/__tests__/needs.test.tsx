/** What «Receive in the Background» needs, through ui-kit's shared checkers (#866). */
import React from 'react';
import renderer, {act, ReactTestRenderer} from 'react-test-renderer';
import {knownFailureLine, SwitchRow, type NeedResult} from '@ink-tools/ui-kit';
import {ok, PERMISSION_FILE_DELETE, PERMISSION_FILE_WRITE, PERMISSION_INTERNET} from '@ink-tools/sn-adapter/official';
import {SettingsForm} from '../App';
import {copy} from '../src/copy';
import {checkReceiveNeeds, forgetRequests, grantedOrUnasked} from '../src/needs';
import {ensurePermissions} from '../src/permissions';

jest.mock('@ink-tools/ui-kit', () => require('../test-support/stackedSettings').withStackedSettings());

const LINE = 'On, but not running: allow File write in Settings > Apps > Plugins > Import & Export.';
const noop = () => {};

afterEach(async () => {
  forgetRequests();
  await act(async () => {});
});

test('a refused permission the receive needs names that one permission and where to allow it', async () => {
  const needs = await checkReceiveNeeds({granted: async permission => permission !== PERMISSION_FILE_WRITE});
  expect(knownFailureLine(needs)).toBe(LINE);
  expect(needs.map(need => need.id).join(' ')).not.toMatch(/DELETE/);
});

test('every permission granted adds no line', async () => {
  await expect(checkReceiveNeeds({granted: async () => true}).then(knownFailureLine)).resolves.toBeNull();
});

test('a host that cannot answer leaves the need unknown, never a failure line', async () => {
  const needs = await checkReceiveNeeds({granted: async () => {
    throw new Error('hasPermission: host busy');
  }});
  expect(needs.every(need => need.state.status === 'unknown')).toBe(true);
  expect(knownFailureLine(needs)).toBeNull();
});

test('a permission not yet asked stops nothing; one ensurePermissions saw refused does, a refused delete never', async () => {
  const notHeld = async () => ({ok: true as const, value: false});
  await expect(grantedOrUnasked(PERMISSION_FILE_WRITE, notHeld)).resolves.toBe(true);
  await ensurePermissions({
    has: async permission => ok(permission === PERMISSION_INTERNET),
    request: async permission => ok(permission === PERMISSION_FILE_WRITE ? 0 : 1),
    log: noop,
    refusedBefore: async () => false,
    rememberRefusal: async () => {},
  });
  await expect(grantedOrUnasked(PERMISSION_FILE_WRITE, notHeld)).resolves.toBe(false);
  await expect(grantedOrUnasked(PERMISSION_FILE_DELETE, notHeld)).resolves.toBe(true);
});

async function backgroundRow(background: boolean, receiveNeeds: NeedResult[]) {
  const settings = {fingerprint: 'self', pins: {}, last: null, saved: [], background, deleteRefused: false, insertPicture: true, insertPage: true, addPageToNote: true};
  let tree!: ReactTestRenderer;
  await act(async () => {
    tree = renderer.create(
      <SettingsForm settings={settings} devices={[]} receiveNeeds={receiveNeeds} onChoose={noop} onRemove={noop} onSearch={noop} onBackground={noop} onInsert={noop} onClose={noop} />,
    );
  });
  return tree.root.findAllByType(SwitchRow).find(each => each.props.title === copy.receiveInBackground)!;
}

test('the switch says what stops it while on, and keeps its hint while off (#866)', async () => {
  const needs = await checkReceiveNeeds({granted: async permission => permission !== PERMISSION_FILE_WRITE});
  expect((await backgroundRow(true, needs)).props.subtitle).toBe(LINE);
  expect((await backgroundRow(false, needs)).props.subtitle).toBe(copy.receiveInBackgroundHint);
  expect((await backgroundRow(true, [])).props.subtitle).toBe(copy.receiveInBackgroundHint);
});
