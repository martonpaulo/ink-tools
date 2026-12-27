/** Bridge's Settings view: the saved switches survive a restart (#40) and each module says its status (#88). */
import React from 'react';
import {NativeModules, Text} from 'react-native';
import renderer, {act, ReactTestRenderer} from 'react-test-renderer';
import {screenBreaks} from '@ink-tools/ui-kit/screenBreaks';
import {catchBackKey, fakeBackKeyModule} from '@ink-tools/ui-kit/backKeyTest';
import {BANNER_ID, CLOSE_TEXT, DEVELOPER_TEXT, forgetOpenSections} from '@ink-tools/ui-kit';
import {findInSections, mockMantaWindow, openSection, textsOfAllSections} from '@ink-tools/ui-kit/splitSettingsTest';
import {expectDeveloperToolsSwitch, memoryDeveloperTools, pressNamed} from '@ink-tools/ui-kit/developerToolsTest';
import * as toastEntry from '@ink-tools/ui-kit/toast';
import {fail, FOREGROUND_PATH, ok, registerSettingsEntry, THROWN_CODE} from '@ink-tools/sn-adapter/official';
import {PluginManager} from 'sn-plugin-lib';
import App, {withEnded} from '../App';
import {copy} from '../src/copy';
import {askNeedsCheck} from '../src/needs';
import type {SyncRunner, SyncSnapshot} from '../src/sync';
import type {SecretProvider, SecretStore} from '@ink-tools/sync-core/secrets';
import type {SecretDrop} from '../src/secretStore';
import {defaultSettings} from '@ink-tools/sync-core/settings';
import {credentialText} from '@ink-tools/sync-core/oauth';
import {TODOIST_CLIENT} from '@ink-tools/sync-core/todoistSignIn';
import {exchangeCode} from '@ink-tools/sync-core/oauth';
import {fakeTodoistOAuth} from '../../../packages/sync-core/testing/todoistOAuth';
import {fakePage} from '../testing/fakePage';

const DIR = '/data/plugins/bridge';
/** Verify Sync's counts (#790): one duplicate, one item missing on each side, two fields that differ. */
const VERIFIED = {
  service: 3, tablet: 4, matched: 2, duplicates: 1, missingOnTablet: 1, missingOnService: 1, unread: 0,
  mismatches: {title: 0, completed: 0, parent: 0, list: 0, dueDate: 1, dueTime: 0, recurrence: 1},
};
const folder = async () => ok(DIR);
let files: Record<string, string>;
let refuseWrites: boolean;

/** The tablet's one-time sign-in page: a documentation address (RFC 5737) and a 128-bit path. */
const PAGE_URL = 'http://192.0.2.20:40000/0f1e2d3c4b5a69788796a5b4c3d2e1f0';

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
/** The node that acts, named by its spoken name or its label, in whichever section has it. */
const actor = (tree: ReactTestRenderer, label: string) =>
  findInSections(
    tree,
    n => (n.props.accessibilityLabel === label || n.props.label === label) && typeof n.props.onPress === 'function',
  );
/** Presses that node, found before the act. */
async function tapActor(tree: ReactTestRenderer, label: string) {
  const node = actor(tree, label)!;
  await act(async () => node.props.onPress());
}
/** Logs out of that provider and confirms it. */
/** A store holding one sign-in, which Log Out's `remove` deletes. */
function keptSignIn(provider: SecretProvider, value: string): SecretStore {
  let kept: string | null = value;
  return {
    read: async p => (p === provider ? kept : null),
    remove: jest.fn(async () => {
      kept = null;
    }),
    write: async () => {},
  };
}

