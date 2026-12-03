/** Lasso Actions' module table and settings file (#306): old shape, new shape, corrupt file, and an off module. */
import {buttonKindProblem, ok} from '@ink-tools/sn-adapter/official';
import {
  activeLookup,
  builtModules,
  MODULE_IDS,
  MODULES,
  moduleStates,
  syncModules,
} from '../src/modules';
import {HEADING_BUTTONS} from '../src/headings/buttons';
import * as built from '../src/collection/built';
import {COLLECTION_BUTTONS, PASTE_ID} from '../src/collection/buttons';
import {
  defaultSettings,
  LASSO_SETTINGS_VERSION,
  parseLassoSettings,
  serializeLassoSettings,
  serializeSettings,
} from '../src/settings';
import {
  BUTTON_TYPE_LASSO,
  BUTTON_TYPE_SIDEBAR,
  EDIT_DATA_STROKES,
  SHOW_FULL_VIEW,
  SHOW_NO_VIEW,
  ButtonDeps,
  isOn,
  LassoButton,
  resetButtonsForTests,
  syncStates,
} from '../src/buttons';

const ALL_ON = {lookup: true, headings: true, collection: true, merge: true};

/** A host that takes every button and grants every permission. */
const fakeDeps = () =>
  ({
    register: jest.fn(async () => ok(true as const)),
    unregister: jest.fn(async (_id: number) => ok(true as const)),
    hasPermission: jest.fn(async () => ok(true)),
    requestPermission: jest.fn(async () => ok(2)),
    log: () => {},
  }) satisfies ButtonDeps;

/** Undoes what one test changed, once it ends, passed or failed. */
let afterThis = () => {};
afterEach(() => {
  afterThis();
  afterThis = () => {};
});

test('every module id has one row', () => {
  expect(MODULES.map(row => row.id)).toEqual([...MODULE_IDS]);
});

test("Word Lookup's file is read whole as Lookup's settings, every module on, to be written once in the new shape", () => {
  const old = serializeSettings({
    ...defaultSettings,
    definition: true,
    sourcesOff: ['openmoji'],
  });
  const {settings, problems} = parseLassoSettings(old);
  expect(problems).toEqual([]);
  expect(settings.oldShape).toBe(true);
  expect(settings.modules).toEqual(ALL_ON);
  expect(settings.lookup).toEqual({
    ...defaultSettings,
    definition: true,
    sourcesOff: ['openmoji'],
  });
  const written = JSON.parse(
    serializeLassoSettings({...settings, oldShape: false}),
  );
  expect(written.version).toBe(LASSO_SETTINGS_VERSION);
  expect(written.lookup.definition).toBe(true);
  expect(written.lookup.version).toBeUndefined();
});

test('a file already in the new shape is read as it is, not marked for a rewrite', () => {
  const settings = {
    ...parseLassoSettings(null).settings,
    modules: {lookup: false, headings: true, collection: true, merge: true},
    otherModules: {gestures: true},
  };
  const again = parseLassoSettings(serializeLassoSettings(settings));
  expect(again.problems).toEqual([]);
  expect(again.settings).toEqual({...settings, oldShape: false});
  expect(JSON.parse(serializeLassoSettings(again.settings)).modules).toEqual({
    gestures: true,
    lookup: false,
    headings: true,
    collection: true,
    merge: true,
  });
});

test('a corrupt or missing file gives the defaults, every module on, and throws nothing', () => {
  for (const text of [null, '{', '[1]', 'null']) {
    const {settings} = parseLassoSettings(text);
    expect(settings.modules).toEqual(ALL_ON);
    expect(settings.lookup).toEqual(defaultSettings);
  }
  const bad = parseLassoSettings(
    JSON.stringify({modules: {lookup: 'no'}, lookup: 3}),
  );
  expect(bad.settings.modules).toEqual(ALL_ON);
  expect(bad.problems).toHaveLength(1);
});

test('with the Lookup module off no Lookup button is on, and on again its switches come back', () => {
  const lookup = {...defaultSettings, definition: true};
  const off = activeLookup({...ALL_ON, lookup: false}, lookup);
  const lookupButtons = MODULES[0].buttons as readonly LassoButton[];
  expect(lookupButtons.filter(button => isOn(off, button))).toEqual([]);
  expect(activeLookup(ALL_ON, lookup)).toBe(lookup);
});

