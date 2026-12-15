/** Smart Pen's Settings view: the shared size rules, one switch per module, and each module's settings (#305). */
import {BACK_LABEL} from '@ink-tools/ui-kit/controlsCopy';
import React from 'react';
import {Dimensions} from 'react-native';
import renderer, {act, ReactTestRenderer} from 'react-test-renderer';
import {screenBreaks} from '@ink-tools/ui-kit/screenBreaks';
import {catchBackKey, fakeBackKeyModule} from '@ink-tools/ui-kit/backKeyTest';
import {GROWS_ID, WorkingStrip} from '@ink-tools/ui-kit';
import {pressables, quietWorking, shownTexts} from '@ink-tools/ui-kit/problemTest';
import {expectDeveloperToolsSwitch, memoryDeveloperTools} from '@ink-tools/ui-kit/developerToolsTest';
import App from '../App';
import {copy} from '../src/copy';
import {copy as textCopy} from '../src/modules/text/copy';
import {DEFAULT_PEN_SETTINGS, type PenSettings} from '../src/settings';
import {copy as gestureCopy} from '../src/modules/gestures/copy';
import type {GestureCheck} from '../src/modules/gestures/requirement';
import {checkModules, type ModuleNeeds} from '../src/needs';

const mount = async (
  settings: PenSettings = DEFAULT_PEN_SETTINGS,
  close = () => {},
  {
    load = async () => settings,
    save = jest.fn(async (_next: PenSettings) => {}),
    checkGestures = async (): Promise<GestureCheck> => ({kind: 'met'}),
    checkNeeds = async (): Promise<ModuleNeeds> => ({}),
  }: {
    load?: () => Promise<PenSettings>;
    save?: (next: PenSettings) => Promise<void>;
    checkGestures?: () => Promise<GestureCheck>;
    checkNeeds?: () => Promise<ModuleNeeds>;
  } = {},
) => {
  const apply = jest.fn(async (_next: PenSettings) => {});
  let tree!: ReactTestRenderer;
  await act(async () => {
    tree = renderer.create(
      <App
        close={close}
        load={load}
        save={save}
        apply={apply}
        checkGestures={checkGestures}
        checkNeeds={checkNeeds}
      />,
    );
  });
  return {tree, save: save as jest.Mock, apply};
};

beforeEach(() => {
  // The Manta's window, so Settings shows its two panes (#705).
  jest.spyOn(Dimensions, 'get').mockReturnValue({width: 1024, height: 1365.3, scale: 1.875, fontScale: 1});
});

afterEach(() => {
  jest.restoreAllMocks();
});

/** The control with that spoken name; a module's switch before its section of the same name. */
const control = (tree: ReactTestRenderer, label: string) => {
  const acting = tree.root.findAll(
    node =>
      node.props.accessibilityLabel === label &&
      typeof node.props.onPress === 'function',
  );
  const found = acting.find(node => node.props.accessibilityRole === 'switch') ?? acting[0];
  if (!found) {
    throw new Error(`no control named ${label}`);
  }
  return found;
};
const texts = (tree: ReactTestRenderer) =>
  tree.root
    .findAll(
      node =>
        typeof node.type === 'string' && typeof node.props.children === 'string',
    )
    .map(node => node.props.children as string);

/** The sections the left pane lists, by name (#705). */
const sectionNames = (tree: ReactTestRenderer) =>
  [
    ...new Set(
      tree.root
        .findAll(node => node.props.accessibilityRole === 'button' && typeof node.props.onPress === 'function')
        .map(node => node.props.accessibilityLabel as string),
    ),
  ];
/** Opens the Settings section with that name from the left pane (#705), or a sub-page, whose row says its value after it (#738). */
const section = (tree: ReactTestRenderer, label: string) =>
  act(() =>
    tree.root
      .find(
        node =>
          (node.props.accessibilityLabel === label || String(node.props.accessibilityLabel).startsWith(`${label}, `)) &&
          node.props.accessibilityRole === 'button' &&
          typeof node.props.onPress === 'function',
      )
      .props.onPress(),
  );
