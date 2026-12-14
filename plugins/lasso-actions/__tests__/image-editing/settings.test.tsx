/**
 * The Image Editing module in Lasso Actions' Settings (#717): one section, whose pages are the editor's
 * tabs and the history pill, while the module is on (#136, #672), «Save Edit Input» in the Developer Tools
 * (#134, #766), and the editor shown before Settings while it is open.
 */
import React from 'react';
import {NativeModules} from 'react-native';
import renderer, {act, ReactTestInstance, ReactTestRenderer} from 'react-test-renderer';
import {forgetOpenSections, SETTINGS_ID} from '@ink-tools/ui-kit';
import {findInSections, mockMantaWindow, openSection, sectionNames} from '@ink-tools/ui-kit/splitSettingsTest';
import {memoryDeveloperTools, pressNamed} from '@ink-tools/ui-kit/developerToolsTest';
import {DEVELOPER_TEXT} from '@ink-tools/ui-kit/controlsCopy';
import {ok} from '@ink-tools/sn-adapter/official';
import App from '../../App';
import {resetSettingsForTests} from '../../src/profile';
import {resetButtonsForTests} from '../../src/buttons';
import {copy} from '../../src/image-editing/copy';
import {currentSettings, defaultSettings, EDITS, rememberSettings, STYLES} from '../../src/image-editing/edits';
import * as editor from '../../src/image-editing/editor';
import {Editor} from '../../src/image-editing/EditorView';

// One section with a page per tab, so the list of sections fits the Nomad (#717, #738).
const SECTION = 'Image Editing';
const EDIT_PAGES = ['Adjust', 'Crop & Rotate', 'Cut Out', 'Style', 'History'];

const files = {
  readText: jest.fn(),
  writeText: jest.fn(async () => null),
};

beforeEach(() => {
  jest.clearAllMocks();
  forgetOpenSections();
  mockMantaWindow();
  jest.spyOn(console, 'log').mockImplementation(() => {});
  files.readText.mockResolvedValue(null);
  NativeModules.LookupFiles = files;
  resetSettingsForTests();
  resetButtonsForTests();
  rememberSettings(defaultSettings);
});
afterEach(() => jest.restoreAllMocks());

/** A settings file of Lasso Actions with the Image Editing module switch at `on`. */
const savedWith = (on: boolean) =>
  JSON.stringify({version: 2, modules: {lookup: true, headings: true, merge: true, imageEditing: on}, lookup: {}});

async function open(props: React.ComponentProps<typeof App> = {}): Promise<ReactTestRenderer> {
  let tree!: ReactTestRenderer;
  await act(async () => {
    tree = renderer.create(<App close={() => {}} {...props} />);
  });
  return tree;
}

const isSwitch = (name: string) => (node: ReactTestInstance) =>
  node.props.accessibilityRole === 'switch' && node.props.accessibilityLabel === name && typeof node.props.onPress === 'function';

/** Opens the Image Editing section, then its page `label`, as a finger would (#738). */
function openPage(tree: ReactTestRenderer, label: string): void {
  openSection(tree, SECTION);
  const row = tree.root.find(
    node => node.props.accessibilityRole === 'button' && typeof node.props.onPress === 'function' && String(node.props.accessibilityLabel).split(', ')[0] === label,
  );
  act(() => row.props.onPress());
}

/** The switch with that spoken name, in any section or any page of Image Editing. */
function findSwitch(tree: ReactTestRenderer, name: string): ReactTestInstance | undefined {
  const found = findInSections(tree, isSwitch(name));
  if (found || !sectionNames(tree).includes(SECTION)) {
    return found;
  }
  for (const page of EDIT_PAGES) {
    openPage(tree, page);
    const match = tree.root.findAll(isSwitch(name))[0];
    if (match) {
      return match;
    }
  }
  return undefined;
}

test('a settings file of beta 34, with no Image Editing switch, shows its section with every edit and style (#717)', async () => {
  const tree = await open();
  const names = sectionNames(tree);
  // After the other modules' sections, before the languages, packs and storage.
  expect(names.indexOf(SECTION)).toBeGreaterThan(names.indexOf('Headings'));
  expect(names.indexOf(SECTION)).toBeLessThan(names.indexOf('Storage'));
  openSection(tree, SECTION);
  const rows = tree.root
    .findAll(node => node.props.accessibilityRole === 'button' && typeof node.props.onPress === 'function')
    .map(node => String(node.props.accessibilityLabel));
  expect(rows).toEqual(expect.arrayContaining(EDIT_PAGES));
  for (const edit of EDITS) {
    expect(findSwitch(tree, edit.name)).toBeTruthy();
  }
  for (const style of STYLES) {
    expect(findSwitch(tree, style.name)).toBeTruthy();
  }
  // The debug switch is a test option, only in the Developer Tools (#766).
  expect(findSwitch(tree, copy['settings.debugSave'])).toBeUndefined();
});

test("a switch turns off that tab's card and is kept for the editor (#672)", async () => {
  const tree = await open();
  // Found outside `act`, so the section it opens has drawn.
  const invert = findSwitch(tree, copy['edit.invert'])!;
  await act(async () => {
    invert.props.onPress();
  });
  expect(findSwitch(tree, copy['edit.invert'])!.props.accessibilityState.checked).toBe(false);
  expect(currentSettings().edits.invert).toBe(false);
});

test('the module switched off hides its section and «Save Edit Input» (#717)', async () => {
  files.readText.mockResolvedValue(savedWith(false));
  const tree = await open({developer: memoryDeveloperTools({show: true, detailed: false})});
  expect(sectionNames(tree)).not.toContain(SECTION);
  openSection(tree, DEVELOPER_TEXT.section);
  expect(findSwitch(tree, copy['settings.debugSave'])).toBeUndefined();
});

test('«Save Edit Input» sits in the Developer Tools, and turning them off turns it off (#134, #766)', async () => {
  rememberSettings({...defaultSettings, debug: true});
  const folders: (string | null)[] = [];
  const imageDebug = {
    native: {
      setDebugFolder: async (folder: string | null) => {
        folders.push(folder);
        return ok(true as const);
      },
    },
    log: () => {},
  } as unknown as React.ComponentProps<typeof App>['imageDebug'];
  const developer = memoryDeveloperTools({show: true, detailed: false});
  const tree = await open({developer, imageDebug});
  openSection(tree, DEVELOPER_TEXT.section);
  expect(findSwitch(tree, copy['settings.debugSave'])!.props.accessibilityState).toMatchObject({checked: true});
  await pressNamed(tree, DEVELOPER_TEXT.turnOff);
  expect(folders).toEqual([null]);
  expect(currentSettings().debug).toBe(false);
  expect(developer.saved).toEqual([{show: false, detailed: false}]);
  expect(sectionNames(tree)).not.toContain(DEVELOPER_TEXT.section);
});

test('an open editor shows before Settings, even with the module switched off; once it closes, Settings shows (#717)', async () => {
  files.readText.mockResolvedValue(savedWith(false));
  const state = jest.spyOn(editor, 'editorState').mockReturnValue({phase: 'needs'});
  const opened = await open();
  expect(opened.root.findAllByType(Editor)).toHaveLength(1);
  expect(opened.root.findAll(node => node.props.nativeID === SETTINGS_ID)).toEqual([]);
  state.mockReturnValue({phase: 'idle'});
  const settings = await open();
  expect(settings.root.findAllByType(Editor)).toEqual([]);
  expect(settings.root.findAll(node => node.props.nativeID === SETTINGS_ID).length).toBeGreaterThan(0);
});
