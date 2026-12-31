/**
 * Bridge's Settings: its states, its title bar with «Sync Now», each module as one group with its
 * status line, its accounts as rows with their action, and the shared size rules (#93, #411).
 */
import React from 'react';
import {Text} from 'react-native';
import renderer, {act, ReactTestRenderer} from 'react-test-renderer';
import {screenBreaks} from '@ink-tools/ui-kit/screenBreaks';
import {QR_CODE_ID} from '@ink-tools/ui-kit/QrCode';
import {CLOSE_TEXT, forgetOpenSections, MODULE_ROW_ID, Notice, RETRY_TEXT} from '@ink-tools/ui-kit';
import {findInSections, mockMantaWindow, textsOfAllSections} from '@ink-tools/ui-kit/splitSettingsTest';
import {BridgeSettings, defaultSettings, setModule, setProvider} from '@ink-tools/sync-core/settings';
import {fail, ok, THROWN_CODE} from '@ink-tools/sn-adapter/official';
import {Ask, ModuleRow, SettingsShell, ShellState} from '../src/SettingsShell';
import {settingsSections, signOutQuestion} from '../src/SettingsForm';
import {copy, format} from '../src/copy';
import type {TabletPorts} from '../src/handover/handover';
import {fakePage} from '../testing/fakePage';

const AT = new Date(2026, 10, 14, 14, 5).getTime();
/** The tablet's one-time sign-in page: a documentation address (RFC 5737) and a 128-bit path. */
const PAGE_URL = 'http://192.0.2.20:40000/0f1e2d3c4b5a69788796a5b4c3d2e1f0';
/** The host dialog cannot be shown in a test: by default every question is drawn in the view. */
const noDialog: Ask = async () => fail(THROWN_CODE, 'no dialog in a test');

function render(
  state: ShellState,
  onClose: () => void = () => {},
  modules?: ModuleRow[],
  settings: BridgeSettings = defaultSettings(),
  ask: Ask = noDialog,
  handover: TabletPorts = fakePage(PAGE_URL).ports,
) {
  let tree!: ReactTestRenderer;
  act(() => {
    tree = renderer.create(
      <SettingsShell
        state={state}
        onClose={onClose}
        handover={handover}
        sections={
          modules &&
          (onConnect => settingsSections({settings, onChange: () => {}, modules, onConnect, now: AT, ask}))
        }
      />,
    );
  });
  return tree;
}
beforeEach(() => {
  forgetOpenSections();
  mockMantaWindow();
});

afterEach(() => {
  jest.restoreAllMocks();
});

/**
 * The outermost node with that spoken name or label that acts: a Button, or the title bar's ×, in
 * whichever section has it (#705).
 */
const control = (tree: ReactTestRenderer, label: string) =>
  findInSections(tree, n => (n.props.accessibilityLabel ?? n.props.label) === label && typeof n.props.onPress === 'function')!;
const texts = (tree: ReactTestRenderer) =>
  tree.root.findAllByType(Text).map(node => node.props.children);
const allTexts = textsOfAllSections;
const press = async (tree: ReactTestRenderer, label: string) => {
  // Found before the act, so a section it opens has drawn (#705).
  const node = control(tree, label);
  await act(async () => node.props.onPress());
};

const READY: ShellState = {kind: 'ready'};
const STATES: Record<string, ShellState> = {
  loading: {kind: 'loading'},
  error: {kind: 'error', reason: 'storage did not answer', onRetry: () => {}},
  ready: READY,
  syncing: {kind: 'ready', sync: {running: true, onSyncNow: () => {}}},
};

const ON = setModule(setModule(defaultSettings(), 'calendar', true), 'todo', true);
const MODULES: ModuleRow[] = [
  {
    id: 'calendar',
    name: 'Calendar',
    status: {
      state: 'ran',
      run: {module: 'calendar', at: AT, counts: {added: 3, changed: 1, removed: 0}, errors: ['Work: HTTP 500'], warnings: []},
    },
  },
  {id: 'todo', name: 'To-Do', status: {state: 'blocked', reasons: ['the To-Do provider did not answer']}},
  {id: 'digest', name: 'Digest', status: {state: 'off'}},
];

