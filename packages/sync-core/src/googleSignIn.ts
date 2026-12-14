/**
 * Google Calendar's sign-in on the tablet (#788, D196 A): the `oauth` seam with PKCE and the
 * «Web application» client, through a QR code and the static page
 * `https://inktools.martonpaulo.com/callback/google/`, as Todoist's (`todoistSignIn.ts`). Google
 * requires the client's secret at its token endpoint even with PKCE; the secret ships in Device
 * Link's release build (`docs/security.md`) and is kept with the stored sign-in, so Account Sync
 * refreshes it with no copy of its own. `access_type=offline` and `prompt=consent` make Google answer
 * a refresh token at each sign-in. Every address and scope comes from `services.json`.
 *
 * The developer route stays: a stored `google` text that is not a credential document is a raw
 * refresh token of the «Desktop app» client (`inkctl secret set google`), refreshed with the
 * `google-client` secret by `google.ts`.
 */
import {AccessSource, createAccessSource, OAuthCredential, parseCredentialText, PublicClient, revokeCredential} from './oauth';
import {HttpFetch} from './http';
import services from './services.json';

const signIn = services.googleSignIn;

/** The «Web application» client's two values (`GOOGLE_WEB_CLIENT` at build time). */
export interface GoogleWebClient {
  clientId: string;
  clientSecret: string;
}

/** Google's sign-in client for one «Web application» client. */
export function googleClient(web: GoogleWebClient): PublicClient {
  return {
    service: 'Google Calendar',
    clientId: web.clientId,
    clientSecret: web.clientSecret,
    authorizeUrl: signIn.authorize,
    tokenUrl: signIn.token,
    revokeUrl: signIn.revoke,
    redirectUri: signIn.redirectUri,
    scopes: signIn.scopes,
    required: signIn.required,
    scopeSeparator: ' ',
    authorizeParams: signIn.authorizeParams,
  };
}

/** A stored Google sign-in: the developer route's raw refresh token, or the tablet's OAuth sign-in. */
export type GoogleSignIn = {kind: 'token'; refreshToken: string} | {kind: 'oauth'; credential: OAuthCredential};

/**
 * Reads the stored `google` text: a credential document is the tablet's sign-in, which must carry
 * its client's secret, else the text is the developer route's refresh token as it is.
 */
export function parseGoogleSignIn(text: string): GoogleSignIn {
  const credential = parseCredentialText(text);
  if (!credential) return {kind: 'token', refreshToken: text};
  if (!credential.clientSecret) throw new Error('the stored Google sign-in has no client secret');
  return {kind: 'oauth', credential};
}

/** The client a stored OAuth sign-in was made with. */
const clientOf = (credential: OAuthCredential): PublicClient =>
  googleClient({clientId: credential.clientId, clientSecret: credential.clientSecret ?? ''});

/** The access source of the tablet's sign-in; each refresh is saved before use, as Todoist's. */
export function googleAccess(
  credential: OAuthCredential,
  options: {fetch: HttpFetch; save: (credential: OAuthCredential) => Promise<void>; now: () => number},
): AccessSource {
  return createAccessSource({...options, client: clientOf(credential), credential});
}

/**
 * Ends a stored Google sign-in at Google before Log Out deletes it: the tablet's sign-in is revoked,
 * and true says so; the developer route's token answers false, as its client is the Mac's. A revoke
 * that fails throws with the reason.
 */
export async function revokeGoogleSignIn(fetch: HttpFetch, stored: string): Promise<boolean> {
  const signedIn = parseGoogleSignIn(stored);
  if (signedIn.kind === 'token') return false;
  await revokeCredential(fetch, clientOf(signedIn.credential), signedIn.credential);
  return true;
}
