/**
 * Todoist's sign-in from the phone (#770): the QR code holds Todoist's authorize URL, whose `state`
 * names the one-time page; the redirect the static page forwards is checked, its code exchanged with
 * the verifier against a fake Todoist, and the sign-in written once as Account Sync's drop file.
 * A cancel, a wrong state, a read-only grant and a network that is down each end with their line and
 * write nothing; no code, verifier or token reaches the log; the token route stays one tap away.
 */
import React from 'react';
import {Text} from 'react-native';
import renderer, {act, ReactTestRenderer} from 'react-test-renderer';
import {ok} from '@ink-tools/sn-adapter/official';
import {QR_CODE_ID} from '@ink-tools/ui-kit/QrCode';
import {copy} from '../src/copy';
import {Callback, callbackState, HandoverPorts, HandoverState, startHandover} from '../src/handover/handover';
import {HandoverView} from '../src/handover/HandoverView';
import {SIGN_IN_DROP_FOLDER} from '../src/handover/signInDrop';
import {fakeTodoistOAuth, s256} from '../../../packages/sync-core/testing/todoistOAuth';

/** A documentation address (RFC 5737) and a 128-bit path, as `Handover.url` writes them. */
const PATH = '0f1e2d3c4b5a69788796a5b4c3d2e1f0';
const URL = `http://192.0.2.20:40000/${PATH}`;
const STATE = `192.0.2.20.40000.${PATH}`;
const VERIFIER = 'synthetic-verifier-0123456789-0123456789-0123456789';
const NOW = Date.UTC(2026, 11, 9, 12);

function fakePorts(grant?: string) {
  const server = fakeTodoistOAuth({now: () => NOW, grant});
  const listeners: {callback?: (c: Callback) => void; token?: (t: string) => void} = {};
  const ports = {
    start: jest.fn(async () => ok({url: URL, verifier: VERIFIER, challenge: s256(VERIFIER)})),
    stop: jest.fn(async () => ok(true)),
    writeText: jest.fn(async (_path: string, _text: string) => ok(null)),
    onToken: jest.fn((listener: (token: string) => void) => {
      listeners.token = listener;
      return () => delete listeners.token;
    }),
    answer: jest.fn(async () => ok(true)),
    onCallback: jest.fn((listener: (callback: Callback) => void) => {
      listeners.callback = listener;
      return () => delete listeners.callback;
    }),
    onEnded: jest.fn(() => () => {}),
    fetch: jest.fn(server.fetch),
    now: () => NOW,
    log: jest.fn(),
  };
  return {
    server,
    ports: ports as HandoverPorts & typeof ports,
    redirect: async (callback: Partial<Callback>) => listeners.callback?.({code: '', state: '', error: '', ...callback}),
  };
}

const settle = () => act(async () => {});

async function run(grant?: string) {
  const fake = fakePorts(grant);
  const states: HandoverState[] = [];
  startHandover(fake.ports, 'todoist', state => states.push(state));
  await settle();
  return {...fake, states, last: () => states[states.length - 1]};
}

const logged = (ports: {log: jest.Mock}) => JSON.stringify(ports.log.mock.calls);

test('the state names the one-time page, and only an address of its form has one', () => {
  expect(callbackState(URL)).toBe(STATE);
  expect(callbackState('http://192.0.2.20:40000/short')).toBeNull();
  expect(callbackState(`https://192.0.2.20:40000/${PATH}`)).toBeNull();
});

test('the open page carries Todoist authorize URL with the state and the S256 challenge', async () => {
  const {states} = await run();
  const open = states[1] as Extract<HandoverState, {kind: 'open'}>;
  expect(open.url).toBe(URL);
  const query = new globalThis.URL(open.signInUrl!).searchParams;
  expect(query.get('state')).toBe(STATE);
  expect(query.get('code_challenge')).toBe(s256(VERIFIER));
  expect(query.get('code_challenge_method')).toBe('S256');
  expect(query.get('redirect_uri')).toBe('https://inktools.martonpaulo.com/callback/todoist/');
});

test('an approved sign-in is exchanged once and written as the drop file, with no secret in the log', async () => {
  const {server, ports, redirect, states, last} = await run();
  const code = server.consent(VERIFIER);
  await act(async () => {
    await redirect({code, state: STATE});
    await redirect({code, state: STATE});
  });
  expect(states.map(s => s.kind)).toEqual(['starting', 'open', 'finishing', 'sent']);
  expect(last()).toEqual({kind: 'sent'});
  expect(ports.stop).toHaveBeenCalledTimes(1);
  expect(ports.writeText).toHaveBeenCalledTimes(1);
  const [path, text] = ports.writeText.mock.calls[0];
  expect(path).toBe(`${SIGN_IN_DROP_FOLDER}/todoist.secret`);
  expect(JSON.parse(text)).toEqual({
    version: 1,
    data: expect.objectContaining({accessToken: 'synthetic-access-1', refreshToken: 'synthetic-refresh-1', scope: ['data:delete', 'data:read_write']}),
  });
  for (const secret of [code, VERIFIER, 'synthetic-access-1', 'synthetic-refresh-1', PATH]) {
    expect(logged(ports)).not.toContain(secret);
  }
});

