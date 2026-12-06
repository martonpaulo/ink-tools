/**
 * One token handover (#714, owner D173 B): Device Link opens its one-time page on the Wi-Fi, the
 * phone sends one token, and it is written once as Account Sync's sign-in drop file
 * (`signInDrop.ts`). The page closes on the token, on Cancel, on the view's close or Back (the
 * caller's `stop`), and after its five-minute window. The token is never logged or shown.
 */
import {NativeEventEmitter, NativeModules} from 'react-native';
import type {Result} from '@ink-tools/sn-adapter/official';
import type {SecretProvider} from '@ink-tools/sync-core/secrets';
import {copy} from '../copy';
import {MODULE_NAME, Relay} from '../native';
import {signInDrop} from './signInDrop';

/** What the view shows; `url` is the page's address, for the QR code. */
export type HandoverState =
  | {kind: 'starting'}
  | {kind: 'open'; url: string}
  | {kind: 'noWifi'}
  | {kind: 'sent'}
  | {kind: 'ended'}
  | {kind: 'refused'}
  | {kind: 'failed'}
  | {kind: 'writeFailed'};

/** The calls one handover needs; `relayPorts` binds them to the tablet, tests pass fakes. */
export type HandoverPorts = {
  start: (page: string, done: string) => Promise<Result<{url: string}>>;
  stop: () => Promise<Result<boolean>>;
  writeText: (path: string, text: string) => Promise<Result<null>>;
  /** Listens for the one token; returns the unsubscribe. */
  onToken: (listener: (token: string) => void) => () => void;
  /** Listens for the window's end; returns the unsubscribe. */
  onEnded: (listener: () => void) => () => void;
  log: (line: string) => void;
};

/** The tablet's handover: Relay's calls and its module's two events. */
export function relayPorts(native: Relay, modules: Record<string, unknown> = NativeModules): HandoverPorts {
  const module = modules[MODULE_NAME];
  const emitter = module ? new NativeEventEmitter(module as never) : null;
  const listen = (event: string, listener: (body: {token?: string}) => void) => {
    const subscription = emitter?.addListener(event, listener);
    return () => subscription?.remove();
  };
  return {
    start: (page, done) => native.startHandover(page, done),
    stop: () => native.stopHandover(),
    writeText: (path, text) => native.writeText(path, text),
    onToken: listener => listen('handoverToken', body => listener(body.token ?? '')),
    onEnded: listener => listen('handoverEnded', () => listener()),
    log: line => console.log(`Relay: handover: ${line}`),
  };
}

/** The service a provider's page names. */
const SERVICE: Partial<Record<SecretProvider, string>> = {todoist: 'Todoist'};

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
  const unsubscribe: (() => void)[] = [];
  const close = () => {
    if (closed) {
      return;
    }
    closed = true;
    unsubscribe.forEach(each => each());
    ports.stop().then(stopped => {
      if (!stopped.ok) {
        ports.log(`stop failed: ${stopped.message}`);
      }
    });
  };
  const report = (state: HandoverState) => live && show(state);
  unsubscribe.push(
    ports.onToken(async token => {
      if (closed) {
        return;
      }
      close();
      let drop: {path: string; text: string};
      try {
        drop = signInDrop(provider, token);
      } catch {
        // The message never holds the token.
        ports.log('token refused: empty or not one line');
        report({kind: 'refused'});
        return;
      }
      const written = await ports.writeText(drop.path, drop.text);
      if (written.ok) {
        ports.log('token written for Account Sync');
        report({kind: 'sent'});
      } else {
        ports.log(`token not written: ${written.message}`);
        report({kind: 'writeFailed'});
      }
    }),
    ports.onEnded(() => {
      if (!closed) {
        close();
        report({kind: 'ended'});
      }
    }),
  );
  report({kind: 'starting'});
  const service = SERVICE[provider] ?? provider;
  ports.start(copy.handoverPage(service), copy.handoverDone(service)).then(started => {
    if (started.ok) {
      report(closed ? {kind: 'ended'} : {kind: 'open', url: started.value.url});
      return;
    }
    closed = true;
    unsubscribe.forEach(each => each());
    if (started.moduleCode === 'NO_WIFI') {
      report({kind: 'noWifi'});
    } else {
      ports.log(`start failed: ${started.message}`);
      report({kind: 'failed'});
    }
  });
  return () => {
    live = false;
    close();
  };
}
