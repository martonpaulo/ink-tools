/**
 * Google Calendar's sign-in on the tablet (#788): the authorize URL with offline access, the code
 * exchange and the refresh with the client's secret in the form, the secret kept with the stored
 * sign-in, the revoke with no Basic header, a refused scope, `invalid_grant`, both stored forms, and
 * Todoist's public client left as it was. Every value is synthetic.
 */
import {
  authorizeUrl,
  credentialText,
  exchangeCode,
  googleAccess,
  googleClient,
  parseCredentialText,
  parseGoogleSignIn,
  revokeGoogleSignIn,
  ScopeMissingError,
  SignedOutError,
  TODOIST_CLIENT,
} from '../src';
import services from '../src/services.json';

const WEB = {clientId: 'synthetic-web.apps.example', clientSecret: 'synthetic-web-secret'};
const CLIENT = googleClient(WEB);
const [EVENTS, READ] = services.googleSignIn.scopes;
const START = Date.UTC(2026, 11, 14, 9, 0, 0);

type Call = {url: string; method: string; headers: Record<string, string>; body: Record<string, string>};

/** A fake Google: answers each call from `reply` and records what was sent. */
function fakeGoogle(reply: (call: Call) => {status: number; body?: unknown}) {
  const calls: Call[] = [];
  const fetch = async (url: string, init: {method: string; headers: Record<string, string>; body?: string}) => {
    const call = {url, method: init.method, headers: init.headers, body: Object.fromEntries(new URLSearchParams(init.body ?? ''))};
    calls.push(call);
    const {status, body} = reply(call);
    return {ok: status < 400, status, json: async () => body ?? {}};
  };
  return {fetch, calls};
}

const granted = (scope: string) => ({
  status: 200,
  body: {access_token: 'synthetic-access', refresh_token: 'synthetic-refresh', expires_in: 3599, scope},
});

test('the authorize URL asks offline access with consent, both scopes with spaces and S256', () => {
  const url = new URL(authorizeUrl(CLIENT, {state: '192.168.1.5.40000.abc', challenge: 'synthetic-challenge'}));
  expect(`${url.origin}${url.pathname}`).toBe('https://accounts.google.com/o/oauth2/v2/auth');
  expect(Object.fromEntries(url.searchParams)).toEqual({
    client_id: WEB.clientId,
    response_type: 'code',
    scope: `${EVENTS} ${READ}`,
    state: '192.168.1.5.40000.abc',
    redirect_uri: 'https://inktools.martonpaulo.com/callback/google/',
    code_challenge: 'synthetic-challenge',
    code_challenge_method: 'S256',
    access_type: 'offline',
    prompt: 'consent',
  });
  expect(url.search).not.toContain(WEB.clientSecret);
});

test('the code exchange sends the secret in the form and keeps it with the stored sign-in', async () => {
  const google = fakeGoogle(() => granted(`${EVENTS} ${READ}`));
  const credential = await exchangeCode(google.fetch, CLIENT, {code: 'synthetic-code', verifier: 'synthetic-verifier', account: 'grant-1'}, START);
  expect(google.calls[0].body).toMatchObject({grant_type: 'authorization_code', client_id: WEB.clientId, client_secret: WEB.clientSecret, code_verifier: 'synthetic-verifier'});
  expect(google.calls[0].headers.Authorization).toBeUndefined();
  expect(credential).toMatchObject({clientId: WEB.clientId, clientSecret: WEB.clientSecret, refreshToken: 'synthetic-refresh', scope: [EVENTS, READ]});
  expect(parseCredentialText(credentialText(credential))).toEqual(credential);
});

test('a grant without calendar write is revoked and refused', async () => {
  const google = fakeGoogle(call => (call.url.endsWith('/token') ? granted(READ) : {status: 200}));
  await expect(
    exchangeCode(google.fetch, CLIENT, {code: 'synthetic-code', verifier: 'synthetic-verifier', account: 'grant-1'}, START),
  ).rejects.toBeInstanceOf(ScopeMissingError);
  expect(google.calls[1]).toMatchObject({url: 'https://oauth2.googleapis.com/revoke', body: {token: 'synthetic-refresh'}});
});

test('a refresh sends the secret, keeps the refresh token Google does not rotate, and is saved', async () => {
  const credential = {clientId: WEB.clientId, clientSecret: WEB.clientSecret, accessToken: 'synthetic-old', refreshToken: 'synthetic-refresh', expiresAt: START, scope: [EVENTS], account: 'grant-1'};
  const google = fakeGoogle(() => ({status: 200, body: {access_token: 'synthetic-new', expires_in: 3599}}));
  const saved: string[] = [];
  const source = googleAccess(credential, {fetch: google.fetch, save: async each => void saved.push(each.refreshToken), now: () => START});
  expect(await source.accessToken()).toBe('synthetic-new');
  expect(google.calls[0].body).toMatchObject({grant_type: 'refresh_token', client_secret: WEB.clientSecret, refresh_token: 'synthetic-refresh'});
  expect(saved).toEqual(['synthetic-refresh']);
});

test('invalid_grant on a refresh is a signed-out error', async () => {
  const credential = {clientId: WEB.clientId, clientSecret: WEB.clientSecret, accessToken: 'synthetic-old', refreshToken: 'synthetic-refresh', expiresAt: START, scope: [EVENTS], account: 'grant-1'};
  const google = fakeGoogle(() => ({status: 400, body: {error: 'invalid_grant'}}));
  const source = googleAccess(credential, {fetch: google.fetch, save: async () => undefined, now: () => START});
  await expect(source.accessToken()).rejects.toBeInstanceOf(SignedOutError);
});

test('Log Out revokes the refresh token in the form, with no Basic header and no secret', async () => {
  const credential = {clientId: WEB.clientId, clientSecret: WEB.clientSecret, accessToken: 'synthetic-access', refreshToken: 'synthetic-refresh', expiresAt: START, scope: [EVENTS], account: 'grant-1'};
  const google = fakeGoogle(() => ({status: 200}));
  expect(await revokeGoogleSignIn(google.fetch, credentialText(credential))).toBe(true);
  expect(google.calls).toEqual([
    {url: 'https://oauth2.googleapis.com/revoke', method: 'POST', headers: {'Content-Type': 'application/x-www-form-urlencoded'}, body: {token: 'synthetic-refresh'}},
  ]);
  const refused = fakeGoogle(() => ({status: 400}));
  await expect(revokeGoogleSignIn(refused.fetch, credentialText(credential))).rejects.toThrow('Google Calendar revoke failed with HTTP 400');
});

test('the stored text: a credential is the tablet sign-in, anything else the developer route token', async () => {
  expect(parseGoogleSignIn('synthetic-desktop-refresh')).toEqual({kind: 'token', refreshToken: 'synthetic-desktop-refresh'});
  const google = fakeGoogle(() => ({status: 200}));
  expect(await revokeGoogleSignIn(google.fetch, 'synthetic-desktop-refresh')).toBe(false);
  expect(google.calls).toEqual([]);
  const noSecret = credentialText({clientId: WEB.clientId, accessToken: 'a', refreshToken: 'r', expiresAt: START, scope: [EVENTS], account: 'g'});
  expect(() => parseGoogleSignIn(noSecret)).toThrow('no client secret');
});

test("Todoist's public client still sends no secret and no extra authorize parameter", async () => {
  expect(TODOIST_CLIENT.clientSecret).toBeUndefined();
  expect(new URL(authorizeUrl(TODOIST_CLIENT, {state: 's', challenge: 'c'})).searchParams.has('access_type')).toBe(false);
});
