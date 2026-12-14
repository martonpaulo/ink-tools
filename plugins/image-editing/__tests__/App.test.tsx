/** Retouch's Settings view keeps the shared size rules and shows one switch per edit (#136). */
import React from 'react';
import renderer, {act, ReactTestRenderer} from 'react-test-renderer';
import {Image, RootTagContext, StyleSheet} from 'react-native';
import {screenBreaks} from '@ink-tools/ui-kit/screenBreaks';
import {ErrorView, HistoryPill, LoadingView, OptionCard, SegmentedTabs, TitleBar} from '@ink-tools/ui-kit';
import {catchBackKey, fakeBackKeyModule} from '@ink-tools/ui-kit/backKeyTest';
import {findInSections, mockMantaWindow, openSection, sectionNames} from '@ink-tools/ui-kit/splitSettingsTest';
import {expectDeveloperToolsSwitch, memoryDeveloperTools, pressNamed} from '@ink-tools/ui-kit/developerToolsTest';
import {DEVELOPER_TEXT} from '@ink-tools/ui-kit/controlsCopy';
import {ok} from '@ink-tools/sn-adapter/official';
import {EditsForm} from '../src/EditsForm';
import {forgetOpenSections, SETTINGS_ID} from '@ink-tools/ui-kit';
import App from '../App';
import {defaultSettings, EDITS, setEdit, STYLES} from '../src/edits';
import * as editor from '../src/editor';
import {EditorState} from '../src/editor';
import {Editor} from '../src/EditorView';
import {copy} from '../src/copy';

const READY: EditorState = {
  phase: 'ready',
  rect: {left: 100, top: 200, right: 300, bottom: 400},
  opened: null,
  preview: '/w/editor-1.png',
  previewKept: false,
  guided: false,
  busy: null,
  draw: null,
  marks: [],
  strokes: [],
  message: null,
  tab: 'adjust',
  steps: {undo: false, redo: false, revert: false},
  opening: null,
  changes: 0,
  names: [],
  ahead: [],
  undoneMarks: [],
};

import * as styles from '../src/styles';
import {GridState} from '../src/styles';
import {StylesGrid} from '../src/StylesGrid';

/** The kit switch with that spoken name: the outermost node that acts. */
const switchNamed = (tree: ReactTestRenderer, name: string) =>
  tree.root.findAll(
    node =>
      node.props.accessibilityRole === 'switch' &&
      node.props.accessibilityLabel === name &&
      typeof node.props.onPress === 'function',
  )[0];

