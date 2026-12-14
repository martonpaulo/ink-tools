/**
 * The sign-in seam of a service that is an OAuth public client (#770): authorization code with PKCE
 * (S256, RFC 7636) and no client secret, rotating refresh tokens and revoke (RFC 7009). A client
 * may carry a secret that ships in the build (Google's «Web application» client, D196 A, #788): it
 * is then sent in the token form (client_secret_post). Each service
 * describes itself in a `PublicClient`, built in its own adapter from `services.json`; nothing here
 * names a service. `fetch` is injected, so tests need no network. A token, a code or a verifier is
 * never put in an error message or a log line: only HTTP statuses and OAuth error codes are.
 */
import {basicCredentials, HttpFetch, requireHttps} from './http';

/** One service's public client. */
export interface PublicClient {
  /** The service as Settings names it, for messages. */
  service: string;
  clientId: string;
  authorizeUrl: string;
  tokenUrl: string;
  revokeUrl: string;
  /**
   * A second revoke route that names the client in the query, not in HTTP Basic: Todoist's
   * `DELETE /api/v1/access_tokens`. Tried when the Basic revoke is refused, as a URL client id does
   * not survive Basic there (#770).
   */
  revokeByQueryUrl?: string;
  redirectUri: string;
  /** The scopes asked for. */
  scopes: readonly string[];
  /** The scopes a grant must hold to be kept; a grant with fewer is refused and revoked. */
  required: readonly string[];
  /** How the authorize URL joins the scopes: Todoist documents commas (RFC 6749 says spaces). */
  scopeSeparator: string;
  /** The client's secret, when its service requires one at the token endpoint (#788). */
  clientSecret?: string;
  /** More authorize parameters the service needs, such as Google's offline access (#788). */
  authorizeParams?: Readonly<Record<string, string>>;
}

/** A sign-in kept on the tablet. Every field but `account` is from the service's last answer. */
export interface OAuthCredential {
  clientId: string;
  accessToken: string;
  refreshToken: string;
  /** Epoch ms when the access token stops working. */
  expiresAt: number;
  /** The scopes granted, as the token answer listed them. */
  scope: string[];
  /**
   * Which grant this is, set at the code exchange and kept across refreshes, so a cache made with
   * one access token still belongs to the same account after a refresh (#765). Not a secret.
   */
  account: string;
  /**
   * The secret of the client that made the sign-in, kept with it so the plugin that refreshes it
   * needs no copy of its own (#788). Absent for a public client.
   */
  clientSecret?: string;
}

/** The service refused the refresh token: it was revoked, reused or has expired. Connect again. */
export class SignedOutError extends Error {
  constructor(service: string) {
    super(`${service} sign-in has ended: connect ${service} again in Account Sync's Settings`);
    this.name = 'SignedOutError';
  }
}

/** The grant lacks a required scope, such as Todoist's «Read-only» choice. */
export class ScopeMissingError extends Error {
  constructor(service: string, readonly missing: string[]) {
    super(`${service} gave only part of the access asked for: missing ${missing.join(', ')}`);
    this.name = 'ScopeMissingError';
  }
}

/** The service could not be reached: no network, DNS or TLS failure. Nothing was changed. */
export class UnreachableError extends Error {
  constructor(service: string, cause: unknown) {
    super(`${service} could not be reached: ${cause instanceof Error ? cause.name : 'network error'}`);
    this.name = 'UnreachableError';
  }
}

const FORM = {'Content-Type': 'application/x-www-form-urlencoded'};
const form = (o: Record<string, string>) => new URLSearchParams(o).toString();
const MS_PER_SECOND = 1000;

/** The authorize URL a phone opens: S256 challenge, the scopes, and `state` returned unchanged. */
export function authorizeUrl(client: PublicClient, request: {state: string; challenge: string}): string {
  const query = form({
    client_id: client.clientId,
    response_type: 'code',
    scope: client.scopes.join(client.scopeSeparator),
    state: request.state,
    redirect_uri: client.redirectUri,
    code_challenge: request.challenge,
    code_challenge_method: 'S256',
    ...client.authorizeParams,
  });
  return `${requireHttps(client.authorizeUrl, `${client.service} authorize URL`)}?${query}`;
}

