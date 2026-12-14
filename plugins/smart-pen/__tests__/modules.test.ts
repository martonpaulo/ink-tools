/** The module table (#305): an off module is never started, and a switch starts or stops only its module. */
import {DEFAULT_PEN_SETTINGS} from '../src/settings';
import {
  applyModules,
  changedModule,
  MODULE_IDS,
  MODULES,
  type ModuleHost,
} from '../src/modules';

const fakeHost = () => {
  const calls: string[] = [];
  const host: ModuleHost = {
    startText: async () => {
      calls.push('start text');
    },
    stopText: async () => {
      calls.push('stop text');
    },
    startShapes: () => calls.push('start shapes'),
    stopShapes: () => calls.push('stop shapes'),
    startGestures: async () => {
      calls.push('start gestures');
    },
    stopGestures: () => calls.push('stop gestures'),
    startTable: async () => {
      calls.push('start table');
    },
    stopTable: async () => {
      calls.push('stop table');
    },
  };
  return {host, calls};
};

test('every module id has one row', () => {
  expect(MODULES.map(row => row.id)).toEqual([...MODULE_IDS]);
});

test('with both modules off nothing starts', async () => {
  const {host, calls} = fakeHost();
  await applyModules(host, null, {text: false, shapes: false, gestures: false, table: false});
  expect(calls).toEqual([]);
});

test('at start-up each module on starts once', async () => {
  const {host, calls} = fakeHost();
  await applyModules(host, null, {text: true, shapes: true, gestures: false, table: false});
  expect(calls).toEqual(['start text', 'start shapes']);
});

test('a switch starts or stops its own module only', async () => {
  const {host, calls} = fakeHost();
  await applyModules(
    host,
    {text: true, shapes: true, gestures: false, table: false},
    {text: true, shapes: false, gestures: false, table: false},
  );
  await applyModules(
    host,
    {text: true, shapes: false, gestures: false, table: false},
    {text: false, shapes: false, gestures: false, table: false},
  );
  await applyModules(
    host,
    {text: false, shapes: false, gestures: false, table: false},
    {text: false, shapes: true, gestures: false, table: false},
  );
  expect(calls).toEqual(['stop shapes', 'stop text', 'start shapes']);
});

test('the Gestures switch starts and stops Gestures alone (#270)', async () => {
  const {host, calls} = fakeHost();
  await applyModules(
    host,
    {text: true, shapes: true, gestures: false, table: false},
    {text: true, shapes: true, gestures: true, table: false},
  );
  await applyModules(
    host,
    {text: true, shapes: true, gestures: true, table: false},
    {text: true, shapes: true, gestures: false, table: false},
  );
  expect(calls).toEqual(['start gestures', 'stop gestures']);
});

test('a change names the module it came from, so its failure is said in that row (#774)', () => {
  const base = DEFAULT_PEN_SETTINGS;
  expect(changedModule(base, {...base, modules: {...base.modules, shapes: !base.modules.shapes}})).toBe('shapes');
  expect(changedModule(base, {...base, text: {...base.text}})).toBe('text');
  expect(changedModule(base, {...base, gestures: {...base.gestures}})).toBe('gestures');
  // Nothing of a module changed: no row names it, so every row says the failure.
  expect(changedModule(base, {...base, otherModules: {later: true}})).toBeUndefined();
});

test('the Table switch registers and removes its button alone (#876)', async () => {
  const {host, calls} = fakeHost();
  const off = {text: true, shapes: true, gestures: true, table: false};
  await applyModules(host, off, {...off, table: true});
  await applyModules(host, {...off, table: true}, off);
  expect(calls).toEqual(['start table', 'stop table']);
});
