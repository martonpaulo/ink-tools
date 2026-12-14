/**
 * One tap of «Send page» or «Send selection» (#98), from the search for receivers through the
 * pick (#307) to the toast line, and the note side of «Receive» (#49).
 */
import {
  CallFailure,
  closePluginView,
  createElement,
  createNote,
  createTextBox,
  EMPTY_LASSO_CODE,
  fail,
  getCurrentFilePath,
  getCurrentPageNum,
  getLassoElements,
  getLassoRect,
  getPageSize,
  getPluginDirPath,
  insertImage,
  insertNotePage,
  insertPageElements,
  insertText,
  lassoElements,
  lassoImage,
  nativeTimers,
  noteSystemTemplates,
  onSavedPage,
  occupiedRects,
  ok,
  pageImage,
  PICTURE_TYPE,
  recognizeElements,
  Result,
  THROWN_CODE,
  timerWait,
  saveBeforeExport,
} from '@ink-tools/sn-adapter/official';
import {insertPictureAt, OccupiedRead, PlaceHost, readLassoQuery, Rect} from '@ink-tools/ink-core';
import {preselect, SelectionRead} from '@ink-tools/ink-core/sendKind';
import {relay, Relay} from './native';
import {ensurePermissions, holdsDelete, refusedProblem} from './permissions';

/** The native timer module `RelayPackage.java` registers; index.js ticks the editor helper on it. */
const TICKS_MODULE = 'DeviceLinkTicks';
import {
  Delivered,
  discoverDevices,
  failed,
  Failure,
  findAgain,
  Outcome,
  savedFirst,
  sendCapture,
  sendLog,
  tempDir,
} from './send/sendPng';
import {sendText} from './send/sendText';
import {sendNote} from './send/sendNote';
import {pickToSend, sendPickedFile} from './send/sendPickedFile';
import {TextDeps} from './send/textSession';
import {Capture, PickDeps, showNoReceiver, startPick} from './send/pickSession';
import {working} from './working';
import {Device} from './localsend/protocol';
import {copy} from './copy';
import type {Problem} from '@ink-tools/ui-kit';
import {boundedPage, NoteHost, Size} from './receive/receive';
import {
  afterSent,
  checkPin,
  lastFirst,
  loadSettings,
  notSaved,
  ownIdentity,
  renamed,
  savedDevices,
  saveSettings,
  Self,
} from './settings/device';

/** How the tablet names itself to a receiver. */
export const ALIAS = 'Supernote';

/** Button ids, each its own (#98). */
export const SEND_PAGE_ID = 100;
export const SEND_SELECTION_ID = 101;
export const RECEIVE_ID = 102;
export const SEND_TEXT_ID = 103;
export const SEND_NOTE_ID = 107;
export const SEND_FILE_ID = 113;
export const INSERT_PICTURE_ID = 108;
export const ADD_PAGE_ID = 109;
export const INSERT_PAGE_ID = 131;

export type {Capture} from './send/pickSession';

async function currentPage(pngPath: string): Promise<Result<string>> {
  const note = await getCurrentFilePath();
  if (!note.ok) {
    return note;
  }
  const page = await getCurrentPageNum();
  if (!page.ok) {
    return page;
  }
  return pageImage(note.value, page.value, pngPath);
}

/**
 * The receivers a send lists (#670): the saved devices, the last used first, read with no search;
 * `saved` false when none is saved and a search found `devices`.
 */
export type SendList = {devices: Device[]; saved: boolean};

/**
 * What a send tap finds (#307): a refused permission's Needs state (#256), the receivers to pick
 * from, or none at all.
 */
export type Found =
  | {kind: 'needs'; problem: Problem}
  | ({kind: 'pick'} & SendList)
  | {kind: 'none'};

/**
 * The receivers one search finds, the last pick first (#307); none is `none`, never a pick. The last
 * pick or a saved device found under a new alias is saved under it (`renamed`, #98).
 */
