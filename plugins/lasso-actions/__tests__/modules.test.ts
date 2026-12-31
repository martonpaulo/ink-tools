/** Lasso Actions' module table and settings file (#306): old shape, new shape, corrupt file, and an off module. */
import {
  buttonKindProblem,
  EDIT_DATA_PICTURE,
  lassoTypes,
  ok,
} from '@ink-tools/sn-adapter/official';
import {
  activeLookup,
  MODULE_IDS,
  MODULES,
  moduleStates,
  syncModules,
} from '../src/modules';
import {HEADING_BUTTONS} from '../src/headings/buttons';
import {RETIRED_BUTTON_IDS} from '../src/modes';
import {
  defaultSettings,
  LASSO_SETTINGS_VERSION,
  parseLassoSettings,
  serializeLassoSettings,
  serializeSettings,
} from '../src/settings';
import {
  BUTTON_TYPE_LASSO,
  ButtonDeps,
  isOn,
  LassoButton,
  resetButtonsForTests,
  syncStates,
} from '../src/buttons';

const ALL_ON = {lookup: true, headings: true, merge: true, breakApart: true, restyle: true, imageEditing: true};
/** A new install: every module on but Break Apart and Restyle, which start off (owner D204, #848, #877). */
const DEFAULTS = {...ALL_ON, breakApart: false, restyle: false};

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
  expect(settings.modules).toEqual(DEFAULTS);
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
    modules: {lookup: false, headings: true, merge: true, breakApart: false, restyle: false, imageEditing: true},
    otherModules: {gestures: true},
  };
  const again = parseLassoSettings(serializeLassoSettings(settings));
  expect(again.problems).toEqual([]);
  expect(again.settings).toEqual({...settings, oldShape: false});
  expect(JSON.parse(serializeLassoSettings(again.settings)).modules).toEqual({
    gestures: true,
    lookup: false,
    headings: true,
    merge: true,
    breakApart: false,
    restyle: false,
    imageEditing: true,
  });
});

test('a corrupt or missing file gives the defaults, every module on but Break Apart, and throws nothing', () => {
  for (const text of [null, '{', '[1]', 'null']) {
    const {settings} = parseLassoSettings(text);
    expect(settings.modules).toEqual(DEFAULTS);
    expect(settings.lookup).toEqual(defaultSettings);
  }
  const bad = parseLassoSettings(
    JSON.stringify({modules: {lookup: 'no'}, lookup: 3}),
  );
  expect(bad.settings.modules).toEqual(DEFAULTS);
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
    JSON.stringify({version: 2, modules: {lookup: true, convert: true, headings: true, merge: true}, lookup: {}}),
  );
  expect(problems).toEqual([]);
  expect(settings.modules).toEqual(DEFAULTS);
  expect(settings.otherModules).toEqual({convert: true});
  expect(MODULES.map(row => row.id)).not.toContain('convert');
});

test('Headings registers its one «Make Heading…» button while it is on, and none while it is off (#820)', async () => {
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
  expect(on({lookup: false, headings: true, merge: false, breakApart: false, restyle: false, imageEditing: false})).toEqual(ids);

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
    [BUTTON_TYPE_LASSO, 'Make Heading…'],
  ]);
  // The four level buttons' ids 2000 to 2003 are retired, unregistered at start-up, never reused.
  expect(ids).toEqual([2009]);
  expect(RETIRED_BUTTON_IDS).toEqual(expect.arrayContaining([2000, 2001, 2002, 2003]));
  expect(RETIRED_BUTTON_IDS).not.toContain(ids[0]);
  await syncModules(
    {...settings, modules: {...settings.modules, headings: false}},
    deps,
  );
  expect(deps.unregister.mock.calls.map(([id]) => id)).toEqual(ids);
  resetButtonsForTests();
});

