/**
 * The sign-in secrets Bridge's providers need (#90, owner decision D16 A): one file per provider in
 * Bridge's private plugin folder. A person types them in Account Sync's Settings on the tablet
 * (#487); the developer route, `inkctl secret set <provider>` on the Mac, writes the same files.
 * Bridge deletes a file to sign out.
 */

import {refusalOf} from './tasks';
import {parseTodoistSignIn} from './todoistSignIn';

/**
 * Providers that need a secret. ICS needs none: its URL is a setting. `google-client` is Google's
 * «Desktop app» OAuth client, which the token refresh sends with the refresh token (#200).
 */
export type SecretProvider = 'todoist' | 'icloud' | 'google' | 'google-client' | 'telegram';

/** The secrets that may also arrive as a drop file from `inkctl secret set` or the phone (#116, #714). */
export const SECRET_PROVIDERS: SecretProvider[] = ['todoist', 'icloud', 'google', 'google-client'];

/**
 * The secrets made only on the tablet, never dropped (#42): `telegram` is the key TDLib encrypts its
 * session database with, written once the login on the tablet is done; connected is that file being there.
 */
export const TABLET_SECRETS: SecretProvider[] = ['telegram'];

/** The seam to the stored secrets; the plugin implements it over its private folder. */
export interface SecretStore {
  /** The secret, or null when the provider is signed out. A failed read throws. */
  read(provider: SecretProvider): Promise<string | null>;
  /** Sign out: delete the provider's secret. */
  remove(provider: SecretProvider): Promise<void>;
  /** Connect: keep the provider's secret, as typed on the tablet (#487). A failed write throws. */
  write(provider: SecretProvider, value: string): Promise<void>;
  /**
   * Replace a kept secret atomically, as a refresh rotates an OAuth sign-in (#770): the new text goes
   * to a temporary file, then a move puts it over the old one, the durable store's write (#765), so
   * a write cut off midway never leaves half a sign-in. A failed write throws.
   */
  replace?(provider: SecretProvider, value: string): Promise<void>;
}

/** The one owner of the file names; `inkctl` writes the same ones. */
export function secretFileName(provider: SecretProvider): string {
  if (!SECRET_PROVIDERS.includes(provider) && !TABLET_SECRETS.includes(provider)) throw new Error(`secrets: unknown provider ${String(provider)}`);
  return `${provider}.secret`;
}

/**
 * The file of `provider`'s secret in `folder`: the private folder the sync reads, or the sign-in drop
 * folder `inkctl secret set` and Device Link's page on the local network write to (#116, #714). The
 * caller names the folder (registry item storage.sign-in-drop-folder for the drop): sync-core never
 * imports the device adapter.
 */
export function secretPath(folder: string, provider: SecretProvider): string {
  return `${folder.replace(/\/+$/, '')}/${secretFileName(provider)}`;
}

/**
 * Read a stored secret. One trailing newline (LF or CRLF) from a pipe is dropped. An empty value or
 * one with a control character throws: a broken file never becomes a secret sent to a service.
 */
export function parseSecret(raw: string): string {
  const value = raw.replace(/\r?\n$/, '');
  if (value === '') throw new Error('secrets: the stored secret is empty');
  if (/[\u0000-\u001f\u007f]/.test(value)) throw new Error('secrets: the stored secret holds a control character');
  return value;
}

/**
 * Read the stored Google OAuth client (#200): the one-line JSON `inkctl secret set google-client`
 * writes, `{"client_id": …, "client_secret": …}`. A broken file throws, so the calendar run fails
 * with the reason instead of sending a broken client to Google.
 */
export function parseGoogleClient(raw: string): {clientId: string; clientSecret: string} {
  let parsed: unknown;
  try {
    parsed = JSON.parse(parseSecret(raw));
  } catch (e) {
    throw new Error(`secrets: the Google client is not JSON${e instanceof SyntaxError ? '' : `: ${(e as Error).message}`}`);
  }
  const field = (name: string) => {
    const value = (parsed as Record<string, unknown> | null)?.[name];
    if (typeof value !== 'string' || value === '') throw new Error(`secrets: the Google client has no ${name}`);
    return value;
  };
  return {clientId: field('client_id'), clientSecret: field('client_secret')};
}

/**
 * Read the stored iCloud sign-in (#30): `<Apple ID>:<app-specific password>`, the Basic credentials
 * form CalDAV sends (RFC 7617, where a user name holds no colon). `inkctl secret set icloud` takes it
 * on standard input from the two login Keychain items `docs/security.md` names. A value with no
 * colon, or an empty half, throws, so the calendar run fails with the reason.
 */
export function parseICloudSignIn(raw: string): {appleId: string; password: string} {
  const value = parseSecret(raw);
  const at = value.indexOf(':');
  if (at < 0) throw new Error('secrets: the iCloud sign-in is not <Apple ID>:<app-specific password>');
  const appleId = value.slice(0, at);
  const password = value.slice(at + 1);
  if (!appleId) throw new Error('secrets: the iCloud sign-in has no Apple ID');
  if (!password) throw new Error('secrets: the iCloud sign-in has no app-specific password');
  return {appleId, password};
}

/**
 * The stored iCloud sign-in from its two parts, typed on the tablet (#487): the form
 * `parseICloudSignIn` reads. An Apple ID holding a colon cannot be stored this way, so it throws.
 */
export function composeICloudSignIn(appleId: string, appCode: string): string {
  if (appleId.includes(':')) throw new Error('secrets: an Apple ID holds no colon');
  const value = `${appleId}:${appCode}`;
  parseICloudSignIn(value);
  return value;
}

/**
 * A provider's sign-in, as Settings words it. Signed in, it carries the account it is signed in to
 * when that is known (#433), and never any part of the secret.
 */
export type SignIn =
  | {state: 'signedOut'}
  /** `pasted`: a personal Todoist token pasted by the developer route, which no Log Out revokes (#714, #933). */
  | {state: 'signedIn'; account?: string; pasted?: true}
  /** The service no longer accepts the stored sign-in: only connecting again helps (#789, #933). */
  | {state: 'ended'}
  /** The file is there but did not read: never shown as signed out. */
  | {state: 'unreadable'; reason: string};

/**
 * The sign-in state of one provider (#433). `account` is the name a pass read from the service and
 * kept in Settings (`BridgeSettings.accounts`). iCloud needs none: its Apple ID is the first half of
 * the stored sign-in itself, and only that half is ever taken from it.
 */
export async function signInState(store: SecretStore, provider: SecretProvider, account?: string): Promise<SignIn> {
  try {
    const value = await store.read(provider);
    if (value === null) return {state: 'signedOut'};
    // A Todoist sign-in of the earlier client has ended before any call (#789); a pasted token is said (#933).
    const pasted = provider === 'todoist' && parseTodoistSignIn(value).kind === 'token';
    const known = provider === 'icloud' ? icloudAccount(value) : account;
    return {state: 'signedIn', ...(known ? {account: known} : {}), ...(pasted ? {pasted: true} : {})};
  } catch (e) {
    if (refusalOf(e) === 'signedOut') return {state: 'ended'};
    return {state: 'unreadable', reason: (e as Error).message};
  }
}

/** The Apple ID of a stored iCloud sign-in, or undefined when it does not parse. */
function icloudAccount(raw: string): string | undefined {
  try {
    return parseICloudSignIn(raw).appleId;
  } catch {
    return undefined;
  }
}