const labels = (tree: ReactTestRenderer) =>
  tree.root
    .findAll(
      node =>
        typeof node.type === 'string' &&
        node.props.accessibilityLabel !== undefined,
    )
    .map(node => node.props.accessibilityLabel as string);

test('the Settings view keeps the size rules, names the plugin and heads the open section (#705)', async () => {
  const {tree} = await mount();
  expect(screenBreaks(tree.root)).toEqual([]);
  expect(texts(tree)).toContain('Smart Pen');
  const headers = tree.root.findAllByProps({accessibilityRole: 'header'});
  expect(headers[0].props.children).toBe('General');
});

test('each module has a switch, and a tap applies and saves it', async () => {
  const {tree, save, apply} = await mount();
  act(() => control(tree, 'Smart Shapes').props.onPress());
  const next = {...DEFAULT_PEN_SETTINGS, modules: {text: true, shapes: false, gestures: true, table: true}};
  expect(apply).toHaveBeenLastCalledWith(next);
  expect(save).toHaveBeenLastCalledWith(next);
  expect(control(tree, 'Smart Shapes').props.accessibilityState.checked).toBe(
    false,
  );
});

test("an off module's settings leave the view", async () => {
  const {tree} = await mount({
    ...DEFAULT_PEN_SETTINGS,
    modules: {text: false, shapes: true, gestures: true, table: false},
  });
  expect(sectionNames(tree)).toEqual(expect.arrayContaining(['General', 'Smart Shapes', 'Gestures', 'Storage', 'About']));
  expect(sectionNames(tree)).not.toContain('Real-Time Text');
  const none = await mount({
    ...DEFAULT_PEN_SETTINGS,
    modules: {text: false, shapes: false, gestures: false, table: false},
  });
  expect(sectionNames(none.tree)).not.toContain('Smart Shapes');
  expect(labels(none.tree)).toContain('Real-Time Text');
});

test("each module's settings change and are saved", async () => {
  const {tree, save} = await mount();
  section(tree, 'Real-Time Text');
  act(() => control(tree, 'Word Spacing: Wide').props.onPress());
  expect(save.mock.calls[0][0].text.spacing).toBe('wide');
  // Each shape's row shows its size and opens a popup with its switch and size (#850, #772).
  section(tree, 'Smart Shapes');
  expect(labels(tree)).toEqual(expect.arrayContaining(['Circle, 16 mm', 'Arrow, 16 mm']));
  act(() => control(tree, 'Arrow, 16 mm').props.onPress());
  // The test renderer measures nothing: give the rows a box, so the popup is drawn.
  act(() =>
    tree.root
      .findAll(node => node.props.collapsable === false && typeof node.props.onLayout === 'function')
      .forEach(node => node.props.onLayout({nativeEvent: {layout: {x: 0, y: 200, width: 600, height: 80}}})),
  );
  act(() => control(tree, 'Smallest Size: 32 mm').props.onPress());
  expect(save.mock.calls[1][0].shapes.minSizeMm.arrow).toBe(32);
  expect(save.mock.calls[1][0].shapes.minSizeMm.circle).toBe(16);
  expect(labels(tree)).toContain('Arrow, 32 mm');
  act(() => control(tree, 'Recognize').props.onPress());
  expect(save.mock.calls[2][0].shapes.shapes.arrow).toBe(false);
  // A shape that is off shows no size.
  expect(labels(tree)).toContain('Arrow, Off');
  expect(() => control(tree, 'Smallest Size: 32 mm')).toThrow('no control named');
  // Each change starts from the last one, so none is lost.
  expect(save.mock.calls[2][0].text.spacing).toBe('wide');
});

test('Close and Back close the Settings view (#204, #266)', async () => {
  const back = catchBackKey();
  const close = jest.fn();
  const {tree} = await mount(DEFAULT_PEN_SETTINGS, close);
  expect(back.press()).toBe(true);
  act(() => control(tree, 'Close').props.onPress());
  expect(close).toHaveBeenCalledTimes(2);
  back.restore();
});


