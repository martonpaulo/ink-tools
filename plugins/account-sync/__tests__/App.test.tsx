/** Bridge's Settings view: the saved switches survive a restart (#40) and each module says its status (#88). */
import React from 'react';
import {NativeModules, Text} from 'react-native';
import renderer, {act, ReactTestRenderer} from 'react-test-renderer';
import {screenBreaks} from '@ink-tools/ui-kit/screenBreaks';
import {catchBackKey, fakeBackKeyModule} from '@ink-tools/ui-kit/backKeyTest';
import {CLOSE_TEXT, forgetOpenSections} from '@ink-tools/ui-kit';
import {findInSections, mockMantaWindow, textsOfAllSections} from '@ink-tools/ui-kit/splitSettingsTest';
import {fail, ok, THROWN_CODE} from '@ink-tools/sn-adapter/official';
import App from '../App';
import {copy} from '../src/copy';
import type {SyncRunner, SyncSnapshot} from '../src/sync';
import type {SecretProvider, SecretStore} from '@ink-tools/sync-core/secrets';
import {defaultSettings} from '@ink-tools/sync-core/settings';

const DIR = '/data/plugins/bridge';
const folder = async () => ok(DIR);
let files: Record<string, string>;
let refuseWrites: boolean;

beforeEach(() => {
  forgetOpenSections();
  mockMantaWindow();
  files = {};
  refuseWrites = false;
  NativeModules.BridgeFiles = {
    readText: async (p: string) => files[p] ?? null,
    writeText: async (p: string, t: string) => {
      if (refuseWrites) {
        throw new Error('disk full');
      }
      files[p] = t;
      return null;
    },
  };
});

async function mount(
  props: {
    folder?: () => Promise<
      ReturnType<typeof ok<string>> | ReturnType<typeof fail>
    >;
  } = {folder},
) {
  let tree!: ReactTestRenderer;
  await act(async () => {
    tree = renderer.create(<App folder={props.folder as never} />);
  });
  return tree;
}
afterEach(() => {
  jest.restoreAllMocks();
});

/**
 * The switch or button with that spoken name: the outermost node that acts, in whichever Settings
 * section has it (#705).
 */
const toggle = (tree: ReactTestRenderer, label: string) =>
  findInSections(
    tree,
    node =>
      ['switch', 'button'].includes(node.props.accessibilityRole) &&
      node.props.accessibilityLabel === label &&
      typeof node.props.onPress === 'function',
  )!;
/** Presses that switch or button, found before the act so a section it opens has drawn. */
async function press(tree: ReactTestRenderer, label: string) {
  const node = toggle(tree, label);
  await act(async () => node.props.onPress());
}
/** The texts of every Settings section, or of the view when it has none. */
const texts = (tree: ReactTestRenderer) => {
  const all = textsOfAllSections(tree);
  return all.length ? all : tree.root.findAllByType(Text).map(n => n.props.children);
};

test('a change is saved and is still there after a restart (#40)', async () => {
  const first = await mount();
  await press(first, 'Sync Calendar');
  expect(JSON.parse(files[`${DIR}/settings.json`]).modules.calendar).toBe(true);
  act(() => first.unmount());
  const second = await mount();
  expect(toggle(second, 'Sync Calendar').props.accessibilityState.checked).toBe(
    true,
  );
  expect(screenBreaks(second.root)).toEqual([]);
});

test('each module says whether it is off or why it does not run (#88)', async () => {
  const tree = await mount();
  expect(texts(tree)).toEqual(
    expect.arrayContaining([copy['module.calendar'], 'Syncs Calendar with Google, iCloud and ICS.']),
  );
  await press(tree, 'Sync Calendar');
  // Settings never probes (#43): Calendar waits for the device check of the next sync.
  expect(
    texts(tree).some(
      t =>
        typeof t === 'string' &&
        t.startsWith('On, but not running: ') &&
        t.includes(copy['reason.device-check-pending']),
    ),
  ).toBe(true);
});

test('a failed save is said on the screen; a failed load offers a retry', async () => {
  const tree = await mount();
  refuseWrites = true;
  await press(tree, 'Sync To-Do');
  expect(
    tree.root.findAllByProps({accessibilityRole: 'alert'})[0].props.children,
  ).toMatch(/not saved.*disk full/);
  const broken = await mount({
    folder: async () => fail(THROWN_CODE, 'getPluginDirPath returned nothing'),
  });
  // The Error state (#256): what failed, then the reason under it.
  expect(texts(broken)).toEqual(
    expect.arrayContaining(['Unable to Load the Settings', 'getPluginDirPath returned nothing']),
  );
});