export async function findReceivers(
  native: Relay,
  pluginDir: () => Promise<Result<string>> = getPluginDirPath,
): Promise<Device[]> {
  const settings = await loadSettings(native, pluginDir);
  const self = {
    alias: ALIAS,
    ...(await ownIdentity(native, settings, pluginDir)),
  };
  const found = await discoverDevices(native, self, pluginDir);
  if (!found.ok) {
    return [];
  }
  // Read again: a background switch turned during the search is kept.
  const fresh = renamed(await loadSettings(native, pluginDir), found.value);
  if (fresh !== null) {
    for (const device of fresh.saved) {
      const before = [settings.last, ...settings.saved].find(each => each?.fingerprint === device.fingerprint);
      if (before && before.alias !== device.alias) {
        sendLog(`${before.alias} is now named ${device.alias}`);
      }
    }
    await saveSettings(native, fresh, pluginDir);
  }
  return lastFirst(found.value, (fresh ?? settings).last);
}

/**
 * A send's list (#670): the saved devices at once, with no search; with none saved, the receivers
 * one search finds, as before #670.
 */
export async function listForSend(
  native: Relay,
  pluginDir: () => Promise<Result<string>> = getPluginDirPath,
): Promise<SendList> {
  const saved = savedDevices(await loadSettings(native, pluginDir));
  if (saved.length > 0) {
    return {devices: saved, saved: true};
  }
  return {devices: await findReceivers(native, pluginDir), saved: false};
}

/** «Other Devices…» (#670): the receivers one search finds that are not saved. */
export async function otherReceivers(
  native: Relay,
  pluginDir: () => Promise<Result<string>> = getPluginDirPath,
): Promise<Device[]> {
  const found = await findReceivers(native, pluginDir);
  const others = notSaved(found, await loadSettings(native, pluginDir));
  sendLog(`found ${others.length} other receivers`);
  return others;
}

/**
 * The tap of «Send Page» or «Send Selection»: the permissions, then the saved devices, or the search
 * when none is saved (#163, #307, #670).
 */
export async function findForSend(
  native: Relay = relay(),
  ensure: () => Promise<string | null> = ensurePermissions,
  pluginDir: () => Promise<Result<string>> = getPluginDirPath,
): Promise<Found> {
  // Before the first file or network call (#163): without it every file call fails.
  const refused = await ensure();
  if (refused !== null) {
    sendLog(`refused ${refused}`);
    return {kind: 'needs', problem: refusedProblem(refused)};
  }
  const list = await listForSend(native, pluginDir);
  sendLog(list.saved ? `listed ${list.devices.length} saved receivers` : `found ${list.devices.length} receivers`);
  return list.devices.length === 0 ? {kind: 'none'} : {kind: 'pick', ...list};
}

/** The strip a send runs under: the one `working` of `src/working.ts`. */
export type SendStrip = {
  run: <T>(task: () => Promise<T>) => Promise<T>;
  handOver: () => void;
  hold: (problem: Problem, state?: 'needs' | 'error') => void;
};

/**
 * The tap of «Send Page» or «Send Selection», end to end (#307, #582): the search runs under the
 * «Loading…» strip, then the strip hands the view over to the list or to Settings with its «No
 * LocalSend device found». The view is never closed and shown again: after a close the host
 * ignored the next show on every press but the first, and the view stayed shut with no message.
 */
export async function beginSend(
  capture: Capture,
  strip: SendStrip,
  find: () => Promise<Found> = () => findForSend(),
  pick: (capture: Capture, devices: Device[], saved: boolean) => void = startPick,
  none: () => void = showNoReceiver,
): Promise<void> {
  await strip.run(async () => {
    const result = await find();
    if (result.kind === 'needs') {
      // The view stays on the Needs state, with the steps that allow the permission (#256).
      strip.hold(result.problem, 'needs');
    } else {
      if (result.kind === 'pick') {
        pick(capture, result.devices, result.saved);
      } else {
        none();
      }
      strip.handOver();
    }
  });
}

/**
 * Sends to the picked `device` when its fingerprint is its pin or it is new; a known alias with
 * another fingerprint is refused, and its pin is kept (#307). The receiver that took the item is
 * pinned and becomes the last pick.
 */
export async function pinnedSend(
  native: Relay,
  device: Device,
  send: (self: Self, delivered: Delivered) => Promise<Outcome>,
  pluginDir: () => Promise<Result<string>> = getPluginDirPath,
): Promise<Outcome> {
  const settings = await loadSettings(native, pluginDir);
  if (checkPin(settings, device) === 'changed') {
    const line = copy.identityChanged(device.alias);
    sendLog(`${device.alias} announced another fingerprint: ${line}`);
    return failed(line);
  }
  const self = {
    alias: ALIAS,
    ...(await ownIdentity(native, settings, pluginDir)),
  };
  return send(self, async target => {
    const now = await loadSettings(native, pluginDir);
    await saveSettings(native, afterSent(now, target), pluginDir);
  });
}