test('a switch of the removed Convert to Text module is kept and registers no button (#609)', () => {
  const {settings, problems} = parseLassoSettings(
    JSON.stringify({version: 2, modules: {lookup: true, convert: true, headings: true, collection: true}, lookup: {}}),
  );
  expect(problems).toEqual([]);
  expect(settings.modules).toEqual(ALL_ON);
  expect(settings.otherModules).toEqual({convert: true});
  // Collection's Paste was the last id before Convert to Text's, PASTE_ID + 1.
  const ids = moduleStates(settings).map(state => state.button.id);
  expect(ids).not.toContain(PASTE_ID + 1);
  expect(MODULES.map(row => row.id)).not.toContain('convert');
});

test('Headings registers its four lasso buttons while it is on, and none while it is off (#252)', async () => {
  const on = (modules: typeof ALL_ON) =>
    moduleStates({...parseLassoSettings(null).settings, modules})
      .filter(state => state.on)
      .map(state => state.button.id);
  const ids = HEADING_BUTTONS.map(button => button.id);
  expect(on(ALL_ON)).toEqual(expect.arrayContaining(ids));
  expect(on({...ALL_ON, headings: false})).not.toEqual(
    expect.arrayContaining([ids[0]]),
  );
  // Turning Lookup off leaves the Headings buttons on.
  expect(on({lookup: false, headings: true, collection: false, merge: false})).toEqual(ids);

  resetButtonsForTests();
  const deps = fakeDeps();
  const settings = parseLassoSettings(null).settings;
  await syncModules(settings, deps);
  const calls = deps.register.mock.calls as unknown as [
    number,
    string[],
    {id: number; name: string},
  ][];
  const heading = calls.filter(([, , config]) => ids.includes(config.id));
  expect(heading.map(([type, , config]) => [type, config.name])).toEqual([
    [BUTTON_TYPE_LASSO, 'Heading 1'],
    [BUTTON_TYPE_LASSO, 'Heading 2'],
    [BUTTON_TYPE_LASSO, 'Heading 3'],
    [BUTTON_TYPE_LASSO, 'Heading 4'],
  ]);
  await syncModules(
    {...settings, modules: {...settings.modules, headings: false}},
    deps,
  );
  expect(deps.unregister.mock.calls.map(([id]) => id)).toEqual(ids);
  resetButtonsForTests();
});

test('Collection registers two lasso rows and one toolbar button with a view, and keeps its setting (#249)', async () => {
  // In a build with Collection: the default build leaves it out (#671).
  const withCollection = jest.replaceProperty(built, 'COLLECTION_BUILT', true);
  afterThis = () => withCollection.restore();
  resetButtonsForTests();
  const deps = fakeDeps();
  await syncModules(parseLassoSettings(null).settings, deps);
  const calls = deps.register.mock.calls as unknown as [
    number,
    string[],
    {id: number; name: string; showType: number; editDataTypes?: number[]},
  ][];
  const ids = COLLECTION_BUTTONS.map(button => button.id);
  expect(
    calls
      .filter(([, , config]) => ids.includes(config.id))
      .map(([type, , config]) => [
        type,
        config.name,
        config.showType,
        config.editDataTypes,
      ]),
  ).toEqual([
    [BUTTON_TYPE_LASSO, 'Add to Collection', SHOW_NO_VIEW, [EDIT_DATA_STROKES]],
    [BUTTON_TYPE_LASSO, 'Cut to Collection', SHOW_NO_VIEW, [EDIT_DATA_STROKES]],
    [BUTTON_TYPE_SIDEBAR, 'Paste Collection…', SHOW_FULL_VIEW, undefined],
  ]);
  resetButtonsForTests();

  const defaults = parseLassoSettings(null).settings;
  expect(defaults.collection).toEqual({keepAfterPaste: false});
  const kept = parseLassoSettings(
    serializeLassoSettings({...defaults, collection: {keepAfterPaste: true}}),
  );
  expect(kept.problems).toEqual([]);
  expect(kept.settings.collection).toEqual({keepAfterPaste: true});
  const wrong = parseLassoSettings(
    JSON.stringify({modules: {}, collection: {keepAfterPaste: 'yes'}}),
  );
  expect(wrong.settings.collection).toEqual({keepAfterPaste: false});
  expect(wrong.problems).toHaveLength(1);
});