async function logOut(tree: ReactTestRenderer, provider: string) {
  await tapActor(tree, `Log out of ${provider}`);
  await tapActor(tree, copy['signOut.yes']);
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
  // In the row of the module it blocks, since Settings has no footer (#774).
  expect(texts(tree).some(t => typeof t === 'string' && /not saved.*disk full/.test(t))).toBe(true);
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
    testProject: jest.fn(async () => ({done: 20, errors: []})),
    forgetState: jest.fn(async () => 'test' as const),
    verify: jest.fn(async () => VERIFIED),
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
  const toast = jest.spyOn(toastEntry, 'showToast').mockImplementation(() => {});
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
    expect.arrayContaining([expect.stringMatching(/^Synced at (2026-11-16 )?22:15\. 2 events added\.$/)]),
  );
  // A passing Sync Now says so in the native toast, once (#775, #779).
  expect(toast).toHaveBeenCalledTimes(1);
  expect(toast).toHaveBeenCalledWith(expect.stringMatching(/^Synced at .+\.$/));
  toast.mockRestore();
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
  const stored: Partial<Record<SecretProvider, string>> = {todoist: 'qx7-zv9k-wxyz-3j8q'};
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
  const page = fakePage(PAGE_URL);
  const tree = await mountApp(<App folder={folder as never} secrets={secrets} handover={page.ports} />);
  expect(texts(tree)).toEqual(expect.arrayContaining(['Todoist', 'tester@example.com']));
  // No row shows any part of the secret, not even its last characters (#433).
  const shown = texts(tree).join(' ');
  const value = stored.todoist!;
  for (let i = 0; i + 4 <= value.length; i++) {
    expect(shown).not.toContain(value.slice(i, i + 4));
  }
  const find = (label: string) => actor(tree, label);
  const tap = (label: string) => tapActor(tree, label);
  await logOut(tree, 'Todoist');
  expect(secrets.remove).toHaveBeenCalledWith('todoist');
  expect(find('Connect Todoist')).toBeDefined();
  // The sign-out forgets the account it named (#433).
  expect(JSON.parse(files[`${DIR}/settings.json`]).accounts).toEqual({});
  expect(screenBreaks(tree.root)).toEqual([]);
  // Connect again with nothing typed on the tablet (#714, owner D173 B, #791): the page shows the
  // steps and the code, holds no field, and a token the phone sends is saved where the sync reads it.
  await tap('Connect Todoist');
  await act(async () => {});
  expect(texts(tree)).toEqual(
    expect.arrayContaining(['Connect Todoist', `1. ${copy['connect.phone.step.wifi']}`, copy['connect.todoist.reset']]),
  );
  expect(tree.root.findAll(n => typeof n.props.onChangeText === 'function')).toHaveLength(0);
  expect(screenBreaks(tree.root)).toEqual([]);
  await act(async () => {
    await page.send('synthetic-token-0000-wxyz');
  });
  expect(secrets.write).toHaveBeenCalledWith('todoist', 'synthetic-token-0000-wxyz');
  await act(async () => tree.root.findByProps({accessibilityLabel: CLOSE_TEXT}).props.onPress());
  expect(page.ports.stop).toHaveBeenCalled();
  expect(texts(tree)).toContain('Todoist');
  expect(find('Connect Todoist')).toBeUndefined();
});

test('a pasted Todoist token says under its row that it works until reset at Todoist, and Log Out asks briefly (#714, #933)', async () => {
  const secrets: SecretStore = {read: async () => 'synthetic-token-wxyz', remove: async () => {}, write: async () => {}};
  const base = defaultSettings();
  files[`${DIR}/settings.json`] = JSON.stringify({
    ...base,
    modules: {...base.modules, todo: true},
    providers: {...base.providers, todoist: true},
  });
  const tree = await mountApp(<App folder={folder as never} secrets={secrets} />);
  const row = findInSections(tree, n => n.props.accessibilityLabel === 'Log out of Todoist' && typeof n.props.onPress === 'function')!;
  await act(async () => row.props.onPress());
  expect(texts(tree).join(' ')).toContain('Log out of Todoist? Your tasks stop syncing on this tablet.');
  expect(textsOfAllSections(tree)).toContain(copy['signIn.pasted']);
});