/** The picked device's send of the page, the selection, the note or a picked file (#307, #761), to its outcome. */
export async function sendPicked(
  capture: Capture,
  device: Device,
  native: Relay = relay(),
  pluginDir: () => Promise<Result<string>> = getPluginDirPath,
): Promise<Outcome> {
  const dir = await pluginDir();
  if (!dir.ok) {
    sendLog(`plugin folder failed: ${dir.code} ${dir.message}`);
    return failed(copy.noImage);
  }
  return pinnedSend(
    native,
    device,
    async (self, delivered) => {
      if (typeof capture !== 'string') {
        // A picked file goes as it is on the tablet (#761).
        const relocate = findAgain(native, self, pluginDir);
        return sendPickedFile(native, self, {device, relocate, delivered}, capture.file);
      }
      if (capture === 'note') {
        // Saved first, as Send Page is (#296): the strokes drawn just before the press are in the file.
        await saveBeforeExport(sendLog);
        const note = await getCurrentFilePath();
        const relocate = findAgain(native, self, pluginDir);
        return sendNote(native, self, {device, relocate, delivered}, note.ok ? note.value : null);
      }
      return sendCapture(
        native,
        self,
        device,
        tempDir(dir.value),
        capture,
        // Only the page is read from the file; the lasso preview is drawn from the open page.
        capture === 'page' ? savedFirst(currentPage) : lassoImage,
        Date.now,
        findAgain(native, self, pluginDir),
        delivered,
      );
    },
    pluginDir,
  );
}

async function currentPageSize(): Promise<Result<Size>> {
  const note = await getCurrentFilePath();
  if (!note.ok) {
    return note;
  }
  const page = await getCurrentPageNum();
  if (!page.ok) {
    return page;
  }
  return getPageSize(note.value, page.value);
}

async function currentPageKey(): Promise<Result<string>> {
  const note = await getCurrentFilePath();
  if (!note.ok) {
    return note;
  }
  const page = await getCurrentPageNum();
  return page.ok ? ok(`${note.value}#${page.value}`) : page;
}

/** One line of Device Link's log, with its prefix. */
export function log(line: string): void {
  console.log(`Relay: ${line}`);
}

/** The open page's occupied rects, as Word Lookup reads them (#199, #152). */
async function currentOccupied(): Promise<Result<OccupiedRead>> {
  const note = await getCurrentFilePath();
  if (!note.ok) {
    return note;
  }
  const page = await getCurrentPageNum();
  return page.ok ? occupiedRects(note.value, page.value, log) : page;
}

/** The SDK calls ink-core inserts a Picture element with (#540), as Word Lookup's placement does. */
const pictureHost: PlaceHost<CallFailure> = {
  pictureType: PICTURE_TYPE,
  createElement,
  insertPageElements,
  failure: message => fail(THROWN_CODE, message),
  log,
};

/** Inserts the picture as an element at `rect` on the open page (#540). */
async function insertImageAt(path: string, rect: Rect): Promise<Result<boolean>> {
  const page = await getCurrentPageNum();
  if (!page.ok) {
    return page;
  }
  const placed = await insertPictureAt(pictureHost, path, rect, page.value);
  return placed.ok ? ok(true) : placed;
}

/**
 * A picture file's size from its header, read by Relay's module (#540): `Image.getSize` gave no
 * size for a received PNG on the tablet, so the picture went to the page centre, over the writing.
 */
function pictureSize(path: string): Promise<Result<Size>> {
  return relay().imageSize(path);
}

/** The open note, as a receive places into it. */
export const noteHost: NoteHost = boundedPage({
  permissions: ensurePermissions,
  canDelete: holdsDelete,
  pluginDir: getPluginDirPath,
  pageKey: currentPageKey,
  pageSize: currentPageSize,
  occupied: currentOccupied,
  log,
  closeView: closePluginView,
  insertText,
  insertTextOnPage: async (box, page) => {
    const made = await createTextBox(box);
    return made.ok ? insertPageElements([made.value], page) : made;
  },
  insertPage: (notePath, page, template) => onSavedPage(() => insertNotePage(notePath, page, template)),
  pageTemplate: async () => {
    const names = await noteSystemTemplates();
    return names.ok ? ok(names.value.includes('style_white') ? 'style_white' : names.value[0]) : names;
  },
  lasso: lassoElements,
  insertImage,
  insertImageAt,
  imageSize: pictureSize,
  // The native tick: the receive goes on with the view closed, where a JS timer never fires (#289).
  wait: ms => timerWait(nativeTimers(TICKS_MODULE), ms),
  createNote,
  insertNotePage,
});

