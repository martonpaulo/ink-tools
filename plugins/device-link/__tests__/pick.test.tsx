/**
 * Ask which receiver gets each send (#307): the pins by alias, the list with the last pick first,
 * the pick and Back, with a fake discovery and a fake network.
 */
import React from 'react';
import renderer, {act, ReactTestRenderer} from 'react-test-renderer';
import {screenBreaks} from '@ink-tools/ui-kit/screenBreaks';
import {catchBackKey} from '@ink-tools/ui-kit/backKeyTest';
import {ListRow, WorkingStrip} from '@ink-tools/ui-kit';
import {pressables, quietWorking, shownTexts} from '@ink-tools/ui-kit/problemTest';
import {copy} from '../src/copy';
import {ok} from '@ink-tools/sn-adapter/official';
import App, {TextView} from '../App';
import {Device} from '../src/localsend/protocol';
import {deviceSubtitle, PickView} from '../src/PickDevice';
import {findForSend, otherReceivers, pinnedSend, sendFailedProblem} from '../src/run';
import {deviceLabel, labelPool, SettingsView} from '../src/SettingsView';
import {
  cancelPick,
  Capture,
  captureCaption,
  captureTitle,
  findOthers,
  pickDevice,
  PickDeps,
  pickState,
  startPick,
} from '../src/send/pickSession';
import {sendText} from '../src/send/sendText';
import {
  afterSent,
  checkPin,
  forget,
  lastFirst,
  loadSettings,
  renamed,
  savedDevices,
  Settings,
  trusted,
} from '../src/settings/device';
import {fakeRelay} from '../test-support/fakeRelay';

// Every Settings section at once: the panes are ui-kit's, tested there (#710, #715).
jest.mock('@ink-tools/ui-kit', () => require('../test-support/stackedSettings').withStackedSettings());

const lan = (...parts: number[]) => parts.join('.');
const pluginDir = async () => ok('/plugin');

const mac: Device = {
  alias: 'Mac',
  ip: lan(192, 168, 1, 20),
  port: 53317,
  protocol: 'https',
  fingerprint: 'mac-fp',
};
const iphone: Device = {
  alias: 'iPhone',
  ip: lan(192, 168, 1, 21),
  port: 53317,
  protocol: 'https',
  fingerprint: 'iphone-fp',
};

const fresh: Settings = {fingerprint: 'self', pins: {}, last: null, saved: [], background: false, deleteRefused: false, insertPicture: true, insertPage: true, addPageToNote: true};

/** One receiver's answer to the announce. */
const register = (device: Device) => ({
  ip: device.ip,
  text: JSON.stringify({
    alias: device.alias,
    fingerprint: device.fingerprint,
    port: device.port,
    protocol: device.protocol,
  }),
});

/** A fake Relay whose settings file keeps what was written, and whose discovery finds `found`. */
function network(found: Device[], saved: Settings | null = null) {
  let file: string | null = saved === null ? null : JSON.stringify(saved);
  const fake = fakeRelay({
    discover: jest.fn(async () => found.map(register)),
    readText: jest.fn(async () => file),
    writeText: jest.fn(async (_path: string, text: string) => {
      file = text;
      return null;
    }),
  });
  return {...fake, file: () => (file === null ? null : JSON.parse(file))};
}