/** The token endpoint's answer (RFC 6749 section 5.1 and 5.2). */
interface TokenAnswer {
  access_token?: unknown;
  refresh_token?: unknown;
  expires_in?: unknown;
  scope?: unknown;
  error?: unknown;
}

/** The scopes of a token answer: space-separated (RFC 6749 section 3.3), commas tolerated. */
export function grantedScopes(scope: unknown): string[] {
  return typeof scope === 'string' ? scope.split(/[\s,]+/).filter(Boolean) : [];
}

/** Throws ScopeMissingError when the granted scopes lack a required one. */
export function requireScopes(client: PublicClient, granted: readonly string[]): void {
  const missing = client.required.filter(scope => !granted.includes(scope));
  if (missing.length) throw new ScopeMissingError(client.service, missing);
}

/** The token form's secret field: none for a public client. */
const secretField = (client: PublicClient): Record<string, string> => (client.clientSecret ? {client_secret: client.clientSecret} : {});

async function postToken(fetch: HttpFetch, client: PublicClient, body: Record<string, string>, what: string): Promise<TokenAnswer> {
  let res;
  try {
    const sent = form({...body, ...secretField(client)});
    res = await fetch(requireHttps(client.tokenUrl, `${client.service} token URL`), {method: 'POST', headers: FORM, body: sent});
  } catch (e) {
    throw new UnreachableError(client.service, e);
  }
  let answer: TokenAnswer = {};
  try {
    answer = ((await res.json()) ?? {}) as TokenAnswer;
  } catch {
    // A body that is not JSON keeps only the status below.
  }
  // RFC 6749 section 5.2: a revoked, expired or reused refresh token, or a used code, is invalid_grant.
  if (answer.error === 'invalid_grant' && body.grant_type === 'refresh_token') throw new SignedOutError(client.service);
  if (!res.ok || typeof answer.access_token !== 'string' || !answer.access_token) {
    const code = typeof answer.error === 'string' ? `: ${answer.error}` : '';
    throw Object.assign(new Error(`${client.service} ${what} failed with HTTP ${res.status}${code}`), {status: res.status});
  }
  return answer;
}

/** The credential of a token answer; a refresh keeps the old refresh token when none comes back. */
function credentialOf(client: PublicClient, answer: TokenAnswer, now: number, before?: OAuthCredential): OAuthCredential {
  const refresh = typeof answer.refresh_token === 'string' && answer.refresh_token ? answer.refresh_token : before?.refreshToken;
  if (!refresh) throw new Error(`${client.service} answered with no refresh token`);
  const seconds = typeof answer.expires_in === 'number' && answer.expires_in > 0 ? answer.expires_in : 0;
  const scope = answer.scope === undefined && before ? before.scope : grantedScopes(answer.scope);
  return {
    clientId: client.clientId,
    accessToken: answer.access_token as string,
    refreshToken: refresh,
    expiresAt: now + seconds * MS_PER_SECOND,
    scope,
    account: before?.account ?? '',
    ...(client.clientSecret ? {clientSecret: client.clientSecret} : {}),
  };
}

/**
 * Exchanges the code from the redirect, with the verifier and no secret. The grant must hold the
 * required scopes: one without them is revoked here and refused with ScopeMissingError.
 */
export async function exchangeCode(
  fetch: HttpFetch,
  client: PublicClient,
  request: {code: string; verifier: string; account: string},
  now: number,
): Promise<OAuthCredential> {
  const answer = await postToken(
    fetch,
    client,
    {grant_type: 'authorization_code', client_id: client.clientId, code: request.code, redirect_uri: client.redirectUri, code_verifier: request.verifier},
    'sign-in',
  );
  const credential = {...credentialOf(client, answer, now), account: request.account};
  try {
    requireScopes(client, credential.scope);
  } catch (e) {
    await revokeCredential(fetch, client, credential).catch(() => undefined);
    throw e;
  }
  return credential;
}

/** One refresh: a new access token and, as the service rotates them, a new refresh token. */
export async function refreshCredential(fetch: HttpFetch, client: PublicClient, credential: OAuthCredential, now: number): Promise<OAuthCredential> {
  const answer = await postToken(
    fetch,
    client,
    {grant_type: 'refresh_token', client_id: client.clientId, refresh_token: credential.refreshToken},
    'token refresh',
  );
  return credentialOf(client, answer, now, credential);
}