/** A runner whose pass the test ends by hand, as `createSyncRunner` publishes it. */
function fakeRunner() {
  let snap: SyncSnapshot = {running: false, runs: {}, probe: {}};
  const listeners = new Set<(s: SyncSnapshot) => void>();
  const publish = (next: SyncSnapshot) => {
    snap = next;
    listeners.forEach(l => l(snap));
  };
  const runner: SyncRunner = {
    syncNow: jest.fn(async () => {
      publish({...snap, running: true});
      return snap;
    }),
    snapshot: () => snap,
    subscribe: l => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    removeWritten: jest.fn(async () => ({removed: 3, errors: []})),
  };
  return {runner, publish};
}

test('opening Settings and turning a module on never touches a provider; the runner\'s probe answer shows (#43)', async () => {
  const calls: string[] = [];
  NativeModules.BridgeProviders = new Proxy(
    {},
    {
      get: (_target, name) => async () => {
        calls.push(String(name));
        return [];
      },
    },
  );
  const {runner, publish} = fakeRunner();
  let tree!: ReactTestRenderer;
  await act(async () => {
    tree = renderer.create(<App folder={folder as never} sync={runner} />);
  });
  await press(tree, 'Sync Calendar');
  expect(calls).toEqual([]);
  expect(runner.syncNow).not.toHaveBeenCalled();
  await act(async () =>
    publish({running: false, runs: {}, probe: {calendar: []}}),
  );
  expect(texts(tree)).toContain(copy['status.waiting']);
  delete NativeModules.BridgeProviders;
});

test('Sync Now runs the plugin host runner and its run shows under the module (#28, #40)', async () => {
  const {runner, publish} = fakeRunner();
  let tree!: ReactTestRenderer;
  await act(async () => {
    tree = renderer.create(<App folder={folder as never} sync={runner} />);
  });
  await press(tree, 'Sync Calendar');
  await press(tree, copy['sync.button']);
  expect(runner.syncNow).toHaveBeenCalledTimes(1);
  expect(texts(tree)).toContain(copy['sync.running']);
  // While a pass runs, the title bar's action says so and takes no press (#411).
  expect(toggle(tree, copy['sync.button'])).toBeUndefined();
  const at = new Date(2026, 10, 16, 22, 15).getTime();
  await act(async () =>
    publish({
      running: false,
      probe: {calendar: []},
      runs: {
        calendar: {
          module: 'calendar',
          at,
          counts: {added: 2, changed: 0, removed: 0},
          errors: [],
          warnings: [],
        },
      },
    }),
  );
  expect(texts(tree)).toEqual(
    // The module's status is one line under its switch, with no zero count (#274, #411).
    expect.arrayContaining([expect.stringMatching(/^Synced at (2026-11-16 )?22:15 · 2 events added$/)]),
  );
  expect(screenBreaks(tree.root)).toEqual([]);
});

test('Close and Back close Settings, and do nothing while a pass runs (#204, #266)', async () => {
  const back = catchBackKey();
  const {runner, publish} = fakeRunner();
  const close = jest.fn();
  let tree!: ReactTestRenderer;
  await act(async () => {
    tree = renderer.create(
      <App folder={folder as never} sync={runner} close={close} />,
    );
  });
  const pressClose = () =>
    act(() =>
      tree.root
        .findAll(node => node.props.accessibilityLabel === 'Close' && node.props.onPress)[0]
        .props.onPress(),
    );
  await act(async () => publish({running: true, runs: {}, probe: {}}));
  expect(back.press()).toBe(true);
  pressClose();
  expect(close).not.toHaveBeenCalled();
  await act(async () => publish({running: false, runs: {}, probe: {}}));
  expect(back.press()).toBe(true);
  pressClose();
  expect(close).toHaveBeenCalledTimes(2);
  back.restore();
});

/** Mounts the given App and lets its first reads settle. */
async function mountApp(app: React.ReactElement) {
  let tree!: ReactTestRenderer;
  await act(async () => {
    tree = renderer.create(app);
  });
  return tree;
}

