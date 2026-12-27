/**
 * One token handover (#714, #791): the token is saved once and the page stops; Cancel, close and Back
 * (the view leaving) stop it, and a late token saves nothing; no Wi-Fi shows the message; an empty
 * token is refused; a save that failed says so; the token is never logged. The view shows the code
 * and its address while the page is open, and one page runs at a time.
 */
import React from 'react';
import {Text} from 'react-native';
import {act, ReactTestRenderer} from 'react-test-renderer';
import {fail, MODULE_CODE, ok} from '@ink-tools/sn-adapter/official';
import {QR_CODE_ID} from '@ink-tools/ui-kit/QrCode';
import {copy, format} from '../src/copy';
import {HandoverPorts, HandoverState, startHandover} from '../src/handover/handover';
import {handoverLine, HandoverView} from '../src/handover/HandoverView';
import {mountHandover} from '../testing/mountHandover';

const SYNTHETIC = 'synthetic-token-0000-wxyz';
const URL = 'http://192.0.2.20:40000/abcdef';

/** A tablet whose page opens at `URL`, unless `start` says otherwise; `send` and `end` play the phone and the window. */
function fakePorts(start = async () => ok({url: URL, verifier: 'v', challenge: 'c'}) as Awaited<ReturnType<HandoverPorts['start']>>) {
  const listeners: {sent?: (value: string) => void; ended?: () => void} = {};
  const ports = {
    start: jest.fn(start),
    stop: jest.fn(async () => ok(true)),
    save: jest.fn(async (_signIn: string) => {}),
    onToken: jest.fn((listener: (token: string) => void) => {
      listeners.sent = listener;
      return () => delete listeners.sent;
    }),
    onEnded: jest.fn((listener: () => void) => {
      listeners.ended = listener;
      return () => delete listeners.ended;
    }),
    onCallback: jest.fn(() => () => {}),
    answer: jest.fn(async () => ok(true)),
    fetch: jest.fn(),
    now: () => 0,
    log: jest.fn(),
  };
  return {
    ports: ports as HandoverPorts & typeof ports,
    send: async (token: string) => listeners.sent?.(token),
    end: () => listeners.ended?.(),
  };
}

const settle = () => act(async () => {});

test('a token is trimmed and saved once, and the page stops', async () => {
  const {ports, send} = fakePorts();
  const states: HandoverState[] = [];
  startHandover(ports, 'todoist', state => states.push(state));
  await settle();
  expect(states).toEqual([{kind: 'starting'}, {kind: 'open', url: URL}]);
  await send(` ${SYNTHETIC}\n`);
  await send('a-second-token');
  await settle();
  expect(ports.save).toHaveBeenCalledTimes(1);
  expect(ports.save).toHaveBeenCalledWith(SYNTHETIC);
  expect(ports.stop).toHaveBeenCalledTimes(1);
  expect(states[states.length - 1]).toEqual({kind: 'sent'});
  expect(JSON.stringify(ports.log.mock.calls)).not.toContain(SYNTHETIC);
});

test('an empty token is refused, nothing is written, and the token never reaches the log', async () => {
  const {ports, send} = fakePorts();
  const states: HandoverState[] = [];
  startHandover(ports, 'todoist', state => states.push(state));
  await settle();
  await send('synthetic\tSECRETPART');
  await settle();
  expect(ports.save).not.toHaveBeenCalled();
  expect(states[states.length - 1]).toEqual({kind: 'refused'});
  expect(JSON.stringify(ports.log.mock.calls)).not.toContain('SECRETPART');
});

test('no Wi-Fi shows its message; another failure says the page did not open', async () => {
  const noWifi = fakePorts(async () => fail(MODULE_CODE, 'the tablet has no Wi-Fi address', 'NO_WIFI'));
  const states: HandoverState[] = [];
  startHandover(noWifi.ports, 'todoist', state => states.push(state));
  await settle();
  expect(states[states.length - 1]).toEqual({kind: 'noWifi'});
  const broken = fakePorts(async () => fail(MODULE_CODE, 'IOException', 'IO'));
  startHandover(broken.ports, 'todoist', state => states.push(state));
  await settle();
  expect(states[states.length - 1]).toEqual({kind: 'failed'});
});

test('the end of the window says nothing was sent; a stop closes the page once and shows nothing after', async () => {
  const timed = fakePorts();
  const states: HandoverState[] = [];
  startHandover(timed.ports, 'todoist', state => states.push(state));
  await settle();
  timed.end();
  expect(states[states.length - 1]).toEqual({kind: 'ended'});

  const cancelled = fakePorts();
  const shown: HandoverState[] = [];
  const stop = startHandover(cancelled.ports, 'todoist', state => shown.push(state));
  await settle();
  stop();
  stop();
  await cancelled.send(SYNTHETIC);
  await settle();
  expect(cancelled.ports.stop).toHaveBeenCalledTimes(1);
  expect(cancelled.ports.save).not.toHaveBeenCalled();
  expect(shown).toEqual([{kind: 'starting'}, {kind: 'open', url: URL}]);
});