test('a settings file that cannot be read shows the defaults with a note', async () => {
  const log = jest.spyOn(console, 'log').mockImplementation(() => {});
  const {tree} = await mount(DEFAULT_PEN_SETTINGS, () => {}, {
    load: async () => {
      throw new Error('no file');
    },
  });
  expect(control(tree, 'Smart Shapes').props.accessibilityState.checked).toBe(
    true,
  );
  expect(texts(tree)).toContain(
    'Could not read the settings file, so these are the defaults. A change is kept until the tablet restarts.',
  );
  // The failure keeps ui-kit's title bar and its Close (#257).
  expect(control(tree, 'Close')).toBeDefined();
  log.mockRestore();
});

test('a change that fails to save is put back and said', async () => {
  const log = jest.spyOn(console, 'log').mockImplementation(() => {});
  const {tree} = await mount(DEFAULT_PEN_SETTINGS, () => {}, {
    save: async () => {
      throw new Error('disk full');
    },
  });
  await act(async () => {
    control(tree, 'Smart Shapes').props.onPress();
  });
  expect(control(tree, 'Smart Shapes').props.accessibilityState.checked).toBe(
    true,
  );
  expect(texts(tree)).toContain(
    'Could not apply or save that change. Try again.',
  );
  // In the row of the module it came from, its hint too, never under the panes (#774).
  expect(control(tree, 'Smart Shapes').props.accessibilityHint).toBe('Could not apply or save that change. Try again.');
  expect(control(tree, 'Real-Time Text').props.accessibilityHint).not.toBe('Could not apply or save that change. Try again.');
  expect(control(tree, 'Close')).toBeDefined();
  log.mockRestore();
});

test("Real-Time Text's own settings sit in its section (#705)", async () => {
  const {tree} = await mount();
  expect(labels(tree)).not.toContain(textCopy['settings.start']);
  section(tree, 'Real-Time Text');
  expect(tree.root.findAllByProps({accessibilityRole: 'header'})[0].props.children).toBe('Real-Time Text');
  expect(labels(tree)).toContain(textCopy['settings.start']);
});

test('a section whose module is turned off leaves, and the first section shows (#705)', async () => {
  const {tree} = await mount();
  section(tree, 'General');
  act(() => control(tree, 'Smart Shapes').props.onPress());
  expect(sectionNames(tree)).not.toContain('Smart Shapes');
  expect(tree.root.findAllByProps({accessibilityRole: 'header'})[0].props.children).toBe('General');
});

test('the view shows Close and the module switches before the settings file is read (#257, #528)', async () => {
  let tree!: ReactTestRenderer;
  await act(async () => {
    tree = renderer.create(<App load={() => new Promise(() => {})} />);
  });
  expect(control(tree, 'Close')).toBeDefined();
  // The module switches show their defaults at once, grey, so a press writes nothing before the read (D101 A, #528).
  const pending = control(tree, 'Smart Shapes');
  expect(pending.props.accessibilityState).toEqual(expect.objectContaining({disabled: true, checked: DEFAULT_PEN_SETTINGS.modules.shapes}));
  expect(labels(tree)).not.toContain(textCopy['settings.start']);
});

test('a button that failed on the tablet shows the Error state with its reason and Close, in place of Settings (#257)', async () => {
  const working = quietWorking({failed: copy['working.failed'], timeout: copy['working.timeout']});
  let tree!: ReactTestRenderer;
  await act(async () => {
    tree = renderer.create(
      <App working={working} close={() => {}} load={async () => DEFAULT_PEN_SETTINGS} save={async () => {}} apply={async () => {}} />,
    );
  });
  await act(async () => {
    working.hold({what: textCopy['toast.undoFailed'], reason: textCopy['error.again']});
  });
  expect(tree.root.findAllByType(WorkingStrip).length).toBe(1);
  expect(shownTexts(tree.root)).toEqual([textCopy['toast.undoFailed'], textCopy['error.again']]);
  const [close] = pressables(tree.root);
  await act(async () => {
    close.props.onPress();
  });
  expect(working.problem()).toBeNull();
  expect(tree.root.findAllByType(WorkingStrip).length).toBe(0);
});

