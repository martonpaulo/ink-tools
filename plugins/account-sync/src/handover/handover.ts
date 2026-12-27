/**
 * One sign-in handover (#714, #770, #791): Account Sync opens its one-time page on the Wi-Fi. For a
 * service with an OAuth sign-in, the phone scans the service's authorize URL, approves there, and the
 * static page `inktools.martonpaulo.com/callback/<service>/` forwards the redirect to the listener's
 * `/callback/<service>` (Workbench's url-standard.md, workbench#2547), which takes it for this page's
 * secret only; Account Sync checks `state`, exchanges the code with its PKCE verifier and saves the
 * sign-in once in its private folder through `save`, and only then answers the phone. The #714 route
 * stays beside it: the same page takes one pasted token. The page closes on the first token or
 * redirect, on the view's close or Back (the caller's `stop`), and after its five-minute window. No
 * token, code or verifier is logged or shown.
 */
import {NativeEventEmitter, NativeModules} from 'react-native';
import type {HttpFetch} from '@ink-tools/sync-core';
import {
  authorizeUrl,
  credentialText,
  exchangeCode,
  PublicClient,
  ScopeMissingError,
  UnreachableError,
} from '@ink-tools/sync-core/oauth';
import {parseSecret, type SecretProvider} from '@ink-tools/sync-core/secrets';
import {googleClient} from '@ink-tools/sync-core/googleSignIn';
import {TODOIST_CLIENT} from '@ink-tools/sync-core/todoistSignIn';
import {fail, MODULE_CODE, ok, type Result} from '@ink-tools/sn-adapter/official';
import {copy, format} from '../copy';
import nativeModules from '../../native-modules.json';
import {GOOGLE_WEB_CLIENT} from './googleWebClient';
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

/** The calls one handover needs; `tabletPorts` binds all but `save` to the tablet, tests pass fakes. */
export type HandoverPorts = {
  /** Opens the page: the token form, its done page, and the old-link and late result pages (#770). */
  start: (page: string, done: string, old: string, late: string) => Promise<Result<Started>>;
  /** Answers the taken redirect with its result page and status; the phone waits for it. */
  answer: (status: number, page: string) => Promise<Result<boolean>>;
  stop: () => Promise<Result<boolean>>;
  /** Saves the sign-in where the sync reads it; throws with the reason when it was not saved (#791). */
  save: (signIn: string) => Promise<void>;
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

/** The calls of the tablet's page; the view adds `save`, the sign-in's place (#791). */
export type TabletPorts = Omit<HandoverPorts, 'save'>;

/** `BridgeHandover`'s name, as `BridgeFilesPackage.java` registers it (`native-modules.json`). */
export const HANDOVER_MODULE = nativeModules.handover;

/**
 * The tablet's page: `BridgeHandover`'s calls, each a Result whose failure keeps the module's code
 * (`NO_WIFI`, `TIMEOUT`, `IO`), its events and the platform's fetch. Without the module, as in an older
 * host, every call fails and the view says the page could not open.
 */
export function tabletPorts(modules: Record<string, unknown> = NativeModules): TabletPorts {
  const module = modules[HANDOVER_MODULE] as Record<string, (...args: unknown[]) => Promise<unknown>> | undefined;
  const emitter = module ? new NativeEventEmitter(module as never) : null;
  const listen = (event: string, listener: (body: Partial<Callback> & {token?: string}) => void) => {
    const subscription = emitter?.addListener(event, listener);
    return () => subscription?.remove();
  };
  const call =
    <T>(name: string) =>
    async (...args: unknown[]): Promise<Result<T>> => {
      if (!module) {
        return fail(MODULE_CODE, `${HANDOVER_MODULE} is not available`, 'IO');
      }
      try {
        return ok((await module[name](...args)) as T);
      } catch (error) {
        const code = (error as {code?: string}).code ?? 'IO';
        return fail(MODULE_CODE, (error as {message?: string}).message || code, code);
      }
    };
  return {
    start: call<Started>('startHandover'),
    answer: call<boolean>('answerHandover'),
    stop: call<boolean>('stopHandover'),
    onToken: listener => listen('handoverToken', body => listener(body.token ?? '')),
    onCallback: listener =>
      listen('handoverCallback', body => listener({code: body.code ?? '', state: body.state ?? '', error: body.error ?? ''})),
    onEnded: listener => listen('handoverEnded', () => listener()),
    fetch: (url, init) => fetch(url, init),
    now: () => Date.now(),
    log: line => console.log(`[Bridge] handover: ${line}`),
  };
}

/** The services a person connects from the phone (#770, #788). */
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
  /**
   * Saves the sign-in once, trimmed of the spaces and line breaks a paste brings; answers the end
   * state, which the caller reports. An empty one, or one with a control character inside, is refused
   * and nothing is saved; a save that failed is `writeFailed` (#791).
   */
  const write = async (text: string, what: string): Promise<HandoverState> => {
    let secret: string;
    try {
      secret = parseSecret(text.trim());
    } catch {
      // The message never holds the token.
      ports.log(`${what} refused: empty or not one line`);
      return {kind: 'refused'};
    }
    try {
      await ports.save(secret);
    } catch (error) {
      ports.log(`${what} not saved: ${(error as Error).message}`);
      return {kind: 'writeFailed'};
    }
    ports.log(`${what} saved`);
    return {kind: 'sent'};
  };
  /** The end of one redirect: its state checked, the code exchanged and the sign-in saved. */
  const redirectEnd = async (callback: Callback): Promise<HandoverState> => {
    if (!client || !started?.state || callback.state !== started.state) {
      ports.log('redirect refused: its state is not this sign-in');
      return {kind: 'staleLink'};
    }
    if (callback.error === 'access_denied') {
      ports.log('sign-in canceled on the phone');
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
  ports.start(format('handover.page', {service}), copy['handover.done'], resultPage('linkOld', service), resultPage('didNotFinish', service)).then(answer => {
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
