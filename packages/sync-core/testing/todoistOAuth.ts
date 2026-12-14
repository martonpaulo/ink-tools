/**
 * A fake Todoist sign-in server for the tests (#770), with the rules measured in
 * `docs/research/2026-12-todoist-oauth.md`: a code taken once with its S256 verifier and no secret,
 * access tokens that live 3600 s on the test's clock, a new refresh token on each refresh, a used
 * refresh token sent again after 60 s revoking every token of the grant, and revoke with Basic
 * `client_id:` read as RFC 7617 and RFC 6749 2.3.1 say, answering 403, as Todoist does, to a client
 * or a token it does not know. `api` wraps another fake's fetch and answers 401 to a Bearer token that is not live.
 * Every token is synthetic.
 */
import {fromBase64} from '../../base64/src';
import services from '../src/services.json';
import {NETWORK_FAILURE} from './todoist';

declare function require(name: string): any;
// sync-core has no @types/node; the test runs on Node, whose crypto computes the S256 challenge.
const crypto = require('node:crypto');

const signIn = services.todoistSignIn;
const LIFETIME_S = 3600;
const REUSE_GRACE_MS = 60 * 1000;
const MS = 1000;
const HTTP_OK = 200;
const HTTP_BAD_REQUEST = 400;
const HTTP_UNAUTHORIZED = 401;
const HTTP_FORBIDDEN = 403;
const HTTP_NOT_FOUND = 404;

type Answer = {ok: boolean; status: number; json(): Promise<unknown>; text(): Promise<string>};
type Init = {method: string; headers: Record<string, string>; body?: string};

const answer = (status: number, body: unknown): Answer => ({
  ok: status < HTTP_BAD_REQUEST,
  status,
  json: async () => body,
  text: async () => JSON.stringify(body),
});

/** The S256 challenge of a verifier (RFC 7636 section 4.2). */
export const s256 = (verifier: string): string =>
  crypto.createHash('sha256').update(verifier).digest('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

export function fakeTodoistOAuth(options: {now: () => number; grant?: string}) {
  const codes = new Map<string, string>();
  /** Live access tokens and their end. */
  const access = new Map<string, number>();
  /** Every refresh token: live, or used at a time. */
  const refresh = new Map<string, {usedAt?: number}>();
  const log = {token: [] as Record<string, string>[], revoked: [] as string[], revokeAuth: [] as string[], revokedAll: 0, offline: false};
  let serial = 0;

  const issue = () => {
    serial += 1;
    const accessToken = `synthetic-access-${serial}`;
    const refreshToken = `synthetic-refresh-${serial}`;
    access.set(accessToken, options.now() + LIFETIME_S * MS);
    refresh.set(refreshToken, {});
    return answer(HTTP_OK, {
      access_token: accessToken,
      refresh_token: refreshToken,
      token_type: 'Bearer',
      expires_in: LIFETIME_S,
      scope: options.grant ?? 'data:delete data:read_write',
    });
  };
  const revokeAll = () => {
    access.clear();
    refresh.clear();
    log.revokedAll += 1;
  };

  /** A code the phone got back for a verifier, as the consent page would give it. */
  const consent = (verifier: string) => {
    const code = `synthetic-code-${codes.size + 1}`;
    codes.set(code, s256(verifier));
    return code;
  };

  const fetch = async (url: string, init: Init): Promise<Answer> => {
    if (log.offline) throw new TypeError(NETWORK_FAILURE);
    const body = Object.fromEntries(new URLSearchParams(init.body ?? ''));
    if (url === signIn.token) {
      log.token.push(body);
      if (body.client_id !== signIn.clientId || body.client_secret !== undefined) return answer(HTTP_UNAUTHORIZED, {error: 'invalid_client'});
      if (body.grant_type === 'authorization_code') {
        const challenge = codes.get(body.code);
        codes.delete(body.code);
        if (!challenge || s256(body.code_verifier ?? '') !== challenge || body.redirect_uri !== signIn.redirectUri) {
          return answer(HTTP_BAD_REQUEST, {error: 'invalid_grant'});
        }
        return issue();
      }
      if (body.grant_type === 'refresh_token') {
        const known = refresh.get(body.refresh_token);
        if (!known) return answer(HTTP_BAD_REQUEST, {error: 'invalid_grant'});
        if (known.usedAt !== undefined) {
          if (options.now() - known.usedAt > REUSE_GRACE_MS) {
            revokeAll();
            return answer(HTTP_BAD_REQUEST, {error: 'invalid_grant'});
          }
          return issue();
        }
        known.usedAt = options.now();
        return issue();
      }
      return answer(HTTP_BAD_REQUEST, {error: 'unsupported_grant_type'});
    }
    if (url === signIn.revoke) {
      const basic = (init.headers.Authorization ?? '').match(/^Basic (.+)$/);
      if (!basic) return answer(HTTP_UNAUTHORIZED, {error: 'Unauthorized'});
      // RFC 7617: the user-id ends at the first colon. Todoist does not form-urlencode-decode it
      // (RFC 6749 2.3.1): a live token's revoke got 403 with a URL client id raw and encoded alike
      // (Manta, 2026-12-09, #770), so only a client id with no colon matches here (#789).
      const pair = String.fromCharCode(...fromBase64(basic[1]));
      const clientId = pair.slice(0, pair.indexOf(':'));
      log.revokeAuth.push(clientId);
      // Each revoke tried, by its hint or route, accepted or not.
      log.revoked.push(body.token_type_hint);
      // Todoist answers 403 to a token its client does not hold, measured for #770.
      if (clientId !== signIn.clientId) return answer(HTTP_FORBIDDEN, {error: 'Forbidden'});
      if (!access.delete(body.token) && !refresh.delete(body.token)) return answer(HTTP_FORBIDDEN, {error: 'Forbidden'});
      // Revoking the access token ends the grant, as the prototype's API call after it got 401.
      if (body.token_type_hint === 'access_token') revokeAll();
      return answer(HTTP_OK, {});
    }
    return answer(HTTP_NOT_FOUND, {});
  };

  /** Wraps an API fake: a request whose Bearer token is not live answers 401. */
  const api =
    <R>(inner: (url: string, init: Init) => Promise<R>) =>
    async (url: string, init: Init): Promise<R | Answer> => {
      if (url === signIn.token || url === signIn.revoke) return fetch(url, init);
      if (log.offline) throw new TypeError(NETWORK_FAILURE);
      const token = (init.headers.Authorization ?? '').replace(/^Bearer /, '');
      const end = access.get(token);
      if (end === undefined || end <= options.now()) return answer(HTTP_UNAUTHORIZED, {});
      return inner(url, init);
    };

  return {fetch, api, consent, log, revokeAll, live: (token: string) => (access.get(token) ?? 0) > options.now()};
}

declare const Buffer: {from(text: string): {toString(encoding: string): string}};