test('Todoist\'s Sign Out revokes the sign-in at Todoist: no line to remove it by hand, and the old token gets 401 (#789)', async () => {
  const server = fakeTodoistOAuth({now: () => 0});
  const verifier = 'synthetic-verifier-0123456789-0123456789-0123456789';
  const credential = await exchangeCode(server.fetch, TODOIST_CLIENT, {code: server.consent(verifier), verifier, account: 'grant-1'}, 0);
  const secrets = keptSignIn('todoist', credentialText(credential));
  const base = defaultSettings();
  files[`${DIR}/settings.json`] = JSON.stringify({...base, modules: {...base.modules, todo: true}, providers: {...base.providers, todoist: true}});
  const lines: string[] = [];
  const tree = await mountApp(<App folder={folder as never} secrets={secrets} fetch={server.fetch as never} log={line => lines.push(line)} />);
  await logOut(tree, 'Todoist');
  expect(secrets.remove).toHaveBeenCalledWith('todoist');
  expect(server.log.revokeAuth[0]).toBe(TODOIST_CLIENT.clientId);
  expect(server.live(credential.accessToken)).toBe(false);
  expect(texts(tree).join(' ')).not.toContain('Settings > Integrations.');
  expect(lines.join('\n')).not.toContain('not revoked at the service');
});

test('a Todoist sign-in Sign Out cannot revoke still signs out, and says to remove the access at Todoist (#770)', async () => {
  const signedIn = credentialText({
    clientId: TODOIST_CLIENT.clientId,
    accessToken: 'synthetic-access-1',
    refreshToken: 'synthetic-refresh-1',
    expiresAt: 1,
    scope: ['data:read_write'],
    account: 'synthetic-account',
  });
  const secrets = keptSignIn('todoist', signedIn);
  const base = defaultSettings();
  files[`${DIR}/settings.json`] = JSON.stringify({...base, modules: {...base.modules, todo: true}, providers: {...base.providers, todoist: true}});
  const lines: string[] = [];
  const offline = async () => {
    throw new TypeError('Network request failed');
  };
  const tree = await mountApp(<App folder={folder as never} secrets={secrets} fetch={offline} log={line => lines.push(line)} />);
  await logOut(tree, 'Todoist');
  expect(secrets.remove).toHaveBeenCalledWith('todoist');
  expect(texts(tree).join(' ')).toContain(copy['signOut.notRevoked'].replace(/\{provider\}/g, 'Todoist'));
  expect(findInSections(tree, n => n.props.accessibilityLabel === 'Connect Todoist')).toBeDefined();
  expect(lines.join('\n')).not.toMatch(/synthetic-(access|refresh)/);
  // The log holds the revoke's status only (owner, 2026-12-09).
  expect(lines).toContain('[Bridge] sign-out: todoist: not revoked at the service, revoke status unreachable');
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
  expect(texts(tree)).toEqual(expect.arrayContaining(['Todoist', copy['signIn.in']]));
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
  expect(shown).toContain('The Todoist sign-in sent from the phone did not read, so it was deleted. Connect it again.');
  expect(shown).not.toContain('the drop file is empty');
  expect(log).toHaveBeenCalledWith('[Bridge] secrets: todoist not moved in: the drop file is empty');
  expect(screenBreaks(tree.root)).toEqual([]);
});

