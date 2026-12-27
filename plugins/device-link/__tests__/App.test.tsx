/** Relay's Settings view (#98): the shared size rules, the device list and the saved choice. */
import React from 'react';
import renderer, {act, ReactTestRenderer} from 'react-test-renderer';
import {screenBreaks} from '@ink-tools/ui-kit/screenBreaks';
import {catchBackKey} from '@ink-tools/ui-kit/backKeyTest';
import App, {deviceLabel, ReceiveView, TextView} from '../App';
import {ownFingerprint} from '../src/settings/device';
import {fail, ok} from '@ink-tools/sn-adapter/official';
import {fakeRelay} from '../test-support/fakeRelay';
import {fakeNote} from '../test-support/fakeNote';
import {Device} from '../src/localsend/protocol';
import {
  receivingInBackground,
  requestSettings,
  runBackgroundReceive,
  runReceive,
  settingsClosed,
  settingsRequested,
} from '../src/receive/session';
import {pickState, showNoReceiver} from '../src/send/pickSession';
import {copy} from '../src/copy';
import {clearPairing, endPairing, showPairingCode} from '../src/receive/pairingNotice';
import {PAIR_CODE_MS} from '../src/receive/remote';

// Every Settings section at once: the panes are ui-kit's, tested there (#710, #715).
jest.mock('@ink-tools/ui-kit', () => require('../test-support/stackedSettings').withStackedSettings());

const lan = (...parts: number[]) => parts.join('.');
const answer = (alias: string, fingerprint: string) =>
  JSON.stringify({alias, fingerprint, port: 53317, protocol: 'https'});

/** The pressable list rows named `label` (#307). */
const rows = (tree: ReactTestRenderer, label: string) =>
  tree.root.findAll(
    node =>
      typeof node.props.onPress === 'function' &&
      node.props.accessibilityLabel === label,
  );
const row = (tree: ReactTestRenderer, label: string) => rows(tree, label)[0];

async function render(
  api: ReturnType<typeof fakeRelay>['api'],
  close: () => void = () => {},
  armBackKey: (rootTag: number) => void = () => {},
) {
  let tree!: ReactTestRenderer;
  await act(async () => {
    tree = renderer.create(
      <App native={api} close={close} armBackKey={armBackKey} />,
    );
  });
  return tree;
}

test('the Settings view keeps the size rules and has a header', async () => {
  const tree = await render(fakeRelay().api);
  expect(screenBreaks(tree.root)).toEqual([]);
  expect(
    tree.root.findAllByProps({accessibilityRole: 'header'})[0].props.children,
  ).toBe('Import & Export');
  expect(
    tree.root.findAllByProps({children: 'No LocalSend device found.'}).length,
  ).toBeGreaterThan(0);
});

test('«No LocalSend device found» closes by its Close button and by Back (#98)', async () => {
  const back = catchBackKey();
  const close = jest.fn();
  const tree = await render(fakeRelay().api, close);
  expect(
    tree.root.findAllByProps({children: 'No LocalSend device found.'}).length,
  ).toBeGreaterThan(0);
  await act(async () => {
    tree.root
      .findAll(
        node =>
          node.props.accessibilityLabel === 'Close' &&
          typeof node.props.onPress === 'function',
      )[0]
      .props.onPress();
  });
  expect(close).toHaveBeenCalledTimes(1);
  await act(async () => {
    expect(back.press()).toBe(true);
  });
  expect(close).toHaveBeenCalledTimes(2);
  back.restore();
});

test('picking a found device in Settings lists it first on each send (#307)', async () => {
  const {api, calls} = fakeRelay({
    discover: jest.fn(async () => [
      {ip: lan(10, 0, 0, 2), text: answer('Mac', 'fp')},
    ]),
  });
  const tree = await render(api);
  const radio = () =>
    tree.root.find(
      node =>
        typeof node.type === 'string' &&
        node.props.accessibilityLabel === 'Show First When Sending: Mac',
    );
  expect(radio().props.accessibilityState.checked).toBe(false);
  await act(async () => {
    tree.root
      .findAll(
        node =>
          node.props.accessibilityLabel === 'Show First When Sending: Mac' &&
          typeof node.props.onPress === 'function',
      )[0]
      .props.onPress();
  });
  expect(JSON.parse(calls.written[0]).last).toMatchObject({
    alias: 'Mac',
    fingerprint: 'fp',
  });
  expect(radio().props.accessibilityState.checked).toBe(true);
  expect(
    tree.root.findAllByProps({children: 'Mac shows first when you send.'}).length,
  ).toBeGreaterThan(0);
});