describe("Settings, ui-kit's two panes (#719)", () => {
  beforeEach(() => {
    forgetOpenSections();
    mockMantaWindow();
  });
  afterEach(() => jest.restoreAllMocks());

  const findSwitch = (tree: ReactTestRenderer, name: string) =>
    findInSections(
      tree,
      node =>
        node.props.accessibilityRole === 'switch' &&
        node.props.accessibilityLabel === name &&
        typeof node.props.onPress === 'function',
    );

  test('it composes SplitSettings, keeps the size rules and lists every edit (#136)', async () => {
    let tree!: ReactTestRenderer;
    await act(async () => {
      tree = renderer.create(<App />);
    });
    expect(tree.root.findAll(node => node.props.nativeID === SETTINGS_ID).length).toBeGreaterThan(0);
    expect(screenBreaks(tree.root)).toEqual([]);
    expect(sectionNames(tree)).toEqual(['Adjust', 'Crop & Rotate', 'Cut Out', 'Style', 'History', 'Storage', 'About']);
    for (const edit of EDITS) {
      expect(findSwitch(tree, edit.name)).toBeTruthy();
    }
  });

  test("each section is an editor tab (#672, design 6.4): a switch turns off that tab's card", async () => {
    const changes: boolean[] = [];
    let tree!: ReactTestRenderer;
    await act(async () => {
      tree = renderer.create(<App />);
    });
    const invert = findSwitch(tree, copy['edit.invert'])!;
    expect(tree.root.findAll(node => node.props.accessibilityRole === 'header').map(node => node.props.children)).toContain(copy['tab.adjust']);
    await act(async () => {
      invert.props.onPress();
    });
    changes.push(findSwitch(tree, copy['edit.invert'])!.props.accessibilityState.checked);
    expect(changes).toEqual([false]);
  });

  test('it lists a switch per style (#133), and the debug switch (#134) only in the Developer Tools (#766)', async () => {
    let tree!: ReactTestRenderer;
    await act(async () => {
      tree = renderer.create(<App />);
    });
    for (const style of STYLES) {
      expect(findSwitch(tree, style.name)).toBeTruthy();
    }
    expect(findSwitch(tree, copy['settings.debugSave'])).toBeUndefined();
  });

  test('«Save Edit Input» sits in the Developer Tools, and turning them off turns it off (#134, #766)', async () => {
    const developer = memoryDeveloperTools({show: true, detailed: false});
    const folders: (string | null)[] = [];
    const debugDeps = {
      native: {
        setDebugFolder: async (folder: string | null) => {
          folders.push(folder);
          return ok(true);
        },
      },
      log: () => {},
    } as unknown as React.ComponentProps<typeof EditsForm>['debugDeps'];
    let settings = {...defaultSettings, debug: true};
    const onChange = jest.fn((next: typeof settings) => {
      settings = next;
    });
    let tree!: ReactTestRenderer;
    await act(async () => {
      tree = renderer.create(<EditsForm settings={settings} onChange={onChange} onClose={() => {}} debugDeps={debugDeps} developer={developer} />);
    });
    openSection(tree, DEVELOPER_TEXT.section);
    expect(switchNamed(tree, copy['settings.debugSave']).props.accessibilityState).toMatchObject({checked: true});
    await pressNamed(tree, DEVELOPER_TEXT.turnOff);
    expect(folders).toEqual([null]);
    expect(settings.debug).toBe(false);
    expect(developer.saved).toEqual([{show: false, detailed: false}]);
    expect(sectionNames(tree)).not.toContain(DEVELOPER_TEXT.section);
  });

  test('About holds the Developer Tools switch, and the section shows only while it is on (#766)', async () => {
    const developer = memoryDeveloperTools();
    let tree!: ReactTestRenderer;
    await act(async () => {
      tree = renderer.create(<EditsForm settings={defaultSettings} onChange={() => {}} onClose={() => {}} developer={developer} />);
    });
    await expectDeveloperToolsSwitch(tree, developer);
  });
});

test('the Styles grid keeps the size rules, labels each tile, says when it failed and opens with the title bar (#133, #311)', async () => {
  const onPick = jest.fn();
  const onToggle = jest.fn();
  const onClose = jest.fn();
  const onRetry = jest.fn();
  const ready: GridState = {
    phase: 'ready',
    tiles: [
      {style: 'dither', path: '/s/dither.png'},
      {style: 'photo', path: '/s/photo.png'},
      {style: 'line_art', path: '/s/line.png'},
    ],
    options: {transparent: true, thick: false},
    source: {
      path: '/s/source.png',
      work: '/s',
      width: 10,
      height: 10,
      pageWidth: 100,
    },
  };
  let tree!: ReactTestRenderer;
  await act(async () => {
    tree = renderer.create(
      <StylesGrid
        state={ready}
        onPick={onPick}
        onToggle={onToggle}
        onRetry={() => {}}
        onClose={() => {}}
      />,
    );
  });
  expect(screenBreaks(tree.root)).toEqual([]);
  // A tile never fades in: each fade step is a refresh on e-ink (brief 8.4).
  for (const image of tree.root.findAllByType(Image)) {
    expect(image.props.fadeDuration).toBe(0);
  }
  await act(async () => {
    tree.root.findByProps({testID: 'style-dither'}).props.onPress();
    switchNamed(tree, 'Thicker Lines').props.onPress();
  });
  expect(onPick).toHaveBeenCalledWith('dither');
  expect(onToggle).toHaveBeenCalledWith('thick');
  expect(
    switchNamed(tree, 'White to Transparent').props.accessibilityState.checked,
  ).toBe(true);
  expect(
    switchNamed(tree, 'Thicker Lines').props.accessibilityState.checked,
  ).toBe(false);
  let failed!: ReactTestRenderer;
  await act(async () => {
    failed = renderer.create(
      <StylesGrid
        state={{phase: 'failed', reason: 'lasso', enabled: ['photo']}}
        onPick={onPick}
        onToggle={onToggle}
        onRetry={onRetry}
        onClose={onClose}
      />,
    );
  });
  // A failure ends the grid in ui-kit's ErrorView: what failed, why, Retry and its × (#528).
  const [error] = failed.root.findAllByType(ErrorView);
  expect(error?.props.problem).toEqual({
    what: copy['styles.failed'],
    reason: copy['styles.failed.lasso'],
  });
  const [bar] = failed.root.findAllByType(TitleBar);
  expect(bar?.props.title).toBe(copy['styles.failed']);
  await act(async () => {
    failed.root.findByProps({label: 'Retry'}).props.onPress();
    bar.props.onClose();
  });
  expect(onRetry).toHaveBeenCalledTimes(1);
  expect(onClose).toHaveBeenCalledTimes(1);
});

