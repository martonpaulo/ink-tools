/**
 * A received file of any other kind (#1009): the file LocalSend brought is moved into `INBOX/`
 * under the sender's name. A file already there is never replaced: the received copy takes the
 * next free name (`name 2.ext`, `name 3.ext`…) and the line says both are kept.
 */
import {SHARED_ROOT} from '@ink-tools/sn-adapter/official';
import {copy} from '../copy';
import {Relay} from '../native';

export const INBOX_DIR = `${SHARED_ROOT}/INBOX`;

/** How many ` 2`, ` 3`… names are tried before the file is refused. */
const MAX_NAME_TRIES = 50;

/** `name` with its copy number before the extension: `Plan.pdf`, `Plan 2.pdf`. */
export function inboxFileName(name: string, copyNumber = 1): string {
  if (copyNumber === 1) {
    return name;
  }
  const dot = name.lastIndexOf('.');
  return dot > 0 ? `${name.slice(0, dot)} ${copyNumber}${name.slice(dot)}` : `${name} ${copyNumber}`;
}

/** Places the file at `received` in `INBOX/`; answers the toast line. */
export async function placeInboxFile(native: Relay, received: string, name: string): Promise<string> {
  for (let n = 1; n <= MAX_NAME_TRIES; n++) {
    const saved = inboxFileName(name, n);
    const taken = await native.exists(`${INBOX_DIR}/${saved}`);
    if (!taken.ok) {
      break;
    }
    if (taken.value) {
      continue;
    }
    const moved = await native.move(received, `${INBOX_DIR}/${saved}`);
    if (!moved.ok || moved.value !== true) {
      break;
    }
    return n === 1 ? copy.receivedFile(name) : copy.receivedFileKept(name, saved);
  }
  await native.remove(received);
  return copy.fileNotSaved(name);
}