test('the view arms its own Back key module once, so Back never reaches the note (#300)', async () => {
  // Device round 9: Back on a plugin view with no module closed the note behind it.
  const module = fakeBackKeyModule('SmartPenBack');
  await mount();
  await act(async () => {});
  expect(module.listen).toHaveBeenCalledTimes(1);
  module.restore();
});

test('a gesture maps to a tool and is saved (#270)', async () => {
  const {tree, save} = await mount();
  // One Gestures section whose rows open a page per gesture, so each page fits one screen and the
  // sections fit the Nomad, with no caption repeating the page's bar (#715, #738).
  expect(sectionNames(tree)).not.toContain('Gesture: Double Tap');
  section(tree, 'Gestures');
  expect(shownTexts(tree.root)).toContain(gestureCopy['settings.needs']);
  expect(labels(tree)).toEqual(expect.arrayContaining(['Double Tap, Pen 1', 'Triple Tap, Eraser 1']));
  section(tree, 'Double Tap');
  expect(control(tree, 'Double Tap: Pen 1').props.accessibilityState.checked).toBe(true);
  expect(() => control(tree, 'Triple Tap: Pen 1')).toThrow('no control named');
  section(tree, BACK_LABEL);
  section(tree, 'Triple Tap');
  expect(control(tree, 'Triple Tap: Eraser 1').props.accessibilityState.checked).toBe(true);
  section(tree, BACK_LABEL);
  section(tree, 'Two-Finger Tap');
  act(() => control(tree, 'Two-Finger Tap: Lasso').props.onPress());
  expect(save.mock.calls[0][0].gestures.twoFingerTap).toBe('lasso');
  // The section says what Gestures need; a gesture's page repeats none of it (#862).
  expect(shownTexts(tree.root)).not.toContain(gestureCopy['settings.needs']);
  // Ten choices take more than one screen on the Nomad, so a gesture's page may go on to a second
  // page, as a list that grows does (owner decision D205 A on #862).
  expect(tree.root.findAll(node => node.props.nativeID === GROWS_ID).length).toBeGreaterThan(0);
});

test('Gestures show as unavailable with the missing piece and its step (#245, #270)', async () => {
  const {tree} = await mount(DEFAULT_PEN_SETTINGS, () => {}, {
    checkGestures: async () => ({
      kind: 'unmet',
      missing: [{kind: 'service', readyFile: '/shared/ready'}],
    }),
  });
  section(tree, 'Gestures');
  const unavailable =
    'Tool actions are unavailable: the helper service that presses the toolbar is not available yet. Go to Last Page still works.';
  const shown = shownTexts(tree.root);
  expect(shown).toContain(unavailable);
  // No step names a service no build ships yet (#270).
  expect(shown.join(' ')).not.toMatch(/Accessibility/);
  section(tree, 'Two-Finger Tap');
  // The reason stands on the section the page opens from; the page says in one line that the grey
  // tool actions are unavailable and where the reason is (#862 audit).
  expect(shownTexts(tree.root)).not.toContain(unavailable);
  expect(shownTexts(tree.root)).toContain(gestureCopy['settings.toolsOff']);
  // Unmet, the tool values are grey and choose nothing (#270), with no reason line of their own.
  const pen = control(tree, 'Two-Finger Tap: Lasso');
  expect(pen.props.accessibilityState.disabled).toBe(true);
  expect(pen.props.disabled).toBe(true);
  expect(pen.props.accessibilityHint).toBeUndefined();
  expect(screenBreaks(tree.root)).toEqual([]);
});