const texts = (tree: ReactTestRenderer) => tree.root.findAllByType(Text).map(node => [node.props.children].flat().join(''));

test('the view shows the steps, the code and its address, and leaving it stops the page', async () => {
  const {ports, send} = fakePorts();
  const tree = await mountHandover(ports, 'todoist');
  expect(tree.root.findAll(node => node.props.nativeID === QR_CODE_ID).length).toBeGreaterThan(0);
  expect(texts(tree)).toEqual(expect.arrayContaining([URL, copy['handover.open']]));
  expect(texts(tree).some(text => text.includes(copy['handover.token.step.scan']))).toBe(true);
  await act(async () => {
    await send(SYNTHETIC);
  });
  expect(texts(tree)).toContain(format('handover.sent', {service: 'Todoist'}));
  await act(async () => {
    tree.unmount();
  });
  expect(ports.stop).toHaveBeenCalledTimes(1);
});

test('after the window ends, Start Again opens a new page', async () => {
  const {ports, end} = fakePorts();
  const tree = await mountHandover(ports, 'todoist');
  await act(async () => end());
  expect(texts(tree)).toContain(handoverLine('ended', 'Todoist'));
  // An end shows no code, so the steps that say to scan one are gone (#714).
  expect(texts(tree).some(text => text.includes(copy['handover.token.step.scan']))).toBe(false);
  const again = tree.root.find(node => node.props.accessibilityLabel === copy['handover.again'] && typeof node.props.onPress === 'function');
  await act(async () => again.props.onPress());
  expect(ports.start).toHaveBeenCalledTimes(2);
  expect(texts(tree)).toContain(URL);
  await act(async () => tree.unmount());
});

test('the page the phone opens posts one token field to itself and loads nothing', () => {
  const page = format('handover.page', {service: 'Todoist'});
  expect(page).toContain('<form method="post">');
  expect(page).toContain('name="token"');
  expect(page).toContain('required');
  expect(page).not.toMatch(/<script|src=|href=/);
});

test('a save that fails shows writeFailed, keeps the reason in the log and never the token', async () => {
  const {ports, send} = fakePorts();
  ports.save.mockRejectedValueOnce(new Error('the todoist sign-in was not saved: disk full'));
  const states: HandoverState[] = [];
  startHandover(ports, 'todoist', state => states.push(state));
  await settle();
  await send(SYNTHETIC);
  await settle();
  expect(states[states.length - 1]).toEqual({kind: 'writeFailed'});
  expect(JSON.stringify(ports.log.mock.calls)).toContain('disk full');
  expect(JSON.stringify(ports.log.mock.calls)).not.toContain(SYNTHETIC);
});

test('trailing spaces and line breaks of a paste are trimmed before the save (#714)', async () => {
  const {ports, send} = fakePorts();
  startHandover(ports, 'todoist', () => {});
  await settle();
  await send(`  ${SYNTHETIC}\r\n`);
  await settle();
  expect(ports.save).toHaveBeenCalledWith(SYNTHETIC);
});

test('one page at a time: another service closes the first page before it opens its own', async () => {
  const {ports} = fakePorts();
  const tree = await mountHandover(ports, 'todoist');
  await act(async () => {
    tree.update(<HandoverView ports={ports} save={ports.save} provider="google" />);
  });
  expect(ports.start).toHaveBeenCalledTimes(2);
  expect(ports.stop).toHaveBeenCalledTimes(1);
  expect(ports.stop.mock.invocationCallOrder[0]).toBeLessThan(ports.start.mock.invocationCallOrder[1]);
  await act(async () => tree.unmount());
  expect(ports.stop).toHaveBeenCalledTimes(2);
});

test('a new save function on a render never opens the page again', async () => {
  const {ports, send} = fakePorts();
  const later = jest.fn(async (_signIn: string) => {});
  const tree = await mountHandover(ports, 'todoist');
  await act(async () => {
    tree.update(<HandoverView ports={ports} save={later} provider="todoist" />);
  });
  expect(ports.start).toHaveBeenCalledTimes(1);
  await act(async () => {
    await send(SYNTHETIC);
  });
  expect(later).toHaveBeenCalledWith(SYNTHETIC);
  expect(ports.save).not.toHaveBeenCalled();
  await act(async () => tree.unmount());
});
