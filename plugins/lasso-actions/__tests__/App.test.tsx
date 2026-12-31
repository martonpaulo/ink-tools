/**
 * Lookup's Settings view keeps the shared size rules, shows one switch per lasso button, and each
 * switch registers or removes its button and is saved (#93, #111, #115, #142, #167, #174).
 */
import {HEADINGS_ID} from '../src/headings/buttons';
import {MERGE_ID, UNDO_MERGE_ID} from '../src/merge/buttons';
import {isEditorButton} from '../src/image-editing/buttons';
import React from 'react';
import {Dimensions, NativeModules, Text} from 'react-native';
import renderer, {act, ReactTestRenderer} from 'react-test-renderer';
import {PluginManager} from 'sn-plugin-lib';
import {screenBreaks} from '@ink-tools/ui-kit/screenBreaks';
import {catchBackKey, fakeBackKeyModule} from '@ink-tools/ui-kit/backKeyTest';
import {expectDeveloperToolsSwitch, memoryDeveloperTools} from '@ink-tools/ui-kit/developerToolsTest';
import App from '../App';
import {BUTTONS, resetButtonsForTests} from '../src/buttons';
import {copy} from '../src/copy';
import type {MyLanguagesDeps} from '@ink-tools/ui-kit';
import {DEFINE_BUTTON_ID} from '../src/definition';
import {resetSettingsForTests} from '../src/profile';

const files = {
  readText: jest.fn(),
  writeText: jest.fn(async () => null),
};

beforeEach(() => {
  jest.clearAllMocks();
  // The Manta's window, so Settings shows its two panes (#705).
  jest.spyOn(Dimensions, 'get').mockReturnValue({width: 1024, height: 1365.3, scale: 1.875, fontScale: 1});
  jest.spyOn(console, 'log').mockImplementation(() => {});
  files.readText.mockResolvedValue(null);
  NativeModules.LookupFiles = files;
  resetSettingsForTests();
  resetButtonsForTests();
});

async function open(close?: () => void, myLanguages?: MyLanguagesDeps): Promise<ReactTestRenderer> {
  let tree!: ReactTestRenderer;
  await act(async () => {
    tree = renderer.create(<App close={close} myLanguages={myLanguages} />);
  });
  return tree;
}

/**
 * The switch, or the title bar's ×, with that spoken name: the outermost node that acts, a switch
 * before a section of the same name («Lookup»).
 */
function toggle(tree: ReactTestRenderer, label: string) {
  const acting = tree.root.findAll(
    node =>
      node.props.accessibilityLabel === label &&
      typeof node.props.onPress === 'function',
  );
  return acting.find(node => node.props.accessibilityRole === 'switch') ?? acting[0];
}

/** Opens the Settings section with that name from the left pane (#705), or a page by its row, whose label ends with its value (#738). */
async function section(tree: ReactTestRenderer, label: string) {
  const row = tree.root.find(
    node =>
      (node.props.accessibilityLabel === label || String(node.props.accessibilityLabel).startsWith(`${label}, `)) &&
      node.props.accessibilityRole === 'button' &&
      typeof node.props.onPress === 'function',
  );
  await act(async () => {
    row.props.onPress();
  });
}
/** Opens a Settings section and taps the switch or choice with that spoken name. */
async function tapIn(tree: ReactTestRenderer, name: string, label: string) {
  await section(tree, name);
  await act(async () => {
    toggle(tree, label).props.onPress();
  });
}
const isChecked = (node: {props: {accessibilityState?: {checked?: boolean}}}) =>
  node.props.accessibilityState?.checked;

test("Lookup's buttons are its section, its translations and images pages of it, none captioned by its own name (#715, #738)", async () => {
  const tree = await open();
  for (const path of [['Lookup'], ['Lookup', 'Translation'], ['Lookup', 'Image Search']]) {
    for (const label of path) {
      await section(tree, label);
    }
    const name = path[path.length - 1];
    const headers = tree.root.findAllByProps({accessibilityRole: 'header'}).map(node => node.props.children);
    expect(headers).toContain(name);
    expect(tree.root.findAll(node => node.props.children === 'Lasso Buttons')).toEqual([]);
    expect(screenBreaks(tree.root)).toEqual([]);
  }
  await section(tree, 'Lookup');
  expect(tree.root.findAll(node => node.props.accessibilityLabel === 'Openclipart')).toEqual([]);
});