test('a redirect whose state is not this sign-in is refused, and nothing is sent to Todoist', async () => {
  const {ports, redirect, last} = await run();
  await act(async () => redirect({code: 'synthetic-code-1', state: `192.0.2.66.40000.${PATH}`}));
  expect(last()).toEqual({kind: 'staleLink'});
  expect(ports.fetch).not.toHaveBeenCalled();
  expect(ports.writeText).not.toHaveBeenCalled();
});

test('a cancel on the phone says so; another error names only its code in the log', async () => {
  const cancelled = await run();
  await act(async () => cancelled.redirect({error: 'access_denied', state: STATE}));
  expect(cancelled.last()).toEqual({kind: 'cancelled'});
  const broken = await run();
  await act(async () => broken.redirect({error: 'server_error<script>', state: STATE}));
  expect(broken.last()).toEqual({kind: 'signInFailed'});
  expect(logged(broken.ports)).toContain('server_errorscript');
  expect(broken.ports.writeText).not.toHaveBeenCalled();
});

test('a read-only grant is revoked and refused; a network that is down says so', async () => {
  const readOnly = await run('data:read');
  await act(async () => readOnly.redirect({code: readOnly.server.consent(VERIFIER), state: STATE}));
  expect(readOnly.last()).toEqual({kind: 'readOnly'});
  expect(readOnly.server.log.revoked).toContain('access_token');
  expect(readOnly.ports.writeText).not.toHaveBeenCalled();

  const offline = await run();
  const code = offline.server.consent(VERIFIER);
  offline.server.log.offline = true;
  await act(async () => offline.redirect({code, state: STATE}));
  expect(offline.last()).toEqual({kind: 'offline'});
  expect(offline.ports.writeText).not.toHaveBeenCalled();
  expect(logged(offline.ports)).not.toContain(code);
});

const texts = (tree: ReactTestRenderer) => tree.root.findAllByType(Text).map(node => [node.props.children].flat().join(''));

test('the view shows Todoist sign-in code first, and the token route is one tap away and back', async () => {
  const {ports} = fakePorts();
  let tree!: ReactTestRenderer;
  await act(async () => {
    tree = renderer.create(<HandoverView ports={ports} provider="todoist" />);
  });
  const code = () => tree.root.find(node => node.props.nativeID === QR_CODE_ID);
  expect(code().props.accessibilityLabel).toBe(`QR code for ${copy.signInCaption('Todoist')}`);
  expect(texts(tree)).toEqual(expect.arrayContaining([copy.signInCaption('Todoist'), copy.signInOpen]));
  expect(texts(tree).some(text => text.includes(copy.signInSteps[2]))).toBe(true);
  const press = (label: string) =>
    act(async () => tree.root.find(node => node.props.accessibilityLabel === label && typeof node.props.onPress === 'function').props.onPress());
  await press(copy.useToken);
  expect(code().props.accessibilityLabel).toBe(`QR code for ${URL}`);
  expect(texts(tree)).toEqual(expect.arrayContaining([URL, copy.handoverOpen]));
  await press(copy.useSignIn('Todoist'));
  expect(texts(tree)).toContain(copy.signInOpen);
  // One page serves both routes, so switching never opens a second one.
  expect(ports.start).toHaveBeenCalledTimes(1);
  await act(async () => tree.unmount());
  expect(ports.stop).toHaveBeenCalledTimes(1);
});

test('each redirect end answers the phone with its result page and status, then closes the page', async () => {
  const cases: [string | undefined, Partial<Callback>, number, string][] = [
    [undefined, {code: 'approved', state: STATE}, 200, 'Signed in to Todoist | Ink Tools'],
    [undefined, {error: 'access_denied', state: STATE}, 200, 'Sign-in canceled | Ink Tools'],
    ['data:read', {code: 'approved', state: STATE}, 200, 'A permission is missing | Ink Tools'],
    [undefined, {code: 'approved', state: '192.0.2.20.40000.ffffffffffffffffffffffffffffffff'}, 400, 'This sign-in link is old | Ink Tools'],
  ];
  for (const [grant, callback, status, title] of cases) {
    const fake = await run(grant);
    const code = callback.code === 'approved' ? fake.server.consent(VERIFIER) : '';
    await act(async () => fake.redirect({...callback, code}));
    expect(fake.ports.answer).toHaveBeenCalledTimes(1);
    const [sent, page] = fake.ports.answer.mock.calls[0] as unknown as [number, string];
    expect(sent).toBe(status);
    expect(page).toContain(`<title>${title}</title>`);
    expect(page).toContain('<meta name="robots" content="noindex">');
    expect(page).toContain('https://inktools.martonpaulo.com/privacy/');
    expect(page.includes('Nothing was saved.')).toBe(!title.startsWith('Signed in'));
    expect(fake.ports.stop).toHaveBeenCalled();
  }
});

test('the page opens with the old-link and late pages the listener answers without the view', async () => {
  const {ports} = await run();
  const [, , old, late] = ports.start.mock.calls[0] as unknown as string[];
  expect(old).toContain('<title>This sign-in link is old | Ink Tools</title>');
  expect(late).toContain('<title>Todoist did not finish | Ink Tools</title>');
});