/** The lassoed handwriting as text, as Lookup reads it (`ink-core`); null when there is none. */
async function readLassoText(known?: object[]): Promise<string | null> {
  const read = await readLassoQuery({
    getLassoElements,
    getLassoRect,
    getCurrentFilePath,
    getCurrentPageNum,
    getPageSize,
    recognizeElements,
    emptyLasso: message => fail(EMPTY_LASSO_CODE, message),
    failure: message => fail(THROWN_CODE, message),
  }, known);
  if (!read.ok) {
    console.log(`Relay: read the lasso failed: ${read.code}`);
    return null;
  }
  return read.value.query;
}

/**
 * The lasso of «Send Selection» for the choice of text or image (#307): its elements, read once,
 * give the preselection, and their recognition the preview; nothing recognized is an image.
 */
export async function readSelection(
  elements: () => Promise<Result<object[]>> = getLassoElements,
  read: (known: object[]) => Promise<string | null> = readLassoText,
): Promise<SelectionRead> {
  const lassoed = await elements();
  if (!lassoed.ok) {
    log(`read the selection failed: ${lassoed.code}`);
    return {text: '', kind: 'image'};
  }
  const text = lassoed.value.length === 0 ? null : await read(lassoed.value);
  // Only the kind is logged, never the recognized text.
  const kind = preselect(lassoed.value as Array<{type?: unknown}>, text ?? '');
  sendLog(`selection preselected as ${kind}`);
  return {text: text ?? '', kind};
}

function sendTo(device: Device, text: string, native: Relay): Promise<Outcome> {
  return pinnedSend(native, device, (self, delivered) =>
    sendText(native, self, device, text, findAgain(native, self), delivered),
  );
}

/** The Error state of a send that failed on the tablet (#256): the failure line, then what to do. */
export function sendFailedProblem({failure, receiver}: Failure): Problem {
  return {what: failure, reason: receiver === undefined ? copy.sendFailedReason : copy.openReceiverReason(receiver)};
}

/** Holds a failed send on the Error state, which opens the view and stays until Close (#840). */
function holdFailure(failure: Failure): void {
  working.hold(sendFailedProblem(failure));
}

/**
 * What the picker of «Send File…» answered (#761): a cancel does nothing, a file goes to the list,
 * and a refused or unreadable pick is held on the Error state (#840).
 */
export function afterPick(
  picked: Awaited<ReturnType<typeof pickToSend>>,
  send: (capture: Capture) => void,
  hold: (failure: Failure) => void = holdFailure,
): void {
  if (picked === null) {
    return;
  }
  if ('path' in picked) {
    send({file: picked.path});
  } else {
    hold(picked);
  }
}

/** The pick of «Send Page» and «Send Selection» on the tablet (#307), under the strip. */
export function pickDeps(
  closeView: () => void,
  toast: (line: string) => void,
  native: Relay = relay(),
): PickDeps {
  return {
    send: (capture, device) => sendPicked(capture, device, native),
    read: () => readSelection(),
    others: () => otherReceivers(native),
    sendText: (device, text) => sendTo(device, text, native),
    run: task => working.run(task),
    toast,
    fail: holdFailure,
    log,
    closeView,
  };
}

/** «Send Text» on the tablet (#99); the view and its toast are the caller's. */
export function textDeps(
  closeView: () => void,
  toast: (line: string) => void,
  native: Relay = relay(),
): TextDeps {
  return {
    permissions: ensurePermissions,
    refused: refusedProblem,
    read: readLassoText,
    devices: () => listForSend(native),
    others: () => otherReceivers(native),
    send: (device, text) => sendTo(device, text, native),
    closeView,
    toast,
    fail: holdFailure,
    needs: problem => working.hold(problem, 'needs'),
    none: showNoReceiver,
  };
}
