/**
 * The entry file's presses (#717): «Image Editing…», from the lasso row or the toolbar, shows the
 * view and opens the editor whatever Lookup's switch says, and the Settings entry closes an editor
 * left open before it shows Settings.
 */
import {NativeModules} from 'react-native';

const mockHandlers: {press?: (id: number) => boolean; settings?: () => void} = {};
const mockCalls: string[] = [];

jest.mock('../App', () => () => null);
jest.mock('@ink-tools/sn-adapter/official', () => {
  const actual = jest.requireActual('@ink-tools/sn-adapter/official');
  return {
    ...actual,
    registerSettingsEntry: jest.fn(async (handler: () => void) => {
      mockHandlers.settings = handler;
      return actual.ok(true);
    }),
    startButtonQueue: jest.fn((handler: (id: number) => boolean) => {
      mockHandlers.press = handler;
      return actual.ok(true);
    }),
    showPluginView: jest.fn(() => {
      mockCalls.push('show');
    }),
  };
});
jest.mock('../src/image-editing/editor', () => ({
  ...jest.requireActual('../src/image-editing/editor'),
  openEditor: jest.fn(async () => {
    mockCalls.push('open editor');
  }),
  leaveImageEditing: jest.fn(async () => {
    mockCalls.push('leave image editing');
  }),
}));
jest.mock('@ink-tools/sn-adapter/actions', () => ({
  ...jest.requireActual('@ink-tools/sn-adapter/actions'),
  startActionChannel: jest.fn(),
}));
jest.mock('../src/firmware', () => ({checkFirmware: jest.fn(async () => {})}));
jest.mock('@ink-tools/picture-search', () => ({
  ...jest.requireActual('@ink-tools/picture-search'),
  warmRanking: jest.fn(),
}));

beforeAll(() => {
  jest.spyOn(console, 'log').mockImplementation(() => {});
  NativeModules.LookupFiles = {
    // Lookup switched off, Image Editing on: the editor still opens on a press.
    readText: jest.fn(async () =>
      JSON.stringify({version: 2, modules: {lookup: false, headings: false, merge: false, imageEditing: true}, lookup: {}}),
    ),
    writeText: jest.fn(async () => null),
  };
  require('../index');
});
beforeEach(() => {
  mockCalls.length = 0;
});

test.each([300, 301])('a press of %i shows the view and opens the editor, with Lookup off (#717)', async id => {
  expect(mockHandlers.press?.(id)).toBe(true);
  await Promise.resolve();
  expect(mockCalls).toEqual(['show', 'open editor']);
});

test('a press of an id no module owns is left to the host', () => {
  expect(mockHandlers.press?.(302)).toBe(false);
  expect(mockCalls).toEqual([]);
});

test('the Settings entry closes an editor left open, then shows the view on Settings (#717)', async () => {
  mockHandlers.settings?.();
  await Promise.resolve();
  expect(mockCalls).toEqual(['leave image editing', 'show']);
});
