/**
 * The Image Editing module's buttons in Lasso Actions (#717): the lasso row «Image Editing…» for a
 * picture (#522, #756) and the same editor on the note toolbar (#248), both with a full view, on
 * while the module is on, and the settings file of beta 34 reads the module as on.
 */
import {
  BUTTON_TYPE_LASSO,
  BUTTON_TYPE_SIDEBAR,
  buttonKindProblem,
  ok,
  SHOW_FULL_VIEW,
} from '@ink-tools/sn-adapter/official';
import {readFileSync} from 'fs';
import {join} from 'path';
import {ButtonDeps, resetButtonsForTests} from '../../src/buttons';
import {ICONS} from '../../src/icons';
import {moduleStates, MODULES, syncModules} from '../../src/modules';
import {parseLassoSettings} from '../../src/settings';
import {RETIRED_BUTTON_IDS} from '../../src/modes';
import {IMAGE_EDITING_BUTTONS, isEditorButton} from '../../src/image-editing/buttons';
import {EDITOR_BUTTON_ID, EDITOR_TOOLBAR_ID} from '../../src/image-editing/edits';

const fakeDeps = () =>
  ({
    register: jest.fn(async () => ok(true as const)),
    unregister: jest.fn(async (_id: number) => ok(true as const)),
    hasPermission: jest.fn(async () => ok(true)),
    requestPermission: jest.fn(async () => ok(2)),
    log: () => {},
  }) satisfies ButtonDeps;

type Registered = [
  number,
  string[],
  {id: number; name: string; editDataTypes?: number[]; showType?: number; icon?: string},
  {opensView?: boolean}?,
];

/** A settings file of Lasso Actions 0.2.0 beta 34, written before the module existed. */
const BETA_34 = JSON.stringify({
  version: 2,
  modules: {lookup: true, headings: true, merge: true},
  lookup: {definition: true},
});

afterEach(() => resetButtonsForTests());

test('a settings file of beta 34 reads the module as on and keeps Lookup\'s switches (#717)', () => {
  const {settings, problems} = parseLassoSettings(BETA_34);
  expect(problems).toEqual([]);
  expect(settings.modules.imageEditing).toBe(true);
  expect(settings.lookup.definition).toBe(true);
  expect(settings.oldShape).toBe(false);
});

test('the module registers the lasso row for a picture and the toolbar button, both with a full view (#522, #756, #248)', async () => {
  const deps = fakeDeps();
  await syncModules(parseLassoSettings(BETA_34).settings, deps);
  const calls = deps.register.mock.calls as unknown as Registered[];
  const editing = calls.filter(([, , config]) => isEditorButton(config.id));
  // Each name fits its kind, as the device's registerButton checks it (#666).
  expect(editing.map(([, , config, options]) => buttonKindProblem(config, options))).toEqual([null, null]);
  expect(editing.map(([type, apps, {id, name, editDataTypes, showType}]) => [type, apps, id, name, editDataTypes, showType])).toEqual([
    // Strokes, a picture and a shape; a text box alone stays grey (#756).
    [BUTTON_TYPE_LASSO, ['NOTE'], EDITOR_BUTTON_ID, 'Image Editing…', [0, 2, 5], SHOW_FULL_VIEW],
    [BUTTON_TYPE_SIDEBAR, ['NOTE'], EDITOR_TOOLBAR_ID, 'Image Editing…', undefined, SHOW_FULL_VIEW],
  ]);
});

test('the module switched off removes both buttons and leaves the other modules\' (#717)', async () => {
  const deps = fakeDeps();
  const settings = parseLassoSettings(BETA_34).settings;
  await syncModules(settings, deps);
  deps.register.mockClear();
  await syncModules({...settings, modules: {...settings.modules, imageEditing: false}}, deps);
  expect(deps.unregister.mock.calls.map(([id]) => id)).toEqual([EDITOR_BUTTON_ID, EDITOR_TOOLBAR_ID]);
  expect(deps.register).not.toHaveBeenCalled();
  const on = moduleStates({...settings, modules: {lookup: false, headings: false, merge: false, breakApart: false, restyle: false, imageEditing: true}})
    .filter(state => state.on)
    .map(state => state.button.id);
  expect(on).toEqual([EDITOR_BUTTON_ID, EDITOR_TOOLBAR_ID]);
});

test('the ids 300 and 301 are used by no other module and were never retired (#717)', () => {
  const others = MODULES.filter(row => row.id !== 'imageEditing').flatMap(row => row.buttons.map(button => button.id));
  expect(IMAGE_EDITING_BUTTONS.map(button => button.id)).toEqual([300, 301]);
  for (const id of [300, 301]) {
    expect(others).not.toContain(id);
    expect(RETIRED_BUTTON_IDS).not.toContain(id);
  }
  expect([299, 302, 1000, 2009].some(isEditorButton)).toBe(false);
});

test('the button icon is drawn from its SVG and bundled by name (#107)', () => {
  const assets = join(__dirname, '..', '..', 'assets');
  expect(readFileSync(join(assets, 'editor.svg'), 'utf8')).toContain('<svg');
  expect(readFileSync(join(assets, 'editor.png')).length).toBeGreaterThan(0);
  expect(ICONS['editor.png']).toBeDefined();
});