test('a settings file from a build with Collection reads with no problem and keeps its switch (#741)', () => {
  const {settings, problems} = parseLassoSettings(
    JSON.stringify({
      version: 2,
      modules: {lookup: true, headings: true, collection: true, merge: false},
      lookup: {},
      collection: {keepAfterPaste: true},
    }),
  );
  expect(problems).toEqual([]);
  expect(settings.modules).toEqual({lookup: true, headings: true, merge: false, breakApart: false, restyle: false, imageEditing: true});
  expect(settings.otherModules).toEqual({collection: true});
  expect(MODULES.map(row => row.id)).not.toContain('collection');
  const written = JSON.parse(serializeLassoSettings(settings));
  expect(written.modules.collection).toBe(true);
  expect(written.collection).toBeUndefined();
});

test('Heading Size is saved, own size by default, and a wrong value falls back to it (owner D90)', () => {
  const defaults = parseLassoSettings(null).settings;
  expect(defaults.headings).toEqual({size: 'own', form: 'typed'});
  const full = parseLassoSettings(serializeLassoSettings({...defaults, headings: {size: 'full', form: 'typed'}}));
  expect(full.problems).toEqual([]);
  expect(full.settings.headings).toEqual({size: 'full', form: 'typed'});
  const wrong = parseLassoSettings(JSON.stringify({modules: {}, headings: {size: 'wide'}}));
  expect(wrong.settings.headings).toEqual({size: 'own', form: 'typed'});
  expect(wrong.problems).toEqual(['settings: headings.size is not own or full; own size is used']);
});

test('the move-first flag is read from the file, kept on a write, and a wrong value is named (#252)', () => {
  const flagged = parseLassoSettings(JSON.stringify({modules: {}, headings: {size: 'own', moveFirstWaitMs: 250}}));
  expect(flagged.problems).toEqual([]);
  expect(flagged.settings.headings).toEqual({size: 'own', form: 'typed', moveFirstWaitMs: 250});
  expect(parseLassoSettings(serializeLassoSettings(flagged.settings)).settings.headings.moveFirstWaitMs).toBe(250);
  const wrong = parseLassoSettings(JSON.stringify({modules: {}, headings: {size: 'own', moveFirstWaitMs: 99999}}));
  expect(wrong.settings.headings).toEqual({size: 'own', form: 'typed'});
  expect(wrong.problems).toHaveLength(1);
});

test('the Headings form is saved, typed text by default, and a wrong value falls back to it (#820)', () => {
  const ink = parseLassoSettings(JSON.stringify({modules: {}, headings: {size: 'own', form: 'ink'}}));
  expect(ink.problems).toEqual([]);
  expect(ink.settings.headings.form).toBe('ink');
  expect(parseLassoSettings(serializeLassoSettings(ink.settings)).settings.headings.form).toBe('ink');
  const wrong = parseLassoSettings(JSON.stringify({modules: {}, headings: {size: 'own', form: 'bold'}}));
  expect(wrong.settings.headings.form).toBe('typed');
  expect(wrong.problems).toEqual(['settings: headings.form is not typed or ink; typed text is used']);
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

test('every lasso row of every module declares what it works on and registers its types (#756)', async () => {
  resetButtonsForTests();
  afterThis = resetButtonsForTests;
  const deps = fakeDeps();
  const buttons = MODULES.flatMap(row => row.buttons);
  const rows = buttons.filter(button => button.kind !== 'sidebar');
  expect(rows.filter(button => button.lasso === undefined).map(button => button.name)).toEqual([]);
  await syncStates(buttons.map(button => ({button, on: true})), deps);
  const calls = deps.register.mock.calls as unknown as Parameters<ButtonDeps['register']>[];
  const types = new Map(calls.map(([, , config]) => [config.id, config.editDataTypes]));
  expect(rows.map(button => [button.name, types.get(button.id)])).toEqual(
    rows.map(button => [button.name, lassoTypes(button.lasso!)]),
  );
  // A picture is grey for the Headings row and live for Merge (#756).
  const byName = new Map(rows.map(button => [button.name, types.get(button.id)]));
  expect(byName.get('Make Heading…')).not.toContain(EDIT_DATA_PICTURE);
  expect(byName.get('Merge Into Picture')).toContain(EDIT_DATA_PICTURE);
});