test('two receivers with one alias show apart as two radios (#274)', async () => {
  const {api} = fakeRelay({
    discover: jest.fn(async () => [
      {ip: lan(10, 0, 0, 2), text: answer('Mac', 'a')},
      {ip: lan(10, 0, 0, 3), text: answer('Mac', 'b')},
    ]),
  });
  const tree = await render(api);
  const radios = tree.root.findAll(
    node =>
      typeof node.type === 'string' && node.props.accessibilityRole === 'radio',
  );
  expect(radios.map(node => node.props.accessibilityLabel)).toEqual([
    `Show First When Sending: Mac · ${lan(10, 0, 0, 2)}`,
    `Show First When Sending: Mac · ${lan(10, 0, 0, 3)}`,
  ]);
  expect(screenBreaks(tree.root)).toEqual([]);
});

test('two receivers with one alias are told apart', () => {
  const one = {
    alias: 'Mac',
    ip: lan(10, 0, 0, 2),
    port: 1,
    protocol: 'https' as const,
    fingerprint: 'a',
  };
  const two = {...one, ip: lan(10, 0, 0, 3), fingerprint: 'b'};
  expect(deviceLabel(one, [one, two])).toBe(`Mac · ${one.ip}`);
  expect(deviceLabel(one, [one])).toBe('Mac');
});

test('the receive view keeps the size rules, names the tablet and stops (#49)', async () => {
  const onStop = jest.fn();
  const onClose = jest.fn();
  const view = <ReceiveView state="ready" onStop={onStop} onClose={onClose} />;
  let tree!: ReactTestRenderer;
  await act(async () => {
    tree = renderer.create(view);
  });
  expect(screenBreaks(tree.root)).toEqual([]);
  expect(
    tree.root.findAllByProps({children: 'Ready to receive as Supernote.'})
      .length,
  ).toBeGreaterThan(0);
  await act(async () => {
    tree.root.findByProps({label: 'Stop'}).props.onPress();
  });
  expect(onStop).toHaveBeenCalledTimes(1);
  // Round 9 (Manta, 2026-11-26): the × stopped the receiver, and the next send met «connection
  // refused». The × now only closes the view; the receiver goes on (#289).
  await act(async () => {
    tree.root.findByProps({accessibilityLabel: 'Close'}).props.onPress();
  });
  expect(onClose).toHaveBeenCalledTimes(1);
  expect(onStop).toHaveBeenCalledTimes(1);
});

test('the view arms the shared Back key module once, so Back never reaches the note (#300)', async () => {
  // Device round 9 (Manta, 2026-11-26): Back on Device Link's view closed the note under it.
  const arm = jest.fn();
  const tree = await render(fakeRelay().api, () => {}, arm);
  await act(async () => tree.update(<App native={fakeRelay().api} close={() => {}} armBackKey={arm} />));
  expect(arm).toHaveBeenCalledTimes(1);
});

test('Back on a running receive closes only the view; the receiver goes on (#289)', async () => {
  const back = catchBackKey();
  let release!: () => void;
  const {api, calls} = fakeRelay({
    nextReceived: jest.fn(
      () => new Promise(resolve => (release = () => resolve({kind: 'stopped'}))),
    ),
  });
  const host = {
    permissions: async () => null,
    canDelete: async () => true,
    pluginDir: async () => ok('/plugin'),
  } as never;
  const running = runReceive(api, host, 'Supernote', () => {});
  const close = jest.fn();
  const tree = await render(api, close);
  await act(async () => {});
  expect(tree.root.findByProps({label: 'Stop'})).toBeTruthy();
  await act(async () => {
    expect(back.press()).toBe(true);
  });
  expect(close).toHaveBeenCalledTimes(1);
  expect(calls.stopped).toBe(0);
  release();
  await running;
  back.restore();
});

