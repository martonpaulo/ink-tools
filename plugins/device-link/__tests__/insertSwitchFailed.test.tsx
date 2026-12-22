/**
 * A failed insert switch in Settings (#861): the switch goes back to what the tablet holds, and the
 * reason stays in the switch's own row, not only in a toast that leaves by itself.
 */
import React from 'react';
import renderer, {act, ReactTestRenderer} from 'react-test-renderer';
import {SwitchRow} from '@ink-tools/ui-kit';
import {showToast} from '@ink-tools/ui-kit/toast';
import {copy} from '../src/copy';
import {SettingsView} from '../src/SettingsView';
import {fakeRelay} from '../test-support/fakeRelay';

// Every Settings section at once: the panes are ui-kit's, tested there (#710, #715).
jest.mock('@ink-tools/ui-kit', () => require('../test-support/stackedSettings').withStackedSettings());
jest.mock('@ink-tools/ui-kit/toast', () => ({...jest.requireActual('@ink-tools/ui-kit/toast'), showToast: jest.fn()}));

const saved = {
  fingerprint: 'self',
  pins: {},
  last: null,
  saved: [],
  background: false,
  deleteRefused: false,
  insertPicture: true,
  insertPage: true,
  addPageToNote: true,
};

// The view's log lines stay out of the test output.
beforeAll(() => jest.spyOn(console, 'log').mockImplementation(() => {}));
afterAll(() => jest.restoreAllMocks());

function insertRow(view: ReactTestRenderer, title: string) {
  return view.root.findAllByType(SwitchRow).find(row => row.props.title === title)!;
}

test('a switch that cannot be saved goes back and keeps its reason in its row (#861)', async () => {
  // The settings file reads, but every write fails, so the switch cannot be saved.
  const {api} = fakeRelay({
    readText: jest.fn(async () => JSON.stringify(saved)),
    writeText: jest.fn(async () => {
      throw new Error('disk full');
    }),
  });
  let view!: ReactTestRenderer;
  await act(async () => {
    view = renderer.create(<SettingsView native={api} close={() => {}} />);
  });
  await act(async () => {});
  expect(insertRow(view, copy.insertPageButton).props.value).toBe(true);
  await act(async () => insertRow(view, copy.insertPageButton).props.onChange(false));
  await act(async () => {});
  const row = insertRow(view, copy.insertPageButton);
  // The tablet still holds the switch on, and the row says why it did not turn.
  expect(row.props.value).toBe(true);
  expect(row.props.subtitle).toBe(copy.insertSwitchNotSaved);
  expect(showToast).not.toHaveBeenCalledWith(copy.insertSwitchNotSaved);
  // The other switches show no reason.
  expect(insertRow(view, copy.insertPictureButton).props.subtitle).toBeUndefined();
  view.unmount();
});
