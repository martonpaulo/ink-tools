/**
 * Google Calendar's sign-in from the phone (#788), in a build that has the «Web application» client
 * (a release build writes `googleWebClient.ts`; here a synthetic one stands in): the QR code holds
 * Google's authorize URL with offline access, the code is exchanged with the client's secret, and the
 * sign-in, secret kept, is written once as Account Sync's `google` drop file. Google has no token to
 * paste, so the view offers no token route.
 */
import React from 'react';
import {Text} from 'react-native';
import renderer, {act, ReactTestRenderer} from 'react-test-renderer';
import {ok} from '@ink-tools/sn-adapter/official';
import {copy} from '../src/copy';
import {Callback, canSignIn, HandoverPorts, HandoverState, startHandover} from '../src/handover/handover';
import {HandoverView} from '../src/handover/HandoverView';
import {SIGN_IN_DROP_FOLDER} from '../src/handover/signInDrop';

jest.mock('../src/handover/googleWebClient', () => ({
  GOOGLE_WEB_CLIENT: {clientId: 'synthetic-web.apps.example', clientSecret: 'synthetic-web-secret'},
}));

const PATH = '0f1e2d3c4b5a69788796a5b4c3d2e1f0';
const URL = `http://192.0.2.20:40000/${PATH}`;
const STATE = `192.0.2.20.40000.${PATH}`;
const VERIFIER = 'synthetic-verifier-0123456789-0123456789-0123456789';
const NOW = Date.UTC(2026, 11, 14, 12);
const SCOPES = 'https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/calendar.readonly';

function fakePorts() {
  const listeners: {callback?: (c: Callback) => void} = {};
  const bodies: string[] = [];
  const ports = {
    start: jest.fn(async () => ok({url: URL, verifier: VERIFIER, challenge: 'synthetic-challenge'})),
    stop: jest.fn(async () => ok(true)),
    writeText: jest.fn(async (_path: string, _text: string) => ok(null)),
    onToken: jest.fn(() => () => {}),
    answer: jest.fn(async () => ok(true)),
    onCallback: jest.fn((listener: (callback: Callback) => void) => {
      listeners.callback = listener;
      return () => delete listeners.callback;
    }),
    onEnded: jest.fn(() => () => {}),
    fetch: jest.fn(async (_url: string, init: {body?: string}) => {
      bodies.push(init.body ?? '');
      const answer = {access_token: 'synthetic-access-1', refresh_token: 'synthetic-refresh-1', expires_in: 3599, scope: SCOPES};
      return {ok: true, status: 200, json: async () => answer, text: async () => JSON.stringify(answer)};
    }),
    now: () => NOW,
    log: jest.fn(),
  };
  return {ports: ports as HandoverPorts & typeof ports, bodies, redirect: (c: Partial<Callback>) => listeners.callback?.({code: '', state: '', error: '', ...c})};
}

const settle = () => act(async () => {});
const texts = (tree: ReactTestRenderer) => tree.root.findAllByType(Text).map(node => [node.props.children].flat().join(''));

test("Google's code holds its authorize URL with offline access, and the approved code becomes Account Sync's google sign-in", async () => {
  expect(canSignIn('google')).toBe(true);
  const fake = fakePorts();
  const states: HandoverState[] = [];
  startHandover(fake.ports, 'google', state => states.push(state));
  await settle();
  const open = states[1] as Extract<HandoverState, {kind: 'open'}>;
  const query = new globalThis.URL(open.signInUrl!).searchParams;
  expect(open.signInUrl!.startsWith('https://accounts.google.com/o/oauth2/v2/auth?')).toBe(true);
  expect([query.get('access_type'), query.get('prompt'), query.get('state')]).toEqual(['offline', 'consent', STATE]);
  expect(query.get('redirect_uri')).toBe('https://inktools.martonpaulo.com/callback/google/');
  await act(async () => fake.redirect({code: 'synthetic-code-1', state: STATE}));
  expect(states[states.length - 1]).toEqual({kind: 'sent'});
  expect(new URLSearchParams(fake.bodies[0]).get('client_secret')).toBe('synthetic-web-secret');
  const [path, text] = fake.ports.writeText.mock.calls[0];
  expect(path).toBe(`${SIGN_IN_DROP_FOLDER}/google.secret`);
  expect(JSON.parse(text).data).toMatchObject({refreshToken: 'synthetic-refresh-1', clientSecret: 'synthetic-web-secret'});
  expect(JSON.stringify(fake.ports.log.mock.calls)).not.toMatch(/synthetic-(access|refresh|code|web-secret)/);
});

test("the view shows Google Calendar's sign-in code and no token route", async () => {
  const {ports} = fakePorts();
  let tree!: ReactTestRenderer;
  await act(async () => {
    tree = renderer.create(<HandoverView ports={ports} provider="google" />);
  });
  expect(texts(tree)).toEqual(expect.arrayContaining([copy.signInCaption('Google'), copy.signInOpen]));
  expect(tree.root.findAll(node => node.props.accessibilityLabel === copy.useToken)).toHaveLength(0);
  await act(async () => tree.unmount());
  expect(ports.stop).toHaveBeenCalledTimes(1);
});