test('× on a running receive closes only the view, and its window takes every item after (#289)', async () => {
  // Device round 11 (Manta, 2026-11-26): after × the window ended with its first item, and a
  // picture sent 6 s later met 403. The items here arrive only once the view is closed.
  let closed!: () => void;
  const viewClosed = new Promise<void>(resolve => (closed = resolve));
  const arrivals = [
    {kind: 'offer' as const, body: JSON.stringify({info: {alias: 'Mac'}, files: {t: {fileType: 'text/plain', preview: 'after close'}}}), sessionId: 's1', token: 't1'},
    {kind: 'offer' as const, body: JSON.stringify({info: {alias: 'Mac'}, files: {f: {fileType: 'image/png', size: 100}}}), sessionId: 's2', token: 't2'},
    {kind: 'file' as const, path: '/tmp/received-s2.png'},
    {kind: 'offer' as const, body: JSON.stringify({info: {alias: 'Mac'}, files: {t: {fileType: 'text/plain', preview: 'third'}}}), sessionId: 's3', token: 't3'},
  ];
  const {api, calls} = fakeRelay({
    nextReceived: jest.fn(async () => {
      await viewClosed;
      return arrivals.shift() ?? null;
    }),
  });
  const host = fakeNote();
  const lines: string[] = [];
  const running = runReceive(api, host, 'Supernote', () => {}, line => lines.push(line));
  const close = jest.fn(closed);
  const tree = await render(api, close);
  await act(async () => {});
  await act(async () => {
    tree.root.findByProps({accessibilityLabel: 'Close'}).props.onPress();
  });
  expect(close).toHaveBeenCalledTimes(1);
  await act(async () => tree.unmount());
  await expect(running).resolves.toBe(copy.receivedText);
  expect(lines).toEqual([copy.receivedText, copy.receivedImage, copy.receivedText]);
  expect(host.insertText).toHaveBeenCalledTimes(2);
  expect(host.insertImage).toHaveBeenCalledTimes(1);
  // The receiver stopped only at the window's end, once, after the third item.
  expect(calls.stopped).toBe(1);
});

test('a send with no receiver shows «No LocalSend device found» in front of a background receive (#636)', async () => {
  // Manta, 2026-11-29: with the background receive on, Send Page with no peer showed the Receive view.
  let release!: () => void;
  const discover = jest.fn(async () => []);
  const {api} = fakeRelay({
    discover,
    nextReceived: jest.fn(
      () => new Promise(resolve => (release = () => resolve({kind: 'stopped'}))),
    ),
  });
  const host = {
    permissions: async () => null,
    canDelete: async () => true,
    pluginDir: async () => ok('/plugin'),
  } as never;
  const running = runBackgroundReceive(api, host, 'Supernote', () => {});
  const close = jest.fn();
  const tree = await render(api, close);
  await act(async () => {});
  expect(tree.root.findAllByProps({label: 'Stop'})).toHaveLength(1);
  const searched = discover.mock.calls.length;
  await act(async () => showNoReceiver());
  expect(tree.root.findAllByProps({label: 'Stop'})).toHaveLength(0);
  // It says nothing was sent (#638), at once, with no second search (#639).
  expect(
    tree.root.findAllByProps({children: 'No LocalSend device found. Nothing was sent.'}).length,
  ).toBeGreaterThan(0);
  expect(tree.root.findAllByProps({children: copy.searching})).toHaveLength(0);
  expect(discover.mock.calls.length).toBe(searched);
  await act(async () => {
    tree.root.findByProps({accessibilityLabel: 'Close'}).props.onPress();
  });
  expect(close).toHaveBeenCalledTimes(1);
  expect(pickState()).toEqual({phase: 'idle'});
  release();
  await running;
});

test('Settings opened by the person searches and keeps the plain no-receiver line (#638, #639)', async () => {
  const discover = jest.fn(async () => []);
  const tree = await render(fakeRelay({discover}).api);
  // The opening search, then its one retry (#568).
  expect(discover).toHaveBeenCalledTimes(2);
  expect(tree.root.findAllByProps({children: 'No LocalSend device found.'}).length).toBeGreaterThan(0);
  expect(tree.root.findAllByProps({children: 'No LocalSend device found. Nothing was sent.'})).toHaveLength(0);
});

