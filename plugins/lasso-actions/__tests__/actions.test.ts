/**
 * Lasso Actions' `settings` action (#252): inkctl sets the measuring flag that has no Settings row,
 * in the settings file adb cannot reach, and the press reads it at once.
 */
import {readFileSync} from 'fs';
import {join} from 'path';
import {ActionRefused} from '@ink-tools/sn-adapter/official';
import {ACTION_PATH, settingsAction, TICKS_MODULE} from '../src/actions';
import {defaultLassoSettings, moveFirstWait, parseLassoSettings, serializeLassoSettings, type LassoSettings} from '../src/settings';

function host(initial: LassoSettings = defaultLassoSettings()) {
  const saved: LassoSettings[] = [];
  let current = initial;
  return {
    saved,
    getSettings: async () => current,
    saveSettings: async (next: LassoSettings) => {
      current = next;
      saved.push(next);
    },
  };
}

test('set headings.moveFirstWaitMs saves it, from the text inkctl sends, and the file reads it back', async () => {
  const store = host();
  const answer = await settingsAction(store)({set: {'headings.moveFirstWaitMs': '250'}});
  expect(answer.line).toBe('Lookup: settings: headings.moveFirstWaitMs 250 ms');
  expect(store.saved).toHaveLength(1);
  expect(store.saved[0].headings).toEqual({size: 'own', form: 'typed', moveFirstWaitMs: 250});
  const reread = parseLassoSettings(serializeLassoSettings(store.saved[0]));
  expect(reread.problems).toEqual([]);
  expect(reread.settings.headings.moveFirstWaitMs).toBe(250);
});

test('null clears the flag and keeps every other setting', async () => {
  const start = defaultLassoSettings();
  const store = host({...start, headings: {size: 'full', form: 'ink', moveFirstWaitMs: 400}});
  const answer = await settingsAction(store)({set: {'headings.moveFirstWaitMs': null}});
  expect(answer.line).toBe('Lookup: settings: headings.moveFirstWaitMs 300 ms (the default)');
  expect(store.saved[0].headings).toEqual({size: 'full', form: 'ink'});
  expect(store.saved[0].modules).toEqual(start.modules);
});

test('the default press order is move first with a 300 ms wait, and the setting overrides the wait (#252)', () => {
  expect(moveFirstWait(defaultLassoSettings().headings)).toBe(300);
  expect(moveFirstWait(parseLassoSettings(null).settings.headings)).toBe(300);
  expect(moveFirstWait({size: 'own', form: 'typed', moveFirstWaitMs: 150})).toBe(150);
  const run = readFileSync(join(__dirname, '../src/headings/run.ts'), 'utf8');
  expect(run).toContain('moveFirst: async () => moveFirstWait((await getSettings()).headings),');
});

test('an unknown key, a wrong value or no set is refused and nothing is saved', async () => {
  const store = host();
  const action = settingsAction(store);
  for (const args of [
    {},
    {restore: true},
    {set: {}},
    {set: {'headings.size': 'full'}},
    {set: {'headings.moveFirstWaitMs': '1001'}},
    {set: {'headings.moveFirstWaitMs': '-1'}},
    {set: {'headings.moveFirstWaitMs': 'soon'}},
    {set: {'headings.moveFirstWaitMs': 2.5}},
  ]) {
    await expect(action(args)).rejects.toBeInstanceOf(ActionRefused);
  }
  expect(store.saved).toEqual([]);
});

test('the channel reads its request in its own hidden folder, on the native timer the Java registers', () => {
  expect(ACTION_PATH).toBe('/storage/emulated/0/.data/plugin/inktools-lasso-actions/action.json');
  const root = join(__dirname, '..');
  const java = readFileSync(join(root, 'native/com/lookup/files/LookupFilesPackage.java'), 'utf8');
  expect(/TICKS_MODULE = "(\w+)"/.exec(java)?.[1]).toBe(TICKS_MODULE);
  expect(java).toContain('new TickModule(context, TICKS_MODULE)');
  expect(java).toContain('HIDDEN_FOLDER + "/inktools-lasso-actions"');
  expect(java).toMatch(/SafePaths\.Roots\.plugin\([^;]*ACTION_HOME[,)]/);
  const index = readFileSync(join(root, 'index.js'), 'utf8');
  expect(index).toContain("plugin: 'lasso-actions'");
  expect(index).toContain('timers: nativeTimers(TICKS_MODULE)');
});