test('the view asks the native module to route Back to its own root view (#226)', async () => {
  const armBackKey = jest.fn();
  let tree!: ReactTestRenderer;
  const app = (
    <RootTagContext.Provider value={11}>
      <App close={() => {}} armBackKey={armBackKey} />
    </RootTagContext.Provider>
  );
  await act(async () => {
    tree = renderer.create(app);
  });
  await act(async () => {
    tree.update(app);
  });
  // Once per root view: PluginHost never sends Back to a plugin view by itself (#204).
  expect(armBackKey.mock.calls).toEqual([[11]]);
});

test('the view arms ImageEditingBack through the shared path and logs INKTOOLS (#300)', async () => {
  // Every plugin view arms sn-adapter's module through ui-kit's useArmOnRoot (device round 14).
  const module = fakeBackKeyModule('ImageEditingBack');
  const log = jest.spyOn(console, 'log').mockImplementation(() => {});
  await act(async () => {
    renderer.create(
      <RootTagContext.Provider value={11}>
        <App close={() => {}} />
      </RootTagContext.Provider>,
    );
  });
  await act(async () => {});
  expect(module.listen.mock.calls).toEqual([[11]]);
  expect(log).toHaveBeenCalledWith('INKTOOLS ImageEditingBack: back key: listening');
  log.mockRestore();
  module.restore();
});

/** The app, mounted with `close`. */
async function open(close: () => void): Promise<ReactTestRenderer> {
  let tree!: ReactTestRenderer;
  await act(async () => {
    tree = renderer.create(<App close={close} />);
  });
  return tree;
}

describe("Back does what the open screen's «Close» does (#204)", () => {
  let back: ReturnType<typeof catchBackKey>;
  beforeEach(() => {
    back = catchBackKey();
    forgetOpenSections();
  });
  afterEach(() => {
    back.restore();
    jest.restoreAllMocks();
  });

  test('on Settings it closes the view', async () => {
    const close = jest.fn();
    await open(close);
    expect(back.press()).toBe(true);
    expect(close).toHaveBeenCalledTimes(1);
  });

  test("on a Settings section's own page it returns to the list, never closes the view (#719)", async () => {
    const close = jest.fn();
    let tree!: ReactTestRenderer;
    await act(async () => {
      tree = renderer.create(<App close={close} />);
    });
    // The test window is narrower than two panes: the sections are a list of rows.
    const row = tree.root.findAll(
      node => node.props.accessibilityLabel === copy['tab.style'] && typeof node.props.onPress === 'function',
    )[0];
    await act(async () => {
      row.props.onPress();
    });
    expect(tree.root.findAll(node => node.props.accessibilityLabel === STYLES[0].name).length).toBeGreaterThan(0);
    await act(async () => {
      expect(back.press()).toBe(true);
    });
    expect(close).not.toHaveBeenCalled();
    expect(tree.root.findAll(node => node.props.accessibilityLabel === STYLES[0].name)).toEqual([]);
  });

  test('on the styles grid it closes the grid, never the view alone', async () => {
    jest.spyOn(styles, 'gridState').mockReturnValue({
      phase: 'failed',
      reason: 'render',
      enabled: ['photo'],
    });
    const closeStyles = jest
      .spyOn(styles, 'closeStyles')
      .mockResolvedValue(undefined);
    const close = jest.fn();
    await open(close);
    expect(back.press()).toBe(true);
    expect(closeStyles).toHaveBeenCalledWith(expect.any(Function));
    expect(close).not.toHaveBeenCalled();
    // With no editor behind the grid, the grid's own close closes the view.
    closeStyles.mock.calls[0][0]();
    expect(close).toHaveBeenCalledTimes(1);
  });

  test('while drawing it cancels the drawing; else it closes the editor, keeping the picture', async () => {
    const state = jest
      .spyOn(editor, 'editorState')
      .mockReturnValue({...READY, draw: 'crop'});
    const cancel = jest
      .spyOn(editor, 'cancelDrawing')
      .mockReturnValue(undefined);
    const closeEditor = jest
      .spyOn(editor, 'closeEditor')
      .mockResolvedValue(undefined);
    const close = jest.fn();
    await act(async () => {
      renderer.create(<App close={close} />);
    });
    expect(back.press()).toBe(true);
    expect(cancel).toHaveBeenCalledTimes(1);
    state.mockReturnValue(READY);
    await act(async () => {
      renderer.create(<App close={close} />);
    });
    back.press();
    expect(closeEditor).toHaveBeenCalledWith(close);
    expect(close).not.toHaveBeenCalled();
    // In Erase, Back keeps the strokes shown erased, as Apply does (#278).
    const finish = jest
      .spyOn(editor, 'finishErase')
      .mockResolvedValue(undefined);
    state.mockReturnValue({...READY, draw: 'erase'});
    await act(async () => {
      renderer.create(<App close={close} />);
    });
    back.press();
    expect(finish).toHaveBeenCalledWith(close);
    expect(cancel).toHaveBeenCalledTimes(1);
  });
});