test('the first search on opening Settings lists a receiver that answers late (#568)', async () => {
  // The receiver misses the first announce and answers the next one, as «Search Again» found it.
  const discover = jest
    .fn()
    .mockResolvedValueOnce([])
    .mockResolvedValue([{ip: lan(10, 0, 0, 2), text: answer('Mac', 'fp')}]);
  const tree = await render(fakeRelay({discover}).api);
  await act(async () => {});
  expect(discover).toHaveBeenCalledTimes(2);
  expect(rows(tree, 'Show First When Sending: Mac').length).toBeGreaterThan(0);
  expect(tree.root.findAllByProps({children: 'No LocalSend device found.'})).toHaveLength(0);
});

test('a failed first search is shown at once, never searched again (#568)', async () => {
  const discover = jest.fn(async () => {
    throw Object.assign(new Error('SocketException'), {code: 'IO'});
  });
  await render(fakeRelay({discover}).api);
  expect(discover).toHaveBeenCalledTimes(1);
});

test('a send with no receiver replaces an open Settings list with its own result (#638, #639)', async () => {
  const discover = jest.fn(async () => [{ip: lan(10, 0, 0, 2), text: answer('Mac', 'fp')}]);
  const close = jest.fn();
  const tree = await render(fakeRelay({discover}).api, close);
  const listed = () =>
    tree.root.findAll(
      node =>
        typeof node.type === 'string' && node.props.accessibilityLabel === 'Show First When Sending: Mac',
    );
  expect(listed()).toHaveLength(1);
  await act(async () => showNoReceiver());
  expect(listed()).toHaveLength(0);
  expect(
    tree.root.findAllByProps({children: 'No LocalSend device found. Nothing was sent.'}).length,
  ).toBeGreaterThan(0);
  expect(discover).toHaveBeenCalledTimes(1);
  await act(async () => {
    tree.root.findByProps({accessibilityLabel: 'Close'}).props.onPress();
  });
  expect(pickState()).toEqual({phase: 'idle'});
});

test('a press on Settings shows Settings in front of a background receive, which keeps running (#608)', async () => {
  let release!: () => void;
  const stopped = jest.fn();
  const {api} = fakeRelay({
    nextReceived: jest.fn(() => new Promise(resolve => (release = () => resolve({kind: 'stopped'})))),
    stopReceive: stopped,
  });
  const host = {
    permissions: async () => null,
    canDelete: async () => true,
    pluginDir: async () => ok('/plugin'),
  } as never;
  const running = runBackgroundReceive(api, host, 'Supernote', () => {});
  const tree = await render(api);
  await act(async () => {});
  expect(tree.root.findAllByProps({label: 'Stop'})).toHaveLength(1);
  await act(async () => requestSettings());
  expect(tree.root.findAllByProps({label: 'Stop'})).toHaveLength(0);
  expect(tree.root.findAllByProps({children: copy.receiveInBackground}).length).toBeGreaterThan(0);
  expect(receivingInBackground()).toBe(true);
  expect(stopped).not.toHaveBeenCalled();
  release();
  await running;
});

test('a press on Settings keeps a tap\'s receive view with its «Stop» (#608)', async () => {
  let release!: () => void;
  const {api} = fakeRelay({
    nextReceived: jest.fn(() => new Promise(resolve => (release = () => resolve({kind: 'stopped'})))),
  });
  const host = {
    permissions: async () => null,
    canDelete: async () => true,
    pluginDir: async () => ok('/plugin'),
  } as never;
  const tree = await render(api);
  const running = runReceive(api, host, 'Supernote', () => {});
  await act(async () => {});
  await act(async () => requestSettings());
  expect(receivingInBackground()).toBe(false);
  expect(tree.root.findAllByProps({label: 'Stop'})).toHaveLength(1);
  release();
  await act(async () => {
    await running;
  });
});