test('the Settings view keeps the size rules, names the plugin and heads the open section (#705)', async () => {
  const tree = await open();
  expect(screenBreaks(tree.root)).toEqual([]);
  expect(tree.root.findAll(node => node.props.children === 'Lasso Actions').length).toBeGreaterThan(0);
  expect(
    tree.root.findAllByProps({accessibilityRole: 'header'})[0].props.children,
  ).toBe('General');
});

test('Settings keeps only Image Sources and Data Saver for images, and saves each tap (#105)', async () => {
  const tree = await open();
  await section(tree, 'Lookup');
  await section(tree, 'Image Search');
  const labels = ['Openclipart', 'Wikimedia Commons', 'Wikidata', 'OpenMoji'];
  expect(labels.map(label => isChecked(toggle(tree, label)))).toEqual([
    true,
    true,
    true,
    true,
  ]);
  expect(isChecked(toggle(tree, 'Data Saver'))).toBe(false);
  for (const gone of ['Size', 'Placement', 'Style', 'Lasso', 'Small']) {
    expect(
      tree.root.findAll(
        node => node.props.label === gone && node.props.onPress,
      ),
    ).toEqual([]);
  }
  await act(async () => {
    toggle(tree, 'OpenMoji').props.onPress();
  });
  await act(async () => {
    toggle(tree, 'Data Saver').props.onPress();
  });
  const writes = files.writeText.mock.calls as unknown as [string, string][];
  expect(JSON.parse(writes[writes.length - 1][1]).lookup).toMatchObject({
    sourcesOff: ['openmoji'],
    dataSaver: true,
  });
  expect(screenBreaks(tree.root)).toEqual([]);
});

test('one switch per lasso button: the sticker on, the definition off, no «Insert Image», by default', async () => {
  const tree = await open();
  await section(tree, 'Lookup');
  expect(isChecked(toggle(tree, 'Insert Sticker'))).toBe(true);
  expect(tree.root.findAll(node => node.props.accessibilityLabel === 'Insert Image')).toEqual([]);
  expect(isChecked(toggle(tree, 'Insert Definition'))).toBe(false);
  expect(isChecked(toggle(tree, 'Choose Image…'))).toBe(true);
});

test('the «Insert Definition» switch registers its lasso button and saves the switch', async () => {
  const tree = await open();
  await tapIn(tree, 'Lookup', 'Insert Definition');
  expect(PluginManager.registerButton).toHaveBeenCalledWith(
    2,
    ['NOTE'],
    expect.objectContaining({id: DEFINE_BUTTON_ID}),
  );
  const [path, text] = files.writeText.mock.calls[0] as unknown as [
    string,
    string,
  ];
  expect(path).toMatch(/\/MyStyle\/Lookup\/settings\.json$/);
  expect(JSON.parse(text).lookup).toMatchObject({
    definition: true,
    illustration: true,
  });
});

test('the image switches off: no image button, and Settings still opens; a saved «photo» is ignored (#111, #754)', async () => {
  files.readText.mockResolvedValue(
    JSON.stringify({
      illustration: false,
      photo: true,
      choose: false,
      summary: false,
      esperanto: false,
      directions: {'es-pt': false, 'zh-pt': false, 'pt-zh': false},
    }),
  );
  const tree = await open();
  await section(tree, 'Lookup');
  expect(isChecked(toggle(tree, 'Insert Sticker'))).toBe(false);
  await act(async () => {
    toggle(tree, 'Insert Definition').props.onPress();
  });
  const ids = jest
    .mocked(PluginManager.registerButton)
    .mock.calls.map(call => (call[2] as {id: number}).id)
    .filter(id => id !== HEADINGS_ID && id !== MERGE_ID && id !== UNDO_MERGE_ID && !isEditorButton(id));
  expect(ids).toEqual([DEFINE_BUTTON_ID]);
});