describe('Ink Tools Helper and the app in front (#771)', () => {
  const todoOn = () => {
    const base = defaultSettings();
    files[`${DIR}/settings.json`] = JSON.stringify({...base, modules: {...base.modules, todo: true}, providers: {...base.providers, todoist: true}});
  };
  const secrets: SecretStore = {read: async () => null, remove: async () => {}, write: async () => {}};

  test('without Helper, the To-Do page has its row with «Install…», and the log says why', async () => {
    todoOn();
    const log = jest.fn();
    const tree = await mountApp(<App folder={folder as never} secrets={secrets} log={log} />);
    expect(texts(tree)).toEqual(expect.arrayContaining([copy['helper.title'], copy['helper.about'], copy['helper.install']]));
    expect(log).toHaveBeenCalledWith(expect.stringContaining('[Bridge] foreground: not available: no foreground file'));
    expect(screenBreaks(tree.root)).toEqual([]);
  });

  test('with Helper on, its row reads «Installed», with no action', async () => {
    todoOn();
    files[FOREGROUND_PATH] = JSON.stringify({v: 1, state: 'on', at: 1});
    const tree = await mountApp(<App folder={folder as never} secrets={secrets} />);
    expect(texts(tree)).toEqual(expect.arrayContaining([copy['helper.title'], copy['helper.installed']]));
    expect(texts(tree)).not.toContain(copy['helper.about']);
  });

  test('installed but turned off, from the apps module, says to turn it on (#778)', async () => {
    todoOn();
    const apps = {version: async () => '0.1.0', serviceEnabled: async () => false};
    const tree = await mountApp(<App folder={folder as never} secrets={secrets} apps={apps} />);
    expect(texts(tree)).toContain(copy['helper.turnOn']);
    expect(texts(tree)).not.toContain(copy['helper.install']);
  });

  test('Helper turned off while Settings is open reads «Turn On…» at the foreground change', async () => {
    todoOn();
    files[FOREGROUND_PATH] = JSON.stringify({v: 1, state: 'on', at: 1});
    let enabled = true;
    const apps = {version: async () => '0.1.0', serviceEnabled: async () => enabled};
    const tree = await mountApp(<App folder={folder as never} secrets={secrets} apps={apps} />);
    expect(texts(tree)).toContain(copy['helper.installed']);
    enabled = false;
    await act(async () => askNeedsCheck());
    expect(texts(tree)).toContain(copy['helper.turnOn']);
    expect(texts(tree)).not.toContain(copy['helper.installed']);
  });
});

describe("the modules' needs (#778)", () => {
  const todoOn = () => {
    const base = defaultSettings();
    files[`${DIR}/settings.json`] = JSON.stringify({...base, modules: {...base.modules, todo: true}, providers: {...base.providers, todoist: true}});
  };
  const secrets: SecretStore = {read: async () => null, remove: async () => {}, write: async () => {}};

  test('offline, an on module says so in its status line; online, no such line', async () => {
    todoOn();
    const offline = await mountApp(<App folder={folder as never} secrets={secrets} online={async () => false} />);
    expect(texts(offline)).toContain('On, but not running: no internet connection.');
    offline.unmount();
    const online = await mountApp(<App folder={folder as never} secrets={secrets} online={async () => true} />);
    expect(texts(online)).not.toContain('On, but not running: no internet connection.');
  });

  test('an internet check that cannot run fills no status line', async () => {
    todoOn();
    const tree = await mountApp(<App folder={folder as never} secrets={secrets} online={async () => Promise.reject(new Error('no networkState'))} />);
    expect(texts(tree).join(' ')).not.toContain('a check could not run');
    expect(texts(tree).join(' ')).not.toContain('no internet connection');
  });

  test('the checks run once as Settings opens, and none on an hour of a fake clock', async () => {
    todoOn();
    const online = jest.fn(async () => true);
    await mountApp(<App folder={folder as never} secrets={secrets} online={online} />);
    expect(online).toHaveBeenCalledTimes(1);
    jest.useFakeTimers();
    try {
      await act(async () => {
        jest.advanceTimersByTime(60 * 60 * 1000);
      });
    } finally {
      jest.useRealTimers();
    }
    expect(online).toHaveBeenCalledTimes(1);
  });

  test('a pass that starts and a foreground change each run one check, and nothing after unmount', async () => {
    todoOn();
    const online = jest.fn(async () => true);
    const {runner, publish} = fakeRunner();
    const tree = await mountApp(<App folder={folder as never} secrets={secrets} online={online} sync={runner} />);
    expect(online).toHaveBeenCalledTimes(1);
    await act(async () => publish({...runner.snapshot(), running: true}));
    expect(online).toHaveBeenCalledTimes(2);
    await act(async () => publish({...runner.snapshot(), running: false}));
    expect(online).toHaveBeenCalledTimes(2);
    await act(async () => askNeedsCheck());
    expect(online).toHaveBeenCalledTimes(3);
    tree.unmount();
    askNeedsCheck();
    expect(online).toHaveBeenCalledTimes(3);
  });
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
  await logOut(tree, 'Todoist');
  expect(texts(tree)).toContain('The Todoist log-out did not finish. Try again.');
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
    expect.arrayContaining(['Google Account', 'iCloud Account']),
  );
  expect(texts(tree)).not.toContain('Todoist');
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
  const toast = jest.spyOn(toastEntry, 'showToast').mockImplementation(() => {});
  await press(tree, copy['remove.yes']);
  await press(tree, copy['remove.yes']);
  expect(runner.removeWritten).toHaveBeenCalledWith('todo');
  // A passing result is the native toast, never a line that stays (#775).
  expect(toast).toHaveBeenCalledWith('To-Do: removed 3 tasks Account Sync wrote.');
  expect(texts(tree)).not.toContain('To-Do: removed 3 tasks Account Sync wrote.');
  toast.mockRestore();
});

