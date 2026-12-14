/**
 * Todoist's sign-in as a public OAuth client (#770): PKCE, no client secret, through a QR code and
 * the static page `https://inktools.martonpaulo.com/callback/todoist/`. The client was made by
 * Dynamic Client Registration (RFC 7591, #789): its `tdd_` id has no colon, so Todoist's Basic revoke
 * takes it. Every address and scope comes from `services.json`; the flow itself is the `oauth` seam. Todoist's rules, measured in
 * `docs/research/2026-12-todoist-oauth.md`: tokens live 3600 s, each refresh rotates the refresh
 * token, a used one sent again after 60 s revokes every token of the person for the app, and the
 * consent page can grant «Read-only» (`data:read`), which Account Sync cannot sync with.
 */
import {
  AccessSource,
  createAccessSource,
  OAuthCredential,
  parseCredentialText,
  PublicClient,
  revokeCredential,
  SignedOutError,
} from './oauth';
import {HttpFetch} from './http';
import services from './services.json';

const signIn = services.todoistSignIn;

export const TODOIST_CLIENT: PublicClient = {
  service: 'Todoist',
  clientId: signIn.clientId,
  authorizeUrl: signIn.authorize,
  tokenUrl: signIn.token,
  revokeUrl: signIn.revoke,
  redirectUri: signIn.redirectUri,
  scopes: signIn.scopes,
  required: signIn.required,
  // The authorize step documents a comma-separated list; the token answer uses spaces.
  scopeSeparator: ',',
};

/** A stored Todoist sign-in: the personal API token (#714, `inkctl secret set todoist`) or OAuth. */
export type TodoistSignIn = {kind: 'token'; token: string} | {kind: 'oauth'; credential: OAuthCredential};

/**
 * Reads the stored text: a credential document for OAuth, else the personal token as it is. A
 * credential of another client is refused, so a sign-in never goes to the wrong token endpoint: a
 * sign-in of the earlier URL client (`site/oauth/todoist.json`, before #789) has ended, and the person
 * connects again.
 */
export function parseTodoistSignIn(text: string): TodoistSignIn {
  const credential = parseCredentialText(text);
  if (!credential) return {kind: 'token', token: text};
  if (credential.clientId !== TODOIST_CLIENT.clientId) throw new SignedOutError(TODOIST_CLIENT.service);
  return {kind: 'oauth', credential};
}

/** What the Todoist calls send: the personal token, or the OAuth sign-in's access source. */
export function todoistAccess(
  signedIn: TodoistSignIn,
  options: {fetch: HttpFetch; save: (credential: OAuthCredential) => Promise<void>; now: () => number},
): string | AccessSource {
  if (signedIn.kind === 'token') return signedIn.token;
  return createAccessSource({...options, client: TODOIST_CLIENT, credential: signedIn.credential});
}

/**
 * Ends a stored Todoist sign-in at Todoist before Log Out deletes it (#770): an OAuth sign-in is
 * revoked, and true says so; a personal token has no revoke call, so it answers false and keeps
 * working until the person resets it. A revoke that fails throws with the reason.
 */
export async function revokeTodoistSignIn(fetch: HttpFetch, stored: string): Promise<boolean> {
  const signedIn = parseTodoistSignIn(stored);
  if (signedIn.kind === 'token') return false;
  await revokeCredential(fetch, TODOIST_CLIENT, signedIn.credential);
  return true;
}
