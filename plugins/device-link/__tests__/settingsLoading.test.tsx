/**
 * Settings before its file is read (owner D101 A, D152 A, #528): «Receive in the Background» shows at
 * once with its default, grey and not acting, as every plugin's settings do; never a bare title bar.
 * The search part and «Search Again» are in place too, so nothing moves when the file is read.
 */
import React from 'react';
import renderer, {act, ReactTestRenderer} from 'react-test-renderer';
import {ListRow, RowGroup, SwitchRow, WORKING_TEXT} from '@ink-tools/ui-kit';
import {pressables, shownTexts} from '@ink-tools/ui-kit/problemTest';
import {DEVELOPER_TEXT} from '@ink-tools/ui-kit/controlsCopy';
import {SettingsForm} from '../App';
import {copy} from '../src/copy';
import {BACKGROUND_DEFAULT, INSERT_DEFAULT} from '../src/settings/device';
import {SettingsView} from '../src/SettingsView';
import {fakeRelay} from '../test-support/fakeRelay';
import {StackedSettings} from '../test-support/stackedSettings';
import {QR_CODE_ID} from '@ink-tools/ui-kit/QrCode';

// Every Settings section at once: the panes are ui-kit's, tested there (#710, #715).
jest.mock('@ink-tools/ui-kit', () => require('../test-support/stackedSettings').withStackedSettings());

const noop = () => {};

// About reads the Developer Tools switch once mounted (#766): let that read land before the test ends.
afterEach(async () => {
  await act(async () => {});
});

type Form = React.ComponentProps<typeof SettingsForm>;

/** The Settings form with these settings and devices, every handler a no-op. */
function mountForm(settings: Form['settings'], devices: Form['devices'], nothingSent = false): ReactTestRenderer {
  let tree!: ReactTestRenderer;
  act(() => {
    tree = renderer.create(
      <SettingsForm
        settings={settings}
        devices={devices}
        nothingSent={nothingSent}
        onChoose={noop}
        onRemove={noop}
        onSearch={noop}
        onBackground={noop}
        onInsert={noop}
        onClose={noop}
      />,
    );
  });
  return tree;
}

test('the switch shows its default, disabled, while the settings are not read (#528)', () => {
  const tree = mountForm(null, null);
  // About's «Show Developer Tools» (#766) is not a device-link setting.
  const [row, ...inserts] = tree.root.findAllByType(SwitchRow).filter(each => each.props.title !== DEVELOPER_TEXT.show);
  expect(row.props.title).toBe(copy.receiveInBackground);
  expect(row.props.value).toBe(BACKGROUND_DEFAULT);
  expect(row.props.disabled).toBe(true);
  // The insert buttons' switches (#710): at their default, on, and not acting until the file is read.
  expect(inserts.map(each => each.props.title)).toEqual([copy.insertPictureButton, copy.insertPageButton, copy.addPageButton]);
  expect(inserts.every(each => each.props.value === INSERT_DEFAULT && each.props.disabled === true)).toBe(true);
  expect(shownTexts(tree.root)).toContain(copy.searching);
  const searchAgain = pressables(tree.root, copy.searchAgain);
  expect(searchAgain.length).toBeGreaterThan(0);
  expect(searchAgain.every(button => button.props.disabled === true)).toBe(true);
});

test('the waiting and the empty lines are rows, so their words never touch the line under them (#528)', () => {
  const titles = (settings: Form['settings'], devices: Form['devices']) =>
    mountForm(settings, devices).root.findAllByType(ListRow).map(row => row.props.title);
  expect(titles(null, null)).toEqual(expect.arrayContaining([WORKING_TEXT, copy.searching]));
  expect(titles(null, [])).toContain(copy.noDevice);
});

test('«Search Again» waits for the settings after a send found no receiver (#528)', () => {
  const tree = mountForm(null, [], true);
  const searchAgain = pressables(tree.root, copy.searchAgain);
  expect(searchAgain.length).toBeGreaterThan(0);
  expect(searchAgain.every(button => button.props.disabled === true)).toBe(true);
});

test('«Saved Devices» holds its place while the settings are read, so nothing below it moves (#710, D152 A)', () => {
  const captions = (settings: Form['settings']) =>
    mountForm(settings, []).root.findAllByType(RowGroup).map(group => group.props.caption);
  const loaded = {fingerprint: 'self', pins: {}, last: null, saved: [], background: true, deleteRefused: false, insertPicture: true, insertPage: true, addPageToNote: true};
  const before = captions(null);
  expect(before[0]).toBe(copy.savedHeading);
  expect(before).toEqual(captions(loaded));
});

test('Settings has no «Connect an Account» section: Account Sync connects its accounts itself (#791)', async () => {
  const {api} = fakeRelay({});
  let tree!: ReactTestRenderer;
  await act(async () => {
    tree = renderer.create(<SettingsView native={api} close={noop} />);
  });
  await act(async () => {});
  const sections: {key: string; label: string}[] = tree.root.findByType(StackedSettings).props.sections;
  expect(sections.map(section => section.key)).not.toContain('connect');
  expect(sections.map(section => section.label)).not.toContain('Connect an Account');
  expect(tree.root.findAll(node => node.props.nativeID === QR_CODE_ID)).toHaveLength(0);
  await act(async () => tree.unmount());
});