test('the view arms its own Back key module once, so Back never reaches the note (#300)', async () => {
  // Device round 9: Back on a plugin view with no module closed the note behind it.
  const module = fakeBackKeyModule('AccountSyncBack');
  await mount();
  await act(async () => {});
  expect(module.listen).toHaveBeenCalledTimes(1);
  module.restore();
});

test('About holds the Developer Tools switch, and the section shows only while it is on (#766)', async () => {
  const tools = memoryDeveloperTools();
  let tree!: ReactTestRenderer;
  await act(async () => {
    tree = renderer.create(<App folder={folder as never} developer={tools} />);
  });
  await expectDeveloperToolsSwitch(tree, tools);
});

describe('Test Mode in the Developer Tools (#768)', () => {
  const stored = () => JSON.parse(files[`${DIR}/settings.json`]);
  async function open(tools = memoryDeveloperTools({show: true, detailed: false})) {
    files[`${DIR}/settings.json`] = JSON.stringify({...defaultSettings(), modules: {todo: true, calendar: true, digest: false}});
    const {runner} = fakeRunner();
    let tree!: ReactTestRenderer;
    await act(async () => {
      tree = renderer.create(<App folder={folder as never} developer={tools} sync={runner} />);
    });
    openSection(tree, DEVELOPER_TEXT.section);
    await act(async () => {});
    // Test Mode is its own page, a row of the Developer Tools with its state as the value.
    await pressNamed(tree, `${copy['test.mode']}, ${copy['test.page.off']}`);
    return {tree, runner, tools};
  }
  // The open page's texts only: `texts` opens every section, which closes a sub-page.
  const onPage = (tree: ReactTestRenderer) => tree.root.findAllByType(Text).map(node => [node.props.children].flat().join(''));
  const banner = (tree: ReactTestRenderer) => tree.root.findAll(node => node.props.nativeID === BANNER_ID && typeof node.type === 'string');

  test('the switch turns Test Mode on: its rows and the banner show, and no module page has «Send Tablet-Only Items»', async () => {
    const {tree} = await open();
    expect(onPage(tree)).toContain(copy['test.forget']);
    expect(onPage(tree)).not.toContain(copy['test.fill']);
    expect(banner(tree)).toHaveLength(0);
    await pressNamed(tree, copy['test.mode']);
    expect(stored().testMode).toBe(true);
    for (const row of ['test.send.todo', 'test.send.calendar', 'test.fill', 'test.clear', 'test.forget', 'test.last'] as const) {
      expect(onPage(tree)).toContain(copy[row]);
    }
    expect(banner(tree)).toHaveLength(1);
    await pressNamed(tree, copy['test.send.todo']);
    expect(stored().sendTabletOnly.todo).toBe(true);
    expect(textsOfAllSections(tree).join('\n')).not.toContain(copy['sendTabletOnly.button']);
  });

  test('the switch writes over no value a round set on disk after Settings opened', async () => {
    const {tree} = await open();
    files[`${DIR}/settings.json`] = JSON.stringify({...stored(), defaultCalendarId: 'round-calendar'});
    await pressNamed(tree, copy['test.mode']);
    expect(stored()).toMatchObject({testMode: true, defaultCalendarId: 'round-calendar'});
  });

  test('Fill says it runs while it waits, and a second press adds nothing more', async () => {
    const {tree, runner} = await open();
    let finish!: (result: {done: number; errors: string[]}) => void;
    (runner.testProject as jest.Mock).mockImplementationOnce(() => new Promise(resolve => (finish = resolve)));
    await pressNamed(tree, copy['test.mode']);
    await pressNamed(tree, copy['test.fill']);
    expect(onPage(tree)).toContain(copy['test.running']);
    await pressNamed(tree, copy['test.fill']);
    expect(runner.testProject).toHaveBeenCalledTimes(1);
    await act(async () => finish({done: 18, errors: ['a', 'b']}));
    expect(onPage(tree)).toContain('Added 18 tasks; 2 failed. Logs shows why.');
  });

  test('a send switch whose module is off says which switch to turn on', async () => {
    const {tree} = await open();
    files[`${DIR}/settings.json`] = JSON.stringify({...stored(), modules: {todo: true, calendar: false, digest: false}});
    await pressNamed(tree, copy['test.mode']);
    expect(onPage(tree)).toContain('Turn on Sync Calendar to use this.');
  });

  test('Fill says what it added; «Turn Off Developer Tools» turns Test Mode off too', async () => {
    const {tree, runner} = await open();
    await pressNamed(tree, copy['test.mode']);
    await pressNamed(tree, copy['test.fill']);
    expect(runner.testProject).toHaveBeenCalledWith('fill');
    expect(onPage(tree)).toContain('Added 20 tasks. The next sync brings them to the tablet.');
    openSection(tree, DEVELOPER_TEXT.section);
    await pressNamed(tree, DEVELOPER_TEXT.turnOff);
    expect(stored().testMode).toBeUndefined();
    expect(banner(tree)).toHaveLength(0);
  });
});