/**
 * The user-id of a client's HTTP Basic credentials: form-urlencoded, as RFC 6749 section 2.3.1
 * requires. A Client ID Metadata Document's id is a URL, and its raw `:` would end the user-id
 * (RFC 7617), so the service would read the client as `https` and refuse the revoke with 403 (#770).
 */
const basicClientId = (clientId: string): string => form({id: clientId}).slice('id='.length);

/** The answers of a revoke whose client the service did not accept, or whose token it does not hold. */
const REFUSED_CLIENT = new Set([401, 403]);
const NO_SECRET = '';

/**
 * The client's second revoke route, a DELETE whose query names the client, an empty secret and the
 * token to end, or
 * null when it has none. The query keeps a URL client id whole, where HTTP Basic's user-id does not:
 * Todoist refused the Basic revoke of a live token with 403 with the client id raw (its `:` ends the
 * user-id) and form-urlencoded alike (Manta, 2026-12-09, #770).
 * shortcut: that Todoist takes this route with an empty secret is not measured yet; the #770 device
 * check proves it, and then the Basic route goes.
 */
async function revokeByQuery(fetch: HttpFetch, client: PublicClient, credential: OAuthCredential): Promise<{ok: boolean; status: number} | null> {
  if (!client.revokeByQueryUrl) return null;
  const url = requireHttps(client.revokeByQueryUrl, `${client.service} revoke URL`);
  // A public client has no secret: the field is sent empty, as the guide names it.
  const fields: [string, string][] = [
    ['client_id', client.clientId],
    ['client_secret', NO_SECRET],
    ['access_token', credential.accessToken],
  ];
  const query = new URLSearchParams(fields).toString();
  try {
    return await fetch(`${url}?${query}`, {method: 'DELETE', headers: {}});
  } catch (e) {
    throw new UnreachableError(client.service, e);
  }
}

/**
 * Revokes the sign-in at the service: the access token, then the refresh token, each with Basic
 * `client_id:` and an empty secret, the form the prototype proved (docs/research/2026-12-todoist-oauth.md),
 * the client id form-urlencoded; a revoke refused there goes by the client's query route. Throws when
 * the access token's revoke fails both ways, so the caller can say so.
 */
export async function revokeCredential(fetch: HttpFetch, client: PublicClient, credential: OAuthCredential): Promise<void> {
  const url = requireHttps(client.revokeUrl, `${client.service} revoke URL`);
  if (client.clientSecret) return revokeGrant(fetch, client, url, credential);
  const headers = {...FORM, Authorization: `Basic ${basicCredentials(basicClientId(client.clientId), '')}`};
  const send = async (token: string, hint: string) => {
    try {
      return await fetch(url, {method: 'POST', headers, body: form({token, token_type_hint: hint})});
    } catch (e) {
      throw new UnreachableError(client.service, e);
    }
  };
  const access = await send(credential.accessToken, 'access_token');
  if (!access.ok) {
    const byQuery = REFUSED_CLIENT.has(access.status) ? await revokeByQuery(fetch, client, credential) : null;
    if (!byQuery?.ok) {
      const then = byQuery ? `, then HTTP ${byQuery.status}` : '';
      throw Object.assign(new Error(`${client.service} revoke failed with HTTP ${access.status}${then}`), {status: access.status});
    }
  }
  // shortcut: the refresh token's own revoke is not proven yet (the prototype revoked the access token);
  // its answer is ignored, as RFC 7009 lets a server end the whole grant with the access token.
  await send(credential.refreshToken, 'refresh_token').catch(() => undefined);
}

/**
 * The revoke of a client with a secret (#788): the refresh token alone, in the form with no client
 * credentials, as Google's revoke takes it; ending a refresh token ends every access token of its
 * grant (RFC 7009 section 2.1), so an expired access token needs no revoke of its own.
 */