test('Settings shows whether Todoist is signed in and signs it out (#116)', async () => {
  const stored: Partial<Record<SecretProvider, string>> = {todoist: 'synthetic-token-wxyz'};
  const secrets: SecretStore = {
    read: async provider => stored[provider] ?? null,
    remove: jest.fn(async provider => {
      delete stored[provider];
    }),
    write: jest.fn(async (provider, value) => {
      stored[provider] = value;
    }),
  };
  const base = defaultSettings();
  files[`${DIR}/settings.json`] = JSON.stringify({
    ...base,
    modules: {...base.modules, todo: true},
    providers: {...base.providers, todoist: true},
    accounts: {todoist: 'tester@example.com'},
  });
  const tree = await mountApp(<App folder={folder as never} secrets={secrets} />);
  expect(texts(tree)).toEqual(expect.arrayContaining(['Todoist Account', 'Connected as tester@example.com']));
  // No row shows any part of the secret, not even its last characters (#433).
  const shown = texts(tree).join(' ');
  const value = stored.todoist!;
  for (let i = 0; i + 4 <= value.length; i++) {
    expect(shown).not.toContain(value.slice(i, i + 4));
  }
  const find = (label: string) =>
    findInSections(
      tree,
      n =>
        (n.props.accessibilityLabel === label || n.props.label === label) &&
        typeof n.props.onPress === 'function',
    );
  const tap = async (label: string) => {
    const node = find(label)!;
    await act(async () => node.props.onPress());
  };
  await tap('Sign out of Todoist');
  await tap(copy['signOut.yes']);
  expect(secrets.remove).toHaveBeenCalledWith('todoist');
  expect(texts(tree)).toContain(copy['signIn.out']);
  expect(find('Connect Todoist')).toBeDefined();
  // The sign-out forgets the account it named (#433).
  expect(JSON.parse(files[`${DIR}/settings.json`]).accounts).toEqual({});
  expect(screenBreaks(tree.root)).toEqual([]);
  // Connect again with nothing typed on the tablet (#714, owner D173 B): the page lists the steps
  // through Import & Export's one-time page and holds no field; its × goes back to Settings.
  await tap('Connect Todoist');
  expect(texts(tree)).toEqual(
    expect.arrayContaining([
      'Connect Todoist',
      `1. ${copy['connect.todoist.step.open']}`,
      copy['connect.todoist.reset'],
    ]),
  );
  expect(tree.root.findAll(n => typeof n.props.onChangeText === 'function')).toHaveLength(0);
  expect(screenBreaks(tree.root)).toEqual([]);
  await act(async () => tree.root.findByProps({accessibilityLabel: CLOSE_TEXT}).props.onPress());
  expect(texts(tree)).toEqual(expect.arrayContaining(['Todoist Account', copy['signIn.out']]));
  expect(secrets.write).not.toHaveBeenCalled();
});

test('Todoist\'s Sign Out says the token still works at Todoist until it is reset there (#714)', async () => {
  const secrets: SecretStore = {read: async () => 'synthetic-token-wxyz', remove: async () => {}, write: async () => {}};
  const base = defaultSettings();
  files[`${DIR}/settings.json`] = JSON.stringify({
    ...base,
    modules: {...base.modules, todo: true},
    providers: {...base.providers, todoist: true},
  });
  const tree = await mountApp(<App folder={folder as never} secrets={secrets} />);
  const row = findInSections(tree, n => n.props.accessibilityLabel === 'Sign out of Todoist' && typeof n.props.onPress === 'function')!;
  await act(async () => row.props.onPress());
  expect(texts(tree).join(' ')).toContain(copy['signOut.confirm.todoist']);
});

test('Settings takes a token sent from the phone as it opens, so Todoist reads connected (#714)', async () => {
  const stored: Partial<Record<SecretProvider, string>> = {};
  const secrets: SecretStore = {read: async p => stored[p] ?? null, remove: async () => {}, write: async () => {}};
  const base = defaultSettings();
  files[`${DIR}/settings.json`] = JSON.stringify({
    ...base,
    modules: {...base.modules, todo: true},
    providers: {...base.providers, todoist: true},
  });
  const log = jest.fn();
  const importDrops = jest.fn(async () => {
    stored.todoist = 'synthetic-token-5678';
    return [{provider: 'todoist' as const, moved: true as const}];
  });
  const tree = await mountApp(<App folder={folder as never} secrets={secrets} importDrops={importDrops} log={log} />);
  expect(importDrops).toHaveBeenCalledTimes(1);
  expect(texts(tree)).toEqual(expect.arrayContaining(['Todoist Account', copy['signIn.in']]));
  expect(log).toHaveBeenCalledWith('[Bridge] secrets: todoist moved in as Settings opened');
});

