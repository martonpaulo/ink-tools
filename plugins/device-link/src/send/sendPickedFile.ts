/**
 * «Send File…» (#761): the tablet's own file picker opens, and the picked file goes whole to the
 * LocalSend receiver picked from the list «Send Page…» shows, under its own name. The tablet's
 * export makes the PDF with its handwriting; this only sends the file, never copies or changes it.
 */
import type {PickFile, Result} from '@ink-tools/sn-adapter/official';
import {copy} from '../copy';
import {MAX_FILE_BYTES} from '../localsend/protocol';
import {FileInfo, Relay} from '../native';
import {NOTE_FILE_TYPE} from '../receive/remote';
import {baseName, NoteTarget} from './sendNote';
import {Failure, failed, Outcome, outcomeLine, sendFile, sendLog} from './sendPng';
import type {Self} from '../settings/device';

/** The offer's type for each suffix the picker shows: files a phone or a Mac opens (#761). */
const OFFER_TYPES: Record<string, string> = {
  pdf: 'application/pdf',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  txt: 'text/plain',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  epub: 'application/epub+zip',
  note: NOTE_FILE_TYPE,
};

/** The suffixes the picker offers. */
export const SEND_SUFFIXES = Object.keys(OFFER_TYPES);

/** The offer's type of `path` by its suffix, in any case; any other suffix is plain bytes. */
export function offerType(path: string): string {
  const suffix = path.slice(path.lastIndexOf('.') + 1).toLowerCase();
  return OFFER_TYPES[suffix] ?? NOTE_FILE_TYPE;
}

export type PickToSendDeps = {
  pick(options: PickFile): Promise<Result<string | null>>;
  /** The picked file's size, read before the device list opens. */
  info(path: string): Promise<Result<FileInfo>>;
  log(line: string): void;
};

/**
 * The picked file, a failure when the picker failed or the file is over `MAX_FILE_BYTES`, or null
 * when the person cancelled. A file too large is refused before the device list opens (#761). A
 * file whose size cannot be read goes on to the list: before the first tap the file permission may
 * not be granted yet, and the send asks for it and holds the Needs state; `sendPickedFile` refuses
 * it there if it still cannot be read.
 */
export async function pickToSend(deps: PickToSendDeps): Promise<{path: string} | Failure | null> {
  const picked = await deps.pick({suffixes: SEND_SUFFIXES, title: copy.sendFile});
  if (!picked.ok) {
    deps.log(`send file: the picker failed: ${picked.code} ${picked.message}`);
    return failed(copy.pickFailed);
  }
  if (picked.value === null) {
    return null;
  }
  const info = await deps.info(picked.value);
  if (info.ok && info.value.size > MAX_FILE_BYTES) {
    deps.log('send file: over the size limit');
    return failed(copy.sendTooLarge);
  }
  return {path: picked.value};
}

/**
 * Sends the file at `path` whole, under its own name; one over `MAX_FILE_BYTES`, the limit a
 * receive keeps (#302), or one that cannot be read is refused before any offer. Answers the outcome.
 */
export async function sendPickedFile(
  native: Relay,
  sender: Self,
  {device, relocate, delivered}: NoteTarget,
  path: string,
): Promise<Outcome> {
  const outcome = await sendFile(
    native,
    sender,
    device,
    path,
    baseName(path),
    relocate,
    delivered,
    offerType(path),
    copy.noFile,
    MAX_FILE_BYTES,
  );
  // The suffix only: a file's name and folder stay out of the log.
  sendLog(`file .${path.slice(path.lastIndexOf('.') + 1).toLowerCase()}: ${outcomeLine(outcome)}`);
  return outcome;
}