test("one switch per translation direction, the owner's three on, and a tap saves the direction (#174)", async () => {
  const tree = await open();
  await section(tree, 'Lookup');
  await section(tree, 'Translation');
  const shown = (name: string) => isChecked(toggle(tree, name));
  expect(
    [
      'Español → Português',
      'Português → Español',
      '中文 → Português',
      'Português → 中文',
    ].map(d => shown(`Translate ${d}`)),
  ).toEqual([true, false, true, true]);
  await act(async () => {
    toggle(tree, 'Translate Português → Español').props.onPress();
  });
  expect(shown('Translate Português → Español')).toBe(true);
  const [, text] = files.writeText.mock.calls[0] as unknown as [string, string];
  expect(JSON.parse(text).lookup.directions).toEqual({
    'es-ES>pt-BR': true,
    'pt-BR>es-ES': true,
    'zh-CN>pt-BR': true,
    'pt-BR>zh-CN': true,
  });
  expect(PluginManager.registerButton).toHaveBeenCalledWith(
    2,
    ['NOTE'],
    expect.objectContaining({name: 'Translate Português → Español'}),
  );
});

test('the Lookup module switch removes every Lookup button and its rows, and is saved (#306)', async () => {
  const tree = await open();
  // Turning a switch on registers its button, so the module switch has one to remove.
  await tapIn(tree, 'Lookup', 'Insert Definition');
  await section(tree, 'General');
  await act(async () => {
    toggle(tree, 'Lookup').props.onPress();
  });
  const removed = jest
    .mocked(PluginManager.unregisterButton)
    .mock.calls.map(call => call[0]);
  expect(removed).toContain(DEFINE_BUTTON_ID);
  expect(
    tree.root.findAll(
      node => node.props.accessibilityLabel === 'Insert Definition',
    ),
  ).toEqual([]);
  const writes = files.writeText.mock.calls as unknown as [string, string][];
  expect(JSON.parse(writes[writes.length - 1][1]).modules).toEqual({
    lookup: false,
    headings: true,
    merge: true,
    breakApart: false,
    imageEditing: true,
  });
});

test('Close and Back close the Settings view (#204, #266)', async () => {
  const back = catchBackKey();
  const close = jest.fn();
  const tree = await open(close);
  expect(back.press()).toBe(true);
  act(() => toggle(tree, 'Close').props.onPress());
  expect(close).toHaveBeenCalledTimes(2);
  back.restore();
});

describe('Saved images (#23)', () => {
  const texts = (tree: ReactTestRenderer) =>
    tree.root
      .findAll(node => typeof node.props.children === 'string')
      .map(node => node.props.children as string);

  test('says where the images are kept and why, and names the old folders left', async () => {
    NativeModules.LookupFiles = {
      ...files,
      listSizes: jest.fn(async (path: string) =>
        path.endsWith('MyStyle/Ink2Pic/symbols')
          ? [
              {name: '1F34E.png', bytes: 900},
              {name: '1F34F.png', bytes: 900},
            ]
          : null,
      ),
    };
    const tree = await open();
    await section(tree, 'Storage');
    const shown = texts(tree);
    expect(shown.join('\n')).toMatch(/does not read that folder.*0\.14 s/);
    expect(shown.join('\n')).toContain(
      'MyStyle/Ink2Pic/symbols (2 files). Each file adds about 0.14 s to every Supernote file sync. Delete these folders with the File Manager.',
    );
    // The places open as pages of their own, so the section fits one screen (#715, #738).
    expect(shown).not.toContain('Saved Images');
    // Each places row shows its total, so it reads without opening its page (#715).
    expect(shown.filter(text => /^(\d+(\.\d)? (KB|MB)|Not measured; the reason is in the log)$/.test(text)).length).toBeGreaterThanOrEqual(2);
    await section(tree, 'Can Be Freed');
    expect(texts(tree)).toContain('Saved Images');
  });

  test('stays when Lookup is off, since the old folders slow every sync (#306)', async () => {
    files.readText.mockResolvedValue(
      JSON.stringify({version: 2, modules: {lookup: false}}),
    );
    const tree = await open();
    await section(tree, 'Storage');
    await section(tree, 'Can Be Freed');
    expect(texts(tree)).toContain('Saved Images');
    expect(tree.root.findAll(node => node.props.accessibilityLabel === 'Lookup' && node.props.accessibilityRole === 'button')).toEqual([]);
  });

  test('shows no old-folder note when no old folder holds a file', async () => {
    NativeModules.LookupFiles = {...files, listSizes: jest.fn(async () => [])};
    const tree = await open();
    await section(tree, 'Storage');
    expect(texts(tree).join('\n')).not.toContain('Earlier versions');
  });
});

