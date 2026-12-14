/**
 * One sign-in handover (#714, #770): Device Link opens its one-time page on the Wi-Fi. For a service
 * with an OAuth sign-in, the phone scans the service's authorize URL, approves there, and the static
 * page `inktools.martonpaulo.com/callback/<service>/` forwards the redirect to the listener's
 * `/callback/<service>` (Workbench's url-standard.md, workbench#2547), which takes it for this page's secret only; Device Link
 * checks `state`, exchanges the code with its PKCE verifier and writes the sign-in once as Account
 * Sync's sign-in drop file (`signInDrop.ts`). The #714 route stays beside it: the same page takes
 * one pasted token. The page closes on the first token or redirect, on the view's close or Back (the
 * caller's `stop`), and after its five-minute window. No token, code or verifier is logged or shown.
 */
import {NativeEventEmitter, NativeModules} from 'react-native';
import type {Result} from '@ink-tools/sn-adapter/official';
import type {HttpFetch} from '@ink-tools/sync-core';
import {
  authorizeUrl,
  credentialText,
  exchangeCode,
  PublicClient,
  ScopeMissingError,
  UnreachableError,
} from '@ink-tools/sync-core/oauth';
import type {SecretProvider} from '@ink-tools/sync-core/secrets';
import {googleClient} from '@ink-tools/sync-core/googleSignIn';
import {TODOIST_CLIENT} from '@ink-tools/sync-core/todoistSignIn';
import {copy} from '../copy';
import {GOOGLE_WEB_CLIENT} from './googleWebClient';
import {MODULE_NAME, Relay} from '../native';
import {signInDrop} from './signInDrop';
import {resultPage, resultStatus, SignInResult} from './signInResult';

/**
 * What the view shows. `open` has the page's address, for the token route's QR code, and, for a
 * service with an OAuth sign-in, `signInUrl`, the authorize URL the sign-in route's QR code holds.
 */
export type HandoverState =
  | {kind: 'starting'}
  | {kind: 'open'; url: string; signInUrl?: string}
  | {kind: 'finishing'}
  | {kind: 'noWifi'}
  | {kind: 'sent'}
  | {kind: 'ended'}
  | {kind: 'refused'}
  | {kind: 'failed'}
  | {kind: 'writeFailed'}
  | {kind: 'cancelled'}
  | {kind: 'readOnly'}
  | {kind: 'offline'}
  | {kind: 'signInFailed'}
  | {kind: 'staleLink'};

/** The fields of an OAuth redirect the page took; each is empty when absent. */
export type Callback = {code: string; state: string; error: string};

/** What the page's start answers: its address and a new PKCE pair from the platform's random source. */
export type Started = {url: string; verifier: string; challenge: string};

/** The calls one handover needs; `relayPorts` binds them to the tablet, tests pass fakes. */
export type HandoverPorts = {
  /** Opens the page: the token form, its done page, and the old-link and late result pages (#770). */
  start: (page: string, done: string, old: string, late: string) => Promise<Result<Started>>;
  /** Answers the taken redirect with its result page and status; the phone waits for it. */
  answer: (status: number, page: string) => Promise<Result<boolean>>;
  stop: () => Promise<Result<boolean>>;
  writeText: (path: string, text: string) => Promise<Result<null>>;
  /** Listens for the one token; returns the unsubscribe. */
  onToken: (listener: (token: string) => void) => () => void;
  /** Listens for the one OAuth redirect; returns the unsubscribe. */
  onCallback: (listener: (callback: Callback) => void) => () => void;
  /** Listens for the window's end; returns the unsubscribe. */
  onEnded: (listener: () => void) => () => void;
  /** The service's token endpoint, over HTTPS (#770). */
  fetch: HttpFetch;
  now: () => number;
  log: (line: string) => void;
};