test('a sent token that did not read asks to send it again, with the reason in the log only (#714)', async () => {
  const secrets: SecretStore = {read: async () => null, remove: async () => {}, write: async () => {}};
  const base = defaultSettings();
  files[`${DIR}/settings.json`] = JSON.stringify({
    ...base,
    modules: {...base.modules, todo: true},
    providers: {...base.providers, todoist: true},
  });
  const log = jest.fn();
  const importDrops = async () => [{provider: 'todoist' as const, moved: false as const, problem: 'the drop file is empty'}];
  const tree = await mountApp(<App folder={folder as never} secrets={secrets} importDrops={importDrops} log={log} />);
  const shown = tree.root.findAllByType(Text).map(n => n.props.children).join(' ');
  expect(shown).toContain('The Todoist sign-in sent from the phone did not read, so it was deleted. Send it again from Import & Export.');
  expect(shown).not.toContain('the drop file is empty');
  expect(log).toHaveBeenCalledWith('[Bridge] secrets: todoist not moved in: the drop file is empty');
  expect(screenBreaks(tree.root)).toEqual([]);
});

test('a sign-out that fails says so in one sentence and logs why (#116)', async () => {
  const secrets: SecretStore = {
    read: async () => 'synthetic-token-wxyz',
    remove: async () => {
      throw new Error('the file module cannot delete a file');
    },
    write: async () => {},
  };
  const base = defaultSettings();
  files[`${DIR}/settings.json`] = JSON.stringify({
    ...base,
    modules: {...base.modules, todo: true},
    providers: {...base.providers, todoist: true},
  });
  const log = jest.fn();
  const tree = await mountApp(<App folder={folder as never} secrets={secrets} log={log} />);
  const find = (label: string) =>
    findInSections(
      tree,
      n =>
        (n.props.accessibilityLabel === label || n.props.label === label) &&
        typeof n.props.onPress === 'function',
    );
  const tap = async (label: string) => {
    const node = find(label)!;
    await act(async () => node.props.onPress());
  };
  await tap('Sign out of Todoist');
  await tap(copy['signOut.yes']);
  expect(texts(tree)).toContain('The Todoist sign-out did not finish. Try again.');
  expect(log).toHaveBeenCalledWith(
    '[Bridge] sign-out: todoist: the file module cannot delete a file',
  );
});

test('a module that is on offers Connect for each provider with no connection, and runs as usual (owner, 2026-11-26)', async () => {
  const secrets: SecretStore = {read: async () => null, remove: async () => {}, write: async () => {}};
  const base = defaultSettings();
  files[`${DIR}/settings.json`] = JSON.stringify({
    ...base,
    modules: {...base.modules, calendar: true},
  });
  const tree = await mountApp(<App folder={folder as never} secrets={secrets} />);
  // Calendar is on with no provider connected: Google and iCloud offer Connect; ICS needs none.
  expect(texts(tree)).toEqual(
    expect.arrayContaining(['Google Account', 'iCloud Account', copy['signIn.out']]),
  );
  expect(texts(tree)).not.toContain('Todoist Account');
  expect(findInSections(tree, n => n.props.accessibilityLabel === 'Connect Google')).toBeDefined();
  expect(screenBreaks(tree.root)).toEqual([]);
});

test('an off Calendar and To-Do offer «Remove What Account Sync Wrote» with the removal behind it, Digest none (#423)', async () => {
  const {runner} = fakeRunner();
  let tree!: ReactTestRenderer;
  await act(async () => {
    tree = renderer.create(<App folder={folder as never} sync={runner} />);
  });
  const rows = texts(tree).filter(t => t === copy['remove.title']);
  expect(rows).toHaveLength(2);
  // The host dialog is not there in a test: the row asks itself, and the second press removes.
  await press(tree, copy['remove.yes']);
  await press(tree, copy['remove.yes']);
  expect(runner.removeWritten).toHaveBeenCalledWith('todo');
  expect(texts(tree)).toContain('To-Do: removed 3 tasks Account Sync wrote.');
});

test('the view arms its own Back key module once, so Back never reaches the note (#300)', async () => {
  // Device round 9: Back on a plugin view with no module closed the note behind it.
  const module = fakeBackKeyModule('AccountSyncBack');
  await mount();
  await act(async () => {});
  expect(module.listen).toHaveBeenCalledTimes(1);
  module.restore();
});
