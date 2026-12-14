/**
 * Todoist sign-in by OAuth with PKCE and no client secret (#770), against the fake server of
 * `testing/todoistOAuth.ts` on a fake clock: the code exchange, the scope check, a refresh after one
 * hour that keeps the sync running, the rotated refresh token saved before use, a reused or revoked
 * refresh token, revoke, a network that is down, and no token, code or verifier in any message.
 */
import {
  authorizeUrl,
  createAccessSource,
  createTodoistProvider,
  credentialText,
  exchangeCode,
  fetchTodoistAccount,
  OAuthCredential,
  parseTodoistSignIn,
  REFRESH_MARGIN_MS,
  revokeCredential,
  ScopeMissingError,
  SignedOutError,
  TODOIST_CLIENT,
  todoistAccess,
  todoistCache,
  UnreachableError,
} from '../src';
import services from '../src/services.json';
import {fakeTodoist} from '../testing/todoist';
import {fakeTodoistOAuth, s256} from '../testing/todoistOAuth';

const VERIFIER = 'synthetic-verifier-0123456789-0123456789-0123456789';
const HOUR = 3600 * 1000;
const START = Date.UTC(2026, 11, 9, 12, 0, 0);

function setUp(grant?: string) {
  let now = START;
  const server = fakeTodoistOAuth({now: () => now, grant});
  return {server, now: () => now, advance: (ms: number) => (now += ms)};
}

async function connect(server: ReturnType<typeof fakeTodoistOAuth>, now: number): Promise<OAuthCredential> {
  const code = server.consent(VERIFIER);
  return exchangeCode(server.fetch, TODOIST_CLIENT, {code, verifier: VERIFIER, account: 'grant-1'}, now);
}

/** Every message a failure carries, so a test can check no secret is in one. */
const secrets = ['synthetic-access', 'synthetic-refresh', 'synthetic-code', VERIFIER];
const noSecret = (text: string) => secrets.forEach(secret => expect(text).not.toContain(secret));

test('the authorize URL asks S256, both scopes with commas, the HTTPS page and the state, and no secret', () => {
  const url = new URL(authorizeUrl(TODOIST_CLIENT, {state: '192.168.1.5.40000.abc', challenge: s256(VERIFIER)}));
  expect(`${url.origin}${url.pathname}`).toBe(services.todoistSignIn.authorize);
  expect(Object.fromEntries(url.searchParams)).toEqual({
    client_id: services.todoistSignIn.clientId,
    response_type: 'code',
    scope: 'data:read_write,data:delete',
    state: '192.168.1.5.40000.abc',
    redirect_uri: 'https://inktools.martonpaulo.com/callback/todoist/',
    code_challenge: s256(VERIFIER),
    code_challenge_method: 'S256',
  });
});

test('the code exchange sends the verifier and no secret, and keeps the granted scopes and the end', async () => {
  const {server, now} = setUp();
  const credential = await connect(server, now());
  expect(server.log.token[0]).toEqual({
    grant_type: 'authorization_code',
    client_id: TODOIST_CLIENT.clientId,
    code: 'synthetic-code-1',
    redirect_uri: TODOIST_CLIENT.redirectUri,
    code_verifier: VERIFIER,
  });
  expect(credential).toEqual({
    clientId: TODOIST_CLIENT.clientId,
    accessToken: 'synthetic-access-1',
    refreshToken: 'synthetic-refresh-1',
    expiresAt: START + HOUR,
    scope: ['data:delete', 'data:read_write'],
    account: 'grant-1',
  });
});

test('a wrong verifier or a code used twice is refused, with no secret in the message', async () => {
  const {server, now} = setUp();
  const code = server.consent(VERIFIER);
  const wrong = exchangeCode(server.fetch, TODOIST_CLIENT, {code, verifier: 'synthetic-other', account: 'g'}, now());
  await expect(wrong).rejects.toThrow('Todoist sign-in failed with HTTP 400: invalid_grant');
  const again = await exchangeCode(server.fetch, TODOIST_CLIENT, {code, verifier: VERIFIER, account: 'g'}, now()).catch(e => e as Error);
  expect(again).toBeInstanceOf(Error);
  noSecret((again as Error).message);
});

test('a read-only grant is refused and revoked at once', async () => {
  const {server, now} = setUp('data:read');
  const refused = await connect(server, now()).catch(e => e as Error);
  expect(refused).toBeInstanceOf(ScopeMissingError);
  expect((refused as ScopeMissingError).missing).toEqual(['data:read_write']);
  expect(server.log.revoked).toContain('access_token');
  expect(server.live('synthetic-access-1')).toBe(false);
});

test('a network that is down is UnreachableError, and nothing else is said', async () => {
  const {server, now} = setUp();
  const code = server.consent(VERIFIER);
  server.log.offline = true;
  const down = await exchangeCode(server.fetch, TODOIST_CLIENT, {code, verifier: VERIFIER, account: 'g'}, now()).catch(e => e as Error);
  expect(down).toBeInstanceOf(UnreachableError);
  noSecret((down as Error).message);
});