describe('Verify Sync in the Developer Tools (#790)', () => {
  async function open(exportText?: jest.Mock) {
    const {runner} = fakeRunner();
    const tools = {...memoryDeveloperTools({show: true, detailed: false}), exportText};
    let tree!: ReactTestRenderer;
    await act(async () => {
      tree = renderer.create(<App folder={folder as never} developer={tools} sync={runner} />);
    });
    openSection(tree, DEVELOPER_TEXT.section);
    await act(async () => {});
    return {tree, runner};
  }
  const shown = (tree: ReactTestRenderer) => tree.root.findAllByType(Text).map(node => [node.props.children].flat().join('')).join('\n');

  test('the row runs the check, shows its counts in one line and saves them to EXPORT', async () => {
    const exportText = jest.fn(async () => ({ok: true as const, value: '/storage/emulated/0/EXPORT/account-sync-verify-1.txt'}));
    const {tree, runner} = await open(exportText);
    expect(shown(tree)).toContain(copy['verify.about']);
    await pressNamed(tree, copy['verify.title']);
    expect(runner.verify).toHaveBeenCalledTimes(1);
    expect(shown(tree)).toContain(
      '3 on Todoist, 4 in To-Do. 2 matched, 1 duplicated, 1 missing in To-Do, 1 missing on Todoist. Differ: due date 1, repeat 1. Saved to EXPORT/account-sync-verify-1.txt.',
    );
    expect(exportText).toHaveBeenCalledWith('verify', expect.stringContaining('matched: 2'));
  });

  test('while the check runs, the row says it verifies, never that a sync waits', async () => {
    const {tree, runner} = await open(jest.fn());
    (runner.verify as jest.Mock).mockImplementationOnce(() => new Promise(() => {}));
    await pressNamed(tree, copy['verify.title']);
    expect(shown(tree)).toContain(copy['verify.running']);
    expect(shown(tree)).not.toContain(copy['test.running']);
  });

  test('a check that did not run says why, and saves nothing', async () => {
    const exportText = jest.fn();
    const {tree, runner} = await open(exportText);
    (runner.verify as jest.Mock).mockRejectedValueOnce(new Error('not signed in to Todoist'));
    await pressNamed(tree, copy['verify.title']);
    expect(shown(tree)).toContain('Verify Sync did not run: not signed in to Todoist.');
    expect(exportText).not.toHaveBeenCalled();
  });

  test('a file that was not saved is said beside the counts', async () => {
    const exportText = jest.fn(async () => ({ok: false as const, message: 'FILE:WRITE was not allowed'}));
    const {tree} = await open(exportText);
    await pressNamed(tree, copy['verify.title']);
    expect(shown(tree)).toContain('The file was not saved: FILE:WRITE was not allowed.');
  });
});