test('closing Settings drops its press, so a later receive shows its own view (#608)', async () => {
  const close = jest.fn();
  const tree = await render(fakeRelay().api, close);
  await act(async () => requestSettings());
  expect(settingsRequested()).toBe(true);
  await act(async () => {
    tree.root.findByProps({accessibilityLabel: 'Close'}).props.onPress();
  });
  expect(close).toHaveBeenCalledTimes(1);
  expect(settingsRequested()).toBe(false);
});

test('the device search block has a heading above its result line (#608)', async () => {
  const tree = await render(fakeRelay().api);
  const headings = tree.root.findAllByProps({accessibilityRole: 'header'}).map(node => node.props.children);
  expect(headings).toContain(copy.searchHeading);
  expect(tree.root.findAllByProps({children: copy.noDevice}).length).toBeGreaterThan(0);
});

test('the background-receive note names the switch, never a «Stop» that Settings lacks (#640)', async () => {
  const tree = await render(fakeRelay().api);
  expect(tree.root.findAll(node => node.props.label === 'Stop')).toHaveLength(0);
  expect(copy.receiveInBackgroundNote).not.toMatch(/\bStop\b/);
  expect(copy.receiveInBackgroundNote).toMatch(/This switch turns it on and off/);
});

test('Send Text keeps the title bar\'s Close while it waits, never while it reads or sends (#256)', async () => {
  const onCancel = jest.fn();
  const mac = {alias: 'Mac', ip: '10.0.0.2', port: 53317, fingerprint: 'mac', protocol: 'https'} as never;
  const closeOf = (tree: ReactTestRenderer) =>
    tree.root.findAll(n => n.props.accessibilityLabel === 'Close' && typeof n.props.onPress === 'function');
  type State = React.ComponentProps<typeof TextView>['state'];
  const waiting: State[] = [{phase: 'ready', text: 'Buy milk', devices: [mac], saved: false}, {phase: 'empty'}];
  for (const state of waiting) {
    let tree!: ReactTestRenderer;
    await act(async () => {
      tree = renderer.create(<TextView state={state} onSend={() => {}} onCancel={onCancel} />);
    });
    await act(async () => closeOf(tree)[0].props.onPress());
  }
  expect(onCancel).toHaveBeenCalledTimes(2);
  const working: State[] = [{phase: 'reading'}, {phase: 'sending', text: 'Buy milk', devices: [mac], saved: false, to: mac}];
  for (const state of working) {
    let tree!: ReactTestRenderer;
    await act(async () => {
      tree = renderer.create(<TextView state={state} onSend={() => {}} onCancel={onCancel} />);
    });
    expect(closeOf(tree)).toEqual([]);
  }
});

test('the send half announces the certificate fingerprint, the saved one only without it', async () => {
  const settings = {fingerprint: 'saved', pins: {}, last: null, saved: [], background: false, deleteRefused: false, insertPicture: true, insertPage: true, addPageToNote: true};
  const {api} = fakeRelay();
  await expect(
    ownFingerprint(api, settings, async () => ok('/p')),
  ).resolves.toBe('cert-fp');
  await expect(
    ownFingerprint(api, settings, async () => fail(-1, 'no dir')),
  ).resolves.toBe('saved');
});

test('«Send Text» shows the text with one row per receiver and the title bar × as its one Cancel (#99, #307)', async () => {
  const device: Device = {
    alias: 'Mac',
    ip: lan(10, 0, 0, 2),
    port: 53317,
    protocol: 'https',
    fingerprint: 'fp',
  };
  const iphone: Device = {...device, alias: 'iPhone', fingerprint: 'fp2'};
  const onSend = jest.fn();
  let ready!: ReactTestRenderer;
  await act(async () => {
    ready = renderer.create(
      <TextView
        state={{phase: 'ready', text: 'Buy milk', devices: [device, iphone], saved: false}}
        onSend={onSend}
        onCancel={() => {}}
      />,
    );
  });
  expect(screenBreaks(ready.root)).toEqual([]);
  await act(async () => {
    row(ready, 'iPhone').props.onPress();
  });
  expect(onSend).toHaveBeenCalledTimes(1);
  expect(onSend).toHaveBeenCalledWith(iphone);
  // The title bar's × is the one Cancel: no second button beside it (#526).
  expect(ready.root.findAllByProps({label: 'Cancel'})).toHaveLength(0);
  expect(ready.root.findAllByProps({accessibilityLabel: 'Close'}).length).toBeGreaterThan(0);
  let empty!: ReactTestRenderer;
  await act(async () => {
    empty = renderer.create(
      <TextView state={{phase: 'empty'}} onSend={onSend} onCancel={() => {}} />,
    );
  });
  // The empty view's one way out is the title bar's × (#256).
  expect(empty.root.findAllByProps({accessibilityLabel: 'Close'}).length).toBeGreaterThan(0);
  expect(rows(empty, 'Mac')).toEqual([]);
});