/** The tablet's handover: Relay's calls, its module's events and the platform's fetch. */
export function relayPorts(native: Relay, modules: Record<string, unknown> = NativeModules): HandoverPorts {
  const module = modules[MODULE_NAME];
  const emitter = module ? new NativeEventEmitter(module as never) : null;
  const listen = (event: string, listener: (body: Partial<Callback> & {token?: string}) => void) => {
    const subscription = emitter?.addListener(event, listener);
    return () => subscription?.remove();
  };
  return {
    start: (page, done, old, late) => native.startHandover(page, done, old, late),
    answer: (status, page) => native.answerHandover(status, page),
    stop: () => native.stopHandover(),
    writeText: (path, text) => native.writeText(path, text),
    onToken: listener => listen('handoverToken', body => listener(body.token ?? '')),
    onCallback: listener =>
      listen('handoverCallback', body => listener({code: body.code ?? '', state: body.state ?? '', error: body.error ?? ''})),
    onEnded: listener => listen('handoverEnded', () => listener()),
    fetch: (url, init) => fetch(url, init),
    now: () => Date.now(),
    log: line => console.log(`Relay: handover: ${line}`),
  };
}

/** The services Settings › Connect an Account offers (#770, #788). */
export type SignInProvider = Extract<SecretProvider, 'todoist' | 'google'>;

/**
 * The services a person can connect from the phone by OAuth; each client is its adapter's (#770).
 * Google's needs the «Web application» client a release build writes into `googleWebClient.ts`
 * (#788); a build without it does not offer Google.
 */
const SIGN_IN: Partial<Record<SecretProvider, PublicClient>> = {
  todoist: TODOIST_CLIENT,
  ...(GOOGLE_WEB_CLIENT ? {google: googleClient(GOOGLE_WEB_CLIENT)} : {}),
};

/** Whether this build can sign `provider` in from the phone. */
export const canSignIn = (provider: SignInProvider): boolean => SIGN_IN[provider] !== undefined;

/** Whether a provider also takes a token pasted on the page (#714): Todoist's API token; Google has none. */
export const tokenRoute = (provider: SignInProvider): boolean => provider === 'todoist';

/** The service a provider's page names. */
const NAMES: Record<SignInProvider, string> = {todoist: 'Todoist', google: 'Google'};
export const serviceName = (provider: SecretProvider): string =>
  SIGN_IN[provider]?.service ?? NAMES[provider as SignInProvider] ?? provider;

/** `http://<IPv4>:<port>/<path>`, the one-time page's address `Handover.url` writes. */
const PAGE_URL = /^http:\/\/(\d{1,3}(?:\.\d{1,3}){3}):(\d{1,5})\/([0-9a-f]{32})$/;

/**
 * The `state` of a sign-in: the listener's address and the one-time page's secret path as
 * `<IPv4>.<port>.<path>`, which `site/callback/forward.js` reads back to forward the redirect to
 * `/callback/<service>` there. The path's 128 random bits make it unguessable, so it is also the
 * check that the redirect answers this sign-in (RFC 6749 section 10.12). Null when the address is not
 * of that form.
 */
export function callbackState(url: string): string | null {
  const parts = PAGE_URL.exec(url);
  return parts ? `${parts[1]}.${parts[2]}.${parts[3]}` : null;
}

/** The handover's end state for a failed code exchange; the log line names only the error's kind. */
function exchangeFailure(error: unknown, log: (line: string) => void): HandoverState {
  if (error instanceof ScopeMissingError) {
    log('sign-in refused: the grant lacks write access, so it was revoked');
    return {kind: 'readOnly'};
  }
  if (error instanceof UnreachableError) {
    log(`sign-in failed: ${error.message}`);
    return {kind: 'offline'};
  }
  log(`sign-in failed: ${(error as Error).message}`);
  return {kind: 'signInFailed'};
}

/** The result page the phone gets for each end of a redirect (#770). */
const RESULT_OF: Partial<Record<HandoverState['kind'], SignInResult>> = {
  sent: 'signedIn',
  cancelled: 'canceled',
  readOnly: 'permissionMissing',
  offline: 'didNotFinish',
  signInFailed: 'didNotFinish',
  staleLink: 'linkOld',
  writeFailed: 'didNotFinish',
  refused: 'didNotFinish',
};

/**
 * Starts one handover for `provider` and reports each state to `show`; the answer stops it, once,
 * whatever state it is in. A state after the stop is never shown.
 */