test('a refresh after one hour keeps the sync running, and the rotated token is saved before it is used', async () => {
  const {server, now, advance} = setUp();
  const saved: OAuthCredential[] = [];
  const events: string[] = [];
  const todoist = fakeTodoist({items: [{id: '1', content: 'Water the plants'}]});
  const fetch = server.api(async (url: string, init: {method: string; headers: Record<string, string>; body?: string}) => {
    events.push(`api ${init.headers.Authorization.replace('Bearer ', '')}`);
    return todoist.fetch(url, init);
  });
  const access = createAccessSource({
    fetch: server.fetch,
    client: TODOIST_CLIENT,
    credential: await connect(server, now()),
    now,
    save: async credential => {
      events.push(`save ${credential.accessToken}`);
      saved.push(credential);
    },
  });
  const provider = createTodoistProvider({token: access, fetch, cache: todoistCache()});
  expect((await provider.list()).map(task => task.title)).toEqual(['Water the plants']);
  advance(HOUR - REFRESH_MARGIN_MS + 1);
  expect((await provider.list()).map(task => task.title)).toEqual(['Water the plants']);
  advance(HOUR);
  await provider.list();
  expect(events).toEqual([
    'api synthetic-access-1',
    'save synthetic-access-2',
    'api synthetic-access-2',
    'save synthetic-access-3',
    'api synthetic-access-3',
  ]);
  // Each refresh sent the newest refresh token, never a used one.
  expect(server.log.token.slice(1).map(body => body.refresh_token)).toEqual(['synthetic-refresh-1', 'synthetic-refresh-2']);
  expect(saved.map(c => [c.refreshToken, c.expiresAt - now(), c.account])).toEqual([
    ['synthetic-refresh-2', expect.any(Number), 'grant-1'],
    ['synthetic-refresh-3', HOUR, 'grant-1'],
  ]);
  expect(server.log.revokedAll).toBe(0);
});

test('a refresh whose save fails throws, and the next call saves the new sign-in before using it', async () => {
  const {server, now, advance} = setUp();
  const saved: string[] = [];
  let full = true;
  const access = createAccessSource({
    fetch: server.fetch,
    client: TODOIST_CLIENT,
    credential: await connect(server, now()),
    now,
    save: async credential => {
      if (full) throw new Error('disk full');
      saved.push(credential.refreshToken);
    },
  });
  advance(HOUR);
  await expect(access.accessToken()).rejects.toThrow('disk full');
  full = false;
  // The old refresh token is never sent again: the one refresh's answer is saved, then used.
  expect(await access.accessToken()).toBe('synthetic-access-2');
  expect(saved).toEqual(['synthetic-refresh-2']);
  expect(server.log.token).toHaveLength(2);
});

test('two calls at the end of the hour run one refresh', async () => {
  const {server, now, advance} = setUp();
  const access = createAccessSource({fetch: server.fetch, client: TODOIST_CLIENT, credential: await connect(server, now()), now, save: async () => {}});
  advance(HOUR);
  const tokens = await Promise.all([access.accessToken(), access.accessToken()]);
  expect(tokens).toEqual(['synthetic-access-2', 'synthetic-access-2']);
  expect(server.log.token).toHaveLength(2);
});

test('a used refresh token sent again after 60 s ends the sign-in, which reads as signed out', async () => {
  const {server, now, advance} = setUp();
  const first = await connect(server, now());
  const current = createAccessSource({fetch: server.fetch, client: TODOIST_CLIENT, credential: first, now, save: async () => {}});
  advance(HOUR);
  await current.accessToken();
  advance(2 * 60 * 1000);
  // A copy that kept the old file, as a save that never reached the disk would.
  const stale = createAccessSource({fetch: server.fetch, client: TODOIST_CLIENT, credential: first, now, save: async () => {}});
  const ended = await stale.accessToken().catch(e => e as Error);
  expect(ended).toBeInstanceOf(SignedOutError);
  expect(server.log.revokedAll).toBe(1);
  noSecret((ended as Error).message);
});

test('a sign-in revoked at Todoist gets 401, one refresh, then signed out', async () => {
  const {server, now} = setUp();
  const access = createAccessSource({fetch: server.fetch, client: TODOIST_CLIENT, credential: await connect(server, now()), now, save: async () => {}});
  server.revokeAll();
  const todoist = fakeTodoist();
  const failure = await fetchTodoistAccount({token: access, fetch: server.api(todoist.fetch)}).catch(e => e as Error);
  expect(failure).toBeInstanceOf(SignedOutError);
  expect((failure as Error).message).toBe("Todoist sign-in has ended: connect Todoist again in Account Sync's Settings");
});