const BACKGROUND = 'Receive in the Background';
const backgroundOn = (tree: ReactTestRenderer) => row(tree, BACKGROUND).props.accessibilityState.checked;

/** Presses the switch, then lets the save and the receiver's start or end settle, `turns` times. */
async function pressBackground(tree: ReactTestRenderer, turns = 1) {
  await act(async () => {
    row(tree, BACKGROUND).props.onPress();
  });
  for (let i = 0; i < turns; i++) {
    await act(async () => {
      await new Promise(resolve => setTimeout(resolve, 0));
    });
  }
}

test('Settings has «Receive in the Background», off by default, and turning it on saves it (#289)', async () => {
  const {api, calls} = fakeRelay();
  const tree = await render(api);
  const toggle = row(tree, 'Receive in the Background');
  expect(toggle.props.accessibilityState.checked).toBe(false);
  expect(screenBreaks(tree.root)).toEqual([]);
  await act(async () => {
    toggle.props.onPress();
  });
  expect(backgroundOn(tree)).toBe(true);
  expect(calls.written.some(text => JSON.parse(text).background === true)).toBe(true);
  // Off again, so no receiver outlives the test.
  await pressBackground(tree);
  expect(receivingInBackground()).toBe(false);
});

test('turning «Receive in the Background» on in Settings starts the receiver and keeps Settings in front (#559)', async () => {
  // A receiver that keeps running until the switch stops it, as on the tablet.
  let release = () => {};
  const files: Record<string, string> = {};
  const {api} = fakeRelay({
    readText: jest.fn(async (path: string) => files[path] ?? null),
    writeText: jest.fn(async (path: string, text: string) => {
      files[path] = text;
      return null;
    }),
    nextReceived: jest.fn(() => new Promise(resolve => (release = () => resolve({kind: 'stopped'})))),
    stopReceive: jest.fn(async () => {
      release();
      return true;
    }),
  });
  // Every permission granted, so the receiver starts as on a tablet that allowed them.
  const {PluginManager} = require('sn-plugin-lib');
  PluginManager.hasPermission = jest.fn(async () => 1);
  // Settings with no Settings press held, as after a tap's receive ended in the open view: the
  // switch itself keeps Settings in front.
  settingsClosed();
  const tree = await render(api);
  try {
    await pressBackground(tree, 5);
    expect(receivingInBackground()).toBe(true);
    // Still Settings, with the switch on: no Receive view and no «Stop».
    expect(backgroundOn(tree)).toBe(true);
    expect(tree.root.findAllByProps({label: 'Stop'})).toHaveLength(0);
    // Off again, so no receiver outlives the test.
    await pressBackground(tree, 5);
    expect(receivingInBackground()).toBe(false);
  } finally {
    await act(async () => {
      tree.root.findByProps({accessibilityLabel: 'Close'}).props.onPress();
    });
    delete PluginManager.hasPermission;
  }
});

test('Settings shows the switch off again when the background receiver it started cannot run (#289)', async () => {
  // Files kept in memory, so the switch saved on is read back when the receiver starts.
  const files: Record<string, string> = {};
  const {api} = fakeRelay({
    readText: jest.fn(async (path: string) => files[path] ?? null),
    writeText: jest.fn(async (path: string, text: string) => {
      files[path] = text;
      return null;
    }),
    startReceive: jest.fn(async () => {
      throw Object.assign(new Error('BindException'), {code: 'IO'});
    }),
  });
  const tree = await render(api);
  await pressBackground(tree, 20);
  expect(backgroundOn(tree)).toBe(false);
});

