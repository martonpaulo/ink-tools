/**
 * Lasso Actions follows My Languages (#726): with a list, only the directions between two listed
 * languages show in Settings and register a button, and Settings says why; with no list, or a read
 * that fails, every direction follows its switch, as before. Settings' side is in App.test.tsx.
 */
import {ok} from '@ink-tools/sn-adapter/official';
import {
  BUTTONS,
  ButtonDeps,
  isListed,
  listedOrAll,
  lookupStates,
  resetButtonsForTests,
} from '../src/buttons';
import {syncModules} from '../src/modules';
import {parseLassoSettings} from '../src/settings';

const DIRECTIONS = BUTTONS.filter(button => 'direction' in button.switch);
const ES_PT = ['Translate Español → Português', 'Translate Português → Español'];

/** Every switch on, so only the list decides which direction is offered. */
const allOn = () => {
  const settings = parseLassoSettings(null).settings;
  return {
    ...settings,
    lookup: {
      ...settings.lookup,
      directions: Object.fromEntries(Object.keys(settings.lookup.directions).map(key => [key, true])),
    },
  };
};

const onDirections = (languages: readonly string[] | null) =>
  lookupStates(allOn().lookup, languages)
    .filter(state => state.on && DIRECTIONS.some(button => button.id === state.button.id))
    .map(state => state.button.name);

test('with no list every direction is offered; with a list only those between two listed languages (#726)', () => {
  expect(onDirections(null)).toHaveLength(DIRECTIONS.length);
  expect(onDirections(['pt-BR', 'es-ES'])).toEqual(ES_PT);
  // One language, or languages with no pair between them, offers no direction.
  expect(onDirections(['pt-BR'])).toEqual([]);
  expect(onDirections(['es-ES', 'zh-CN'])).toEqual([]);
  // Every other button ignores the list.
  const others = BUTTONS.filter(button => !('direction' in button.switch));
  expect(others.every(button => isListed(button, []))).toBe(true);
});

test('a failed read is logged and offers every direction, never none (#726)', () => {
  const log = jest.fn();
  expect(listedOrAll({ok: false, message: 'no permission'}, log)).toBeNull();
  expect(log).toHaveBeenCalledWith(expect.stringContaining('no permission'));
  expect(listedOrAll({ok: true, value: ['pt-BR']}, log)).toEqual(['pt-BR']);
  expect(listedOrAll({ok: true, value: null}, log)).toBeNull();
});

test('at start-up a direction outside the list registers no button (#726)', async () => {
  resetButtonsForTests();
  const deps = {
    register: jest.fn(async () => ok(true as const)),
    unregister: jest.fn(async (_id: number) => ok(true as const)),
    hasPermission: jest.fn(async () => ok(true)),
    requestPermission: jest.fn(async () => ok(true)),
    log: jest.fn(),
  } as unknown as ButtonDeps;
  await syncModules(allOn(), deps, ['pt-BR', 'es-ES']);
  const names = (deps.register as jest.Mock).mock.calls.map(call => (call[2] as {name: string}).name);
  expect(names.filter(each => each.startsWith('Translate '))).toEqual(ES_PT);
  resetButtonsForTests();
});