describe('a reopened view reads the settings again (#737)', () => {
  const SETTINGS = `${DIR}/settings.json`;
  const openedBy = {
    'lifecycle start': () => {
      const [{onMsg}] = (PluginManager.registerPluginLifeListener as jest.Mock).mock.calls.at(-1)!;
      return () => onMsg({state: 2});
    },
    'config click': () => {
      // index.js's own Settings entry listens once at startup; its click must reach the mounted view.
      const [{onClick}] = (PluginManager.registerConfigButtonListener as jest.Mock).mock.calls.at(-1)!;
      return onClick;
    },
  };

  beforeEach(async () => {
    (PluginManager.init as jest.Mock).mockResolvedValue(true);
    (PluginManager.registerConfigButton as jest.Mock).mockResolvedValue(true);
    await registerSettingsEntry(() => {});
  });

  test.each(['lifecycle start', 'config click'] as const)('settings changed in the file while closed show on %s, and a switch saves them', async name => {
    const tree = await mount();
    await press(tree, 'Sync Calendar');
    // A device round's restore writes the file while the view is closed.
    const outside = JSON.parse(files[SETTINGS]);
    outside.modules.calendar = false;
    files[SETTINGS] = JSON.stringify(outside);
    expect(toggle(tree, 'Sync Calendar').props.accessibilityState.checked).toBe(true);
    await act(async () => openedBy[name]()());
    expect(toggle(tree, 'Sync Calendar').props.accessibilityState.checked).toBe(false);
    await press(tree, 'Sync To-Do');
    const saved = JSON.parse(files[SETTINGS]);
    expect(saved.modules.calendar).toBe(false);
    expect(saved.modules.todo).toBe(!outside.modules.todo);
    // Todoist follows the To-Do switch, with none of its own (#779).
    expect(saved.providers.todoist).toBe(saved.modules.todo);
  });
  test('a sign-in sent from the phone while the view was closed moves in on the reopen (#737, #714)', async () => {
    const stored: Partial<Record<SecretProvider, string>> = {};
    const secrets: SecretStore = {read: async p => stored[p] ?? null, remove: async () => {}, write: async () => {}};
    const base = defaultSettings();
    files[SETTINGS] = JSON.stringify({...base, modules: {...base.modules, todo: true}, providers: {...base.providers, todoist: true}});
    let sent = false;
    const importDrops = jest.fn(async () => {
      if (!sent) {
        return [];
      }
      sent = false;
      stored.todoist = 'synthetic-token-5678';
      return [{provider: 'todoist' as const, moved: true as const}];
    });
    const log = jest.fn();
    const tree = await mountApp(<App folder={folder as never} secrets={secrets} importDrops={importDrops} log={log} />);
    expect(texts(tree)).not.toContain(copy['signIn.in']);
    sent = true;
    await act(async () => openedBy['config click']()());
    expect(importDrops).toHaveBeenCalledTimes(2);
    expect(texts(tree)).toEqual(expect.arrayContaining(['Todoist', copy['signIn.in']]));
    expect(log).toHaveBeenCalledWith('[Bridge] settings: view reopened by the config click: reading the settings and the drop folder again');
  });

  test('a reopen clears an old drop notice, and both reopen events check the folder once (#737)', async () => {
    const secrets: SecretStore = {read: async () => null, remove: async () => {}, write: async () => {}};
    let answer: () => Promise<SecretDrop[]> = async () => [{provider: 'todoist', moved: false, problem: 'the drop file is empty'}];
    const importDrops = jest.fn(() => answer());
    const tree = await mountApp(<App folder={folder as never} secrets={secrets} importDrops={importDrops} log={jest.fn()} />);
    const notice = 'The Todoist sign-in sent from the phone did not read';
    expect(texts(tree).join(' ')).toContain(notice);
    let finish: (drops: SecretDrop[]) => void = () => {};
    answer = () => new Promise(resolve => (finish = resolve));
    await act(async () => {
      openedBy['lifecycle start']()();
      openedBy['config click']()();
    });
    expect(importDrops).toHaveBeenCalledTimes(2);
    await act(async () => finish([]));
    expect(texts(tree).join(' ')).not.toContain(notice);
  });
});