test('Settings puts the switch back when its value cannot be saved (#289)', async () => {
  const {api} = fakeRelay({writeText: jest.fn(async () => {
    throw Object.assign(new Error('EACCES'), {code: 'IO'});
  })});
  const tree = await render(api);
  await pressBackground(tree);
  expect(backgroundOn(tree)).toBe(false);
});

test('a pairing code stays in the receive view until the pairing ends or 2 minutes pass, also in the background (#977)', async () => {
  jest.useFakeTimers();
  let release!: () => void;
  const {api} = fakeRelay({
    nextReceived: jest.fn(() => new Promise(resolve => (release = () => resolve({kind: 'stopped'})))),
  });
  const host = {permissions: async () => null, canDelete: async () => true, pluginDir: async () => ok('/plugin')} as never;
  const running = runBackgroundReceive(api, host, 'Supernote', () => {});
  const tree = await render(api);
  await act(async () => {});
  // The person pressed Settings while the background receive runs, then a code comes.
  await act(async () => requestSettings());
  expect(tree.root.findAllByProps({label: 'Stop'})).toHaveLength(0);
  const line = copy.browserCode('042917');
  await act(async () => showPairingCode(line));
  expect(tree.root.findAllByProps({children: line}).length).toBeGreaterThan(0);
  expect(tree.root.findAllByProps({children: copy.pairingTitle}).length).toBeGreaterThan(0);
  await act(async () => {
    jest.advanceTimersByTime(PAIR_CODE_MS - 1000);
  });
  expect(tree.root.findAllByProps({children: line}).length).toBeGreaterThan(0);
  // The end of the pairing shows in the same view.
  await act(async () => endPairing(copy.browserPaired));
  expect(tree.root.findAllByProps({children: line})).toHaveLength(0);
  expect(tree.root.findAllByProps({children: copy.browserPaired}).length).toBeGreaterThan(0);
  // A code nobody used goes when it is no longer valid.
  await act(async () => showPairingCode(line));
  await act(async () => {
    jest.advanceTimersByTime(PAIR_CODE_MS);
  });
  expect(tree.root.findAllByProps({children: line})).toHaveLength(0);
  clearPairing();
  release();
  await running;
  jest.useRealTimers();
});

test('the receive view shows the tablet\'s Wi-Fi address for Ink Pages in the browser, or that it has none (#493)', async () => {
  const shown = copy.wifiAddress('192.168.1.20');
  let tree!: ReactTestRenderer;
  await act(async () => {
    tree = renderer.create(<ReceiveView state="ready" address="192.168.1.20" onStop={() => {}} onClose={() => {}} />);
  });
  expect(screenBreaks(tree.root)).toEqual([]);
  expect(shown).toContain('192.168.1.20');
  expect(tree.root.findAllByProps({children: shown}).length).toBeGreaterThan(0);
  await act(async () => {
    tree.update(<ReceiveView state="ready" address={false} onStop={() => {}} onClose={() => {}} />);
  });
  expect(screenBreaks(tree.root)).toEqual([]);
  expect(tree.root.findAllByProps({children: shown})).toHaveLength(0);
  expect(tree.root.findAllByProps({children: copy.noWifiAddress}).length).toBeGreaterThan(0);
  await act(async () => {
    tree.update(<ReceiveView state="ready" address={null} onStop={() => {}} onClose={() => {}} />);
  });
  expect(tree.root.findAllByProps({children: copy.noWifiAddress})).toHaveLength(0);
});

test('the receive view shows a pairing code with what to do and keeps the size rules (#977)', async () => {
  let tree!: ReactTestRenderer;
  await act(async () => {
    tree = renderer.create(
      <ReceiveView state="ready" pairing={{phase: 'code', text: copy.browserCode('042917')}} onStop={() => {}} onClose={() => {}} />,
    );
  });
  expect(screenBreaks(tree.root)).toEqual([]);
  expect(tree.root.findAllByProps({children: copy.browserCode('042917')}).length).toBeGreaterThan(0);
});