test('Heading Size is saved, own size by default, and a wrong value falls back to it (owner D90)', () => {
  const defaults = parseLassoSettings(null).settings;
  expect(defaults.headings).toEqual({size: 'own'});
  const full = parseLassoSettings(serializeLassoSettings({...defaults, headings: {size: 'full'}}));
  expect(full.problems).toEqual([]);
  expect(full.settings.headings).toEqual({size: 'full'});
  const wrong = parseLassoSettings(JSON.stringify({modules: {}, headings: {size: 'wide'}}));
  expect(wrong.settings.headings).toEqual({size: 'own'});
  expect(wrong.problems).toEqual(['settings: headings.size is not own or full; own size is used']);
});

test('the move-first flag is read from the file, kept on a write, and a wrong value is named (#252)', () => {
  const flagged = parseLassoSettings(JSON.stringify({modules: {}, headings: {size: 'own', moveFirstWaitMs: 250}}));
  expect(flagged.problems).toEqual([]);
  expect(flagged.settings.headings).toEqual({size: 'own', moveFirstWaitMs: 250});
  expect(parseLassoSettings(serializeLassoSettings(flagged.settings)).settings.headings.moveFirstWaitMs).toBe(250);
  const wrong = parseLassoSettings(JSON.stringify({modules: {}, headings: {size: 'own', moveFirstWaitMs: 99999}}));
  expect(wrong.settings.headings).toEqual({size: 'own'});
  expect(wrong.problems).toHaveLength(1);
});

test('a default build registers no Collection button and shows no Collection switch; a build with it registers all three (#671)', () => {
  const settings = {...parseLassoSettings(null).settings, modules: ALL_ON};
  const collection = (collectionBuilt?: boolean) =>
    moduleStates(settings, collectionBuilt)
      .filter(state => COLLECTION_BUTTONS.includes(state.button))
      .map(state => [state.button.id, state.on]);
  const ids = COLLECTION_BUTTONS.map(button => button.id);
  expect(ids).toHaveLength(3);
  expect(collection()).toEqual(ids.map(id => [id, false]));
  expect(collection(true)).toEqual(ids.map(id => [id, true]));
  expect(builtModules().map(row => row.id)).toEqual(['lookup', 'headings', 'merge']);
  expect(builtModules(true).map(row => row.id)).toEqual([...MODULE_IDS]);
});

describe("metro.config.js's Collection flag (#671)", () => {
  const resolved = (flag: string | undefined, name: string): string => {
    const saved = process.env.LASSO_COLLECTION;
    const setFlag = (value: string | undefined) => {
      if (value === undefined) {
        delete process.env.LASSO_COLLECTION;
      } else {
        process.env.LASSO_COLLECTION = value;
      }
    };
    setFlag(flag);
    let out = '';
    jest.isolateModules(() => {
      const config = require('../metro.config.js');
      const context = {resolveRequest: (_c: unknown, n: string) => n};
      out = config.resolver.resolveRequest(context, name, 'android');
    });
    setFlag(saved);
    return out;
  };

  test('bundles built.ts by default and built.on.ts with LASSO_COLLECTION=1', () => {
    expect(resolved(undefined, './collection/built')).toBe('./collection/built');
    expect(resolved('1', './collection/built')).toBe('./collection/built.on');
    expect(resolved('1', './collection/buttons')).toBe('./collection/buttons');
  });
});

test('each button of every module has the name of its kind, as the device checks it (#666)', async () => {
  resetButtonsForTests();
  afterThis = resetButtonsForTests;
  const deps = fakeDeps();
  const buttons = MODULES.flatMap(row => row.buttons);
  await syncStates(buttons.map(button => ({button, on: true})), deps);
  const calls = deps.register.mock.calls as unknown as Parameters<ButtonDeps['register']>[];
  expect(calls).toHaveLength(buttons.length);
  expect(calls.map(([, , config, options]) => buttonKindProblem(config, options)).filter(Boolean)).toEqual([]);
});