test('Go to Last Page is chosen and saved while the tool actions are unavailable (#862)', async () => {
  const {tree, save} = await mount(DEFAULT_PEN_SETTINGS, () => {}, {
    checkGestures: async () => ({
      kind: 'unmet',
      missing: [{kind: 'service', readyFile: '/shared/ready'}],
    }),
  });
  section(tree, 'Gestures');
  section(tree, 'Three-Finger Tap');
  const lastPage = control(tree, 'Three-Finger Tap: Go to Last Page');
  expect(lastPage.props.accessibilityState.disabled).toBeFalsy();
  act(() => lastPage.props.onPress());
  expect(save.mock.calls[0][0].gestures.threeFingerTap).toBe('lastPage');
  expect(control(tree, 'Three-Finger Tap: Nothing').props.accessibilityState.disabled).toBeFalsy();
});

test('the view logs once when its settings and the Gestures check are ready, with the time from its mount (#686)', async () => {
  const log = jest.spyOn(console, 'log').mockImplementation(() => {});
  try {
    const {tree} = await mount();
    const ready = log.mock.calls.map(call => String(call[0])).filter(line => line.startsWith('SmartPen: settings ready in '));
    expect(ready).toHaveLength(1);
    expect(ready[0]).toMatch(/^SmartPen: settings ready in \d+ ms \(settings read \d+ ms, Gestures check \d+ ms\)$/);
    await act(async () => {
      await control(tree, 'Smart Shapes').props.onPress();
    });
    expect(log.mock.calls.filter(call => String(call[0]).startsWith('SmartPen: settings ready in '))).toHaveLength(1);
  } finally {
    log.mockRestore();
  }
});

test('the ready line waits for the settings file (#686)', async () => {
  const log = jest.spyOn(console, 'log').mockImplementation(() => {});
  try {
    await mount(DEFAULT_PEN_SETTINGS, () => {}, {load: () => new Promise(() => {})});
    expect(log.mock.calls.some(call => String(call[0]).startsWith('SmartPen: settings ready in '))).toBe(false);
  } finally {
    log.mockRestore();
  }
});

test('About holds the Developer Tools switch, and the section shows only while it is on (#766)', async () => {
  const developer = memoryDeveloperTools();
  let tree!: ReactTestRenderer;
  await act(async () => {
    tree = renderer.create(<App load={async () => DEFAULT_PEN_SETTINGS} save={async () => {}} apply={async () => {}} checkGestures={async () => ({kind: 'met'})} developer={developer} />);
  });
  await expectDeveloperToolsSwitch(tree, developer);
});

test('a module that is on and was refused a file permission says so as its status line; a ready one keeps its note (#866)', async () => {
  const needs = () => checkModules({granted: async permission => permission !== 'plugin.permission.FILE:WRITE'});
  const {tree} = await mount(DEFAULT_PEN_SETTINGS, () => {}, {checkNeeds: needs});
  const shown = texts(tree);
  expect(shown.filter(line => line === 'On, but not running: allow Read Files and Modify Files in Settings\u00A0> Apps\u00A0> Plugins\u00A0> Smart Pen\u00A0> Permissions.')).toHaveLength(3);
  expect(shown).toContain(copy['module.gesturesNote']);
  const ready = await mount(DEFAULT_PEN_SETTINGS, () => {}, {checkNeeds: () => checkModules({granted: async () => true})});
  expect(texts(ready.tree).some(line => line.startsWith('On, but not running'))).toBe(false);
  expect(texts(ready.tree)).toContain(copy['module.shapesNote']);
});

test('a module that is off shows its note, not a missing need (#866)', async () => {
  const off = {...DEFAULT_PEN_SETTINGS, modules: {...DEFAULT_PEN_SETTINGS.modules, shapes: false, text: false}};
  const {tree} = await mount(off, () => {}, {checkNeeds: () => checkModules({granted: async () => false})});
  const shown = texts(tree);
  expect(shown.filter(line => line === 'On, but not running: allow Read Files and Modify Files in Settings\u00A0> Apps\u00A0> Plugins\u00A0> Smart Pen\u00A0> Permissions.')).toHaveLength(1);
  expect(shown).toContain(copy['module.shapesNote']);
  expect(shown).toContain(copy['module.textNote']);
});