test("a Google sign-in Sign Out cannot revoke still signs out, and names Google's own place to remove the access (#788)", async () => {
  const secrets = keptSignIn('google', credentialText({
    clientId: 'synthetic-web.apps.example',
    clientSecret: 'synthetic-web-secret',
    accessToken: 'synthetic-access-1',
    refreshToken: 'synthetic-refresh-1',
    expiresAt: 1,
    scope: [],
    account: 'synthetic-account',
  }));
  const base = defaultSettings();
  files[`${DIR}/settings.json`] = JSON.stringify({...base, modules: {...base.modules, calendar: true}, providers: {...base.providers, google: true}});
  const offline = async () => {
    throw new TypeError('Network request failed');
  };
  const tree = await mountApp(<App folder={folder as never} secrets={secrets} fetch={offline} log={() => {}} />);
  await logOut(tree, 'Google');
  expect(secrets.remove).toHaveBeenCalledWith('google');
  expect(texts(tree).join(' ')).toContain(copy['signOut.notRevoked.google']);
});

test('a sign-in the last pass found ended reads ended, a network failure keeps the account, and a new sign-in clears it (#933)', () => {
  const signIns = {todoist: {state: 'signedIn', account: 'tester@example.com'}, google: {state: 'signedIn'}} as const;
  const place = {module: 'todo', action: 'read', provider: 'todoist'} as const;
  expect(withEnded(signIns, {at: 5, module: 'todo', place, reason: 'signedOut'})).toEqual({...signIns, todoist: {state: 'ended'}});
  // A network failure is no refusal: the account's name stays, and the line offers Sync Now.
  expect(withEnded(signIns, {at: 5, module: 'todo', place})).toBe(signIns);
  // A sign-in sent after that pass is the next pass's to judge.
  expect(withEnded(signIns, {at: 5, module: 'todo', place, reason: 'signedOut'}, {todoist: 6})).toBe(signIns);
  expect(withEnded(signIns, {at: 5, module: 'calendar', place: {module: 'calendar', action: 'read', provider: 'google'}, reason: 'signedOut'})).toEqual({
    ...signIns,
    google: {state: 'ended'},
  });
});