export function startHandover(
  ports: HandoverPorts,
  provider: SecretProvider,
  show: (state: HandoverState) => void,
): () => void {
  let live = true;
  let closed = false;
  let started: (Started & {state: string | null}) | null = null;
  const client = SIGN_IN[provider];
  const unsubscribe: (() => void)[] = [];
  const stopPage = () =>
    ports.stop().then(stopped => {
      if (!stopped.ok) {
        ports.log(`stop failed: ${stopped.message}`);
      }
    });
  const close = () => {
    if (closed) {
      return;
    }
    closed = true;
    unsubscribe.forEach(each => each());
    stopPage();
  };
  const report = (state: HandoverState) => live && show(state);
  /** Writes the sign-in for Account Sync once; answers the end state, which the caller reports. */
  const write = async (text: string, what: string): Promise<HandoverState> => {
    let drop: {path: string; text: string};
    try {
      drop = signInDrop(provider, text);
    } catch {
      // The message never holds the token.
      ports.log(`${what} refused: empty or not one line`);
      return {kind: 'refused'};
    }
    const written = await ports.writeText(drop.path, drop.text);
    if (written.ok) {
      ports.log(`${what} written for Account Sync`);
      return {kind: 'sent'};
    }
    ports.log(`${what} not written: ${written.message}`);
    return {kind: 'writeFailed'};
  };
  /** The end of one redirect: its state checked, the code exchanged and the sign-in written. */
  const redirectEnd = async (callback: Callback): Promise<HandoverState> => {
    if (!client || !started?.state || callback.state !== started.state) {
      ports.log('redirect refused: its state is not this sign-in');
      return {kind: 'staleLink'};
    }
    if (callback.error === 'access_denied') {
      ports.log('sign-in cancelled on the phone');
      return {kind: 'cancelled'};
    }
    if (callback.error || !callback.code) {
      // An error code is a short word from RFC 6749 section 4.1.2.1, never a secret.
      ports.log(`sign-in failed: the service answered ${callback.error.replace(/[^a-z_]/g, '') || 'no code'}`);
      return {kind: 'signInFailed'};
    }
    report({kind: 'finishing'});
    let text: string;
    try {
      const credential = await exchangeCode(
        ports.fetch,
        client,
        {code: callback.code, verifier: started.verifier, account: started.challenge},
        ports.now(),
      );
      text = credentialText(credential);
    } catch (error) {
      return exchangeFailure(error, ports.log);
    }
    return write(text, 'sign-in');
  };
  unsubscribe.push(
    ports.onToken(async token => {
      if (closed) {
        return;
      }
      close();
      report(await write(token, 'token'));
    }),
    ports.onCallback(async callback => {
      if (closed) {
        return;
      }
      // Listen no more, but keep the page open: the phone waits for its result page.
      closed = true;
      unsubscribe.forEach(each => each());
      const end = await redirectEnd(callback);
      report(end);
      const result = RESULT_OF[end.kind] ?? 'didNotFinish';
      const answered = await ports.answer(resultStatus(result) ?? 0, resultPage(result, serviceName(provider)));
      if (!answered.ok) {
        ports.log(`result page not sent: ${answered.message}`);
      }
      stopPage();
    }),
    ports.onEnded(() => {
      if (!closed) {
        close();
        report({kind: 'ended'});
      }
    }),
  );
  report({kind: 'starting'});
  const service = serviceName(provider);
  ports.start(copy.handoverPage(service), copy.handoverDone, resultPage('linkOld', service), resultPage('didNotFinish', service)).then(answer => {
    if (answer.ok) {
      const state = callbackState(answer.value.url);
      started = {...answer.value, state};
      if (closed) {
        report({kind: 'ended'});
        return;
      }
      const signInUrl = client && state ? authorizeUrl(client, {state, challenge: answer.value.challenge}) : undefined;
      report(signInUrl ? {kind: 'open', url: answer.value.url, signInUrl} : {kind: 'open', url: answer.value.url});
      return;
    }
    closed = true;
    unsubscribe.forEach(each => each());
    if (answer.moduleCode === 'NO_WIFI') {
      report({kind: 'noWifi'});
    } else {
      ports.log(`start failed: ${answer.message}`);
      report({kind: 'failed'});
    }
  });
  return () => {
    live = false;
    close();
  };
}