let logged: jest.SpyInstance;
beforeEach(() => {
  logged = jest.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(() => {
  logged.mockRestore();
  cancelPick({closeView: () => {}});
});

describe('pins by alias', () => {
  test('a new alias is pinned on its first send, and the same fingerprint stays pinned', () => {
    expect(checkPin(fresh, mac)).toBe('new');
    const once = afterSent(fresh, mac);
    expect(once.pins).toEqual({Mac: 'mac-fp'});
    expect(once.last).toEqual(mac);
    expect(checkPin(once, mac)).toBe('same');
    expect(afterSent(once, mac).pins).toEqual({Mac: 'mac-fp'});
  });

  test('a changed fingerprint is `changed`, and a send never pins it again', () => {
    const pinned = afterSent(fresh, mac);
    const other = {...mac, fingerprint: 'new-fp'};
    expect(checkPin(pinned, other)).toBe('changed');
    expect(afterSent(pinned, other).pins).toEqual({Mac: 'mac-fp'});
  });

  test('a pick in Settings trusts a changed fingerprint again (#307)', () => {
    const other = {...mac, fingerprint: 'new-fp'};
    const again = trusted(afterSent(fresh, mac), other);
    expect(checkPin(again, other)).toBe('same');
    expect(again.last).toEqual(other);
  });

  test('an alias such as «constructor» is new, not an inherited value', () => {
    expect(checkPin(fresh, {...mac, alias: 'constructor'})).toBe('new');
  });

  test('a file from before #307 keeps its one device as the last pick and its pin', async () => {
    const {api} = fakeRelay({
      readText: jest.fn(async () => JSON.stringify({fingerprint: 'f', device: mac})),
    });
    await expect(loadSettings(api, pluginDir)).resolves.toEqual({
      fingerprint: 'f',
      pins: {Mac: 'mac-fp'},
      last: mac,
      saved: [mac],
      background: false,
      deleteRefused: false, insertPicture: true, insertPage: true, addPageToNote: true,
    });
  });

  test('a pin that is not a string is dropped', async () => {
    const text = JSON.stringify({fingerprint: 'f', pins: {Mac: 3, iPhone: 'i'}, last: null});
    const {api} = fakeRelay({readText: jest.fn(async () => text)});
    expect((await loadSettings(api, pluginDir)).pins).toEqual({iPhone: 'i'});
  });
});

describe('the list', () => {
  test('the last pick is listed first, the rest in answer order', () => {
    expect(lastFirst([mac, iphone], iphone)).toEqual([iphone, mac]);
    expect(lastFirst([mac, iphone], null)).toEqual([mac, iphone]);
    expect(lastFirst([mac], iphone)).toEqual([mac]);
  });

  test('no receiver found is `none`, never a list', async () => {
    const {api} = network([]);
    await expect(findForSend(api, async () => null, pluginDir)).resolves.toEqual({
      kind: 'none',
    });
  });

  test('one receiver is a list of one', async () => {
    const {api} = network([mac]);
    await expect(findForSend(api, async () => null, pluginDir)).resolves.toEqual({
      kind: 'pick',
      devices: [mac],
      saved: false,
    });
  });

  test('two receivers are both listed, the last pick first', async () => {
    const {api} = network([mac, iphone], {...fresh, last: iphone});
    await expect(findForSend(api, async () => null, pluginDir)).resolves.toEqual({
      kind: 'pick',
      devices: [iphone, mac],
      saved: false,
    });
  });

  test('two receivers with one alias are told apart by model and fingerprint end', () => {
    const one = {...mac, deviceModel: 'MacBook', fingerprint: 'aaaaaa111111'};
    const two = {...mac, ip: lan(192, 168, 1, 30), fingerprint: 'bbbbbb222222'};
    expect(deviceSubtitle(one, [one, two])).toBe('MacBook · ends 111111');
    expect(deviceSubtitle(two, [one, two])).toBe('ends 222222');
    expect(deviceSubtitle(one, [one])).toBe('MacBook');
    expect(deviceSubtitle(iphone, [iphone])).toBeUndefined();
    // A model that only repeats the alias is not shown again (#307).
    expect(deviceSubtitle({...iphone, deviceModel: 'iPhone'}, [iphone])).toBeUndefined();
  });
});

describe('a renamed receiver (#98)', () => {
  // The Mac renamed in LocalSend keeps its certificate: it is matched by fingerprint.
  const studio = {...mac, alias: 'Studio Mac'};
  const pinned: Settings = {...fresh, pins: {Mac: 'mac-fp'}, last: mac};

  test('the last pick takes the new alias, pinned to the same fingerprint', () => {
    expect(renamed(pinned, [iphone, studio])).toEqual({
      ...pinned,
      pins: {Mac: 'mac-fp', 'Studio Mac': 'mac-fp'},
      last: studio,
      saved: [studio],
    });
  });

  test('nothing changes when the alias is the same, the pick is not found, or none was made', () => {
    expect(renamed(pinned, [mac])).toBeNull();
    expect(renamed(pinned, [iphone])).toBeNull();
    expect(renamed(fresh, [studio])).toBeNull();
  });

  test('a saved device that is not the last pick takes its new alias in place (#98, #670)', () => {
    // Since #670 a send lists the saved devices with no search, so a receiver renamed in LocalSend
    // kept its old name in the list when it was not the last pick.
    const settings: Settings = {...fresh, pins: {Mac: 'mac-fp', iPhone: iphone.fingerprint}, last: iphone, saved: [iphone, mac]};
    const after = renamed(settings, [iphone, studio]);
    expect(after).toEqual({
      ...settings,
      pins: {Mac: 'mac-fp', iPhone: iphone.fingerprint, 'Studio Mac': 'mac-fp'},
      saved: [iphone, studio],
    });
    expect(savedDevices(after as Settings)).toEqual([iphone, studio]);
  });

  test('a new alias pinned to another receiver is never taken over', () => {
    const taken = {...pinned, pins: {...pinned.pins, 'Studio Mac': 'other-fp'}};
    expect(renamed(taken, [studio])).toBeNull();
  });

  test('a send search lists and saves the receiver under its current alias', async () => {
    const {api, file} = network([studio], pinned);
    await expect(findForSend(api, async () => null, pluginDir)).resolves.toEqual({
      kind: 'pick',
      devices: [studio],
      saved: false,
    });
    expect(file().last).toEqual(studio);
    expect(file().pins).toEqual({Mac: 'mac-fp', 'Studio Mac': 'mac-fp'});
  });

  test('Settings names the chosen receiver as it is named now', async () => {
    const {api, file} = network([studio], pinned);
    let view: ReactTestRenderer | undefined;
    await act(async () => {
      view = renderer.create(<App native={api} close={() => {}} />);
    });
    await act(async () => {});
    expect(shownTexts(view!.root).join('\n')).toContain(copy.chosen('Studio Mac'));
    expect(file().last).toEqual(studio);
    view!.unmount();
  });

  test('Settings lists a saved device that is not the last pick under its new alias, right after its search', async () => {
    const settings: Settings = {...fresh, pins: {Mac: 'mac-fp', iPhone: iphone.fingerprint}, last: iphone, saved: [iphone, mac]};
    const {api, file} = network([iphone, studio], settings);
    let view: ReactTestRenderer | undefined;
    await act(async () => {
      view = renderer.create(<App native={api} close={() => {}} />);
    });
    await act(async () => {});
    const texts = shownTexts(view!.root);
    expect(texts).toContain('Studio Mac');
    expect(texts).not.toContain('Mac');
    expect(file().saved).toEqual([iphone, studio]);
    view!.unmount();
  });
});

describe('the pinned send', () => {
  const sent = {status: 204, body: ''};

  test('a new receiver is sent to, then pinned and listed first', async () => {
    const {api, native, file} = network([mac, iphone]);
    (native.post as jest.Mock).mockResolvedValueOnce(sent);
    const line = await pinnedSend(
      api,
      iphone,
      (self, delivered) => sendText(api, self, iphone, 'Buy milk', undefined, delivered),
      pluginDir,
    );
    expect(line).toEqual({kind: 'toast', text: 'Sent to iPhone.'});
    expect(file().pins).toEqual({iPhone: 'iphone-fp'});
    expect(file().last).toMatchObject({alias: 'iPhone', fingerprint: 'iphone-fp'});
  });

  test('a receiver whose fingerprint changed is refused, with no offer, and its pin kept', async () => {
    const pinned = afterSent(fresh, mac);
    const {api, native, file} = network([mac], pinned);
    const changed = {...mac, fingerprint: 'new-fp'};
    const line = await pinnedSend(
      api,
      changed,
      (self, delivered) => sendText(api, self, changed, 'x', undefined, delivered),
      pluginDir,
    );
    expect(line).toMatchObject({kind: 'failed', failure: 'Mac identity changed, not sent. Pick it in Import & Export Settings to trust it again.'});
    expect(native.post).not.toHaveBeenCalled();
    expect(file().pins).toEqual({Mac: 'mac-fp'});
  });

  test('a send that fails pins nothing', async () => {
    const {api, native, file} = network([mac]);
    (native.post as jest.Mock).mockRejectedValueOnce(
      Object.assign(new Error('IO'), {code: 'IO'}),
    );
    const line = await pinnedSend(
      api,
      mac,
      (self, delivered) => sendText(api, self, mac, 'x', undefined, delivered),
      pluginDir,
    );
    expect(line).toMatchObject({kind: 'failed', failure: 'Mac not reachable.'});
    expect(file()).toBeNull();
  });

  test('a declined offer pins nothing', async () => {
    const {api, native, file} = network([mac]);
    (native.post as jest.Mock).mockResolvedValueOnce({status: 403, body: ''});
    await pinnedSend(
      api,
      mac,
      (self, delivered) => sendText(api, self, mac, 'x', undefined, delivered),
      pluginDir,
    );
    expect(file()).toBeNull();
  });
});

function pickDeps(overrides: Partial<PickDeps> = {}): PickDeps {
  return {
    send: jest.fn(async (_capture, device: Device) => ({
      kind: 'toast' as const,
      text: `Sent to ${device.alias}.`,
    })),
    others: jest.fn(async () => []),
    read: jest.fn(async () => ({text: 'Buy milk', kind: 'text' as const})),
    sendText: jest.fn(async (device: Device) => ({
      kind: 'toast' as const,
      text: `Sent to ${device.alias}.`,
    })),
    run: jest.fn(task => task()),
    toast: jest.fn(),
    fail: jest.fn(),
    log: jest.fn(),
    closeView: jest.fn(),
    ...overrides,
  };
}

describe('the pick', () => {
  test('a tap sends once to the tapped receiver, under the strip, with its toast', async () => {
    const d = pickDeps();
    startPick('page', [mac, iphone]);
    await pickDevice(d, iphone);
    await pickDevice(d, mac);
    expect(d.send).toHaveBeenCalledTimes(1);
    expect(d.send).toHaveBeenCalledWith('page', iphone);
    expect(d.run).toHaveBeenCalledTimes(1);
    expect(d.toast).toHaveBeenCalledWith('Sent to iPhone.');
    expect(pickState().phase).toBe('idle');
  });

  // A tap in «Send Note…»'s list read the lasso and offered the selection, never the note (#761).
  test.each<[string, Capture]>([
    ['the note', 'note'],
    ['a picked file', {file: '/storage/emulated/0/EXPORT/Plan.pdf'}],
  ])('%s is sent at once, with no lasso read', async (_name, capture) => {
    const d = pickDeps();
    startPick(capture, [mac]);
    await pickDevice(d, mac);
    expect(d.read).not.toHaveBeenCalled();
    expect(d.send).toHaveBeenCalledWith(capture, mac);
    expect(pickState().phase).toBe('idle');
  });

  test('the list is titled by its send and names a picked file', () => {
    expect(captureTitle('note')).toBe(copy.sendNote);
    expect(captureTitle({file: '/storage/emulated/0/EXPORT/Plan.pdf'})).toBe(copy.sendFile);
    expect(captureCaption('page')).toBe(copy.devices);
    expect(captureCaption({file: '/storage/emulated/0/EXPORT/Plan.pdf'})).toBe('Send Plan.pdf to');
  });

  test('Back closes the list and sends nothing', async () => {
    const d = pickDeps();
    startPick('selection', [mac]);
    cancelPick(d);
    await pickDevice(d, mac);
    expect(d.send).not.toHaveBeenCalled();
    expect(d.closeView).toHaveBeenCalledTimes(1);
  });

  test('a picture that could not be made shows the Error state with its reason and Close (#256)', async () => {
    const working = quietWorking({failed: copy.workingFailed, timeout: copy.workingTimeout});
    const d = pickDeps({
      send: jest.fn(async () => ({kind: 'failed' as const, failure: copy.noImage})),
      run: task => working.run(task),
      fail: line => working.hold(sendFailedProblem(line)),
    });
    let tree!: ReactTestRenderer;
    act(() => {
      tree = renderer.create(<WorkingStrip working={working} />);
    });
    startPick('page', [mac]);
    await act(async () => {
      await pickDevice(d, mac);
    });
    expect(d.toast).not.toHaveBeenCalled();
    expect(tree.root.findAllByProps({testID: 'error-view'}).length).toBeGreaterThan(0);
    const shown = shownTexts(tree.root);
    expect(shown).toEqual(expect.arrayContaining([copy.noImage, copy.sendFailedReason]));
    expect(
      pressables(tree.root).length,
    ).toBeGreaterThan(0);
  });

  test('a send that throws leaves the failure to the strip, with no toast', async () => {
    const d = pickDeps({run: jest.fn(async () => Promise.reject(new Error('boom')))});
    startPick('page', [mac]);
    await pickDevice(d, mac);
    expect(d.toast).not.toHaveBeenCalled();
    expect(d.log).toHaveBeenCalled();
  });
});

/** The receiver rows, one per ListRow, as `title, subtitle` the way the row reads it out. */
const rows = (tree: ReactTestRenderer) =>
  tree.root.findAllByType(ListRow).map(node => ({
    props: {
      accessibilityLabel:
        node.props.subtitle === undefined
          ? node.props.title
          : `${node.props.title}, ${node.props.subtitle}`,
      onPress: node.props.onPress,
    },
  }));

async function mount(element: React.ReactElement): Promise<ReactTestRenderer> {
  let tree!: ReactTestRenderer;
  await act(async () => {
    tree = renderer.create(element);
  });
  return tree;
}

describe('the view', () => {
  test('lists one row per receiver, keeps the size rules, and a tap picks that one', async () => {
    const onPick = jest.fn();
    const tree = await mount(
      <PickView
        title="Send Page"
        devices={[iphone, {...mac, deviceModel: 'MacBook'}]}
        onPick={onPick}
        onClose={() => {}}
      />,
    );
    expect(screenBreaks(tree.root)).toEqual([]);
    expect(rows(tree).map(node => node.props.accessibilityLabel)).toEqual([
      'iPhone',
      'Mac, MacBook',
    ]);
    await act(async () => {
      rows(tree)[1].props.onPress();
    });
    expect(onPick).toHaveBeenCalledWith({...mac, deviceModel: 'MacBook'});
  });

  test('the app shows the list while a pick is open, and Back closes it with nothing sent', async () => {
    const back = catchBackKey();
    const close = jest.fn();
    const {api, native} = network([]);
    startPick('page', [mac, iphone]);
    const tree = await mount(<App native={api} close={close} />);
    expect(
      tree.root.findAllByProps({accessibilityRole: 'header'})[0].props.children,
    ).toBe('Send Page');
    expect(rows(tree).map(node => node.props.accessibilityLabel)).toEqual(['Mac', 'iPhone']);
    await act(async () => {
      expect(back.press()).toBe(true);
    });
    expect(close).toHaveBeenCalledTimes(1);
    expect(pickState().phase).toBe('idle');
    expect(native.post).not.toHaveBeenCalled();
    back.restore();
  });
});

test('Send Text says where it sends while the send runs (#307)', async () => {
  let tree!: ReactTestRenderer;
  await act(async () => {
    tree = renderer.create(
      <TextView
        state={{phase: 'sending', text: 'Buy milk', devices: [mac], saved: false, to: mac}}
        onSend={() => {}}
        onCancel={() => {}}
      />,
    );
  });
  expect(tree.root.findAllByProps({children: 'Sending to Mac…'}).length).toBeGreaterThan(0);
});

describe('saved devices (#670)', () => {
  const sent = {status: 204, body: ''};
  /** The Mac and the iPhone, each saved by a first send; the iPhone used last. */
  const both: Settings = afterSent(afterSent(fresh, mac), iphone);

  test('two saved devices are listed at once, the last used first, with «Other Devices…» and no search', async () => {
    const {api, native} = network([mac, iphone], both);
    const found = await findForSend(api, async () => null, pluginDir);
    expect(found).toEqual({kind: 'pick', devices: [iphone, mac], saved: true});
    expect(native.discover).not.toHaveBeenCalled();
    startPick('page', [iphone, mac], true);
    let view!: ReactTestRenderer;
    await act(async () => {
      view = renderer.create(<App native={api} close={() => {}} />);
    });
    const titles = view.root.findAllByType(ListRow).map(row => row.props.title);
    expect(titles).toEqual(['iPhone', 'Mac', copy.otherDevices]);
    expect(native.discover).not.toHaveBeenCalled();
    view.unmount();
  });

  test('a device picked from «Other Devices…» is saved, and listed on the next send', async () => {
    const pinnedMac = afterSent(fresh, mac);
    const {api, native, file} = network([mac, iphone], pinnedMac);
    const d = pickDeps({others: () => otherReceivers(api, pluginDir)});
    startPick('page', [mac], true);
    await findOthers(d);
    // Only the receivers that are not saved: the Mac is listed under the saved ones already.
    expect(pickState()).toEqual({phase: 'picking', capture: 'page', devices: [iphone], saved: false});
    (native.post as jest.Mock).mockResolvedValueOnce(sent);
    await pinnedSend(
      api,
      iphone,
      (self, delivered) => sendText(api, self, iphone, 'Buy milk', undefined, delivered),
      pluginDir,
    );
    expect(savedDevices(file())).toEqual([iphone, mac]);
    (native.discover as jest.Mock).mockClear();
    await expect(findForSend(api, async () => null, pluginDir)).resolves.toEqual({
      kind: 'pick',
      devices: [iphone, mac],
      saved: true,
    });
    expect(native.discover).not.toHaveBeenCalled();
  });

  test('«Other Devices…» that finds nothing new returns to the saved list with a line saying so', async () => {
    startPick('page', [mac], true);
    await findOthers(pickDeps({others: jest.fn(async () => [])}));
    expect(pickState()).toEqual({phase: 'picking', capture: 'page', devices: [mac], saved: true, noOthers: true});
    let view!: ReactTestRenderer;
    await act(async () => {
      view = renderer.create(<App native={network([], both).api} close={() => {}} />);
    });
    expect(view.root.findAllByType(ListRow).map(row => row.props.title)).toEqual(['Mac', copy.otherDevices]);
    expect(shownTexts(view.root)).toContain(copy.noOtherDevices);
    view.unmount();
  });

  test('a saved Mac and a found twin read the same in «Saved Devices» and in «Show First When Sending»', async () => {
    const twin: Device = {...mac, ip: lan(192, 168, 1, 30), fingerprint: 'mac2-fp'};
    const label = `Mac · ${mac.ip}`;
    expect(deviceLabel(mac, labelPool([mac], [mac, twin]))).toBe(label);
    // Saved alone, the Mac is unambiguous; the found twin makes it need its address.
    expect(deviceLabel(mac, labelPool([mac], null))).toBe('Mac');
    const {api} = network([mac, twin], both);
    const ask = jest.fn(async () => ok(false));
    let view!: ReactTestRenderer;
    await act(async () => {
      view = renderer.create(<SettingsView native={api} close={() => {}} ask={ask} />);
    });
    await act(async () => {});
    const shown = shownTexts(view.root).filter(text => text === label);
    expect(shown.length).toBeGreaterThanOrEqual(2);
    expect(pressables(view.root, copy.removeLabel('Mac')).length).toBe(0);
    await act(async () => pressables(view.root, copy.removeLabel(label))[0].props.onPress());
    expect(ask).toHaveBeenCalledWith(copy.removeQuestion(label), copy.remove, copy.cancel);
    view.unmount();
  });

  test('Back during the search of «Other Devices…» closes the view and lists nothing', async () => {
    let answer: (found: Device[]) => void = () => {};
    const d = pickDeps({others: () => new Promise(resolve => (answer = resolve))});
    startPick('page', [mac], true);
    const searching = findOthers(d);
    expect(pickState()).toEqual({phase: 'searching', capture: 'page'});
    cancelPick(d);
    answer([iphone]);
    await searching;
    expect(pickState().phase).toBe('idle');
  });

  test('removing a device drops its pin, so its next send is a first send', () => {
    const removed = forget(both, mac);
    expect(removed.pins).toEqual({iPhone: 'iphone-fp'});
    expect(savedDevices(removed)).toEqual([iphone]);
    expect(checkPin(removed, mac)).toBe('new');
    expect(forget(both, iphone).last).toBeNull();
  });

  test('«Remove» in Settings asks first, then drops the pin and the saved device', async () => {
    const {api, file} = network([], both);
    const ask = jest.fn(async () => ok(true));
    let view!: ReactTestRenderer;
    await act(async () => {
      view = renderer.create(<SettingsView native={api} close={() => {}} ask={ask} />);
    });
    await act(async () => {});
    const remove = pressables(view.root, copy.removeLabel('Mac'));
    expect(remove.length).toBeGreaterThan(0);
    await act(async () => remove[0].props.onPress());
    await act(async () => {});
    expect(ask).toHaveBeenCalledWith(copy.removeQuestion('Mac'), copy.remove, copy.cancel);
    expect(file().pins).toEqual({iPhone: 'iphone-fp'});
    expect(savedDevices(file())).toEqual([iphone]);
    expect(pressables(view.root, copy.removeLabel('Mac'))).toHaveLength(0);
    view.unmount();
  });

  test('«Remove» answered Cancel keeps the device', async () => {
    const {api, file} = network([], both);
    let view!: ReactTestRenderer;
    await act(async () => {
      view = renderer.create(<SettingsView native={api} close={() => {}} ask={async () => ok(false)} />);
    });
    await act(async () => {});
    await act(async () => pressables(view.root, copy.removeLabel('Mac'))[0].props.onPress());
    expect(file().pins).toEqual({Mac: 'mac-fp', iPhone: 'iphone-fp'});
    view.unmount();
  });

  test('a saved device whose certificate changed is refused, with no offer (#307)', async () => {
    const {api, native} = network([], both);
    const changed = {...mac, fingerprint: 'new-fp'};
    // Found by «Other Devices…» as a new receiver, since its fingerprint is not the saved one.
    expect(savedDevices(both).some(each => each.fingerprint === changed.fingerprint)).toBe(false);
    const line = await pinnedSend(
      api,
      changed,
      (self, delivered) => sendText(api, self, changed, 'x', undefined, delivered),
      pluginDir,
    );
    expect(line).toMatchObject({kind: 'failed', failure: copy.identityChanged('Mac')});
    expect(native.post).not.toHaveBeenCalled();
  });

  test('a saved device that does not answer fails the send and stays saved', async () => {
    const {api, native, file} = network([], both);
    (native.post as jest.Mock).mockRejectedValueOnce(Object.assign(new Error('refused'), {code: 'IO'}));
    const line = await pinnedSend(
      api,
      mac,
      (self, delivered) => sendText(api, self, mac, 'x', undefined, delivered),
      pluginDir,
    );
    expect(line).toMatchObject({kind: 'failed', failure: copy.unreachable('Mac')});
    expect(file()).toEqual(JSON.parse(JSON.stringify(both)));
  });
});