test('Settings keeps the size rules and closes with its title bar × (#224, #204, #274)', async () => {
  const close = jest.fn();
  let tree!: ReactTestRenderer;
  await act(async () => {
    tree = renderer.create(<App close={close} />);
  });
  // screenBreaks fails a row of more than three buttons that does not wrap (#224).
  expect(screenBreaks(tree.root)).toEqual([]);
  const [closeButton] = tree.root.findAll(
    node =>
      node.props.accessibilityLabel === 'Close' &&
      typeof node.props.onPress === 'function',
  );
  await act(async () => {
    closeButton.props.onPress();
  });
  expect(close).toHaveBeenCalledTimes(1);
});

describe('the editor view (#226, #672)', () => {
  const HANDLERS = [
    'onEdit',
    'onStyle',
    'onTab',
    'onMark',
    'onRevert',
    'onUndo',
    'onRedo',
    'onCancel',
    'onDone',
    'onRetry',
    'onClose',
  ] as const;
  const handlers = () =>
    Object.fromEntries(HANDLERS.map(name => [name, jest.fn()])) as Record<
      (typeof HANDLERS)[number],
      jest.Mock
    >;

  async function show(state: EditorState, h = handlers(), settings = defaultSettings) {
    let tree!: ReactTestRenderer;
    await act(async () => {
      tree = renderer.create(<Editor state={state} settings={settings} {...h} />);
    });
    return {tree, h};
  }

  function layOut(tree: ReactTestRenderer) {
    const stage = tree.root.findAll(
      node =>
        typeof node.type === 'string' &&
        typeof node.props.onLayout === 'function',
    )[0];
    act(() => {
      stage.props.onLayout({
        nativeEvent: {layout: {x: 0, y: 0, width: 400, height: 400}},
      });
    });
  }

  /** The option cards' spoken names, in order. */
  const cards = (tree: ReactTestRenderer) =>
    tree.root
      .findAllByType(OptionCard)
      .map(card => card.props.spokenLabel ?? card.props.label);

  /** The pressable node with that spoken name. */
  const pressable = (tree: ReactTestRenderer, name: string) =>
    tree.root.findAll(
      node => node.props.accessibilityLabel === name && typeof node.props.onPress === 'function',
    )[0];

  // The editor opens with ui-kit's black title bar, never a heading text (#311).
  test.each<[string, EditorState]>([
    ['opening', {phase: 'opening'}],
    ['failed', {phase: 'failed', message: 'Sample failure'}],
  ])('the %s editor draws the title bar, whose × closes as Close does (#311)', async (_, state) => {
    const {tree, h} = await show(state);
    const [bar] = tree.root.findAllByType(TitleBar);
    expect(bar?.props.title).toBe(copy.title);
    if (state.phase === 'opening') {
      // «Close» waits while the editor opens, and so does the ×.
      expect(bar.props.onClose).toBeUndefined();
      return;
    }
    await act(async () => {
      bar.props.onClose();
    });
    expect(h.onClose).toHaveBeenCalledTimes(1);
  });

  // The lasso read shows ui-kit's LoadingView with what it waits for, never a status line (#528).
  test('an opening editor shows LoadingView with «Reading the image…» (#528)', async () => {
    const {tree} = await show({phase: 'opening'});
    const loading = tree.root.findByType(LoadingView);
    expect(loading.props.text).toBe(copy['editor.opening']);
    expect(loading.props.onClose).toBeUndefined();
  });

  // A failed opening ends the view in ui-kit's ErrorView: what failed, why, and Retry, which reads
  // the lasso again; never a status line with a Close (#528).
  test('a failed opening shows ErrorView with its reason and Retry (#528)', async () => {
    const {tree, h} = await show({phase: 'failed', message: 'Sample failure'});
    const [view] = tree.root.findAllByType(ErrorView);
    expect(view?.props.problem).toEqual({what: copy['editor.failed'], reason: 'Sample failure'});
    await act(async () => {
      tree.root.findByProps({label: 'Retry'}).props.onPress();
    });
    expect(h.onRetry).toHaveBeenCalledTimes(1);
  });

  test('the ready editor: Cancel and Done in the bar, no ×, the tabs and the history pill (#672)', async () => {
    const {tree, h} = await show(READY);
    layOut(tree);
    expect(screenBreaks(tree.root)).toEqual([]);
    const [bar] = tree.root.findAllByType(TitleBar);
    expect(bar.props.onClose).toBeUndefined();
    expect(bar.props.cancel.label).toBe(copy['editor.cancel']);
    expect(bar.props.action.label).toBe(copy['editor.done']);
    await act(async () => {
      bar.props.cancel.onPress();
      bar.props.action.onPress();
    });
    expect(h.onCancel).toHaveBeenCalledTimes(1);
    expect(h.onDone).toHaveBeenCalledTimes(1);
    const [tabs] = tree.root.findAllByType(SegmentedTabs);
    expect(tabs.props.items.map((item: {label: string}) => item.label)).toEqual([
      copy['tab.adjust'],
      copy['tab.crop'],
      copy['tab.cut'],
      copy['tab.style'],
    ]);
    await act(async () => {
      tabs.props.onOpen('cut');
    });
    expect(h.onTab).toHaveBeenCalledWith('cut');
    // A picture never changed: the whole pill is off.
    const [pill] = tree.root.findAllByType(HistoryPill);
    expect(pill.props).toMatchObject({canRevert: false, canUndo: false, canRedo: false});
    expect(
      tree.root.findAllByProps({accessibilityLabel: 'The lassoed image'}).length,
    ).toBeGreaterThan(0);
  });

  // «Done» closes the editor; a step inside it is «Apply» (#843).
  test.each(['erase', 'crop'] as const)('in %s the bar applies the step with «Apply» (#843)', async draw => {
    const {tree, h} = await show({...READY, tab: draw === 'erase' ? 'cut' : 'crop', draw});
    const [bar] = tree.root.findAllByType(TitleBar);
    expect(bar.props.action.label).toBe('Apply');
    await act(async () => {
      bar.props.action.onPress();
    });
    expect(h.onDone).toHaveBeenCalledTimes(1);
  });

  test.each(['erase', 'crop'] as const)('«Apply» in %s runs the step and keeps the editor open (#843)', async draw => {
    jest.spyOn(editor, 'editorState').mockReturnValue({...READY, draw});
    const erase = jest.spyOn(editor, 'finishErase').mockResolvedValue(undefined);
    const apply = jest.spyOn(editor, 'applyDrawing').mockResolvedValue(undefined);
    const shut = jest.spyOn(editor, 'closeEditor').mockResolvedValue(undefined);
    const close = jest.fn();
    const tree = await open(close);
    await act(async () => {
      tree.root.findAllByType(TitleBar)[0].props.action.onPress();
    });
    expect(draw === 'erase' ? erase : apply).toHaveBeenCalledTimes(1);
    expect(shut).not.toHaveBeenCalled();
    expect(close).not.toHaveBeenCalled();
    jest.restoreAllMocks();
  });

  test('each tab shows its cards, with short labels and full spoken names (#672)', async () => {
    const shown: Record<string, string[]> = {};
    for (const tab of ['adjust', 'crop', 'cut', 'style'] as const) {
      shown[tab] = cards((await show({...READY, tab})).tree);
    }
    expect(shown).toEqual({
      adjust: ['Enhance', 'Lighter', 'Darker', 'Invert Colors'],
      crop: ['Crop', 'Trim Margins', 'Rotate 90°', 'Flip Horizontal', 'Flip Vertical', 'Straighten Document'],
      cut: ['Remove Background', 'Erase', 'Make Sticker'],
      style: ['Photo', 'Line Art', 'Black and White', 'Dither', 'Clean Dither', 'Poster', 'Compare Styles'],
    });
    const {tree, h} = await show({...READY, tab: 'crop'});
    const labels = tree.root.findAllByType(OptionCard).map(card => card.props.label);
    const spoken = tree.root.findAllByType(OptionCard).map(card => card.props.spokenLabel);
    // The owner's short labels (design 6.1, #672); the screen reader hears the full name.
    expect(labels).toEqual(['Crop', 'Trim Margins', 'Rotate 90°', 'Flip ↔', 'Flip ↕', 'Scan Page']);
    expect(spoken).toEqual(['Crop', 'Trim Margins', 'Rotate 90°', 'Flip Horizontal', 'Flip Vertical', 'Straighten Document']);
    await act(async () => {
      pressable(tree, 'Flip Horizontal').props.onPress();
    });
    expect(h.onEdit).toHaveBeenCalledWith(expect.objectContaining({id: 'mirror'}));
    const style = await show({...READY, tab: 'style'});
    await act(async () => {
      pressable(style.tree, 'Line Art').props.onPress();
      pressable(style.tree, 'Compare Styles').props.onPress();
    });
    expect(style.h.onStyle).toHaveBeenCalledWith('line_art');
    expect(style.h.onEdit).toHaveBeenCalledWith(expect.objectContaining({id: 'styles'}));
  });

  test('an option switched off in Settings has no card, and an Undo switched off stays off (#672)', async () => {
    let settings = setEdit(defaultSettings, 'lighter', false);
    settings = setEdit(settings, 'undo', false);
    const {tree} = await show(
      {...READY, steps: {undo: true, redo: true, revert: true}},
      handlers(),
      settings,
    );
    expect(cards(tree)).toEqual(['Enhance', 'Darker', 'Invert Colors']);
    const [pill] = tree.root.findAllByType(HistoryPill);
    expect(pill.props).toMatchObject({canRevert: true, canUndo: false, canRedo: true});
  });

  test('the history pill acts on the picture after an edit, and its line says how (#672)', async () => {
    const message = copy['editor.takeBack'](copy['done.lighter']);
    const {tree, h} = await show({...READY, steps: {undo: true, redo: false, revert: true}, message});
    expect(tree.root.findAllByProps({children: message}).length).toBeGreaterThan(0);
    await act(async () => {
      pressable(tree, 'Revert to Original').props.onPress();
      pressable(tree, 'Undo').props.onPress();
    });
    expect(h.onRevert).toHaveBeenCalledTimes(1);
    expect(h.onUndo).toHaveBeenCalledTimes(1);
    expect(tree.root.findAllByType(HistoryPill)[0].props.canRedo).toBe(false);
  });

  test('while an edit runs every control waits and the line says Loading… (#103, #672)', async () => {
    const {tree} = await show({...READY, busy: 'enhance', steps: {undo: true, redo: true, revert: true}});
    expect(tree.root.findAllByProps({children: copy['editor.working']}).length).toBeGreaterThan(0);
    expect(tree.root.findAllByType(SegmentedTabs)[0].props.disabled).toBe(true);
    expect(tree.root.findAllByType(HistoryPill)[0].props.disabled).toBe(true);
    expect(tree.root.findAllByType(OptionCard).every(card => card.props.disabled)).toBe(true);
    // Cancel and Done are off and look it (#672's audit), not white words that do nothing.
    const bar = tree.root.findAllByType(TitleBar)[0].props;
    expect(bar.action.disabled).toBe(true);
    expect(bar.cancel.disabled).toBe(true);
  });

  test('a pen mode reuses the editor: its card black, the rest off, Undo on its strokes (#672)', async () => {
    const {tree, h} = await show({
      ...READY,
      tab: 'crop',
      draw: 'crop',
      marks: [[{x: 120, y: 220}]],
      message: copy['editor.drawCrop'],
      steps: {undo: true, redo: true, revert: true},
    });
    layOut(tree);
    const crop = tree.root.findAllByType(OptionCard);
    expect(crop.map(card => [card.props.label, !!card.props.active, !!card.props.disabled])).toEqual([
      ['Crop', true, false],
      ['Trim Margins', false, true],
      ['Rotate 90°', false, true],
      ['Flip ↔', false, true],
      ['Flip ↕', false, true],
      ['Scan Page', false, true],
    ]);
    expect(tree.root.findAllByType(SegmentedTabs)[0].props.disabled).toBe(true);
    // Revert acts on the image, so it is off; Undo takes the stroke, Redo has none.
    const [pill] = tree.root.findAllByType(HistoryPill);
    expect(pill.props).toMatchObject({canRevert: false, canUndo: true, canRedo: false});
    expect(tree.root.findAllByProps({children: copy['editor.drawCrop']}).length).toBeGreaterThan(0);
    expect(
      tree.root.findByProps({testID: 'editor-canvas'}).props.onStartShouldSetResponder(),
    ).toBe(true);
    // The old pen-mode button rows are gone.
    expect(tree.root.findAllByProps({label: 'Clear Marks'})).toHaveLength(0);
    expect(h.onMark).not.toHaveBeenCalled();
  });

  test('a Crop stroke draws nothing while the pen moves and its dots once it lifts (#278)', async () => {
    const {tree, h} = await show({...READY, tab: 'crop', draw: 'crop', marks: []});
    layOut(tree);
    const canvas = tree.root.findByProps({testID: 'editor-canvas'});
    const at = (x: number, y: number) => ({nativeEvent: {locationX: x, locationY: y}});
    act(() => {
      canvas.props.onResponderGrant(at(10, 10));
      canvas.props.onResponderMove(at(40, 40));
      canvas.props.onResponderRelease();
    });
    expect(h.onMark).toHaveBeenCalledTimes(1);
    const shown = await show({...READY, tab: 'crop', draw: 'crop', marks: [[{x: 110, y: 210}]]});
    layOut(shown.tree);
    const dots = shown.tree.root
      .findByProps({testID: 'editor-canvas'})
      .findAll(node => typeof node.type === 'string' && node.props.pointerEvents === 'none');
    expect(dots.length).toBeGreaterThan(0);
  });

  test('Erase shows no dot and the last erased stroke (#278)', async () => {
    const {tree} = await show({
      ...READY,
      tab: 'cut',
      draw: 'erase',
      marks: [[{x: 110, y: 210}]],
      strokes: ['/w/1-stroke.png'],
    });
    layOut(tree);
    const [picture] = tree.root.findAllByProps({accessibilityLabel: 'The lassoed image'});
    expect(picture.props.source).toEqual({uri: 'file:///w/1-stroke.png'});
    const dots = tree.root
      .findByProps({testID: 'editor-canvas'})
      .findAll(node => typeof node.type === 'string' && node.props.pointerEvents === 'none');
    expect(dots).toHaveLength(0);
  });

  test('the picture keeps a floor of the height (#279)', async () => {
    const {tree} = await show(READY);
    const stage = tree.root.findAll(
      node =>
        typeof node.type === 'string' &&
        typeof node.props.onLayout === 'function',
    )[0];
    expect(StyleSheet.flatten(stage.props.style)).toMatchObject({
      flexGrow: 1,
      minHeight: '30%',
    });
  });

  test('nothing lassoed shows Needs: what, why, the two steps and Close (#248)', async () => {
    const {tree, h} = await show({phase: 'needs'});
    const strings = tree.root
      .findAll(node => typeof node.props.children === 'string')
      .map(node => node.props.children);
    expect(strings).toEqual(
      expect.arrayContaining([
        copy['needs.lasso'],
        copy['needs.lassoReason'],
        ...copy['needs.lassoSteps'].map((step, i) => `${i + 1}. ${step}`),
      ]),
    );
    await act(async () => {
      tree.root
        .findAll(
          node =>
            node.props.accessibilityLabel === 'Close' &&
            typeof node.props.onPress === 'function',
        )[0]
        .props.onPress();
    });
    expect(h.onClose).toHaveBeenCalledTimes(1);
  });

  test('the canvas takes no pen outside a drawing', async () => {
    const {tree} = await show(READY);
    layOut(tree);
    expect(
      tree.root.findByProps({testID: 'editor-canvas'}).props.onStartShouldSetResponder(),
    ).toBe(false);
  });
});