async function revokeGrant(fetch: HttpFetch, client: PublicClient, url: string, credential: OAuthCredential): Promise<void> {
  let res;
  try {
    res = await fetch(url, {method: 'POST', headers: FORM, body: form({token: credential.refreshToken})});
  } catch (e) {
    throw new UnreachableError(client.service, e);
  }
  if (!res.ok) throw Object.assign(new Error(`${client.service} revoke failed with HTTP ${res.status}`), {status: res.status});
}

/** The version of the stored credential's document; the durable store's form (#765). */
export const CREDENTIAL_VERSION = 1;

const isText = (v: unknown): v is string => typeof v === 'string' && v !== '';

/** A stored credential's data, checked field by field; a broken one throws with the field's name. */
export function decodeCredential(data: unknown): OAuthCredential {
  const d = (data ?? {}) as Record<string, unknown>;
  for (const field of ['clientId', 'accessToken', 'refreshToken', 'account']) {
    if (!isText(d[field])) throw new Error(`the stored sign-in has no ${field}`);
  }
  if (typeof d.expiresAt !== 'number' || !Number.isFinite(d.expiresAt)) throw new Error('the stored sign-in has no expiresAt');
  if (!Array.isArray(d.scope) || !d.scope.every(isText)) throw new Error('the stored sign-in has no scope');
  if (d.clientSecret !== undefined && !isText(d.clientSecret)) throw new Error('the stored sign-in has an empty clientSecret');
  return {
    clientId: d.clientId as string,
    accessToken: d.accessToken as string,
    refreshToken: d.refreshToken as string,
    expiresAt: d.expiresAt,
    scope: d.scope as string[],
    account: d.account as string,
    ...(d.clientSecret ? {clientSecret: d.clientSecret as string} : {}),
  };
}

/** The one-line text of a stored credential: the durable store's `{version, data}` document. */
export function credentialText(credential: OAuthCredential): string {
  return JSON.stringify({version: CREDENTIAL_VERSION, data: credential});
}

/** The credential of a stored text, or null when the text is not a credential document. */
export function parseCredentialText(text: string): OAuthCredential | null {
  if (!text.startsWith('{')) return null;
  let doc: {version?: unknown; data?: unknown};
  try {
    doc = JSON.parse(text) as typeof doc;
  } catch {
    throw new Error('the stored sign-in is not JSON');
  }
  if (doc?.version !== CREDENTIAL_VERSION) throw new Error(`the stored sign-in is version ${String(doc?.version)}, not ${CREDENTIAL_VERSION}`);
  return decodeCredential(doc.data);
}

/** The access token of a sign-in, read at the moment of each call. */
export interface AccessSource {
  /** A working access token; `renew` refreshes first, after the service refused the current one. */
  accessToken(renew?: boolean): Promise<string>;
  /** Which grant this is, stable across refreshes. */
  account: string;
}

/** Refresh this long before the access token's end, so a call never starts with an expired one. */
export const REFRESH_MARGIN_MS = 5 * 60 * MS_PER_SECOND;

/**
 * The access source over a stored credential. A refresh's answer is saved (`save`, written
 * atomically by the caller) before its access token is used: the service revokes every token of the
 * person when a used refresh token comes back after 60 seconds, so the file must never keep one. A
 * save that fails throws and the new token is not used; the new credential stays in memory, never the
 * used one, and the next call saves it again before using it. Refreshes never run two at a time.
 */
export function createAccessSource(options: {
  fetch: HttpFetch;
  client: PublicClient;
  credential: OAuthCredential;
  save: (credential: OAuthCredential) => Promise<void>;
  now: () => number;
}): AccessSource {
  let current = options.credential;
  let unsaved = false;
  let pending: Promise<OAuthCredential> | null = null;
  const persist = async () => {
    await options.save(current);
    unsaved = false;
    return current;
  };
  const refresh = () => {
    pending ??= (async () => {
      current = await refreshCredential(options.fetch, options.client, current, options.now());
      unsaved = true;
      return persist();
    })().finally(() => {
      pending = null;
    });
    return pending;
  };
  return {
    account: current.account,
    async accessToken(renew = false) {
      if (pending) return (await pending).accessToken;
      if (unsaved) await persist();
      if (renew || current.expiresAt - REFRESH_MARGIN_MS <= options.now()) return (await refresh()).accessToken;
      return current.accessToken;
    },
  };
}