describe('SettingsShell (#93)', () => {
  it.each(Object.keys(STATES))('keeps the size rules in the %s state', name => {
    expect(screenBreaks(render(STATES[name], () => {}, MODULES, ON).root)).toEqual([]);
  });

  it('names the plugin over its sections and marks the open section as a header (#705)', () => {
    const tree = render(READY, () => {}, MODULES, ON);
    expect(texts(tree)).toContain(copy.title);
    expect(tree.root.findByProps({accessibilityRole: 'header'}).props.children).toBe(copy['module.todo']);
  });

  it('draws the form while loading, never a loading line (#528), and has no footer under the panes (#774)', () => {
    const loading = render(STATES.loading, () => {}, MODULES);
    expect(control(loading, 'Sync To-Do')).toBeDefined();
    expect(loading.root.findAllByProps({accessibilityRole: 'alert'})).toHaveLength(0);
    expect(render(STATES.syncing, () => {}, MODULES, ON).root.findAllByProps({testID: 'progress-slot'})).toEqual([]);
  });

  it('shows a failed settings read as the Error state: its reason, Retry and Close (#256)', async () => {
    const onRetry = jest.fn();
    const onClose = jest.fn();
    const tree = render({kind: 'error', reason: 'storage did not answer', onRetry}, onClose);
    expect(tree.root.findByProps({testID: 'error-view'})).toBeTruthy();
    expect(texts(tree)).toEqual([copy['settings.error'], 'storage did not answer', RETRY_TEXT]);
    await press(tree, RETRY_TEXT);
    expect(onRetry).toHaveBeenCalledTimes(1);
    await press(tree, CLOSE_TEXT);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it.each(Object.keys(STATES))("keeps the title bar's Close in the %s state (#256)", name => {
    expect(control(render(STATES[name]), CLOSE_TEXT)).toBeDefined();
  });

  it('gives each module one status line under its switch, and says what an off module does (#88, #411)', () => {
    const shown = allTexts(render(READY, () => {}, MODULES, ON));
    expect(shown).toEqual(
      expect.arrayContaining([
        'Synced at 14:05. 3 events added, 1 event changed, some events not synced.',
        'On, but not running: the To-Do provider did not answer.',
        format('about.digest', {providers: 'Telegram'}),
      ]),
    );
    expect(shown.join('\n')).not.toMatch(/HTTP 500|Off\.|0 removed/);
  });

  describe('Remove what Bridge wrote (#89)', () => {
    const offModule = (onRemoveWritten: () => void): ModuleRow[] => [
      {id: 'calendar', name: 'Calendar', status: {state: 'off'}, onRemoveWritten},
    ];

    it('asks in its row when the host dialog fails, and removes only on the second press', async () => {
      const onRemove = jest.fn();
      const tree = render(READY, () => {}, offModule(onRemove));
      await press(tree, copy['remove.yes']);
      expect(onRemove).not.toHaveBeenCalled();
      expect(texts(tree)).toContain('Remove what Account Sync wrote for Calendar? Your own events and tasks stay.');
      expect(screenBreaks(tree.root)).toEqual([]);
      await press(tree, copy['remove.yes']);
      expect(onRemove).toHaveBeenCalledTimes(1);
    });

    it('in Test Mode, Calendar says why it does not remove and its button does not act; To-Do names the test project (#768)', async () => {
      const onRemove = jest.fn();
      const ask = jest.fn(async (_q: string, _a: string, _c: string) => ok(true));
      const test = {...defaultSettings(), testMode: true as const};
      const calendar = render(READY, () => {}, offModule(onRemove), test, ask);
      expect(allTexts(calendar)).toContain(copy['remove.testOff']);
      expect(control(calendar, copy['remove.yes']).props.disabled).toBe(true);
      const todo = render(READY, () => {}, [{id: 'todo', name: 'To-Do', status: {state: 'off'}, onRemoveWritten: onRemove}], test, ask);
      expect(allTexts(todo)).toContain('In Test Mode, this removes only the tasks in «teste ink-tools».');
    });

    it('cancels without removing anything', async () => {
      const onRemove = jest.fn();
      const tree = render(READY, () => {}, offModule(onRemove));
      await press(tree, copy['remove.yes']);
      await press(tree, copy.cancel);
      expect(onRemove).not.toHaveBeenCalled();
      expect(texts(tree)).toContain(copy['remove.about']);
    });

    it('asks in the host dialog and removes only on its action (#296)', async () => {
      const onRemove = jest.fn();
      const ask = jest.fn(async (_q: string, _a: string, _c: string) => ok(true));
      const tree = render(READY, () => {}, offModule(onRemove), defaultSettings(), ask);
      await press(tree, copy['remove.yes']);
      expect(ask).toHaveBeenCalledWith(
        'Remove what Account Sync wrote for Calendar? Your own events and tasks stay.',
        copy['remove.yes'],
        copy.cancel,
      );
      expect(onRemove).toHaveBeenCalledTimes(1);
    });

    it('removes nothing when the host dialog answers Cancel (#296)', async () => {
      const onRemove = jest.fn();
      const tree = render(READY, () => {}, offModule(onRemove), defaultSettings(), async () => ok(false));
      await press(tree, copy['remove.yes']);
      expect(onRemove).not.toHaveBeenCalled();
      expect(texts(tree)).toContain(copy['remove.about']);
    });

    it('stays pressable after Back closed the host dialog with no answer (#296)', async () => {
      const onRemove = jest.fn();
      // Back: the first question never settles; the next press asks again and is answered.
      const answers = [new Promise<never>(() => {}), Promise.resolve(ok(true))];
      const ask = jest.fn((_q: string, _a: string, _c: string) => answers.shift()!);
      const tree = render(READY, () => {}, offModule(onRemove), defaultSettings(), ask);
      const remove = control(tree, copy['remove.yes']);
      act(() => {
        remove.props.onPress();
      });
      expect(control(tree, copy['remove.yes']).props.disabled).toBeFalsy();
      await press(tree, copy['remove.yes']);
      expect(ask).toHaveBeenCalledTimes(2);
      expect(onRemove).toHaveBeenCalledTimes(1);
    });

    it('is not offered while the module is on', () => {
      const tree = render(READY, () => {}, [{...offModule(() => {})[0], status: {state: 'waiting'}}], ON);
      expect(allTexts(tree)).not.toContain(copy['remove.title']);
    });
  });

  describe('each account as one row with its action (#90, #411)', () => {
    const settings = setProvider(setProvider(ON, 'icloud', true), 'google', true);
    const withSignIns = (onSignOut: () => void): ModuleRow[] => [
      {
        id: 'calendar',
        name: 'Calendar',
        status: {state: 'waiting'},
        signIns: [
          {id: 'icloud', name: 'iCloud', signIn: {state: 'signedOut'}, onSignOut: () => {}},
          {id: 'google', name: 'Google', signIn: {state: 'unreadable', reason: 'read failed'}, onSignOut: () => {}},
        ],
      },
      {
        id: 'todo',
        name: 'To-Do',
        status: {state: 'waiting'},
        signIns: [{id: 'todoist', name: 'Todoist', signIn: {state: 'signedIn', account: 'tester@example.com'}, onSignOut}],
      },
    ];

    it('names the connected account, how to sign in, and an unreadable sign-in apart (#433)', () => {
      const tree = render(READY, () => {}, withSignIns(() => {}), settings);
      expect(allTexts(tree)).toEqual(
        expect.arrayContaining([
          'Todoist',
          'tester@example.com',
          'iCloud Account',
          'The sign-in did not read: read failed',
        ]),
      );
      expect(screenBreaks(tree.root)).toEqual([]);
      expect(tree.root.findAllByProps({accessibilityLabel: 'Log out of iCloud'})).toHaveLength(0);
    });

    it('shows a connected service as its account and Log Out, a signed-out one as Connect… with no «Not connected» (#779)', () => {
      const tree = render(READY, () => {}, withSignIns(() => {}), settings);
      // The account is the row's value, with no «Connected as» before it (ListRow's test proves its place).
      expect(allTexts(tree)).toContain('tester@example.com');
      expect(control(tree, 'Log out of Todoist')).toBeDefined();
      expect(control(tree, 'Connect iCloud')).toBeDefined();
      expect(allTexts(tree)).toEqual(expect.arrayContaining([copy['connect.button'], copy['signOut.button']]));
      expect(allTexts(tree).join('\n')).not.toMatch(/Not connected|Connected as/);
    });

    it('offers Connect for a provider with no connection, which opens its form typed on the tablet (#487)', async () => {
      const onClose = jest.fn();
      const saved: string[] = [];
      const rows = withSignIns(() => {});
      rows[0].signIns![0] = {
        ...rows[0].signIns![0],
        onConnect: async secret => {
          saved.push(secret);
        },
      };
      const tree = render(READY, onClose, rows, settings);
      expect(tree.root.findAllByProps({accessibilityLabel: 'Connect Todoist'})).toHaveLength(0);
      await press(tree, 'Connect iCloud');
      expect(texts(tree)).toEqual(
        expect.arrayContaining(['Connect iCloud', 'Apple ID', 'App-Specific Password', copy['connect.icloud.about']]),
      );
      expect(screenBreaks(tree.root)).toEqual([]);
      const type = (label: string, text: string) =>
        act(() => tree.root.find(n => n.props.accessibilityLabel === label && typeof n.props.onChangeText === 'function').props.onChangeText(text));
      type('Apple ID', 'tester@example.com');
      type('App-Specific Password', 'abcd-efgh-ijkl-mnop');
      await press(tree, 'Connect iCloud');
      expect(saved).toEqual(['tester@example.com:abcd-efgh-ijkl-mnop']);
      // Saved, the form goes back to Settings, never closes the plugin.
      expect(onClose).not.toHaveBeenCalled();
      expect(texts(tree)).toContain('iCloud Account');
    });

    it('keeps the typed values and says why when the save fails (#487)', async () => {
      const rows = withSignIns(() => {});
      rows[0].signIns![0] = {
        ...rows[0].signIns![0],
        onConnect: async () => {
          throw new Error('disk full');
        },
      };
      const tree = render(READY, () => {}, rows, settings);
      await press(tree, 'Connect iCloud');
      act(() => tree.root.find(n => n.props.accessibilityLabel === 'Apple ID' && typeof n.props.onChangeText === 'function').props.onChangeText('a:b@example.com'));
      act(() => tree.root.find(n => n.props.accessibilityLabel === 'App-Specific Password' && typeof n.props.onChangeText === 'function').props.onChangeText('pw'));
      await press(tree, 'Connect iCloud');
      expect(tree.root.findByType(Notice).props).toEqual({text: copy['connect.icloud.colon'], error: true});
      act(() => tree.root.find(n => n.props.accessibilityLabel === 'Apple ID' && typeof n.props.onChangeText === 'function').props.onChangeText('tester@example.com'));
      await press(tree, 'Connect iCloud');
      expect(tree.root.findByType(Notice).props.text).toBe('The iCloud sign-in was not saved: disk full');
      expect(tree.root.find(n => n.props.accessibilityLabel === 'Apple ID' && typeof n.props.onChangeText === 'function').props.value).toBe('tester@example.com');
    });

    it('Connect… shows the steps, the same Wi-Fi first, and the code, with nothing typed and no Sync Now (#779, #791)', async () => {
      const page = fakePage(PAGE_URL);
      const onConnect = jest.fn(async (_secret: string) => {});
      const rows = withSignIns(() => {});
      rows[1].signIns![0] = {id: 'todoist', name: 'Todoist', signIn: {state: 'signedOut'}, onSignOut: () => {}, onConnect};
      const tree = render(READY, () => {}, rows, settings, noDialog, page.ports);
      await press(tree, 'Connect Todoist');
      await act(async () => {});
      const shown = texts(tree);
      const first = shown.indexOf('1. On your phone, join the same Wi-Fi as the tablet.');
      expect(first).toBeGreaterThanOrEqual(0);
      expect(shown.slice(first, first + 3)).toEqual([
        '1. On your phone, join the same Wi-Fi as the tablet.',
        '2. Scan the code.',
        '3. Sign in and allow all it asks for.',
      ]);
      expect(tree.root.findAll(n => n.props.nativeID === QR_CODE_ID).length).toBeGreaterThan(0);
      expect(shown).toContain(copy['connect.todoist.reset']);
      expect(tree.root.findAll(n => typeof n.props.onChangeText === 'function')).toHaveLength(0);
      expect(control(tree, copy['sync.button'])).toBeUndefined();
      expect(screenBreaks(tree.root)).toEqual([]);
      expect(page.ports.start).toHaveBeenCalledTimes(1);
      // A token from the phone is saved as a typed sign-in is, through the row's Connect (#791).
      await act(async () => {
        await page.send('synthetic-token-0000-wxyz');
      });
      expect(onConnect).toHaveBeenCalledWith('synthetic-token-0000-wxyz');
      expect(texts(tree)).toContain('Todoist is connected. The next sync uses it.');
      await press(tree, CLOSE_TEXT);
      expect(page.ports.stop).toHaveBeenCalled();
    });

    it('Connect… for Google, in a build with no Google client, says so, opens no page and says what Log Out does (#788, #791)', async () => {
      const page = fakePage(PAGE_URL);
      const rows = withSignIns(() => {});
      rows[0].signIns![1] = {id: 'google', name: 'Google', signIn: {state: 'signedOut'}, onSignOut: () => {}, onConnect: async () => {}};
      const tree = render(READY, () => {}, rows, settings, noDialog, page.ports);
      await press(tree, 'Connect Google');
      await act(async () => {});
      const shown = texts(tree);
      expect(shown).toContain(copy['connect.google.unavailable']);
      expect(shown).toContain(copy['connect.google.reset']);
      expect(page.ports.start).not.toHaveBeenCalled();
      expect(tree.root.findAll(n => typeof n.props.onChangeText === 'function')).toHaveLength(0);
      expect(screenBreaks(tree.root)).toEqual([]);
      await press(tree, CLOSE_TEXT);
      expect(texts(tree)).toContain('iCloud Account');
    });

    it('shows Telegram under an on Digest as not connectable on the tablet yet, with the reason (#42)', async () => {
      const rows: ModuleRow[] = [{
        id: 'digest',
        name: 'Digest',
        status: {state: 'waiting'},
        signIns: [{id: 'telegram', name: 'Telegram', signIn: {state: 'signedOut'}, onSignOut: () => {}, onConnect: async () => {}}],
      }];
      const tree = render(READY, () => {}, rows, setModule(settings, 'digest', true));
      await press(tree, 'Connect Telegram');
      expect(texts(tree)).toEqual(['Telegram is not connected', copy['connect.telegram.unavailable']]);
      expect(screenBreaks(tree.root)).toEqual([]);
    });

    it.each([
      ['calendar', 'google', 'Google'],
      ['calendar', 'icloud', 'iCloud'],
      ['todo', 'todoist', 'Todoist'],
    ] as const)('says an ended %s sign-in of %s with one Connect Again, never Log Out (#933)', async (module, id, name) => {
      const rows: ModuleRow[] = [{
        id: module,
        name: module === 'todo' ? 'To-Do' : 'Calendar',
        status: {state: 'waiting'},
        signIns: [{id, name, signIn: {state: 'ended'}, onSignOut: () => {}, onConnect: async () => {}}],
      }];
      const tree = render(READY, () => {}, rows, setModule(settings, module, true));
      const shown = allTexts(tree);
      expect(shown).toEqual(expect.arrayContaining([copy['signIn.ended'], copy['connect.again']]));
      expect(shown).not.toContain(copy['signOut.button']);
      // Connect Again opens the connect page at once, which replaces the old sign-in.
      await press(tree, `Connect ${name} again`);
      expect(texts(tree)).toContain(`Connect ${name}`);
      expect(screenBreaks(tree.root)).toEqual([]);
    });

    it('says a pasted Todoist token stays valid after Log Out only under that sign-in (#933)', () => {
      const rows = withSignIns(() => {});
      rows[1].signIns![0] = {...rows[1].signIns![0], signIn: {state: 'signedIn', account: 'tester@example.com', pasted: true}};
      expect(allTexts(render(READY, () => {}, rows, settings))).toContain(copy['signIn.pasted']);
      expect(allTexts(render(READY, () => {}, withSignIns(() => {}), settings))).not.toContain(copy['signIn.pasted']);
    });

    it('asks each Log Out question in at most two short sentences (#933)', () => {
      for (const [id, name] of [['todoist', 'Todoist'], ['google', 'Google'], ['icloud', 'iCloud'], ['telegram', 'Telegram']] as const) {
        const question = signOutQuestion({id, name, signIn: {state: 'signedIn'}, onSignOut: () => {}});
        expect(question.split(/[.?] /).length).toBeLessThanOrEqual(2);
        expect(question.length).toBeLessThanOrEqual(70);
      }
    });

    it('signs out only after the confirmation, and Cancel keeps the sign-in', async () => {
      const onSignOut = jest.fn();
      const tree = render(READY, () => {}, withSignIns(onSignOut), settings);
      await press(tree, 'Log out of Todoist');
      await press(tree, copy.cancel);
      expect(onSignOut).not.toHaveBeenCalled();
      await press(tree, 'Log out of Todoist');
      expect(texts(tree)).toContain('Log out of Todoist? Your tasks stop syncing on this tablet.');
      // The in-row action keeps the row button's accessibility label (#670).
      await press(tree, 'Log out of Todoist');
      expect(onSignOut).toHaveBeenCalledTimes(1);
    });

    it('asks before it signs out an unreadable sign-in too (#296)', async () => {
      const onSignOut = jest.fn();
      const ask = jest.fn(async (_q: string, _a: string, _c: string) => ok(false));
      const rows = withSignIns(() => {});
      rows[0].signIns![1] = {...rows[0].signIns![1], onSignOut};
      const tree = render(READY, () => {}, rows, settings, ask);
      await press(tree, 'Log out of Google');
      expect(ask).toHaveBeenCalledWith('Log out of Google? Your events stop syncing on this tablet.', copy['signOut.yes'], copy.cancel);
      expect(onSignOut).not.toHaveBeenCalled();
    });

    it('signs out from the host dialog, which asks the same question (#296)', async () => {
      const onSignOut = jest.fn();
      const ask = jest.fn(async (_q: string, _a: string, _c: string) => ok(true));
      const tree = render(READY, () => {}, withSignIns(onSignOut), settings, ask);
      await press(tree, 'Log out of Todoist');
      expect(ask).toHaveBeenCalledWith(
        'Log out of Todoist? Your tasks stop syncing on this tablet.',
        copy['signOut.yes'],
        copy.cancel,
      );
      expect(onSignOut).toHaveBeenCalledTimes(1);
    });
  });
});

describe('«Sync Now», the title bar action (#40, #411)', () => {
  test('a press starts a pass', async () => {
    const onSyncNow = jest.fn();
    const tree = render({kind: 'ready', sync: {running: false, onSyncNow}});
    await press(tree, copy['sync.button']);
    expect(onSyncNow).toHaveBeenCalledTimes(1);
  });

  test('while a pass runs it says so and takes no press', () => {
    const tree = render(STATES.syncing);
    expect(texts(tree)).toContain(copy['sync.running']);
    expect(control(tree, copy['sync.button'])).toBeUndefined();
  });

  test('while a removal runs the title bar says it is removing, never «Syncing…», its count in the To-Do row (#685, #774)', () => {
    const removing = MODULES.map(m => (m.id === 'todo' ? {...m, live: {line: 'Removing 120 of 742 tasks from the tablet To-Do', progress: {done: 120, total: 742}}} : m));
    const tree = render({kind: 'ready', sync: {running: true, removal: 'running', onSyncNow: () => {}}}, () => {}, removing, ON);
    expect(texts(tree)).toContain(copy['remove.running']);
    expect(texts(tree)).not.toContain(copy['sync.running']);
    expect(allTexts(tree)).toContain('Removing 120 of 742 tasks from the tablet To-Do');
    expect(control(tree, copy['sync.button'])).toBeUndefined();
  });
});

describe("each module's state in its own row (#675, #774)", () => {
  const withLive = (id: string, live: ModuleRow['live']) => MODULES.map(m => (m.id === id ? {...m, live} : m));
  const row = (tree: ReactTestRenderer, title: string) =>
    findInSections(tree, n => n.props.testID === MODULE_ROW_ID && n.props.accessibilityLabel === title && typeof n.props.onPress === 'function')!;

  it('says the running step in its module row, the count as the row value and a bar', () => {
    const tree = render(STATES.syncing, () => {}, withLive('calendar', {line: 'Sending 12 of 40 events to Google', progress: {done: 12, total: 40}}), ON);
    expect(allTexts(tree)).toContain('Sending 12 of 40 events to Google');
    expect(row(tree, 'Sync Calendar').props.accessibilityValue).toEqual({min: 0, max: 40, now: 12});
  });

  it('says a failure in the row of the module it blocks, over the last-run line', () => {
    const line = 'Last error, at 14:05: could not read Google. Try Sync Now; if it fails again, sign in to Google again.';
    const tree = render(READY, () => {}, withLive('calendar', {line}), ON);
    expect(allTexts(tree)).toContain(line);
    expect(allTexts(tree)).not.toContain('Synced at 14:05. 3 events added, 1 event changed, some events not synced.');
    expect(row(tree, 'Sync Calendar').props.accessibilityValue).toBeUndefined();
  });

  it('keeps each module row at the native row height in every state', () => {
    const heights = [READY, STATES.syncing].flatMap(state =>
      [undefined, {line: 'Sending 12 of 40 events to Google', progress: {done: 12, total: 40}}, {line: 'The sync did not start: no internet connection.'}].map(live => {
        const tree = render(state, () => {}, withLive('calendar', live), ON);
        return row(tree, 'Sync Calendar').props.style;
      }),
    );
    heights.forEach(style => expect(style).toEqual(heights[0]));
  });
});