test('a 401 before the hour ends refreshes once and sends the request again', async () => {
  const {server, now} = setUp();
  const credential = await connect(server, now());
  const access = createAccessSource({fetch: server.fetch, client: TODOIST_CLIENT, credential, now, save: async () => {}});
  // The access token stops early, as Todoist may end it; the refresh token still works.
  const todoist = fakeTodoist();
  let refused = false;
  const fetch = server.api(async (url: string, init: {method: string; headers: Record<string, string>; body?: string}) => {
    if (!refused && init.headers.Authorization === 'Bearer synthetic-access-1') {
      refused = true;
      return {ok: false, status: 401, json: async (): Promise<unknown> => ({}), text: async (): Promise<string> => ''};
    }
    return todoist.fetch(url, init);
  });
  await createTodoistProvider({token: access, fetch, cache: todoistCache()}).list();
  expect(server.log.token).toHaveLength(2);
});

test('revoke sends Basic client_id: with no secret, and the token stops working', async () => {
  const {server, now} = setUp();
  const credential = await connect(server, now());
  await revokeCredential(server.fetch, TODOIST_CLIENT, credential);
  expect(server.log.revoked[0]).toBe('access_token');
  expect(server.live(credential.accessToken)).toBe(false);
  server.log.offline = true;
  await expect(revokeCredential(server.fetch, TODOIST_CLIENT, credential)).rejects.toBeInstanceOf(UnreachableError);
});

test('the revoke Todoist accepts: Basic with the registered client id whole, one route only, the token then gets 401 (#789)', async () => {
  const {server, now} = setUp();
  const credential = await connect(server, now());
  // A client made by Dynamic Client Registration: a `tdd_` id with no colon, so Basic carries it.
  expect(TODOIST_CLIENT.clientId).toMatch(/^tdd_[0-9a-f]+$/);
  await revokeCredential(server.fetch, TODOIST_CLIENT, credential);
  expect(server.log.revokeAuth).toEqual([TODOIST_CLIENT.clientId, TODOIST_CLIENT.clientId]);
  // No `DELETE /api/v1/access_tokens` route is tried any more: the 403-then-400 path is gone.
  expect(server.log.revoked).toEqual(['access_token', 'refresh_token']);
  const todoist = fakeTodoist();
  const res = await server.api(todoist.fetch)(`${services.todoistApi}/user`, {method: 'GET', headers: {Authorization: `Bearer ${credential.accessToken}`}});
  expect(res.status).toBe(401);
});

test('a client id with a colon is refused before anything is sent, as Basic cannot carry it (#789)', async () => {
  const {server, now} = setUp();
  const credential = await connect(server, now());
  const fetch = jest.fn(server.fetch);
  const url = {...TODOIST_CLIENT, clientId: 'https://example.invalid/oauth/other.json'};
  await expect(revokeCredential(fetch, url, credential)).rejects.toThrow('Todoist revoke needs a client id with no colon');
  expect(fetch).not.toHaveBeenCalled();
});

test('a revoke Todoist refuses with 403 throws with the status and no token', async () => {
  const {server, now} = setUp();
  const credential = await connect(server, now());
  const other = {...TODOIST_CLIENT, clientId: 'tdd_0000000000000000'};
  const failure = await revokeCredential(server.fetch, other, credential).catch((e: Error & {status?: number}) => e);
  expect(failure).toBeInstanceOf(Error);
  expect((failure as {status?: number}).status).toBe(403);
  expect((failure as Error).message).toBe('Todoist revoke failed with HTTP 403');
  noSecret((failure as Error).message);
  expect(server.live(credential.accessToken)).toBe(true);
});

test('the stored text reads back as OAuth; a personal token stays a token; another client is refused', async () => {
  const {server, now} = setUp();
  const credential = await connect(server, now());
  const text = credentialText(credential);
  expect(text).not.toContain('\n');
  expect(parseTodoistSignIn(text)).toEqual({kind: 'oauth', credential});
  expect(parseTodoistSignIn('0123456789abcdef')).toEqual({kind: 'token', token: '0123456789abcdef'});
  // A sign-in of the earlier URL client (before #789) has ended: one clear line to connect again.
  const old = credentialText({...credential, clientId: 'https://inktools.martonpaulo.com/oauth/todoist.json'});
  expect(() => parseTodoistSignIn(old)).toThrow(SignedOutError);
  expect(() => parseTodoistSignIn(old)).toThrow("Todoist sign-in has ended: connect Todoist again in Account Sync's Settings");
  expect(() => parseTodoistSignIn('{"version":1,"data":{}}')).toThrow('has no clientId');
  expect(() => parseTodoistSignIn('{broken')).toThrow('not JSON');
  expect(todoistAccess({kind: 'token', token: 't'}, {fetch: server.fetch, save: async () => {}, now})).toBe('t');
});

test('the cache stays with the account across a refresh', async () => {
  const {server, now, advance} = setUp();
  const todoist = fakeTodoist({items: [{id: '1', content: 'Water the plants'}]});
  const access = createAccessSource({fetch: server.fetch, client: TODOIST_CLIENT, credential: await connect(server, now()), now, save: async () => {}});
  const cache = todoistCache();
  const provider = createTodoistProvider({token: access, fetch: server.api(todoist.fetch), cache});
  await provider.list();
  const account = cache.account;
  advance(HOUR);
  await provider.list();
  expect(cache.account).toBe(account);
});
