/**
 * Relay's own Java module, `RelayLocalSend` (#98): the only way a plugin reaches a LocalSend
 * receiver, since `fetch` meets cleartext and self-signed HTTPS. Each call is a Result; a
 * rejection keeps the module's text code (`IDENTITY`, `NO_ANSWER`, `TIMEOUT`, `IO`) in `moduleCode`. The
 * receive half (#49) adds the identity, the receiver and its arrivals.
 */
import nativeModules from '../native-modules.json';
import {NativeModules} from 'react-native';
import {
  fail,
  MODULE_CODE,
  ok,
  Result,
} from '@ink-tools/sn-adapter/official';

export const MODULE_NAME = nativeModules.localSend;
/** The native timer module `RelayPackage.java` registers, which ticks with no view open (#289). */
export const TICKS_MODULE = 'DeviceLinkTicks';

export type Datagram = {ip: string; text: string};
export type HttpAnswer = {status: number; body: string};
export type FileInfo = {size: number; sha256: string};
/** One thing the receiver hands on (#49); `offer` waits for `answer`. */
export type Arrival =
  | {kind: 'offer'; body: string; sessionId: string; token: string}
  | {kind: 'file'; path: string}
  | {kind: 'cancel'}
  | {kind: 'stopped'}
  // Ink Pages' extension over Wi-Fi (#972): a code to show, a pairing's end, one decrypted request
  // that waits for `answerBrowser`, and a listener that could not start.
  | {kind: 'browser-code'; code: string}
  | {kind: 'browser-ended'; paired: boolean; locked: boolean}
  | {kind: 'browser'; seq: string; body: string}
  | {kind: 'browser-off'};

export type RelayNative = {
  /**
   * With `identityFolder`, our HTTPS server also serves `/register` with `info` for the window,
   * where LocalSend answers an announce first (#98); each register body is one more datagram.
   */
  discover(
    group: string,
    port: number,
    announce: string,
    timeoutMs: number,
    identityFolder: string | null,
    info: string,
  ): Promise<Datagram[]>;
  post(
    url: string,
    headers: Record<string, string>,
    body: string | null,
    filePath: string | null,
    pinned: string | null,
    /** Over HTTPS, our identity's folder: its certificate is our client certificate (#98). */
    identityFolder: string | null,
    connectMs: number,
    readMs: number,
  ): Promise<HttpAnswer>;
  fileInfo(path: string): Promise<FileInfo>;
  remove(path: string): Promise<boolean>;
  readText(path: string): Promise<string | null>;
  writeText(path: string, text: string): Promise<null>;
  identity(folder: string): Promise<string>;
  startReceive(
    identityFolder: string,
    fileFolder: string,
    port: number,
    group: string,
    info: string,
    announce: string,
    answer: string,
  ): Promise<string>;
  /** The tablet's Wi-Fi address, or null with none (#493). */
  wifiAddress(): Promise<string | null>;
  nextReceived(timeoutMs: number): Promise<Arrival | null>;
  answer(
    status: number,
    body: string,
    fileId: string | null,
    extension: string | null,
  ): Promise<boolean>;
  stopReceive(): Promise<boolean>;
  /** The answer of the browser request `seq` (#972): its JSON, a note to send after it, and whether the pairing ends. */
  answerBrowser(seq: string, body: string, filePath: string | null, forget: boolean): Promise<boolean>;
  exists(path: string): Promise<boolean>;
  /** Each file straight in a folder with its bytes, or null when it does not exist (#645). */
  listSizes(path: string): Promise<{name: string; bytes: number}[] | null>;
  /** A picture file's size from its header (#540); rejects `NOT_IMAGE` when none is read. */
  imageSize(path: string): Promise<{width: number; height: number}>;
  /** Moves a received file to `target`; false when `target` exists or the move failed (#504). */
  move(source: string, target: string): Promise<boolean>;
  /** Writes one base64 part of a note's copy beside it at `offset`, 0 starting it anew; false when the copy does not end there (#994). */
  writePart(path: string, base64: string, offset: number): Promise<boolean>;
  /** Puts the staged copy `source` in the place of the note `target` in one rename; false when it is missing or failed (#994). */
  replace(source: string, target: string): Promise<boolean>;
  /**
   * Opens the one-time token page on the Wi-Fi address (#714): `page` is the form, `done` the answer
   * to the accepted token or redirect; rejects `NO_WIFI` with no Wi-Fi address. It answers a new PKCE
   * pair beside the address (#770). The token comes as the event `handoverToken`, an OAuth redirect
   * as `handoverCallback`, the window's end as `handoverEnded`.
   */
  startHandover(page: string, done: string, old: string, late: string): Promise<{url: string; verifier: string; challenge: string}>;
  /** The taken OAuth redirect's result page and its HTTP status (#770); false when no handover is open. */
  answerHandover(status: number, html: string): Promise<boolean>;
  /** Closes the token page; its URL answers nothing after. */
  stopHandover(): Promise<boolean>;
  /** The PDF's page count; rejects `BROKEN` (#710). */
  pdfPageCount(pdfPath: string): Promise<number>;
  /** Page `page` (from 1) as a PNG at `pngPath`; rejects `PAGE` past the last or `BROKEN` (#710). */
  renderPdfPage(pdfPath: string, pngPath: string, page: number, width: number, height: number): Promise<string>;
  /** One PNG path per page; rejects `BROKEN` or `PAGES` (#143). */
  renderPdf(
    pdfPath: string,
    outDir: string,
    width: number,
    height: number,
    maxPages: number,
  ): Promise<string[]>;
};

/** Every call as a Result; MISSING when PluginHost did not load the module. */
export type Relay = {
  [K in keyof RelayNative]: (
    ...args: Parameters<RelayNative[K]>
  ) => Promise<Result<Awaited<ReturnType<RelayNative[K]>>>>;
};

export function relay(modules: Record<string, unknown> = NativeModules): Relay {
  const call =
    <K extends keyof RelayNative>(name: K) =>
    async (...args: Parameters<RelayNative[K]>) => {
      const native = modules[MODULE_NAME] as RelayNative | undefined;
      if (!native) {
        return fail(
          MODULE_CODE,
          `MISSING: ${MODULE_NAME} is not loaded; check reactPackages`,
          'MISSING',
        );
      }
      try {
        const run = native[name] as (...a: unknown[]) => Promise<unknown>;
        return ok(await run(...args));
      } catch (error) {
        const code = (error as {code?: string}).code ?? 'IO';
        // The module's message is the Java exception's class name, which a send logs (#98).
        const message = (error as {message?: string}).message || code;
        return fail(MODULE_CODE, message, code);
      }
    };
  return {
    discover: call('discover'),
    post: call('post'),
    fileInfo: call('fileInfo'),
    remove: call('remove'),
    readText: call('readText'),
    writeText: call('writeText'),
    identity: call('identity'),
    startReceive: call('startReceive'),
    wifiAddress: call('wifiAddress'),
    nextReceived: call('nextReceived'),
    answer: call('answer'),
    stopReceive: call('stopReceive'),
    answerBrowser: call('answerBrowser'),
    exists: call('exists'),
    listSizes: call('listSizes'),
    imageSize: call('imageSize'),
    move: call('move'),
    writePart: call('writePart'),
    replace: call('replace'),
    renderPdf: call('renderPdf'),
    pdfPageCount: call('pdfPageCount'),
    renderPdfPage: call('renderPdfPage'),
    startHandover: call('startHandover'),
    answerHandover: call('answerHandover'),
    stopHandover: call('stopHandover'),
  } as Relay;
}