test('the view arms its own Back key module once, so Back never reaches the note (#300)', async () => {
  // Device round 9: Back on a plugin view with no module closed the note behind it.
  const module = fakeBackKeyModule('LassoActionsBack');
  await open();
  await act(async () => {});
  expect(module.listen).toHaveBeenCalledTimes(1);
  module.restore();
});

/** A My Languages file holding `stored`, with nothing missing (#726). */
const listed = (stored: string[] | null): MyLanguagesDeps => ({
  read: async () => ({ok: true, value: stored}),
  write: async next => ({ok: true, value: [...next]}),
  offered: [],
  nameOf: language => language,
  check: async () => ({ok: true, value: null}),
});

/** The texts of the Translation section with My Languages holding `stored`. */
async function translation(stored: string[] | null): Promise<string[]> {
  const tree = await open(undefined, listed(stored));
  await section(tree, copy['module.lookup']);
  await section(tree, copy['settings.translate']);
  return tree.root.findAllByType(Text).map(node => [node.props.children].flat().join(''));
}

const DIRECTION_NAMES = BUTTONS.filter(button => 'direction' in button.switch).map(button => button.name);
const directionsIn = (texts: string[]) => DIRECTION_NAMES.filter(name => texts.includes(name));

test('the Translation section shows only the directions between two languages of My Languages, and says why (#726)', async () => {
  const both = await translation(['pt-BR', 'es-ES']);
  expect(directionsIn(both)).toEqual(['Translate Español → Português', 'Translate Português → Español']);
  expect(both).toContain(copy['settings.listedDirections']);
  const one = await translation(['pt-BR']);
  expect(directionsIn(one)).toEqual([]);
  expect(one).toContain(copy['settings.noDirections']);
  const none = await translation(null);
  expect(directionsIn(none)).toEqual(DIRECTION_NAMES);
  expect(none).not.toContain(copy['settings.listedDirections']);
});

test('the row that opens Translation says «None» when no direction shows (#717)', async () => {
  const rowLabels = async (stored: string[]) => {
    const tree = await open(undefined, listed(stored));
    await section(tree, copy['module.lookup']);
    return tree.root
      .findAll(node => node.props.accessibilityRole === 'button' && typeof node.props.onPress === 'function')
      .map(node => String(node.props.accessibilityLabel));
  };
  const translate = copy['settings.translate'];
  expect(await rowLabels(['pt-BR'])).toContain(`${translate}, ${copy['settings.noDirectionsValue']}`);
  const both = await rowLabels(['pt-BR', 'es-ES']);
  expect(both).toContain(translate);
  expect(both).not.toContain(`${translate}, ${copy['settings.noDirectionsValue']}`);
});

test('About holds the Developer Tools switch, and the section shows only while it is on (#766)', async () => {
  const developer = memoryDeveloperTools();
  let tree!: ReactTestRenderer;
  await act(async () => {
    tree = renderer.create(<App developer={developer} />);
  });
  await expectDeveloperToolsSwitch(tree, developer);
});

test('a Heading Size change keeps the saved heading form and the move-first wait (#820)', async () => {
  files.readText.mockResolvedValue(
    JSON.stringify({version: 2, modules: {lookup: true, headings: true, merge: true}, lookup: {}, headings: {size: 'own', form: 'ink', moveFirstWaitMs: 250}}),
  );
  const tree = await open();
  await tapIn(tree, 'Headings', 'Heading Size: Full Width');
  const writes = files.writeText.mock.calls as unknown as [string, string][];
  expect(JSON.parse(writes[writes.length - 1][1]).headings).toEqual({size: 'full', form: 'ink', moveFirstWaitMs: 250});
});
